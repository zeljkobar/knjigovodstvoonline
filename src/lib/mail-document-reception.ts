import { automationAllowed, requireAutomation, AutomationDenied } from "./automation-access";
import { withPartnerAgency } from "./agency-partner-context";
import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { getCompanyMailConfigs } from "./company-mail-settings";
import { getMailDocumentMessage, listCompanyInbox } from "./imap-mail";
import { hasPermission } from "./permissions";
import { auditLogInTransaction } from "./audit";
import { documentDrive } from "./dokumentacija";
import { ensureDriveFolder, graph, driveItemPath, type DriveItem } from "./dokumentacija-onedrive";
import { archiveStatementAttachment } from "./bank-statement-archive";
import { inspectBankStatementFile } from "./bank-statement-service";
import { attachmentHash, mailSourceKey } from "./mail-import-policy";
import { attachmentRuleFlags, classifyMailAttachment, documentMailConfig, incomingMailKey, mailFoldersOverlap, mailReceivedDay, type IncomingMailAttachment } from "./mail-document-policy";

type Config = Awaited<ReturnType<typeof getCompanyMailConfigs>>[number];
type Actor = { userId:string; agencyId:string; companyId:string };
const json = (value:unknown):Prisma.InputJsonValue => JSON.parse(JSON.stringify(value));

async function checkScope(tx:Prisma.TransactionClient, config:Config, actor:Actor, yearId?:string) {
  await requireAutomation(prisma, actor.agencyId, actor.companyId, "AUTO_DOKUMENTACIJA");
  const company=await tx.$queryRaw<Array<{id:string}>>`SELECT id FROM firme WHERE id=${actor.companyId}::uuid AND agencija_id=${actor.agencyId}::uuid AND aktivan AND NOT is_deleted FOR UPDATE`;
  const setting=await tx.firmaMailPodesavanje.findFirst({where:{firma_id:actor.companyId,agencija_id:actor.agencyId,aktivno:true,is_deleted:false,prijem_dokumenata:true}});
  const account=await tx.agencijaMailNalog.findFirst({where:{id:config.mailAccountId,agencija_id:actor.agencyId,aktivan:true,is_deleted:false}});
  const user=await tx.korisnik.findFirst({where:{id:actor.userId,agencija_id:actor.agencyId,rola:"admin_agencije",aktivan:true,is_deleted:false,agencija:{aktivan:true,is_deleted:false}},include:{agencija:{select:{aktivan:true,is_deleted:true,is_fiscal_direct_container:true}},firme:{where:{is_deleted:false},select:{firma_id:true}}}});
  if (!company.length || !setting || !account || !user || setting.mail_nalog_id!==config.mailAccountId || setting.updated_at.toISOString()!==config.version ||
    !await hasPermission(user,{firmaId:actor.companyId,modul:"izvodi",akcija:"manage"}) ||
    !await hasPermission(user,{firmaId:actor.companyId,modul:"dokumentacija",akcija:"create"})) throw new Error("Podešavanja ili prava za prijem dokumenata su promijenjena.");
  if (yearId) {
    const years=await tx.$queryRaw<Array<{id:string}>>`SELECT id FROM poslovne_godine WHERE id=${yearId}::uuid AND firma_id=${actor.companyId}::uuid AND NOT zakljucena FOR UPDATE`;
    if (!years.length) throw new Error("Godina prijema ne postoji ili je zaključena.");
  }
}

