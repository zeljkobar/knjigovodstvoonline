/* eslint-disable @typescript-eslint/no-require-imports -- Real PostgreSQL import regression; all fixtures rolled back. */
require('@next/env').loadEnvConfig(process.cwd(),true,{info(){},error(){}});
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto'),{PrismaClient}=require('@prisma/client');
const {sourceLoader,transactionProxy}=require('../tests/helpers/source-loader.cjs');
const db=new PrismaClient({log:[]}),rollback=Error('ROLLBACK_PAYROLL_IRMS');
(async()=>{try{await db.$transaction(async tx=>{
 const agency=await tx.agencija.create({data:{naziv:'Payroll IRMS QA'}});
 const user=await tx.korisnik.create({data:{agencija_id:agency.id,korisnicko_ime:randomUUID(),rola:'admin_agencije',lozinka_hash:'disabled'}});
 const firm=await tx.firma.create({data:{agencija_id:agency.id,naziv:'Payroll IRMS QA',pib:'00000020'}});
 const year=await tx.poslovnaGodina.create({data:{firma_id:firm.id,godina:2026,datum_od:new Date('2026-01-01'),datum_do:new Date('2026-12-31')}});
 const other=await tx.firma.create({data:{agencija_id:agency.id,naziv:'Other QA',pib:'00000021'}});
 const jmb='0101990123456',second='0201990123456';let failAudit=false;
 const realAudit=sourceLoader({'./prisma':{prisma:tx}})('src/lib/audit.ts');
 const load=sourceLoader({
  './prisma':{prisma:transactionProxy(tx)},
  '@/app/agencija/plate/_shared':{getPlateContext:async()=>({user,firma:firm,godina:year,allowed:true})},
  './irms-context':{getIrmsCompany:async()=>({user,agencyId:agency.id,firm,scope:'qa'})},
  './payroll-irms-preview':{readPayrollIrmsPreview:async()=>({rows:[jmb,second].map(jmbg=>({jmbg,kind:'new',insured:[{id:'synthetic',active:true,startDate:'2026-01-01'}]}))})},
  './audit':{auditLogInTransaction:async(...args)=>{if(failAudit)throw Error('AUDIT_FAILED');return realAudit.auditLogInTransaction(...args);}}
 });
 const service=load('src/lib/payroll-irms-import.ts');
 const save=jmbg=>service.importPayrollIrmsEmployees(firm.id,year.id,[{jmbg,ime:'QA',prezime:'Radnik',procenat:'50'}]);
 await tx.plateRadnik.create({data:{agencija_id:agency.id,firma_id:other.id,jmbg:jmb,ime:'Drugi',prezime:'Radnik'}});
 assert.deepEqual(await save(jmb),{created:1,skipped:0});
 const snapshot=await tx.plateRadnik.findMany({where:{firma_id:firm.id}});assert.equal(snapshot.length,1);assert.equal(snapshot[0].neto_iznos_cent,0);assert.equal(snapshot[0].mjesecni_sati,null);assert.equal(String(snapshot[0].procenat_radnog_vremena),'50');
 const page=sourceLoader({
  './employees.module.css':{__esModule:true,default:{page:'page'}},'./actions':{},
  '@/lib/prisma':{prisma:tx},'./prisma':{prisma:tx},
  './_shared':{getPlateContext:async()=>({user,firma:firm,godina:year,allowed:true})}
 })('src/app/agencija/plate/page.tsx').default;
 const render=async params=>require('react-dom/server').renderToStaticMarkup(await page({searchParams:Promise.resolve(params)}));
 const html=await render({});
 assert.ok(html.includes('edit='+snapshot[0].id+'&amp;dopuni=podaci'));
 assert.doesNotMatch(html,/Drugi/);
 const edit=await render({edit:snapshot[0].id,dopuni:'podaci'});
 for(const field of ['adresa','opstina','mjesto_rada','radno_mjesto_id','tip_ugovora','neto_iznos']) assert.ok(edit.includes('id="error-'+field+'"'),field);
 assert.doesNotMatch(edit,/id="error-(jmbg|vrsta_radnog_vremena|datum_pocetka|tekuci_racun)"/);
 assert.deepEqual(await save(jmb),{created:0,skipped:1});assert.deepEqual(await tx.plateRadnik.findMany({where:{firma_id:firm.id}}),snapshot);
 failAudit=true;await assert.rejects(save(second),/AUDIT_FAILED/);failAudit=false;assert.equal(await tx.plateRadnik.count({where:{firma_id:firm.id}}),1);
 await tx.plateRadnik.update({where:{id:snapshot[0].id},data:{jmbg:'0101990-123456',is_deleted:true,aktivan:false}});
 assert.deepEqual(await save(jmb),{created:0,skipped:1});
 await tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:true}});await assert.rejects(save(second),/IMPORT_ACCESS/);
 assert.equal(await tx.auditLog.count({where:{firma_id:firm.id,akcija:'import_irms_employee'}}),1);
 assert.equal(await tx.plateObracun.count({where:{firma_id:firm.id}}),0);
 console.log('PASS PostgreSQL: real employee creation/defaults, repeat deduplication, normalized deleted JMB, company isolation, locked year, transactional audit rollback, no payroll calculations. All fixtures rolled back.');
 throw rollback;
 },{timeout:60000});}catch(error){if(error!==rollback)throw error;}finally{await db.$disconnect();}})().catch(error=>{console.error(error.code??error.message);process.exitCode=1;});
