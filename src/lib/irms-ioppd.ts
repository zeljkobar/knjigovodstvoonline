import { requireAccountingAgency } from "./accounting-restriction";
import "server-only";
import { createHash } from "node:crypto";
import { getPlateContext } from "@/app/agencija/plate/_shared";
import { prisma } from "./prisma";
import { getIrmsCompany } from "./irms-context";
import { hasPermission } from "./permissions";
import { decryptSepCredentials } from "./sep-secrets";
import { auditLog, auditLogInTransaction } from "./audit";
import { buildIoppdMonthData, getIoppdCalculationsForMonth } from "./payroll-ioppd";
import { buildIoppdXml } from "./payroll-ioppd-xml";
import { ioppdXmlValues } from "./irms-ioppd-xml";
import { inspectIrmsIoppd, transferIrmsIoppd } from "./irms-ioppd-client";
import { IrmsError } from "./irms-client";
import type { VatPlan } from "./irms-vat-client";

export type IoppdTransferInput={firmId:string;yearId:string;month:number};
const digest=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
async function access(input:IoppdTransferInput){
 if(!input||!Number.isInteger(input.month)||input.month<1||input.month>12)throw new IrmsError("INVALID_PERIOD");
 const plate=await getPlateContext("export"),irms=await getIrmsCompany(input.firmId, "live");
 if(!plate.allowed||plate.firma?.id!==input.firmId||plate.godina?.id!==input.yearId||plate.godina.zakljucena||plate.user.id!==irms.user.id||plate.user.agencija_id!==irms.agencyId||!await hasPermission(plate.user,{firmaId:input.firmId,modul:"plate",akcija:"update"}))throw new IrmsError("ACCESS_CHANGED");
 const calculations=await getIoppdCalculationsForMonth({agencijaId:irms.agencyId,firmaId:input.firmId,poslovnaGodinaId:input.yearId,godina:plate.godina.godina,mjesec:input.month});
 const data=buildIoppdMonthData(plate.godina.godina,input.month,calculations);
 if(!data.lines.length)throw new IrmsError("IOPPD_NO_DATA");
 if(data.invalidEmployeeCount)throw new IrmsError("IOPPD_INVALID_DISABILITY_DATA");
 const xml=buildIoppdXml(data);ioppdXmlValues(xml);
 const cert=await prisma.agencijaSepSertifikat.findFirst({where:{agencija_id:irms.agencyId,korisnik_id:irms.user.id,is_deleted:false}});
 if(!cert?.sifrovani_podaci)throw new IrmsError("CERTIFICATE_MISSING");
 const fingerprint=digest({xml,calculations:calculations.map(c=>({id:c.id,status:c.status,version:c.updated_at.toISOString()}))});
 return{...irms,year:plate.godina,data,xml,cert,fingerprint,periodCode:`${String(plate.godina.godina).slice(-2)}${String(input.month).padStart(2,"0")}`};
}
type Access=Awaited<ReturnType<typeof access>>;
function unchanged(before:Access,fresh:Access){
 if(before.scope!==fresh.scope||before.firm.pib!==fresh.firm.pib||before.year.id!==fresh.year.id||before.fingerprint!==fresh.fingerprint||before.cert.id!==fresh.cert.id||before.cert.updated_at.getTime()!==fresh.cert.updated_at.getTime())throw new IrmsError("ACCESS_CHANGED");
}
export async function prepareIrmsIoppd(input:IoppdTransferInput){
 const context=await access(input),credentials=decryptSepCredentials(context.cert.sifrovani_podaci!,context.scope);
 try{
  const plan=await inspectIrmsIoppd(credentials,context.firm.pib,context.periodCode);unchanged(context,await access(input));
  return{plan,localHash:context.fingerprint,firmName:context.firm.naziv,pib:context.firm.pib,year:context.year.godina,month:input.month,people:context.data.employeeCount,lines:context.data.lines.length,calculations:context.data.calculations.length,taxCents:context.data.totals.porezCent,baseCents:context.data.totals.osnovicaCent};
 }finally{credentials.pfx="";credentials.password="";credentials.jmbg="";}
}
export async function saveIrmsIoppd(input:IoppdTransferInput,plan:VatPlan,localHash:string){
 const context=await access(input);
 if(!plan||plan.periodCode!==context.periodCode||localHash!==context.fingerprint||!/^\w{64}$/.test(plan.revision))throw new IrmsError("VAT_CHANGED");
 const credentials=decryptSepCredentials(context.cert.sifrovani_podaci!,context.scope);let attempted=false;
 try{
  // Persist intent before taking payroll's user/year locks; a separate audit
  // transaction while holding those locks could wait on its own parent request.
  await auditLog({korisnikId:context.user.id,agencijaId:context.agencyId,firmaId:input.firmId,modul:"plate",akcija:"IRMS_IOPPD_TRANSFER_STARTED",tipEntiteta:"Firma",entitetId:input.firmId,novaVrijednost:{period:context.periodCode,xml_hash:digest(context.xml),postojeca_prijava:plan.id,broj_obracuna:context.data.calculations.length,podnosenje:false}});
  return await prisma.$transaction(async tx=>{
  const locks=await tx.$queryRaw<Array<{locked:boolean}>>`SELECT pg_try_advisory_xact_lock(hashtext(${`irms-ioppd:${input.firmId}:${context.periodCode}`})) AS locked`;
  if(!locks[0]?.locked)throw new IrmsError("BUSY");
  await tx.$queryRaw`SELECT id FROM korisnici WHERE id=${context.user.id}::uuid FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${input.yearId}::uuid FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM plate_obracuni WHERE agencija_id=${context.agencyId}::uuid AND firma_id=${input.firmId}::uuid AND poslovna_godina_id=${input.yearId}::uuid AND mjesec=${input.month} AND NOT is_deleted ORDER BY id FOR UPDATE`;
  if(!await tx.poslovnaGodina.findFirst({where:{id:input.yearId,firma_id:input.firmId,zakljucena:false}}))throw new IrmsError("IOPPD_YEAR_LOCKED");
  const beforeWrite=async()=>{
      await requireAccountingAgency(prisma, context.agencyId, context.firm.id, "IRMS", "PLATE");
   unchanged(context,await access(input));
   attempted=true;
  };
  const result=await transferIrmsIoppd(credentials,context.firm.pib,context.xml,plan,beforeWrite);
  await auditLogInTransaction(tx,{korisnikId:context.user.id,agencijaId:context.agencyId,firmaId:input.firmId,modul:"plate",akcija:"IRMS_IOPPD_SAVED_UNSIGNED",tipEntiteta:"Firma",entitetId:input.firmId,novaVrijednost:{period:context.periodCode,xml_hash:digest(context.xml),irms_id:result.id,broj:result.number,status:result.status,podnosenje:false}});
  return result;
 },{timeout:180000,maxWait:5000});}
 catch(error){if(attempted)throw new IrmsError(error instanceof IrmsError?error.code:"VAT_SAVE_UNCONFIRMED");throw error;}
 finally{credentials.pfx="";credentials.password="";credentials.jmbg="";}
}
