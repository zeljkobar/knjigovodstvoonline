/* eslint-disable @typescript-eslint/no-require-imports -- Isolated PostgreSQL action regression. */
require('@next/env').loadEnvConfig(process.cwd(),false,{info(){},error(){}});
if(!process.env.TEST_DATABASE_URL || !/_test(?:_|$)/.test(new URL(process.env.TEST_DATABASE_URL).pathname)) throw Error('Isolated TEST_DATABASE_URL required');
process.env.DATABASE_URL=process.env.TEST_DATABASE_URL;
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto'),{PrismaClient}=require('@prisma/client');
const {sourceLoader,transactionProxy}=require('../tests/helpers/source-loader.cjs');
const db=new PrismaClient(),rollback=Error('ROLLBACK_MINIMUM'),date=s=>new Date(s+'T00:00:00Z');
const form=o=>{const f=new FormData();for(const[k,v]of Object.entries(o))f.set(k,String(v));return f;};
const call=async(fn,o)=>{try{await fn(form(o));throw Error('Missing redirect');}catch(e){if(e.message.startsWith('REDIRECT:'))return e.message;throw e;}};
(async()=>{try{await db.$transaction(async tx=>{
 const agency=await tx.agencija.create({data:{naziv:'Minimum isolated QA'}});
 const firm=await tx.firma.create({data:{agencija_id:agency.id,naziv:'Minimum QA',opstina:'BAR',pib:'12345678'}});
 const year=await tx.poslovnaGodina.create({data:{firma_id:firm.id,godina:2027,datum_od:date('2027-01-01'),datum_do:date('2027-12-31')}});
 const admin=await tx.korisnik.create({data:{agencija_id:agency.id,rola:'admin_agencije',korisnicko_ime:randomUUID(),lozinka_hash:'disabled'}});
 await require('../tests/helpers/accounting-subscription.cjs').accountingSubscription(tx,agency,admin);
 const foreign=await tx.firma.create({data:{agencija_id:agency.id,naziv:'Other firm'}});
 const foreignYear=await tx.poslovnaGodina.create({data:{firma_id:foreign.id,godina:2027,datum_od:date('2027-01-01'),datum_do:date('2027-12-31')}});
 const job=await tx.radnoMjesto.create({data:{agencija_id:agency.id,naziv:'QA job',opis_poslova:'Synthetic duties'}});
 const kind=await tx.plateVrstaObracuna.findFirstOrThrow({where:{sifra:'GROSS_WITHOUT_SENIORITY'}});
 const income=await tx.plateSifraPrimanja.findFirstOrThrow({where:{agencija_id:null,firma_id:null,sifra:'001'}});
 const employee=await tx.plateRadnik.create({data:{agencija_id:agency.id,firma_id:firm.id,ime:'Synthetic',prezime:'Worker',jmbg:'0000000000000',opstina:'BAR',datum_pocetka:date('2026-01-01'),radno_mjesto_id:job.id,bruto_iznos_cent:120000,podrazumijevana_sifra_id:income.id,podrazumijevana_vrsta_id:kind.id}});
 const jt=await tx.vrstaNaloga.create({data:{sifra:randomUUID(),naziv:'Minimum QA',prefiks:'PL',agencija_id:agency.id}});
 const debit=await tx.firmaKonto.create({data:{plan_id:2,firma_id:firm.id,sifra:'5200',naziv:'Expense',tip_konta:'analiticko'}}),credit=await tx.firmaKonto.create({data:{plan_id:2,firma_id:firm.id,sifra:'4500',naziv:'Liability',tip_konta:'analiticko'}});
 const proxy=transactionProxy(tx),mocks={'@/lib/prisma':{prisma:proxy},'@/lib/auth':{getCurrentUser:async()=>admin,requireAnyRole:async()=>admin},'@/lib/work-context':{readWorkContext:async()=>({firmaId:firm.id,poslovnaGodinaId:year.id})},'next/navigation':{redirect:u=>{throw Error('REDIRECT:'+u);}},'next/cache':{revalidatePath(){}},'next/headers':{headers:async()=>new Map()}};
 const load=sourceLoader(mocks),actions=load('src/app/agencija/plate/actions.ts');
 const components=load('src/lib/payroll-posting.ts').payrollPostingComponents.filter(c=>!c.aggregate);
 await tx.plateKontiranjePodesavanje.create({data:{agencija_id:agency.id,firma_id:firm.id,poslovna_godina_id:year.id,kategorija:'REDOVAN_RAD',vrsta_naloga_id:jt.id,pravila:{create:components.map(c=>({komponenta:c.code,naziv:c.label,grupa:c.group,izvorno_polje:c.sourceField,redosljed:c.order,duguje_konto_id:debit.id,potrazuje_konto_id:credit.id}))}}});
 assert.match(await call(actions.createPayrollCalculation,{godina:2027,mjesec:1,datum_od:'2027-01-01',datum_do:'2027-01-31',datum_obracuna:'2027-01-31',fond_sati:176}),/obracun_dodat/);
 const calculation=await tx.plateObracun.findFirstOrThrow({where:{firma_id:firm.id}}),args={obracun_id:calculation.id};
 assert.match(await call(actions.calculatePayrollCalculation,args),/minimalac_provjera/);
 let worker=await tx.plateObracunRadnik.findFirstOrThrow({where:{obracun_id:calculation.id}});
 assert.equal(worker.minimalac_kontrola.status,'MISSING');assert.equal((await tx.plateObracun.findUniqueOrThrow({where:{id:calculation.id}})).status,'DRAFT');
 const controlForm=()=>({...args,obracun_radnik_id:worker.id,minimalac_verzija:worker.updated_at.toISOString(),minimalac_vrsta:'STANDARD',minimalac_zastita:'NE',minimalac_osnov:'Synthetic contract: new duties, protection not applicable; base 001 net composition confirmed',minimalac_potvrda:'on'});
 const denied=sourceLoader({...mocks,'@/app/agencija/plate/_shared':{getPlateContext:async()=>({firma:firm,godina:year,user:admin,allowed:false})}})('src/app/agencija/plate/actions.ts');
 assert.match(await call(denied.savePayrollMinimumInput,controlForm()),/prava/);
 // Scope, version, locks and atomic audit guard the confirmation action.
 const wrong=await tx.plateObracun.create({data:{agencija_id:agency.id,firma_id:foreign.id,poslovna_godina_id:foreignYear.id,broj:1,godina:2027,mjesec:1,datum_od:date('2027-01-01'),datum_do:date('2027-01-31'),datum_obracuna:date('2027-01-31'),fond_sati:176}});
 assert.match(await call(actions.savePayrollMinimumInput,{...controlForm(),obracun_id:wrong.id}),/obracun_zakljucan/);
 assert.match(await call(actions.savePayrollMinimumInput,{...controlForm(),minimalac_verzija:'stale'}),/minimalac_zastarjelo/);
 await tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:true}});assert.match(await call(actions.savePayrollMinimumInput,controlForm()),/godina_zakljucena/);await tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:false}});
 const audit=load('src/lib/audit.ts');
 const failing=sourceLoader({...mocks,'@/lib/audit':{...audit,auditLogInTransaction:async()=>{throw Error('AUDIT_FAILURE');}}})('src/app/agencija/plate/actions.ts');
 await assert.rejects(()=>call(failing.savePayrollMinimumInput,controlForm()),/AUDIT_FAILURE/);
 assert.equal((await tx.plateObracunRadnik.findUniqueOrThrow({where:{id:worker.id}})).minimalac_podaci,null);
 assert.match(await call(actions.savePayrollMinimumInput,controlForm()),/minimalac_sacuvan/);
 const jobActions=load('src/app/admin/radna-mjesta/actions.ts');
 assert.match(await call(jobActions.saveJobPosition,{id:job.id,verzija:job.updated_at.toISOString(),naziv:job.naziv,opis_poslova:job.opis_poslova,aktivno:'on',nivo_kvalifikacije:5,kvalifikacija_od:'2027-01-01'}),/sacuvano/);
 assert.match(await call(actions.calculatePayrollCalculation,args),/minimalac_provjera/);
 worker=await tx.plateObracunRadnik.findUniqueOrThrow({where:{id:worker.id}});
 assert.equal(worker.minimalac_kontrola.status,'BELOW');assert.equal(worker.minimalac_kontrola.minimumCents,140000);assert.equal(worker.minimalac_kontrola.shortfallCents,24500);
 for (let i=0;i<2;i++){
   assert.match(await call(actions.calculatePayrollCalculation,{...args,doplata:"da"}),/obracun_obradjen/);
   const topped=await tx.plateObracunStavka.findFirstOrThrow({where:{obracun_id:calculation.id}});
   assert.equal(topped.neto_cent,140000);assert.equal(topped.input_bruto_cent,120000);
   assert.equal(topped.detalji.supplementCents,26923);
 }
 assert.match(await call(actions.calculatePayrollCalculation,args),/minimalac_provjera/);
 // Correct through the existing line-edit flow; contracted employee salary stays unchanged.
 const line=await tx.plateObracunStavka.findFirstOrThrow({where:{obracun_id:calculation.id}});
 assert.match(await call(actions.updatePayrollCalculationLine,{...args,stavka_id:line.id,sifra_primanja_id:income.id,vrsta_obracuna_id:kind.id,input_bruto:'1600.00',input_neto:'0',fiksni_dio:'0',datum_od:'2027-01-01',datum_do:'2027-01-31',ukupno_sati:176}),/stavka_sacuvana/);
 assert.match(await call(actions.calculatePayrollCalculation,args),/obracun_obradjen/);
 worker=await tx.plateObracunRadnik.findUniqueOrThrow({where:{id:worker.id}});assert.equal(worker.minimalac_kontrola.status,'OK');
 assert.equal((await tx.plateRadnik.findUniqueOrThrow({where:{id:employee.id}})).bruto_iznos_cent,120000);
 // A forged stale success cannot bypass the server recheck at posting.
 await tx.plateObracunRadnik.update({where:{id:worker.id},data:{minimalac_podaci:{}}});
 assert.match(await call(actions.postPayrollCalculation,args),/minimalac_provjera/);assert.equal(await tx.nalog.count({where:{firma_id:firm.id}}),0);
 await tx.plateObracunRadnik.update({where:{id:worker.id},data:{minimalac_podaci:worker.minimalac_podaci}});
 assert.match(await call(actions.postPayrollCalculation,args),/euro_nepotvrdjen/);
 assert.equal(await tx.nalog.count({where:{firma_id:firm.id}}),0);
 const approved=sourceLoader({...mocks,'@/lib/payroll-legislation':{provisionalPayroll:()=>false}})('src/app/agencija/plate/actions.ts');
 assert.match(await call(approved.postPayrollCalculation,args),/obracun_proknjizen/);
 const posted=await tx.plateObracun.findUniqueOrThrow({where:{id:calculation.id}});assert.equal(posted.status,'POSTED');
 const rows=await tx.stavkaNaloga.findMany({where:{nalog_id:posted.nalog_id}});assert.equal(rows.reduce((sum,r)=>sum+Math.round(Number(r.duguje)*100)-Math.round(Number(r.potrazuje)*100),0),0);
 const i=load('src/lib/payroll-ioppd.ts'),monthly=await i.getIoppdCalculationsForMonth({agencijaId:agency.id,firmaId:firm.id,poslovnaGodinaId:year.id,godina:2027,mjesec:1}),report=i.buildIoppdMonthData(2027,1,monthly);
 assert.equal(report.totals.porezCent,8100);assert.match(load('src/lib/payroll-ioppd-xml.ts').buildIoppdXml(report),/81\.00/);
 // A subsequent job change must not rewrite the posted minimum snapshot.
 await tx.radnoMjesto.update({where:{id:job.id},data:{kvalifikacije:[]}});
 const saved=await load('src/lib/payroll-minimum-control.ts').payrollMinimumControls(posted,tx);
 assert.equal(saved[0].result.level,5);assert.equal(saved[0].result.status,'OK');
 // Purge the entire synthetic employer, including both JSON fields, then rollback all fixtures.
 await load('src/lib/company-purge.ts').purgeCompanyData(tx,{agencijaId:agency.id,firmaId:firm.id,potvrdaNaziva:firm.naziv,korisnikId:admin.id});
 assert.equal(await tx.plateObracunRadnik.count({where:{firma_id:firm.id}}),0);assert.equal(await tx.radnoMjesto.count({where:{id:job.id}}),1);
 console.log('PASS minimum DB: missing level, below threshold, correction, confirmation/scope/stale/year/audit guards, posting recheck, 2027 journal/XML, immutable snapshot, purge.');
 throw rollback;
 },{timeout:60000});}catch(e){if(e!==rollback)throw e;}finally{await db.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1});
