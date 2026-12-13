/* eslint-disable @typescript-eslint/no-require-imports -- Server import regressions with isolated transaction fixtures. */
const {test}=require('node:test'),assert=require('node:assert/strict');
const {sourceLoader}=require('./helpers/source-loader.cjs');
const jmb='0101990123456';
test('municipality suggestions may be corrected or cleared before new import',async()=>{
 const f=fixture();await f.run([{jmbg:jmb,ime:'Test',prezime:'Radnik',procenat:'100',opstina:'Budva',poreskaOpstina:'Podgorica',mjestoRada:''}]);
 assert.equal(f.state.workers[0].opstina,'Budva');assert.equal(f.state.workers[0].poreska_opstina,'Podgorica');assert.equal(f.state.workers[0].mjesto_rada,null);
});
test('new import fills schedule and percentage from known IRMS hours; unknown hours leave schedule empty',async()=>{
 for(const [hours,key,percentage] of [['40','PUNO_8',100],['30,00','SKRACENO_6',75],['20','SKRACENO_4',50],['10','SKRACENO_2',25],['5','SKRACENO_1',12.5],['35',null,'50'],['',null,'50']]){
  const f=fixture();f.state.weeklyHours=hours;await f.run();assert.equal(f.state.workers[0].vrsta_radnog_vremena,key);assert.equal(f.state.workers[0].procenat_radnog_vremena,percentage);assert.equal(f.state.workers[0].mjesecni_sati,undefined);
 }
});
function fixture(){
 const state={workers:[],audit:[],allow:true,locked:false,kind:'new',active:1,weeklyHours:'',failAudit:false,remoteCalls:0,changeAccess:false};
 const context=()=>({allowed:state.allow,user:{id:'user',agencija_id:'agency'},firma:{id:'firm',pib:'03031063'},godina:{id:'year',zakljucena:state.locked}});
 const tx={
  $queryRaw:async()=>[],
  poslovnaGodina:{findFirst:async()=>state.locked?null:{id:'year'}},firma:{findFirst:async()=>({id:'firm'})},
  plateRadnik:{findMany:async args=>{assert.deepEqual(args.where,{agencija_id:'agency',firma_id:'firm'});return state.workers;},create:async({data})=>{const record={id:`worker${state.workers.length}`,...data};state.workers.push(record);return record;}}
 };
 const load=sourceLoader({
  '@/app/agencija/plate/_shared':{getPlateContext:async action=>{assert.equal(action,'create');return context();}},
  './irms-context':{getIrmsCompany:async firm=>{assert.equal(firm,'firm');return{user:{id:'user'},agencyId:'agency',firm:{pib:'03031063'},scope:'scope'};}},
  './payroll-irms-preview':{readPayrollIrmsPreview:async()=>{state.remoteCalls++;if(state.changeAccess)state.allow=false;return{rows:[{jmbg:jmb,kind:state.kind,insured:Array.from({length:state.active},(_,i)=>({id:`remote${i}`,active:true,municipality:'Bar',weeklyHours:state.weeklyHours,startDate:'2025-12-31 23:00:00Z'}))}]};}},
  './audit':{auditLogInTransaction:async(transaction,data)=>{assert.equal(transaction,tx);if(state.failAudit)throw Error('audit');state.audit.push(data);}},
  './prisma':{prisma:{$transaction:async callback=>{const before=structuredClone({workers:state.workers,audit:state.audit});try{return await callback(tx);}catch(error){Object.assign(state,before);throw error;}}}}
 });
 return{state,run:(selection=[{jmbg:jmb,ime:'Test',prezime:'Radnik',procenat:'50'}],firm='firm',year='year')=>load('src/lib/payroll-irms-import.ts').importPayrollIrmsEmployees(firm,year,selection)};
}
test('imports selected active once with safe fields and transactional audit; repeats skip without updates',async()=>{
 const {state,run}=fixture();assert.deepEqual(await run(),{created:1,skipped:0});
 const worker=structuredClone(state.workers[0]);assert.equal(worker.jmbg,jmb);assert.equal(worker.procenat_radnog_vremena,'50');assert.equal(worker.datum_pocetka.toISOString().slice(0,10),'2026-01-01');assert.equal(worker.mjesecni_sati,undefined);assert.equal(worker.opstina,'Bar');assert.equal(worker.poreska_opstina,'Bar');assert.equal(worker.mjesto_rada,'Bar');assert.equal(state.audit.length,1);assert(!JSON.stringify(state.audit).includes(jmb));
 assert.deepEqual(await run(),{created:0,skipped:1});assert.deepEqual(state.workers[0],worker);assert.equal(state.audit.length,1);
});
test('inactive and deleted local workers with normalized JMB block duplicate without being changed',async()=>{
 const {state,run}=fixture();state.workers.push({id:'old',jmbg:'0101990-123456',aktivan:false,is_deleted:true});const before=structuredClone(state.workers);assert.deepEqual(await run(),{created:0,skipped:1});assert.deepEqual(state.workers,before);assert.equal(state.audit.length,0);
});
test('rejects foreign context, denied create, locked year and access revoked during IRMS fetch',async()=>{
 for(const setup of [f=>f.state.allow=false,f=>f.state.locked=true,f=>f.state.changeAccess=true]){const f=fixture();setup(f);await assert.rejects(f.run(),/ACCESS/);assert.equal(f.state.workers.length,0);}
 const f=fixture();await assert.rejects(f.run(undefined,'other'),/ACCESS/);await assert.rejects(f.run(undefined,'firm','other'),/ACCESS/);
});
test('stale inactive or ambiguous active selection cannot create employee',async()=>{
 for(const [kind,active] of [['terminated',0],['linked',1],['new',2],['review',1]]){const f=fixture();Object.assign(f.state,{kind,active});await assert.rejects(f.run(),/STALE/);assert.equal(f.state.workers.length,0);}
});
test('invalid selections rejected before network; audit failure rolls back employee creation',async()=>{
 const f=fixture();for(const selections of [[],[{jmbg:jmb,ime:'',prezime:'X',procenat:'100'}],[{jmbg:'bad',ime:'X',prezime:'Y',procenat:'100'}],[{jmbg:jmb,ime:'X',prezime:'Y',procenat:'101'}]])await assert.rejects(f.run(selections),/SELECTION/);
 assert.equal(f.state.remoteCalls,0);f.state.failAudit=true;await assert.rejects(f.run(),/audit/);assert.equal(f.state.workers.length,0);
});
