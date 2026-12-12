/* eslint-disable @typescript-eslint/no-require-imports -- Isolated PostgreSQL + synthetic IMAP/Graph regression. */
require('@next/env').loadEnvConfig(process.cwd(),false,{info(){},error(){}});
if(!process.env.TEST_DATABASE_URL || !/_test(?:_|$)/.test(new URL(process.env.TEST_DATABASE_URL).pathname))throw Error('Isolated TEST_DATABASE_URL required');
process.env.DATABASE_URL=process.env.TEST_DATABASE_URL;
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto'),{PrismaClient}=require('@prisma/client');
const {sourceLoader,transactionProxy}=require('../tests/helpers/source-loader.cjs');
const db=new PrismaClient(),rollback=Error('ROLLBACK_MAIL_DOCUMENTS'),date=s=>new Date(s+'T00:00:00Z');
(async()=>{try{await db.$transaction(async tx=>{
 const agency=await tx.agencija.create({data:{naziv:'Mail documents QA'}}),foreign=await tx.agencija.create({data:{naziv:'Other mail QA'}});
 const user=await tx.korisnik.create({data:{agencija_id:agency.id,rola:'admin_agencije',korisnicko_ime:randomUUID(),lozinka_hash:'disabled'}});
 const firm=await tx.firma.create({data:{agencija_id:agency.id,naziv:'Company mail QA'}}),other=await tx.firma.create({data:{agencija_id:agency.id,naziv:'Other company'}});
 const year=await tx.poslovnaGodina.create({data:{firma_id:firm.id,godina:2026,datum_od:date('2026-01-01'),datum_do:date('2026-12-31')}});
 const next=await tx.poslovnaGodina.create({data:{firma_id:firm.id,godina:2027,datum_od:date('2027-01-01'),datum_do:date('2027-12-31'),zakljucena:true}});
 const account=await tx.agencijaMailNalog.create({data:{agencija_id:agency.id,naziv:'Synthetic IMAP',host:'example.invalid',korisnicko_ime:'qa@example.invalid',lozinka_sifrovana:'not-real',automatska_obrada:true}});
 const setting=await tx.firmaMailPodesavanje.create({data:{agencija_id:agency.id,firma_id:firm.id,mail_nalog_id:account.id,folder:'Company',ukljuci_podfoldere:true,ukljuci_inbox:true,pravila:[{sender:'bank@example.com',subject:'',attachment:'izvod'}]}});
 await tx.dokumentaFolder.create({data:{firma_id:firm.id,agencija_id:agency.id,drive_id:'drive',folder_id:'root'}});
 let allowed=true,reads=0,uploads=0,failUpload=false,failAudit=false,rootName='Company';
 const cloud=new Map(),messages=[];
 const file=(filename,content,extra={})=>({filename,content:Buffer.from(content),contentType:filename.endsWith('.png')?'image/png':'application/pdf',...extra});
 function message(uid,attachments,{folder='Company',received='2026-12-12T09:00:00Z',messageId=`<qa-${uid}>`}={}){
  const row={uid,validity:'42',folder,received,date:received,subject:'Synthetic mixed message',from:'QA <qa@example.com>',messageId,
   attachments:attachments.map((a,index)=>({...a,index}))};messages.push(row);return row;
 }
 const first=message(1,[file('racun.pdf','INVOICE'),file('izvod-12.pdf','BANK'),file('logo.png','LOGO',{inline:true}),file('kartica.xlsx','CARD')]);
 let lastError;const baseProxy=transactionProxy(tx);const proxy=new Proxy(baseProxy,{get(target,key){if(key!=="$transaction")return target[key];return async fn=>{try{return await target.$transaction(fn);}catch(error){lastError=error;throw error;}};}});
 const mocks={'@/lib/prisma':{prisma:proxy},'@/lib/permissions':{hasPermission:async()=>allowed,requirePermissionForUser:async()=>{if(!allowed)throw Error('DENIED');}},
  '@/lib/imap-mail':{
   listCompanyInbox:async(config,page,completed,since)=>{assert.equal(config.folder,'Company');assert.equal(config.includeInbox,false);assert.deepEqual(config.rules,[]);assert.equal(since.toISOString().slice(0,10),'2026-12-10');return{references:messages.filter(m=>!completed.has(load('src/lib/mail-import-policy.ts').mailSourceKey(m.folder,m.validity,m.uid,account.id))).map(m=>({...m,mailAccountId:account.id}))};},
   getMailDocumentMessage:async(uid,validity,folder)=>{reads++;const m=messages.find(m=>m.uid===uid&&m.folder===folder);assert.ok(m);assert.equal(validity,'42');return{...m,senders:['bank@example.com']};}},
  '@/lib/dokumentacija':{documentDrive:async scope=>{assert.equal(scope.firma_id,firm.id);assert.equal(scope.agencija_id,agency.id);return{token:'synthetic',driveId:'drive',folder:{folder_id:'root'}};}},
  '@/lib/dokumentacija-onedrive':{graph:async()=>({id:'root',name:rootName,folder:{}}),driveItemPath:(d,i)=>`${d}/${i}`,ensureDriveFolder:async(t,d,root,segments)=>{assert.equal(root,'root');assert.equal(segments[1],'primljeno');return segments.join('/');}},
  '@/lib/bank-statement-archive':{archiveStatementAttachment:async(t,d,parent,name,content)=>{const key=parent+'/'+name,old=cloud.get(key);if(old){assert.equal(old.content.toString(),content.toString(),'collision must never overwrite');return old.id;}uploads++;const item={id:'item-'+uploads,content:Buffer.from(content)};cloud.set(key,item);if(failUpload){failUpload=false;throw Error('SIMULATED_TIMEOUT_AFTER_UPLOAD');}return item.id;}},
  '@/lib/bank-statement-service':{inspectBankStatementFile:async file=>Buffer.from(await file.arrayBuffer()).toString().startsWith('BANK')?{number:'1',account:'530000000012345678'}:null,postSelectedBankStatements:()=>{throw Error('MUST_NOT_POST');},importBankStatementMailMessage:()=>{throw Error('MUST_NOT_IMPORT');}}
 };
 const load=sourceLoader(mocks),audit=load('src/lib/audit.ts');
 const loader=sourceLoader({...mocks,'@/lib/audit':{...audit,auditLogInTransaction:async(...args)=>{if(failAudit&&args[1].akcija==='mail_prijem'){failAudit=false;throw Error('AUDIT_FAILURE');}return audit.auditLogInTransaction(...args);}}});
 const service=loader('src/lib/mail-document-reception.ts'),actor={userId:user.id,agencyId:agency.id,companyId:firm.id};
 await assert.rejects(()=>service.receiveCompanyMailDocuments(actor),/nije uključen/);assert.equal(reads,0);
 const form=data=>{const f=new FormData();for(const[k,v]of Object.entries(data))f.set(k,String(v));return f;};
 const settingsActions=sourceLoader({...mocks,
  '@/app/agencija/izvodi/imap/access':{requireImapCompany:async id=>{assert.equal(id,firm.id);return{user,firma:firm};}},
  '@/app/agencija/izvodi/_shared':{getIzvodiContext:async()=>({user,firma:firm,godina:year})},
  '@/lib/mail-accounts':{mailAccountOptions:async(a,id)=>{assert.equal(a,agency.id);assert.equal(id,account.id);return{};}},
  '@/lib/imap-mail':{...mocks['@/lib/imap-mail'],listMailFolders:async()=>[{path:'Company'},{path:'INBOX'}],MailError:class extends Error{}},
  'next/navigation':{redirect:url=>{throw Error('REDIRECT:'+url);}},'next/cache':{revalidatePath(){}}
 })('src/app/agencija/izvodi/podesavanja/mail-actions.ts');
 const values={firma_id:firm.id,godina_id:year.id,mail_nalog_id:account.id,folder:'Company',ukljuci_podfoldere:'on',ukljuci_inbox:'on',aktivno:'on',pravila:JSON.stringify(setting.pravila),version:setting.updated_at.toISOString(),prijem_dokumenata:'on',dokumenti_od:'2026-12-11'};
 const save=(data)=>settingsActions.saveCompanyMailSettings({message:'',ok:false},form(data));
 assert.equal((await save({...values,folder:'INBOX'})).ok,false);
 assert.equal((await save({...values,dokumenti_od:'2026-02-30'})).ok,false);
 assert.equal((await save({...values,version:'stale'})).ok,false);
 await assert.rejects(()=>save(values),/REDIRECT:.*mail_sacuvana/);
 assert.deepEqual((await tx.firmaMailPodesavanje.findUniqueOrThrow({where:{id:setting.id}})).pravila,setting.pravila);

 let result=await service.receiveCompanyMailDocuments(actor);assert.deepEqual(result,{received:2,bank:1,ignored:1,errors:0},lastError?.stack);
 let docs=await tx.primljeniDokument.findMany({where:{firma_id:firm.id}});assert.equal(docs.length,2);assert.ok(docs.every(d=>d.status==='PRIMLJENO'&&d.izvor==='MAIL'&&d.kuf_entry_id===null&&d.poslao_id===null));assert.equal(docs[0].mail_podaci.subject,first.subject);
 assert.equal(await tx.kufEntry.count({where:{firma_id:firm.id}}),0);assert.equal(await tx.nalog.count({where:{firma_id:firm.id}}),0);
 result=await service.receiveCompanyMailDocuments(actor);assert.equal(result.received,0);assert.equal(reads,1);assert.equal(uploads,2);
 message(2,first.attachments,{folder:'Company/Sub',messageId:first.messageId});result=await service.receiveCompanyMailDocuments(actor);assert.equal(result.received,0);assert.equal(uploads,2);assert.equal(await tx.primljeniDokument.count({where:{firma_id:firm.id}}),2);
 await tx.primljeniDokument.update({where:{id:docs[0].id},data:{status:'UKLONJENO'}});message(3,first.attachments,{messageId:first.messageId});await service.receiveCompanyMailDocuments(actor);assert.equal((await tx.primljeniDokument.findUniqueOrThrow({where:{id:docs[0].id}})).status,'UKLONJENO');assert.equal(uploads,2);
 // Network interruption AFTER remote success retains a stable intent and retries the same file.
 message(4,[file('retry.pdf','RETRY')]);failUpload=true;result=await service.receiveCompanyMailDocuments(actor);assert.equal(result.errors,1);
 let pending=await tx.primljeniDokument.findFirstOrThrow({where:{firma_id:firm.id,naziv:'retry.pdf'}});assert.equal(pending.status,'UPLOAD');const pendingId=pending.id,before=uploads;
 result=await service.receiveCompanyMailDocuments(actor);assert.equal(result.errors,0);pending=await tx.primljeniDokument.findUniqueOrThrow({where:{id:pendingId}});assert.equal(pending.status,'PRIMLJENO');assert.equal(uploads,before);
 // Audit failure after upload rolls back completion, not the previously committed intent.
 message(5,[file('audit.pdf','AUDIT')]);failAudit=true;result=await service.receiveCompanyMailDocuments(actor);assert.equal(result.errors,1);
 pending=await tx.primljeniDokument.findFirstOrThrow({where:{firma_id:firm.id,naziv:'audit.pdf'}});assert.equal(pending.status,'UPLOAD');const auditId=pending.id,auditUploads=uploads;
 await service.receiveCompanyMailDocuments(actor);assert.equal((await tx.primljeniDokument.findUniqueOrThrow({where:{id:auditId}})).status,'PRIMLJENO');assert.equal(uploads,auditUploads);
 // Midnight in Podgorica chooses the received year, even for a December-named invoice.
 message(6,[file('december-invoice.pdf','DECEMBER')],{received:'2026-12-31T23:30:00Z'});result=await service.receiveCompanyMailDocuments(actor);assert.equal(result.errors,1);assert.equal(await tx.primljeniDokument.count({where:{firma_id:firm.id,naziv:'december-invoice.pdf'}}),0);
 await tx.poslovnaGodina.update({where:{id:next.id},data:{zakljucena:false}});await service.receiveCompanyMailDocuments(actor);
 const january=await tx.primljeniDokument.findFirstOrThrow({where:{firma_id:firm.id,naziv:'december-invoice.pdf'}});assert.equal(january.poslovna_godina_id,next.id);assert.equal(january.parent_id,'2027/primljeno');
 // A year accidentally selected as the company root is rejected before creating an upload intent.
 message(7,[file('root.pdf','ROOT')]);rootName='2026';result=await service.receiveCompanyMailDocuments(actor);assert.equal(result.errors,1);assert.equal(await tx.primljeniDokument.count({where:{firma_id:firm.id,naziv:'root.pdf'}}),0);rootName='Company';await service.receiveCompanyMailDocuments(actor);
 const overlap=await tx.firmaMailPodesavanje.create({data:{firma_id:other.id,agencija_id:agency.id,mail_nalog_id:account.id,folder:'Company/Sub',aktivno:true}});
 const beforeScope=reads;await assert.rejects(()=>service.receiveCompanyMailDocuments(actor),/preklapa/);assert.equal(reads,beforeScope);await tx.firmaMailPodesavanje.update({where:{id:overlap.id},data:{aktivno:false}});
 allowed=false;await assert.rejects(()=>service.receiveCompanyMailDocuments(actor),/prava/);allowed=true;
 await assert.rejects(()=>service.receiveCompanyMailDocuments({...actor,agencyId:foreign.id}),/nije uključen/);
 await tx.agencijaMailNalog.update({where:{id:account.id},data:{automatska_obrada:false}});message(8,[file('independent.pdf','DOC_ONLY')]);result=await service.receiveCompanyMailDocuments(actor,true);assert.equal(result.received,1);assert.equal((await tx.agencijaMailNalog.findUniqueOrThrow({where:{id:account.id}})).automatska_obrada,false);await tx.agencijaMailNalog.update({where:{id:account.id},data:{aktivan:false}});await assert.rejects(()=>service.receiveCompanyMailDocuments(actor,true),/nije uključen/);await tx.agencijaMailNalog.update({where:{id:account.id},data:{aktivan:true}});
 assert.equal(await tx.kufEntry.count({where:{firma_id:firm.id}}),0);assert.equal(await tx.nalog.count({where:{firma_id:firm.id}}),0);
 message(9,Array.from({length:101},(_,index)=>file(`bulk-${index}.txt`,'A')));const capUploads=uploads;result=await service.receiveCompanyMailDocuments(actor);assert.equal(result.errors,1);assert.equal(uploads,capUploads);
 const cloudCount=cloud.size;await loader('src/lib/company-purge.ts').purgeCompanyData(tx,{agencijaId:agency.id,firmaId:firm.id,potvrdaNaziva:firm.naziv,korisnikId:user.id});
 assert.equal(await tx.mailDokumentPrijem.count({where:{firma_id:firm.id}}),0);assert.equal(await tx.primljeniDokument.count({where:{firma_id:firm.id}}),0);assert.equal(await tx.agencijaMailNalog.count({where:{id:account.id}}),1);assert.equal(cloud.size,cloudCount);
 console.log('PASS mail documents: opt-in, mixed attachments, exact company scope, bank priority, inline filtering, no financial writes, duplicate/move/tombstone, network/audit recovery, received year/locks, bad root, account activation, independent bank opt-in and purge.');
 throw rollback;
 },{timeout:90000});}catch(e){if(e!==rollback)throw e;}finally{await db.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1});
