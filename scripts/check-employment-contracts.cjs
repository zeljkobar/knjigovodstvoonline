/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS test runner. */
require('@next/env').loadEnvConfig(process.cwd(),false,{info(){},error(){}});
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {PrismaClient}=require('@prisma/client');
const {sourceLoader,transactionProxy}=require('../tests/helpers/source-loader.cjs');
const db=new PrismaClient(),rollback=Error('ROLLBACK');
const form=o=>{const f=new FormData();for(const[k,v]of Object.entries(o))if(v!==undefined)f.set(k,String(v));return f;};
async function call(fn,data){try{await fn(form(data));throw Error('NO_REDIRECT');}catch(e){if(!e.message.startsWith('REDIRECT:'))throw e;return e.message;}}
(async()=>{try{await db.$transaction(async tx=>{
 const a=await tx.agencija.create({data:{naziv:'Employment fixtures'}}),b=await tx.agencija.create({data:{naziv:'Foreign agency'}});
 const firm=await tx.firma.create({data:{agencija_id:a.id,naziv:'Test employer',pib:'12345678',adresa:'Test address'}}),foreign=await tx.firma.create({data:{agencija_id:b.id,naziv:'Foreign employer'}});
 const year=await tx.poslovnaGodina.create({data:{firma_id:firm.id,godina:2026,datum_od:new Date('2026-01-01'),datum_do:new Date('2026-12-31')}});
 await tx.firmaOdgovornoLice.create({data:{agencija_id:a.id,firma_id:firm.id,ime_prezime:'Test Director',uloga:'IZVRSNI_DIREKTOR',primarno:true}});
 const platform=await require("../tests/helpers/platform-owner.cjs")(tx);
 const admin=await tx.korisnik.create({data:{agencija_id:a.id,korisnicko_ime:randomUUID(),lozinka_hash:'disabled',rola:'admin_agencije'}});
 const worker=await tx.korisnik.create({data:{agencija_id:a.id,korisnicko_ime:randomUUID(),lozinka_hash:'disabled',rola:'korisnik_agencije'}});
 let user=platform;
 const load=sourceLoader({'./employees.module.css':{__esModule:true,default:{page:'page'}},'../employees.module.css':{__esModule:true,default:{page:'page'}},'server-only':{},'@/lib/prisma':{prisma:transactionProxy(tx)},'@/lib/auth':{requireAnyRole:async roles=>{if(!roles.includes(user.rola))throw Error('DENIED');return user;},requireRole:async role=>{if(user.rola!==role)throw Error('DENIED');return user;}},'@/lib/work-context':{readWorkContext:async()=>({firmaId:firm.id,poslovnaGodinaId:year.id})},'next/navigation':{redirect(url){throw Error('REDIRECT:'+url);},notFound(){throw Error('NOT_FOUND');}},'next/cache':{revalidatePath(){}},'next/headers':{headers:async()=>new Map()}});
 const jobs=load('src/lib/job-positions.ts').jobPositions,saveJob=load('src/app/admin/radna-mjesta/actions.ts').saveJobPosition;
 const name='Job '+randomUUID();assert.match(await call(saveJob,{naziv:name,opis_poslova:'Global description',aktivno:'on'}),/sacuvano/);
 const global=await tx.radnoMjesto.findFirstOrThrow({where:{naziv:name,agencija_id:null}});
 user=admin;assert.match(await call(saveJob,{id:global.id,naziv:'Agency version',opis_poslova:'Agency duties',aktivno:'on',verzija:''}),/sacuvano/);
 assert.equal((await jobs(a.id)).find(j=>j.id===global.id).opis_poslova,'Agency duties');
 assert.equal((await jobs(b.id)).find(j=>j.id===global.id).opis_poslova,'Global description');
 assert.equal((await tx.radnoMjesto.findUnique({where:{id:global.id}})).opis_poslova,'Global description');
 assert.match(await call(saveJob,{id:global.id,naziv:'Stale',opis_poslova:'Stale',verzija:''}),/zastarjelo/);
 const foreignJob=await tx.radnoMjesto.create({data:{agencija_id:b.id,naziv:'Foreign job',opis_poslova:'Private'}});
 assert.match(await call(saveJob,{id:foreignJob.id,naziv:'Bad',opis_poslova:'Bad'}),/prava/);
 const payroll=load('src/app/agencija/plate/actions.ts');
 const data={firma_id:firm.id,godina_id:year.id,ime:'Test',prezime:'Employee',jmbg:'0000000000000',adresa:'Address',opstina:'Bar',mjesto_rada:'Bar office',radno_mjesto_id:global.id,tip_ugovora:'ODREDJENO',datum_pocetka:'2026-10-01',ugovoreni_istek:'2026-12-31',vrsta_radnog_vremena:'SKRACENO_1',neto_iznos:'100,00',bruto_iznos:'120,00',fiksni_dio:'0',aktivan:'on',zaposlen:'on'};
 const reject=async (values,field)=>assert.ok((await payroll.createPayrollEmployee(form({...data,...values}))).errors[field],field);
 const empty=await payroll.createPayrollEmployee(form({firma_id:firm.id,godina_id:year.id,ime:'  '}));
 for(const field of ['ime','prezime','jmbg','adresa','opstina','datum_pocetka','tip_ugovora','vrsta_radnog_vremena','radno_mjesto_id','mjesto_rada']) assert.ok(empty.errors[field],field);
 await reject({radno_mjesto_id:foreignJob.id},'radno_mjesto_id');
 const missingLevel=await payroll.createPayrollEmployee(form(data));
 assert.match(missingLevel.errors.radno_mjesto_id,/nivo kvalifikacije/);
 assert.equal(missingLevel.jobId,global.id);
 const job=(await jobs(a.id)).find(j=>j.id===global.id);
 assert.match(await call(saveJob,{id:job.id,naziv:job.naziv,opis_poslova:job.opis_poslova,aktivno:'on',verzija:job.version,nivo_kvalifikacije:'3',kvalifikacija_od:'2026-01-01'}),/sacuvano/);
 await reject({jmbg:'1234'},'jmbg');
 await reject({ugovoreni_istek:''},'ugovoreni_istek');
 await reject({podrazumijevana_sifra_id:randomUUID()},'podrazumijevana_sifra_id');
 await reject({mjesecni_sati:'-1'},'mjesecni_sati');
 const types=await tx.plateVrstaObracuna.findMany({where:{aktivan:true}});
 assert.ok(types.length);
 for(const type of types) {
   const field=type.koristi_koeficijent?'koeficijent_slozenosti':type.input_type==='GROSS'?'bruto_iznos':'neto_iznos';
   await reject({podrazumijevana_vrsta_id:type.id,[field]:''},field);
 }
 assert.equal(await tx.plateRadnik.count({where:{firma_id:firm.id}}),0);
 assert.match(await call(payroll.createPayrollEmployee,data),/radnik_dodat/);
 let employee=await tx.plateRadnik.findFirstOrThrow({where:{firma_id:firm.id}});
 assert.equal(Number(employee.procenat_radnog_vremena),12.5);assert.equal(employee.mjesecni_sati,null);assert.equal(employee.radno_mjesto,'Agency version');
 assert.ok((await payroll.updatePayrollEmployee(form({...data,radnik_id:employee.id,verzija:employee.updated_at.toISOString(),vrsta_radnog_vremena:'HACK',procenat_radnog_vremena:'100'}))).errors.vrsta_radnog_vremena);
 assert.ok((await payroll.updatePayrollEmployee(form({...data,radnik_id:employee.id,verzija:employee.updated_at.toISOString(),ugovoreni_istek:'2026-01-01'}))).errors.ugovoreni_istek);
 const save=load('src/app/agencija/plate/ugovori/actions.ts').saveEmploymentContract;
 const create={firma_id:firm.id,godina_id:year.id,radnik_id:employee.id,broj:'UR-1',datum:'2026-09-25',akcija:'novi'};
 assert.match(await call(save,create),/sacuvano/);
 let contract=await tx.ugovorORadu.findFirstOrThrow({where:{firma_id:firm.id}});
 assert.equal(contract.snapshot.dnevno,'1');assert.equal(contract.snapshot.nedjeljno,'5');assert.equal(contract.snapshot.datum,'25. 9. 2026.');assert.match(contract.snapshot.html,/Agency duties/);
 assert.match(await call(save,create),/poruka=broj/);
 // Submit the rendered confirmation form without relying on a clicked button's value.
 const contractPage=load('src/app/agencija/plate/ugovori/page.tsx').default;
 const tree=await contractPage({});
 // Render child components too. NewContractForm contains its own hidden action.
 const html=require('react-dom/server').renderToStaticMarkup(tree);
 const payloads=Array.from(html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/g), ([,body])=>{
  const fields={};
  for(const [input] of body.matchAll(/<input\b[^>]*>/g)){
   const attr=name=>input.match(new RegExp(' '+name+'="([^"]*)"'))?.[1];
   if(attr('type')==='hidden' && attr('name'))fields[attr('name')]=attr('value');
  }
  return fields;
 });
 const existing=payloads.find(p=>p.akcija==='potvrdi');
 assert.ok(existing,'Confirmation must send its action even when submitter is absent');
 assert.equal(existing.id,contract.id);assert.equal(existing.firma_id,firm.id);assert.equal(existing.godina_id,year.id);
 assert.deepEqual(payloads.map(p=>p.akcija).sort(),['novi','osvjezi','ponisti','potvrdi']);
 assert.match(await call(save,existing),/sacuvano/);contract=await tx.ugovorORadu.findUniqueOrThrow({where:{id:contract.id}});assert.equal(contract.status,'CONCLUDED');
 await tx.plateRadnik.update({where:{id:employee.id},data:{neto_iznos_cent:90000,adresa:'Changed'}});
 assert.equal((await tx.ugovorORadu.findUnique({where:{id:contract.id}})).snapshot.neto,contract.snapshot.neto);
 assert.match(await call(save,{...existing,verzija:contract.updated_at.toISOString(),akcija:'osvjezi'}),/status/);
 const print=load('src/app/stampa/plate/ugovori/[id]/page.tsx').default;
 assert.ok(await print({params:Promise.resolve({id:contract.id})}));
 const ReactDOM=require('react-dom/server');
 const employeePage=load('src/app/agencija/plate/page.tsx').default;
 const employeeHtml=ReactDOM.renderToStaticMarkup(await employeePage({searchParams:Promise.resolve({edit:employee.id})}));
 assert.match(employeeHtml,/1 sat dnevno/);assert.match(employeeHtml,/Ugovoreni datum isteka/);
 const jobsPage=load('src/app/admin/radna-mjesta/page.tsx').default;
 user=platform;assert.match(ReactDOM.renderToStaticMarkup(await jobsPage({})),/Globalna radna mjesta/);user=admin;
 if(process.env.EMPLOYMENT_QA==='1') {
  const fs=require('node:fs');
  const css=fs.readFileSync('src/app/globals.css','utf8')+fs.readFileSync('src/app/agencija/plate/employees.module.css','utf8').replace(/:global\(([^)]+)\)/g,'$1');
  fs.writeFileSync('/private/tmp/employment-form.html','<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+css+'body{background:#eff6ff;padding:24px}main{max-width:1200px;margin:auto}</style><main>'+employeeHtml+'</main>');
  fs.writeFileSync('/private/tmp/employment-print.html','<!doctype html><style>'+fs.readFileSync('src/app/stampa/plate/ugovori/[id]/print.css','utf8')+'</style><main class="employment-print">'+contract.snapshot.html+'</main>');
 }

 user=worker;await assert.rejects(()=>call(saveJob,{naziv:'Bad',opis_poslova:'Bad'}),/DENIED/);
 await assert.rejects(()=>print({params:Promise.resolve({id:contract.id})}),/NOT_FOUND/);
 assert.match(await call(save,{...create,broj:'UR-2'}),/prava/);
 user=admin;await tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:true}});
 assert.match(await call(save,{...existing,verzija:contract.updated_at.toISOString(),akcija:'ponisti'}),/zakljucano/);
 assert.match(await call(payroll.createPayrollEmployee,data),/godina_zakljucena/);
 await tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:false}});
 // Audit failure must roll back the entire write.
 const failLoad=sourceLoader({'server-only':{},'@/lib/prisma':{prisma:transactionProxy(tx)},'@/lib/auth':{requireAnyRole:async()=>admin},'@/lib/audit':{auditLogInTransaction:async()=>{throw Error('AUDIT_FAILED');}},'next/navigation':{redirect(url){throw Error('REDIRECT:'+url);}},'next/cache':{revalidatePath(){}}});
 await assert.rejects(()=>call(failLoad('src/app/admin/radna-mjesta/actions.ts').saveJobPosition,{naziv:'Rollback job',opis_poslova:'No persist',aktivno:'on'}),/AUDIT_FAILED/);
 assert.equal(await tx.radnoMjesto.count({where:{naziv:'Rollback job'}}),0);
 // Terminations: real transactional writes, three templates, date/type validation and immutable history.
 await tx.firma.update({where:{id:firm.id},data:{grad:'Bar'}});
 const terminate=load('src/lib/create-employment-termination.ts').createEmploymentTermination;
 const fresh=()=>tx.plateRadnik.findUniqueOrThrow({where:{id:employee.id}});
 const terminationForm=async(extra={})=>form({firma_id:firm.id,godina_id:year.id,radnik_id:employee.id,verzija:(await fresh()).updated_at.toISOString(),vrsta_prestanka:'SPORAZUMNI',datum_dokumenta:'2026-11-01',datum_prestanka:'2026-12-31',...extra});
 await assert.rejects(()=>terminationForm({vrsta_prestanka:'BAD'}).then(terminate),/odjava_nevalidna/);
 await assert.rejects(()=>terminationForm({datum_prestanka:'2026-02-30'}).then(terminate),/odjava_nevalidna/);
 await assert.rejects(()=>terminationForm({datum_dokumenta:'2026-12-31',datum_prestanka:'2026-11-30'}).then(terminate),/odjava_nevalidna/);
 await assert.rejects(()=>terminationForm({vrsta_prestanka:'ISTEK',datum_prestanka:'2026-11-30'}).then(terminate),/otkaz_istek/);
 await assert.rejects(()=>terminationForm({vrsta_prestanka:'RADNIK',datum_prestanka:'2026-11-10'}).then(terminate),/otkaz_rok/);
 await assert.rejects(()=>terminationForm({firma_id:foreign.id}).then(terminate),/odjava_nevalidna/);
 await tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:true}});
 await assert.rejects(()=>terminationForm().then(terminate),/godina_zakljucena/);
 await tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:false}});
 user=worker;await assert.rejects(()=>terminationForm().then(terminate),/prava/);user=admin;
 const terminationPrint=load('src/app/stampa/plate/otkazi/[id]/page.tsx').default;
 const fs=require('node:fs');
 for(const type of ['SPORAZUMNI','ISTEK','RADNIK']) {
   await tx.plateRadnik.update({where:{id:employee.id},data:{zaposlen:true,datum_prestanka:null}});
   const request=await terminationForm({vrsta_prestanka:type});
   const docId=await terminate(request);
   const doc=await tx.otkazORadu.findUniqueOrThrow({where:{id:docId}});
   assert.equal(doc.vrsta,type);assert.equal((await fresh()).zaposlen,false);
   assert.ok(doc.snapshot.html.includes('Employee Test'));
   await assert.rejects(()=>terminate(request),/otkaz_zastarjelo/);
   assert.ok(await terminationPrint({params:Promise.resolve({id:docId})}));
   user=worker;await assert.rejects(()=>terminationPrint({params:Promise.resolve({id:docId})}),/NOT_FOUND/);user=admin;
   if(process.env.EMPLOYMENT_QA==='1')fs.writeFileSync('/private/tmp/termination-'+type+'.html','<!doctype html><meta charset="utf-8"><style>'+fs.readFileSync('src/app/stampa/plate/ugovori/[id]/print.css','utf8')+'</style><main class="employment-print">'+doc.snapshot.html+'</main>');
 }
 assert.equal(await tx.otkazORadu.count({where:{firma_id:firm.id}}),3);
 await tx.plateRadnik.update({where:{id:employee.id},data:{zaposlen:true,adresa:'New address'}});
 assert.ok((await tx.otkazORadu.findFirstOrThrow({where:{firma_id:firm.id}})).snapshot.adresa!=='New address');
 const shorterDoc=await terminate(await terminationForm({vrsta_prestanka:'RADNIK',datum_prestanka:'2026-11-10',kraci_rok:'on'}));
 assert.equal((await tx.otkazORadu.findUniqueOrThrow({where:{id:shorterDoc}})).snapshot.kraciRok,true);
 await tx.plateRadnik.update({where:{id:employee.id},data:{zaposlen:true}});
 const safeTemplate=load('src/lib/employment-termination.ts').renderTermination;
 const savedSnapshot=(await tx.otkazORadu.findUniqueOrThrow({where:{id:shorterDoc}})).snapshot;
 assert.ok(safeTemplate({...savedSnapshot,radnik:'<script>alert(1)</script>'}).includes('&lt;script&gt;'));
 assert.ok(!safeTemplate({...savedSnapshot,radnik:'<script>alert(1)</script>'}).includes('<script>'));
 const failTerminateLoad=sourceLoader({'server-only':{},'@/lib/prisma':{prisma:transactionProxy(tx)},'@/app/agencija/plate/_shared':{getPlateContext:async()=>({user:admin,firma:firm,godina:year,allowed:true})},'@/lib/audit':{auditLogInTransaction:async()=>{throw Error('AUDIT_FAILED');}}});
 await assert.rejects(()=>terminationForm().then(failTerminateLoad('src/lib/create-employment-termination.ts').createEmploymentTermination),/AUDIT_FAILED/);
 assert.equal((await fresh()).zaposlen,true);assert.equal(await tx.otkazORadu.count({where:{firma_id:firm.id}}),4);
 await load('src/lib/company-purge.ts').purgeCompanyData(tx,{agencijaId:a.id,firmaId:firm.id,potvrdaNaziva:firm.naziv,korisnikId:admin.id});
 assert.equal(await tx.otkazORadu.count({where:{firma_id:firm.id}}),0);assert.equal(await tx.ugovorORadu.count({where:{firma_id:firm.id}}),0);assert.equal(await tx.plateRadnik.count({where:{firma_id:firm.id}}),0);assert.ok(await tx.radnoMjesto.findUnique({where:{id:global.id}}));assert.ok(await tx.firma.findUnique({where:{id:foreign.id}}));
 console.log('PASS employment: global and agency override isolation, single employee, 1h payroll, validation, immutable contract, three termination types, notice periods, print scope, roles, locked year, audit rollback and purge');throw rollback;
},{timeout:90000});}catch(e){if(e!==rollback)throw e;}finally{await db.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1;});
