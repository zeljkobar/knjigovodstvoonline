/* eslint-disable @typescript-eslint/no-require-imports -- PostgreSQL payroll regression. */
require('@next/env').loadEnvConfig(process.cwd(),false,{info(){},error(){}});
if(!process.env.TEST_DATABASE_URL || !/_test(?:_|$)/.test(new URL(process.env.TEST_DATABASE_URL).pathname)) throw Error('Isolated TEST_DATABASE_URL required');
process.env.DATABASE_URL=process.env.TEST_DATABASE_URL;
const assert=require('node:assert/strict'),fs=require('node:fs'),{PrismaClient}=require('@prisma/client');
const {sourceLoader}=require('../tests/helpers/source-loader.cjs');
const db=new PrismaClient(),date=s=>new Date(s+'T00:00:00Z');
const load=sourceLoader({'@/lib/prisma':{prisma:db}}),{calculatePayrollLine}=load('src/lib/payroll.ts');
const input=(year,month,grossAmountCents=120000)=>({calculationDate:date('2027-02-05'),earningPeriod:{year,month},grossAmountCents,netAmountCents:0,fixedPartCents:0,complexityCoefficient:0,usesSeniority:false,seniorityCoefficient:0,workingHours:176,workingHoursFund:176,municipality:'BAR',incomeType:{sifra:'001',koristi_porez:true,koristi_zaposleni_pio:true,koristi_zaposleni_nezaposleni:true,koristi_poslodavac_nezaposleni:true,koristi_fond_rada:true},calculationType:{input_type:'GROSS',algoritam:'GROSS_TO_NET',koristi_koeficijent:false,koristi_minuli_rad:false}});
(async()=>{try{
 const count=async()=>Promise.all([db.platePorezRazred.count(),db.plateDoprinosStopa.count(),db.plateOsnovaStopa.count()]);
 const before=await count();
 // Re-run the data migration to verify repeatability against the real migrated schema.
 const sql=fs.readFileSync('prisma/migrations/20261212120000_payroll_euro_2027/migration.sql','utf8');
 await db.$transaction(async tx=>{for(const statement of sql.replace(/--[^\n]*/g,'').replace(/^BEGIN;|^COMMIT;/gm,'').split(';').map(s=>s.trim()).filter(Boolean)) await tx.$executeRawUnsafe(statement);});
 assert.deepEqual(await count(),before);
 for(const [gross,tax] of [[70000,0],[1200000,101700],[1300000,116700]]){
  assert.equal((await calculatePayrollLine(input(2027,1,gross),db)).personalIncomeTaxCents,tax);
 }
 await assert.rejects(()=>calculatePayrollLine({...input(2027,1),municipality:'Nepoznata'},db),/prirez_nedostaje/);
 const places=await db.platePrirezStopa.findMany({where:{aktivan:true,valid_from:{lte:date('2027-01-01')},OR:[{valid_to:null},{valid_to:{gte:date('2027-01-01')}}]}});
 const codes='302 310 329 337 345 400 418 426 507 515 604 612 620 639 647 655 701 710 728 809 817 825 906 914 922'.split(' ');
 for(const code of codes){
  const row=places.find(r=>r.djp_sifra===code);assert.ok(row,code);
  assert.equal(Number(row.stopa),['302','310'].includes(code)?.15:code==='817'?.10:.13,code);
  const [bank,account,check]=row.prirez_ziro_racun.split('-');
  assert.equal(BigInt(bank+account.padStart(13,'0')+check)%97n,1n,code);
 }
 const old=await calculatePayrollLine(input(2026,12),db),next=await calculatePayrollLine(input(2027,1),db);
 assert.equal(old.personalIncomeTaxCents,5700);assert.equal(old.employeePioCents,12000);assert.equal(old.employeeUnemploymentCents,600);assert.equal(old.employerUnemploymentCents,600);
 assert.equal(next.personalIncomeTaxCents,4500);assert.equal(next.surtaxCents,585);assert.equal(next.netAmountCents,115500);assert.equal(next.employeePioCents,0);assert.equal(next.employeeUnemploymentCents,0);assert.equal(next.employerUnemploymentCents,0);assert.equal(next.laborFundCents,240);
 for(const code of ['047','048','065','066']) {
  const a=await calculatePayrollLine({...input(2026,12),incomeType:{sifra:code}},db);
  const b=await calculatePayrollLine({...input(2027,1),incomeType:{sifra:code}},db);
  assert.ok(b.details.basisRule,code+' must use its own basis');
  assert.equal(b.personalIncomeTaxCents,a.personalIncomeTaxCents,code+' tax unchanged');
  assert.equal(b.employeePioCents,0,code);assert.equal(b.employerPioCents,0,code);assert.equal(b.employeeUnemploymentCents,0,code);assert.equal(b.employerUnemploymentCents,0,code);
 }
 const special=await calculatePayrollLine({...input(2027,1),incomeType:{sifra:'079'}},db);
 assert.equal(special.employeePioCents,0);assert.equal(special.employerPioCents,0);assert.equal(special.personalIncomeTaxCents,18000);
 const overlaps=await db.$queryRawUnsafe(`SELECT a.id FROM plate_osnova_stope a JOIN plate_osnova_stope b ON a.id<b.id AND a.pravilo_id=b.pravilo_id AND a.tip=b.tip AND a.teret=b.teret AND a.osnovica_tip IS NOT DISTINCT FROM b.osnovica_tip WHERE a.aktivan AND b.aktivan AND a.tip IN ('PIO','ZZZ') AND a.valid_from<=COALESCE(b.valid_to,DATE '9999-12-31') AND b.valid_from<=COALESCE(a.valid_to,DATE '9999-12-31')`);
 assert.equal(overlaps.length,0);
 console.log('Euro PostgreSQL checks passed: migration repeat, December/January, explicit zero rates, 047/048/065/066/079, no overlapping special contributions.');
 }finally{await db.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1});
