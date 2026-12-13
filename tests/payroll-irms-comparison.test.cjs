/* eslint-disable @typescript-eslint/no-require-imports -- Read-only payroll comparison regressions. */
const {test}=require('node:test'),assert=require('node:assert/strict');
const {sourceLoader}=require('./helpers/source-loader.cjs');
const {comparePayrollIrms,comparisonJmb,insuranceCalendarDate}=sourceLoader()('src/lib/payroll-irms-comparison.ts');
const jmb='0101990123456';
const worker=(extra={})=>({id:'local1',ime:'Test',prezime:'Radnik',jmbg:jmb,aktivan:true,zaposlen:true,start:'2026-01-01',end:'',...extra});
const insured=(extra={})=>({id:'remote1',idNumber:jmb,fullName:'TEST RADNIK',active:true,municipality:'Bar',insuranceCode:'101',insuranceBasis:'Zaposleni',weeklyHours:'40',education:'',qualification:'',workplaceEducation:'',workplaceQualification:'',startDate:'2025-12-31 23:00:00Z',endDate:'',termination:'',jprkStatus:'',...extra});
function freeze(value){Object.freeze(value);for(const v of Object.values(value))if(v&&typeof v==='object')freeze(v);return value;}
test('same JMB groups history once, active registration overrides past termination, no mutation',()=>{
 const locals=freeze([worker()]),remote=freeze([insured(),insured({id:'old',active:false,startDate:'2010-01-01',endDate:'2011-01-01'})]);
 const result=comparePayrollIrms(locals,remote);assert.equal(result.length,1);assert.equal(result[0].kind,'linked');assert.equal(result[0].matched,true);assert.equal(result[0].insured.length,2);assert.deepEqual(result[0].differences,[]);
 assert.equal(comparisonJmb(' 0101990-123456 '),jmb);assert.equal(insuranceCalendarDate('2025-12-31 23:00:00Z'),'2026-01-01');
});
test('retired-only worker is matched but reported as terminated using latest unique history',()=>{
 const result=comparePayrollIrms([worker()],[insured({id:'old',active:false,startDate:'2010-01-01',endDate:'2011-01-01'}),insured({active:false,endDate:'2026-02-01'})])[0];
 assert.equal(result.kind,'terminated');assert.equal(result.matched,true);assert(result.differences.some(d=>d.field==='Status'));assert(result.differences.some(d=>d.remote==='2026-02-01'));
});
test('new active, historical unmatched, local-only and invalid IDs remain distinct',()=>{
 const result=comparePayrollIrms([worker({jmbg:'0201990123456'}),worker({id:'invalid',jmbg:null})],[insured(),insured({id:'retired',idNumber:'0301990123456',active:false,endDate:'2020-01-01'}),insured({id:'invalidRemote',idNumber:'partial'})]);
 assert.equal(result.filter(r=>r.kind==='new').length,1);assert.equal(result.filter(r=>r.kind==='terminated').length,1);assert.equal(result.filter(r=>r.kind==='local-only').length,1);assert.equal(result.filter(r=>r.kind==='review').length,2);assert(result.every(r=>!r.matched));
});
test('duplicate local JMB is ambiguous; no name matching and no arbitrary date choice',()=>{
 let result=comparePayrollIrms([worker(),worker({id:'local2'})],[insured()]);assert.equal(result[0].kind,'review');assert.equal(result[0].matched,false);
 result=comparePayrollIrms([worker({jmbg:'partial'})],[insured({idNumber:'partial'})]);assert.equal(result.length,2);assert(result.every(r=>r.kind==='review'));
 result=comparePayrollIrms([worker()],[insured(),insured({id:'parallel',startDate:'2026-02-01'})]);assert.equal(result[0].matched,true);assert(!result[0].differences.some(d=>d.field.includes('Početak')));assert(result[0].notes.some(n=>n.includes('Više aktivnih')));
});
test('different personal names and local inactive status are shown without treating weekly hours as monthly',()=>{
 const result=comparePayrollIrms([worker({ime:'Drugo',aktivan:false})],[insured()])[0];assert(result.differences.some(d=>d.field==='Ime i prezime'));assert(result.differences.some(d=>d.field==='Status'));assert(!result.differences.some(d=>d.field.includes('sati')));
});
test('preview service performs scoped reads only, disables IRMS audit, and rechecks payroll access after remote read',async()=>{
 const firm={id:'firm1',pib:'00000020'},user={id:'user1',agencija_id:'agency1'},year={id:'year1',zakljucena:true};
 const plate={allowed:true,firma:firm,godina:year,user};let denied=false,remoteCalls=0,localReads=0,where;
 const load=sourceLoader({'@/app/agencija/plate/_shared':{getPlateContext:async action=>{assert.equal(action,'view');return{...plate,allowed:!denied};}},'./irms-context':{getIrmsCompany:async expected=>{assert.equal(expected,firm.id);return{agencyId:user.agencija_id,user,firm,scope:'agency1:user1'};}},'./irms-insured':{readIrmsInsured:async(expected,options)=>{assert.equal(expected,firm.id);assert.deepEqual(options,{audit:false});remoteCalls++;return{rows:[insured()],total:1,fetchedAt:'2026-12-13T12:00:00Z'};}},'./prisma':{prisma:{plateRadnik:{findMany:async args=>{localReads++;where=args.where;return[{...worker(),datum_pocetka:new Date('2026-01-01'),datum_prestanka:null}];}}}}});
 const service=load('src/lib/payroll-irms-preview.ts');const result=await service.readPayrollIrmsPreview(firm.id);assert.equal(result.rows[0].kind,'linked');assert.deepEqual(where,{agencija_id:user.agencija_id,firma_id:firm.id,is_deleted:false});
 await assert.rejects(service.readPayrollIrmsPreview('other'),/ACCESS/);assert.equal(remoteCalls,1);denied=true;await assert.rejects(service.readPayrollIrmsPreview(firm.id),/ACCESS/);assert.equal(localReads,1);
 const revoked=sourceLoader({'@/app/agencija/plate/_shared':{getPlateContext:async()=>({...plate,allowed:!denied})},'./irms-context':{getIrmsCompany:async()=>({agencyId:user.agencija_id,user,firm,scope:'agency1:user1'})},'./irms-insured':{readIrmsInsured:async()=>{denied=true;return{rows:[],total:0,fetchedAt:''};}},'./prisma':{prisma:{plateRadnik:{findMany:async()=>{throw Error('MUST_NOT_READ');}}}}})('src/lib/payroll-irms-preview.ts');
 denied=false;await assert.rejects(revoked.readPayrollIrmsPreview(firm.id),/ACCESS_CHANGED/);
});
