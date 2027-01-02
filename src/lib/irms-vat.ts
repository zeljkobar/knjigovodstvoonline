import { requireAccountingAgency } from "./accounting-restriction";
import "server-only";
import { createHash } from "node:crypto";
import { prisma } from "./prisma";
import { getIrmsCompany } from "./irms-context";
import { advanceExportIssue, requirePdvContext } from "./pdv-service";
import { hasPermission } from "./permissions";
import { decryptSepCredentials } from "./sep-secrets";
import { auditLog, auditLogInTransaction } from "./audit";
import { inconsistentImportDeduction } from "./pdv";
import { buildPdvXml } from "./pdv-xml";
import { inspectIrmsVat, transferIrmsVat, vatXmlValues, type VatPlan } from "./irms-vat-client";
import { IrmsError } from "./irms-client";

export type VatTransferInput={firmId:string;yearId:string;returnId:string;month:number};
const digest=(s:string)=>createHash("sha256").update(s).digest("hex");
async function access(input:VatTransferInput){
  if(!input||!Number.isInteger(input.month)||input.month<1||input.month>12)throw new IrmsError("INVALID_PERIOD");
  const pdv=await requirePdvContext("export"),irms=await getIrmsCompany(input.firmId, "live");
  if(pdv.firma.id!==input.firmId||pdv.poslovnaGodina.id!==input.yearId||pdv.poslovnaGodina.zakljucena||pdv.user.id!==irms.user.id||pdv.agencijaId!==irms.agencyId||!await hasPermission(pdv.user,{firmaId:input.firmId,modul:"pdv",akcija:"update"}))throw new IrmsError("ACCESS_CHANGED");
  const data=await prisma.pdvPrijava.findFirst({where:{id:input.returnId,agencija_id:irms.agencyId,firma_id:input.firmId,poslovna_godina_id:input.yearId,pdv_period:{mjesec:input.month}},include:{pdv_period:true,stavke:{orderBy:{redosljed:"asc"}}}});
  if(!data||data.pdv_period.status==="LOCKED")throw new IrmsError("VAT_LOCAL_LOCKED");
  if (inconsistentImportDeduction(data.stavke)) throw new IrmsError("VAT_IMPORT_DEDUCTION");
  if (await advanceExportIssue({agencijaId:irms.agencyId,firmaId:input.firmId,poslovnaGodinaId:input.yearId,
    godina:pdv.poslovnaGodina.godina,mjesec:input.month},data.izvor_hash)) throw new IrmsError("VAT_ADVANCE");
  const cert=await prisma.agencijaSepSertifikat.findFirst({where:{agencija_id:irms.agencyId,korisnik_id:irms.user.id,is_deleted:false}});
  if(!cert?.sifrovani_podaci)throw new IrmsError("CERTIFICATE_MISSING");
  const xml=buildPdvXml(data.stavke);vatXmlValues(xml);
  return{...irms,year:pdv.poslovnaGodina,data,cert,xml,localHash:digest(xml),periodCode:`${String(pdv.poslovnaGodina.godina).slice(-2)}${String(input.month).padStart(2,"0")}`};
}
export async function prepareIrmsVat(input:VatTransferInput){
  const context=await access(input),credentials=decryptSepCredentials(context.cert.sifrovani_podaci!,context.scope);
  try{
    const plan=await inspectIrmsVat(credentials,context.firm.pib,context.periodCode),fresh=await access(input);
    if(fresh.scope!==context.scope||fresh.localHash!==context.localHash||fresh.cert.id!==context.cert.id||fresh.cert.updated_at.getTime()!==context.cert.updated_at.getTime()||fresh.firm.pib!==context.firm.pib)throw new IrmsError("ACCESS_CHANGED");
    const fields=vatXmlValues(context.xml);
    return{plan,localHash:context.localHash,firmName:context.firm.naziv,pib:context.firm.pib,month:input.month,year:context.year.godina,output:String(fields.Iznos24),input:String(fields.Iznos25),payable:String(fields.Iznos28),credit:String(fields.Iznos29)};
  }finally{credentials.pfx="";credentials.password="";credentials.jmbg="";}
}
export async function saveIrmsVat(input:VatTransferInput,plan:VatPlan,localHash:string){
  const context=await access(input);
  if(!plan||plan.periodCode!==context.periodCode||localHash!==context.localHash||!/^\w{64}$/.test(plan.revision))throw new IrmsError("VAT_CHANGED");
  const credentials=decryptSepCredentials(context.cert.sifrovani_podaci!,context.scope);
  let attempted=false;
  try{return await prisma.$transaction(async tx=>{
    const locks=await tx.$queryRaw<Array<{locked:boolean}>>`SELECT pg_try_advisory_xact_lock(hashtext(${`irms-vat:${input.firmId}:${context.periodCode}`})) AS locked`;
    if(!locks[0]?.locked)throw new IrmsError("BUSY");
    await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${input.yearId}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM pdv_periodi WHERE id=${context.data.pdv_period_id}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM pdv_prijave WHERE id=${input.returnId}::uuid FOR UPDATE`;
    const year=await tx.poslovnaGodina.findFirst({where:{id:input.yearId,firma_id:input.firmId,zakljucena:false}}),period=await tx.pdvPeriod.findFirst({where:{id:context.data.pdv_period_id,firma_id:input.firmId,agencija_id:context.agencyId,status:{not:"LOCKED"}}});
    if(!year||!period)throw new IrmsError("VAT_LOCAL_LOCKED");
    const beforeWrite=async()=>{
      await requireAccountingAgency(prisma, context.agencyId, context.firm.id, "IRMS", "PDV");
      const fresh=await access(input);
      if(fresh.scope!==context.scope||fresh.firm.pib!==context.firm.pib||fresh.localHash!==localHash||fresh.cert.id!==context.cert.id||fresh.cert.updated_at.getTime()!==context.cert.updated_at.getTime())throw new IrmsError("ACCESS_CHANGED");
      if(!attempted){await auditLog({korisnikId:context.user.id,agencijaId:context.agencyId,firmaId:input.firmId,modul:"pdv",akcija:"IRMS_VAT_TRANSFER_STARTED",tipEntiteta:"PdvPrijava",entitetId:input.returnId,novaVrijednost:{period:context.periodCode,xml_hash:localHash,postojeca_prijava:plan.id,podnosenje:false}});attempted=true;}
    };
    const result=await transferIrmsVat(credentials,context.firm.pib,context.xml,plan,beforeWrite);
    await auditLogInTransaction(tx,{korisnikId:context.user.id,agencijaId:context.agencyId,firmaId:input.firmId,modul:"pdv",akcija:"IRMS_VAT_SAVED_UNSIGNED",tipEntiteta:"PdvPrijava",entitetId:input.returnId,novaVrijednost:{irms_id:result.id,broj:result.number,period:context.periodCode,xml_hash:localHash,status:result.status,podnosenje:false}});
    return result;
  },{timeout:180000,maxWait:5000});}
  catch(error){if(attempted)throw new IrmsError(error instanceof IrmsError?error.code:"VAT_SAVE_UNCONFIRMED");throw error;}
  finally{credentials.pfx="";credentials.password="";credentials.jmbg="";}
}