async function receiveAttachment(config:Config,actor:Actor,year:{id:string;godina:number},source:string,messageId:string|null,attachment:IncomingMailAttachment,metadata:unknown) {
  const scope={agencija_id:actor.agencyId,firma_id:actor.companyId,poslovna_godina_id:year.id};
  const key=incomingMailKey(actor.companyId,config.mailAccountId,source,messageId,attachment);
  // Persist the stable destination/name BEFORE sending file bytes. A process/DB failure can retry that exact file.
  const intent=await prisma.$transaction(async tx=>{
    await checkScope(tx,config,actor,year.id);
    const existing=await tx.primljeniDokument.findUnique({where:{mail_kljuc:key}});
    if (existing) {
      if (existing.firma_id!==actor.companyId || existing.agencija_id!==actor.agencyId) throw new Error("Izvorni dokument pripada drugom kontekstu.");
      return existing;
    }
    const {token,driveId,folder}=await documentDrive(scope);
    const root=await graph<DriveItem>(token,driveItemPath(driveId,folder.folder_id));
    if (/^\d{4}$/.test(root.name)) throw new Error("Osnovni OneDrive folder firme je folder godine. Ispravite mapiranje prije prijema.");
    const parent=await ensureDriveFolder(token,driveId,folder.folder_id,[String(year.godina),"primljeno"]);
    const id=crypto.randomUUID();
    const name=attachment.filename.slice(0,180),safe=name.replace(/[\\/:*?"<>|#%\x00-\x1F]/g,"_").replace(/^\.+/,"") || "prilog";
    const saved=await tx.primljeniDokument.create({data:{...scope,id,drive_id:driveId,parent_id:parent,
      naziv:name,naziv_u_oblaku:`${id}-${safe}`,velicina:attachment.content.length,kategorija:"OSTALO",izvor:"MAIL",status:"UPLOAD",
      mail_kljuc:key,mail_podaci:json(metadata)}});
    await auditLogInTransaction(tx,{korisnikId:actor.userId,agencijaId:actor.agencyId,firmaId:actor.companyId,modul:"dokumentacija",akcija:"mail_prijem_priprema",tipEntiteta:"PrimljeniDokument",entitetId:id,novaVrijednost:{source,attachmentIndex:attachment.index,hash:attachmentHash(attachment.content),year:year.godina}});
    return saved;
  },{timeout:90000});
  // Removed and archived originals are tombstones too; retries never recreate or move them.
  if (intent.status!=="UPLOAD") return false;
  return prisma.$transaction(async tx=>{
    await checkScope(tx,config,actor,year.id);
    await tx.$queryRaw`SELECT id FROM primljeni_dokumenti WHERE id=${intent.id}::uuid FOR UPDATE`;
    const current=await tx.primljeniDokument.findUniqueOrThrow({where:{id:intent.id}});
    if (current.status!=="UPLOAD") return false;
    const {token,driveId,folder}=await documentDrive(scope);
    const parent=await ensureDriveFolder(token,driveId,folder.folder_id,[String(year.godina),"primljeno"]);
    if (driveId!==current.drive_id || parent!==current.parent_id || !current.naziv_u_oblaku) throw new Error("Odredište dokumenta je promijenjeno.");
    await requireAutomation(prisma, actor.agencyId, actor.companyId, "AUTO_DOKUMENTACIJA");
    const itemId=await archiveStatementAttachment(token,driveId,parent,current.naziv_u_oblaku,attachment.content);
    await requireAutomation(prisma, actor.agencyId, actor.companyId, "AUTO_DOKUMENTACIJA");
    await tx.primljeniDokument.update({where:{id:current.id},data:{item_id:itemId,status:"PRIMLJENO",greska_arhive:null}});
    await auditLogInTransaction(tx,{korisnikId:actor.userId,agencijaId:actor.agencyId,firmaId:actor.companyId,modul:"dokumentacija",akcija:"mail_prijem",tipEntiteta:"PrimljeniDokument",entitetId:current.id,novaVrijednost:{source,attachmentIndex:attachment.index,itemId}});
    return true;
  },{timeout:90000});
}

export async function receiveCompanyMailDocuments(actor:Actor, automatic=false) {
  return withPartnerAgency(actor.agencyId, () => receiveForCompany(actor, automatic));
}

async function receiveForCompany(actor: Actor, automatic: boolean) {
  await requireAutomation(prisma, actor.agencyId, actor.companyId, "AUTO_DOKUMENTACIJA");
  const [config] = await getCompanyMailConfigs(actor.agencyId, false, actor.companyId);
  if (!config?.receiveDocuments || !config.documentsFrom) throw new Error("Prijem ostalih mail priloga nije uključen za ovu firmu.");
  const documentConfig=documentMailConfig(config);
  // Check folder boundaries even when another company's message rules cannot be parsed.
  const others = await prisma.firmaMailPodesavanje.findMany({
    where: { agencija_id: actor.agencyId, mail_nalog_id: config.mailAccountId, firma_id: { not: actor.companyId },
      aktivno: true, is_deleted: false, firma: { agencija_id: actor.agencyId, aktivan: true, is_deleted: false } },
    select: { folder: true, ukljuci_podfoldere: true }
  });
  if (others.some(other => mailFoldersOverlap(config, { folder: other.folder, includeSubfolders: other.ukljuci_podfoldere })))
    throw new Error("Mail folder se preklapa sa folderom druge firme. Prvo ispravite mapiranje.");
  await prisma.$transaction(tx=>checkScope(tx,config,actor));
  const now=new Date();
  const receipts=await prisma.mailDokumentPrijem.findMany({where:{firma_id:actor.companyId,agencija_id:actor.agencyId,mail_nalog_id:config.mailAccountId,
    OR:[{status:"DONE"},...(automatic ? [{status:"RETRY",updated_at:{gte:new Date(now.getTime()-10*60_000)}}] : [])]},select:{poruka_kljuc:true}});
  const since=new Date(`${config.documentsFrom}T00:00:00Z`);since.setUTCDate(since.getUTCDate()-1);
  const inbox=await listCompanyInbox(documentConfig,1,new Set(receipts.map(row=>row.poruka_kljuc)),since);
  const banks=await prisma.firmaBankovniRacun.findMany({where:{firma_id:actor.companyId,agencija_id:actor.agencyId,aktivan:true,is_deleted:false},select:{naziv_banke:true}});
  const result={received:0,bank:0,ignored:0,errors:0};
  const deadline=Date.now()+120_000;
  for (const reference of inbox.references.slice().reverse().slice(0,25)) {
    if(Date.now()>deadline)break;
    const source=mailSourceKey(reference.folder,reference.validity,reference.uid,config.mailAccountId);
    await prisma.$transaction(async lease=>{
      const [lock]=await lease.$queryRaw<Array<{locked:boolean}>>`SELECT pg_try_advisory_xact_lock(hashtextextended(${`mail-doc:${actor.agencyId}:${actor.companyId}:${source}`},0)) AS locked`;
      if (!lock?.locked) return;
      const key={firma_id_poruka_kljuc:{firma_id:actor.companyId,poruka_kljuc:source}};
      const prior=await prisma.mailDokumentPrijem.findUnique({where:key});
      if (prior?.status==="DONE") return;
      const base={agencija_id:actor.agencyId,firma_id:actor.companyId,mail_nalog_id:config.mailAccountId,poruka_kljuc:source,updated_by:actor.userId};
      const metadata={accountId:config.mailAccountId,folder:reference.folder,uid:reference.uid,validity:reference.validity,
        received:reference.received,sentDate:reference.date,from:reference.from,subject:reference.subject};
      let received=0,bank=0,ignored=0;
      try {
        const day=mailReceivedDay(reference.received || "");
        if (day<config.documentsFrom!) {
          await requireAutomation(prisma, actor.agencyId, actor.companyId, "AUTO_DOKUMENTACIJA");
          await prisma.mailDokumentPrijem.upsert({where:key,create:{...base,status:"DONE",preskoceno:1,podaci:json(metadata)},update:{status:"DONE",greska:null,preskoceno:1}});
          return;
        }
        const year=await prisma.poslovnaGodina.findFirst({where:{firma_id:actor.companyId,godina:Number(day.slice(0,4)),zakljucena:false}});
        if (!year) throw new Error("Godina prijema ne postoji ili je zaključena.");
        const message=await getMailDocumentMessage(reference.uid,reference.validity,reference.folder,documentConfig);
        if(message.attachments.length>100)throw new Error("Poruka ima više od 100 priloga. Obradite je ručno.");
        for (const attachment of message.attachments) {
          if(Date.now()>deadline)throw new Error("Dostignuto je ograničenje trajanja prijema. Pokrenite ponovni pokušaj.");
          const flags=attachmentRuleFlags(config.rules,{senders:message.senders,subject:message.subject},attachment.filename);
          const kind=await classifyMailAttachment({...attachment,...flags},async()=>{
            for (const name of new Set(["",...banks.map(row=>row.naziv_banke)])) {
              try { const info=await inspectBankStatementFile(new File([new Uint8Array(attachment.content)],attachment.filename,{type:attachment.contentType}),name);if(info?.account)return true; } catch { /* Not a recognized bank format. */ }
            }
            return false;
          });
          if (kind==="BANK") {bank++;continue;}
          if (kind==="IGNORE") {ignored++;continue;}
          if (await receiveAttachment(config,actor,year,source,message.messageId,attachment,{...metadata,messageId:message.messageId,index:attachment.index,sha256:attachmentHash(attachment.content)})) received++;
        }
        await prisma.$transaction(async tx=>{
          await checkScope(tx,config,actor,year.id);
          await tx.mailDokumentPrijem.upsert({where:key,create:{...base,poslovna_godina_id:year.id,status:"DONE",primljeno:received,izvodi:bank,preskoceno:ignored,podaci:json(metadata)},update:{status:"DONE",greska:null,primljeno:{increment:received},izvodi:bank,preskoceno:ignored,poslovna_godina_id:year.id}});
        });
      } catch(error) {
        if (error instanceof AutomationDenied) throw error;
        await requireAutomation(prisma, actor.agencyId, actor.companyId, "AUTO_DOKUMENTACIJA");
        result.errors++;
        // Persist a safe, actionable state; original IMAP data remains untouched for retry.
        const reason=error instanceof Error && ["Datum prijema poruke nije dostupan.","Godina prijema ne postoji ili je zaključena.","Osnovni OneDrive folder firme je folder godine. Ispravite mapiranje prije prijema.","Poruka ima više od 100 priloga. Obradite je ručno.","Dostignuto je ograničenje trajanja prijema. Pokrenite ponovni pokušaj."].includes(error.message) ? error.message : "Prijem nije završen. Provjerite mail/OneDrive vezu, mapiranje i prava; moguć je ponovni pokušaj.";
        await prisma.mailDokumentPrijem.upsert({where:key,create:{...base,status:"RETRY",greska:reason,primljeno:received,izvodi:bank,preskoceno:ignored,podaci:json(metadata)},update:{status:"RETRY",greska:reason,primljeno:{increment:received},izvodi:bank,preskoceno:ignored}});
      }
      result.received+=received;result.bank+=bank;result.ignored+=ignored;
    },{timeout:600000,maxWait:1000});
  }
  return result;
}

export async function runMailDocumentReception() {
  const settings=await prisma.firmaMailPodesavanje.findMany({where:{prijem_dokumenata:true,aktivno:true,is_deleted:false,
    firma:{aktivan:true,is_deleted:false},mail_nalog:{aktivan:true,is_deleted:false}},select:{firma_id:true,agencija_id:true}});
  for (const setting of settings) {
    if (!await automationAllowed(prisma, setting.agencija_id, setting.firma_id, "AUTO_DOKUMENTACIJA")) continue;
    const user=await prisma.korisnik.findFirst({where:{agencija_id:setting.agencija_id,rola:"admin_agencije",aktivan:true,is_deleted:false,agencija:{aktivan:true,is_deleted:false}},orderBy:{id:"asc"},select:{id:true}});
    if (!user) continue;
    try {await receiveCompanyMailDocuments({userId:user.id,agencyId:setting.agencija_id,companyId:setting.firma_id},true);}
    catch {console.warn("Mail dokumentacija: prijem firme nije završen.");}
  }
}
export function startMailDocumentReception() {
  if (process.env.MAIL_DOCUMENTS_ENABLED==="false" || (process.env.NODE_ENV!=="production" && process.env.MAIL_DOCUMENTS_ENABLED!=="true")) return;
  const state=globalThis as typeof globalThis & {mailDocumentTimer?:ReturnType<typeof setInterval>;mailDocumentBusy?:boolean};
  if (state.mailDocumentTimer) return;
  state.mailDocumentTimer=setInterval(async()=>{if(state.mailDocumentBusy)return;state.mailDocumentBusy=true;try{await runMailDocumentReception();}catch{console.warn("Mail dokumentacija: provjera nije završena.");}finally{state.mailDocumentBusy=false;}},60000);
  state.mailDocumentTimer.unref();
}
