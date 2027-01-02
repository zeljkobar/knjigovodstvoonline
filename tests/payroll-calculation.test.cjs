/* eslint-disable @typescript-eslint/no-require-imports -- Node CommonJS test runner. */
// Fixed fixture rules, not a certification of current legislation.
const test=require('node:test'),assert=require('node:assert/strict');
const {sourceLoader}=require('./helpers/source-loader.cjs');
function fixture({rule=null,rate=.13}={}) {
 const prisma={plateDoprinosStopa:{findMany:async()=>[
  {sifra:'EMPLOYEE_PIO',stopa:.10},{sifra:'EMPLOYEE_UNEMPLOYMENT',stopa:.005},
  {sifra:'EMPLOYER_UNEMPLOYMENT',stopa:.005},{sifra:'LABOR_FUND',stopa:.002},
  {sifra:'UNION',stopa:.002},{sifra:'CHAMBER',stopa:.0027}]},
 platePorezRazred:{findMany:async()=>[{bruto_od:0,bruto_do:70000,stopa:0},{bruto_od:70000,bruto_do:100000,stopa:.09},{bruto_od:100000,bruto_do:null,stopa:.15}]},
 platePrirezStopa:{findMany:async()=>[{opstina:'Bar',stopa:rate}]},
 plateOsnovaObracuna:{findFirst:async()=>rule?{id:'basis'}:null},plateOsnovaPravilo:{findFirst:async()=>rule}};
 return sourceLoader({'@/lib/prisma':{prisma}})('src/lib/payroll.ts');
}
const input=(overrides={})=>({calculationDate:new Date('2026-06-30'),incomeType:{sifra:'001',koristi_porez:true,koristi_zaposleni_pio:true,koristi_zaposleni_nezaposleni:true,koristi_poslodavac_nezaposleni:true,koristi_fond_rada:true,koristi_sindikat:true,koristi_privredna_komora:true},calculationType:{input_type:'GROSS',koristi_koeficijent:false,koristi_minuli_rad:false,seniority_mode:'NONE',algoritam:'GROSS_TO_NET'},grossAmountCents:100000,netAmountCents:0,fixedPartCents:0,complexityCoefficient:0,usesSeniority:false,seniorityCoefficient:0,workingHours:176,workingHoursFund:176,municipality:'Bar',...overrides});
for(const [gross,tax,net] of [[60000,0,53700],[70000,0,62650],[70001,0,62651],[100000,2700,86800],[100001,2700,86801],[120000,5700,101700]]) {
 test(`gross ${gross}: independent expected tax and net`,async()=>{const r=await fixture().calculatePayrollLine(input({grossAmountCents:gross}));assert.equal(r.personalIncomeTaxCents,tax);assert.equal(r.netAmountCents,net);assert.equal(r.grossAmountCents,r.netAmountCents+r.personalIncomeTaxCents+r.totalEmployeeContributionsCents);assert.equal(r.totalCostCents,r.grossAmountCents+r.totalEmployerContributionsCents+r.surtaxCents);});
}
test('net to gross preserves target within one cent across bracket boundaries',async()=>{const p=fixture();for(const net of [1,10000,60000,62650,62651,86800,86801,120000,500000]){const r=await p.calculatePayrollLine(input({netAmountCents:net,calculationType:{input_type:'NET',algoritam:'NET_TO_GROSS',koristi_minuli_rad:false}}));assert.ok(Math.abs(r.netAmountCents-net)<=1,`${net}: ${r.netAmountCents}`);}});
for(const [hours,gross] of [[176,80000],[132,60000],[88,40000],[44,20000],[22,10000]])test(`schedule ${hours}/176`,async()=>assert.equal((await fixture().calculatePayrollLine(input({grossAmountCents:80000,workingHours:hours}))).grossAmountCents,gross));
test('seniority brackets and anniversary',()=>{const p=fixture();for(const [y,k]of [[0,0],[10,.05],[11,.0575],[20,.125],[21,.135]])assert.ok(Math.abs(p.calculateSeniorityCoefficient(y)-k)<1e-9);assert.equal(p.calculateCompletedYears('2016-07-17','2026-07-16'),9);assert.equal(p.calculateCompletedYears('2016-07-17','2026-07-17'),10);});
test('coefficient and seniority apply once',async()=>{const r=await fixture().calculatePayrollLine(input({fixedPartCents:50000,complexityCoefficient:2,usesSeniority:true,seniorityYears:10,calculationType:{input_type:'GROSS',koristi_koeficijent:true,koristi_minuli_rad:true,seniority_mode:'ADD_TO_GROSS'}}));assert.equal(r.grossAmountCents,105000);assert.equal(r.seniorityAmountCents,5000);});
const linearRule={id:'r',osnova_id:'basis',osnovica_porez_tip:'PROCENAT_BRUTO',osnovica_porez_proc:70,osnovica_pio_tip:null,osnovica_pio_proc:0,osnovica_rfzo_tip:null,osnovica_rfzo_proc:0,osnovica_zzz_tip:null,osnovica_zzz_proc:0,stope:[{tip:'POREZ',teret:'ZAPOSLENI',stopa:.15,osnovica_tip:'OSNOVICA_POREZ'}]};
for(const code of ['047','065'])test(`linear basis ${code}: 70% base and 15% fixture tax`,async()=>{const r=await fixture({rule:linearRule}).calculatePayrollLine(input({incomeType:{sifra:code}}));assert.equal(r.taxableGrossCents,70000);assert.equal(r.personalIncomeTaxCents,10500);assert.equal(r.surtaxCents,1365);assert.equal(r.netAmountCents,88135);});
test('unknown nonzero basis is rejected instead of silent zero',async()=>await assert.rejects(()=>fixture({rule:{...linearRule,osnovica_porez_tip:'UNSUPPORTED'}}).calculatePayrollLine(input({incomeType:{sifra:'047'}})),/PAYROLL_UNSUPPORTED_BASIS/));
test('zero taxable basis stays zero',async()=>{const r=await fixture({rule:{...linearRule,osnovica_porez_proc:0}}).calculatePayrollLine(input({incomeType:{sifra:'047'}}));assert.equal(r.taxableGrossCents,0);assert.equal(r.personalIncomeTaxCents,0);});
async function monthly(inputs, previous={baseCents:0,taxCents:0,surtaxCents:0}, calculator=fixture()) {
 const history={...previous},results=[];
 const {appendPayrollTax}=sourceLoader({'@/lib/prisma':{prisma:{}}})('src/lib/payroll-monthly-tax.ts');
 for(const entry of inputs){const result=await calculator.calculatePayrollLine({...entry,monthlyTaxHistory:history});appendPayrollTax(history,result);results.push(result);}
 return {results,history};
}
test('regular pay plus holiday and night pay share progressive brackets',async()=>{
 const {results,history}=await monthly([60000,30000,30000].map(grossAmountCents=>input({grossAmountCents})));
 assert.deepEqual(results.map(r=>r.personalIncomeTaxCents),[0,1800,3900]);
 assert.equal(history.taxCents,5700);assert.equal(history.surtaxCents,741);
 assert.equal(results.reduce((s,r)=>s+r.netAmountCents+r.personalIncomeTaxCents+r.totalEmployeeContributionsCents,0),120000);
});
test('supplementary net pay uses earlier monthly gross and taxes',async()=>{
 const first=await monthly([input({grossAmountCents:100000})]);
 const next=await monthly([input({netAmountCents:20000,calculationType:{input_type:'NET',algoritam:'NET_TO_GROSS'}})],first.history);
 const r=next.results[0];assert.ok(Math.abs(r.netAmountCents-20000)<=1);
 assert.ok(r.personalIncomeTaxCents>0);
 const whole=await fixture().calculatePayrollLine(input({grossAmountCents:next.history.baseCents}));
 assert.equal(next.history.taxCents,whole.personalIncomeTaxCents);assert.equal(next.history.surtaxCents,whole.surtaxCents);
});
test('mixed net and gross lines preserve net targets and total monthly tax',async()=>{
 const {results,history}=await monthly([input({netAmountCents:60000,calculationType:{input_type:'NET',algoritam:'NET_TO_GROSS'}}),input({grossAmountCents:30000}),input({netAmountCents:25000,calculationType:{input_type:'NET',algoritam:'NET_TO_GROSS'}})]);
 assert.ok(Math.abs(results[0].netAmountCents-60000)<=1);assert.ok(Math.abs(results[2].netAmountCents-25000)<=1);
 const whole=await fixture().calculatePayrollLine(input({grossAmountCents:history.baseCents}));assert.equal(history.taxCents,whole.personalIncomeTaxCents);assert.equal(history.surtaxCents,whole.surtaxCents);
});
test('linear and exempt income do not consume salary brackets',async()=>{
 const previous={baseCents:100000,taxCents:2700,surtaxCents:351};
 const linear=await monthly([input({incomeType:{sifra:'047'}})],previous,fixture({rule:linearRule}));assert.deepEqual(linear.history,previous);assert.equal(linear.results[0].personalIncomeTaxCents,10500);
 const exempt=await monthly([input({incomeType:{sifra:'001',koristi_porez:false}})],previous);assert.deepEqual(exempt.history,previous);assert.equal(exempt.results[0].personalIncomeTaxCents,0);
});
test('cent rounding over many small supplements matches total tax and surtax',async()=>{
 const {history}=await monthly(Array.from({length:17},()=>input({grossAmountCents:7})),{baseCents:100000,taxCents:2700,surtaxCents:351});
 const whole=await fixture().calculatePayrollLine(input({grossAmountCents:100119}));assert.equal(history.taxCents,whole.personalIncomeTaxCents);assert.equal(history.surtaxCents,whole.surtaxCents);
});
test('IOPPD retains an explicitly zero taxable base',()=>{
 const i=sourceLoader({'@/lib/prisma':{prisma:{}}})('src/lib/payroll-ioppd.ts');
 const row={radnik_id:'w',sifra_primanja:'047',naziv_primanja:'Fixture',datum_od:new Date('2026-06-01'),datum_do:new Date('2026-06-30'),bruto_cent:100000,oporezivi_bruto_cent:0,osnovica_cent:100000,porez_cent:0,zaposleni_pio_cent:0,zaposleni_zdravstvo_cent:0,zaposleni_nezaposleni_cent:0,poslodavac_pio_cent:0,poslodavac_zdravstvo_cent:0,poslodavac_nezaposleni_cent:0,fond_rada_cent:0};
 const report=i.buildIoppdMonthData(2026,6,[{radnici:[{radnik_id:'w',snapshot:{ime:'A',prezime:'B',jmbg:'0000000000000'}}],stavke:[row]}]);
 assert.equal(report.lines[0].osnovicaCent,0);assert.equal(report.totals.osnovicaCent,0);
});
test('separate surtax fixture rates affect employer cost only',async()=>{
 const a=await fixture({rate:.13}).calculatePayrollLine(input()),b=await fixture({rate:.15}).calculatePayrollLine(input());
 assert.equal(a.personalIncomeTaxCents,b.personalIncomeTaxCents);assert.equal(b.surtaxCents,405);assert.equal(a.netAmountCents,b.netAmountCents);assert.equal(b.totalCostCents-a.totalCostCents,54);
});
test('linear net to gross and explicit tax base override',async()=>{
 const p=fixture({rule:linearRule});const r=await p.calculatePayrollLine(input({netAmountCents:88135,incomeType:{sifra:'047'},calculationType:{input_type:'NET',algoritam:'NET_TO_GROSS'}}));assert.equal(r.grossAmountCents,100000);
 const override=await p.calculatePayrollLine(input({incomeType:{sifra:'047',osnovica_porez_proc_override:50}}));assert.equal(override.personalIncomeTaxCents,7500);assert.equal(override.taxableGrossCents,50000);
});
test('aggregate and detail payroll posting cannot both be active',()=>{
 const p=sourceLoader({'@/lib/prisma':{prisma:{}}})('src/lib/payroll-posting.ts');
 const codes=new Set(['BRUTO_ZARADA','NETO_ZA_ISPLATU']);
 assert.equal(p.hasPayrollPostingAggregateConflict(codes,new Map([['BRUTO_ZARADA',100000],['NETO_ZA_ISPLATU',86800]])),true);
 assert.equal(p.hasPayrollPostingAggregateConflict(new Set(['NETO_ZA_ISPLATU','POREZ']),new Map([['NETO_ZA_ISPLATU',86800],['POREZ',2700]])),false);
});

test('holiday and night subcodes retain salary tax even with an inherited basis rule',async()=>{
 const entries=[input({grossAmountCents:60000}),input({grossAmountCents:10000,incomeType:{...input().incomeType,sifra:'001.04',obracunski_koeficijent:.4,koeficijent_tip:'IZNOS'}}),input({grossAmountCents:20000,incomeType:{...input().incomeType,sifra:'001.05',obracunski_koeficijent:1.5,koeficijent_tip:'IZNOS'}})];
 const {history,results}=await monthly(entries,undefined,fixture({rule:linearRule}));assert.equal(history.baseCents,94000);assert.equal(history.taxCents,2160);assert.equal(results[2].details.monthlyProgressiveTax,true);
});

test('monthly history separates workers and linear income',()=>{
 const m=sourceLoader({})('src/lib/payroll-monthly-tax.ts');
 const row={id:'a',radnik_id:'one',bruto_cent:100000,oporezivi_bruto_cent:100000,porez_cent:2700,prirez_cent:351,detalji:{monthlyProgressiveTax:true}};
 const rows=[row,{...row,id:'b',radnik_id:'two'},{...row,id:'c',detalji:{monthlyProgressiveTax:false,basisRule:{}}}];
 assert.deepEqual(m.payrollTaxHistory(rows,'one'),{baseCents:100000,taxCents:2700,surtaxCents:351});
 assert.deepEqual(m.payrollTaxHistory(rows,'missing'),{baseCents:0,taxCents:0,surtaxCents:0});
 assert.equal(m.payrollHistoryKey(rows,'one'),m.payrollHistoryKey(rows.slice().reverse(),'one'));
});

function datedEuroFixture({missingPio=false,overlap=false}={}) {
 const from=new Date('2027-01-01'), queries=[];
 const p={plateDoprinosStopa:{findMany:async({where})=>{
  queries.push(where.valid_from.lte.toISOString().slice(0,10));
  const euro=where.valid_from.lte>=from;
  return [{sifra:'EMPLOYEE_PIO',stopa:euro?0:.1},{sifra:'EMPLOYEE_UNEMPLOYMENT',stopa:euro?0:.005},{sifra:'EMPLOYER_UNEMPLOYMENT',stopa:euro?0:.005},{sifra:'LABOR_FUND',stopa:.002},{sifra:'UNION',stopa:.002},{sifra:'CHAMBER',stopa:.0027}].filter(r=>!missingPio||r.sifra!=='EMPLOYEE_PIO');
 }},platePorezRazred:{findMany:async({where})=>{
  const brackets=where.valid_from.lte>=from?[{bruto_od:0,bruto_do:70000,stopa:0},{bruto_od:70000,bruto_do:null,stopa:.09}]:[{bruto_od:0,bruto_do:70000,stopa:0},{bruto_od:70000,bruto_do:100000,stopa:.09},{bruto_od:100000,bruto_do:null,stopa:.15}];
  return overlap?[...brackets,brackets[1]]:brackets;
 }},platePrirezStopa:{findMany:async()=>[{opstina:'Bar',stopa:.13}]},plateOsnovaObracuna:{findFirst:async()=>null}};
 return {calculator:sourceLoader({'@/lib/prisma':{prisma:p}})('src/lib/payroll.ts'),queries};
}
test('salary period chooses December rules even when calculated in January',async()=>{
 const {calculator,queries}=datedEuroFixture();
 const r=await calculator.calculatePayrollLine(input({calculationDate:new Date('2027-01-05'),earningPeriod:{year:2026,month:12},grossAmountCents:120000}));
 assert.equal(r.personalIncomeTaxCents,5700);assert.equal(r.employeePioCents,12000);assert.equal(r.netAmountCents,101700);
 assert.deepEqual(queries,['2026-12-01']);assert.equal(r.details.ruleSelection.ruleDate,'2026-12-01');
});
for(const[gross,tax,net]of [[69999,0,69999],[70000,0,70000],[70001,0,70001],[70006,1,70005],[100000,2700,97300],[101000,2790,98210],[120000,4500,115500]])test(`Euro 2027 gross ${gross}: 9% above 700, zero social contributions`,async()=>{
 const{calculator}=datedEuroFixture();const r=await calculator.calculatePayrollLine(input({calculationDate:new Date('2027-02-05'),earningPeriod:{year:2027,month:1},grossAmountCents:gross}));
 assert.equal(r.personalIncomeTaxCents,tax);assert.equal(r.netAmountCents,net);assert.equal(r.employeePioCents,0);assert.equal(r.employeeUnemploymentCents,0);assert.equal(r.employerUnemploymentCents,0);
 assert.equal(r.details.ruleSelection.ruleDate,'2027-01-01');assert.equal(r.details.ruleSelection.contributions.find(r=>r.code==='EMPLOYEE_PIO').rate,0);
});
test('Euro net to gross and cumulative supplements use the same period rules',async()=>{
 const{calculator}=datedEuroFixture();const period={calculationDate:new Date('2027-02-05'),earningPeriod:{year:2027,month:1}};
 for(const net of [69999,70000,70001,97300,115500]){const r=await calculator.calculatePayrollLine(input({...period,netAmountCents:net,calculationType:{input_type:'NET',algoritam:'NET_TO_GROSS'}}));assert.ok(Math.abs(r.netAmountCents-net)<=1);}
 const{history}=await monthly([60000,30000,30000].map(grossAmountCents=>input({...period,grossAmountCents})),undefined,calculator);
 assert.equal(history.taxCents,4500);assert.equal(history.surtaxCents,585);
 const coeff=await calculator.calculatePayrollLine(input({...period,fixedPartCents:50000,complexityCoefficient:2,usesSeniority:true,seniorityYears:10,calculationType:{input_type:'GROSS',koristi_koeficijent:true,koristi_minuli_rad:true,seniority_mode:'ADD_TO_GROSS'}}));
 assert.equal(coeff.grossAmountCents,105000);assert.equal(coeff.personalIncomeTaxCents,3150);
});
test('zero contribution is valid, missing configuration and overlapping brackets are rejected',async()=>{
 const args=input({earningPeriod:{year:2027,month:1}});
 await assert.rejects(()=>datedEuroFixture({missingPio:true}).calculator.calculatePayrollLine(args),/PAYROLL_CONTRIBUTION_CONFIGURATION/);
 await assert.rejects(()=>datedEuroFixture({overlap:true}).calculator.calculatePayrollLine(args),/PAYROLL_TAX_BRACKET_CONFIGURATION/);
 assert.throws(()=>datedEuroFixture().calculator.payrollRuleDate({calculationDate:new Date(),earningPeriod:{year:2027,month:13}}),/PAYROLL_INVALID_EARNING_PERIOD/);
});

test('zero special contribution does not require guessing a descriptive basis',async()=>{
 const rule={...linearRule,osnovica_pio_tip:'OPISNO',osnovica_pio_proc:100,stope:[...linearRule.stope,{tip:'PIO',teret:'ZAPOSLENI',stopa:0,osnovica_tip:'OSNOVICA_PIO'}]};
 const r=await fixture({rule}).calculatePayrollLine(input({incomeType:{sifra:'079'}}));
 assert.equal(r.employeePioCents,0);assert.equal(r.personalIncomeTaxCents,10500);
 const charged={...rule,stope:[...linearRule.stope,{tip:'PIO',teret:'ZAPOSLENI',stopa:.1,osnovica_tip:'OSNOVICA_PIO'}]};
 await assert.rejects(()=>fixture({rule:charged}).calculatePayrollLine(input({incomeType:{sifra:'079'}})),/PAYROLL_UNSUPPORTED_BASIS/);
});

test('period settings show validity dates and deny queries without payroll view permission',async()=>{
 const {renderToStaticMarkup}=require('react-dom/server');let allowed=true,queries=0;
 const p={platePorezRazred:{findMany:async()=>{queries++;return[{id:'tax',naziv:'Euro model 2027',bruto_od:70000,bruto_do:null,stopa:.09,valid_from:new Date('2027-01-01'),valid_to:null}];}},plateDoprinosStopa:{findMany:async()=>[{id:'pio',naziv:'PIO 2027',stopa:0,valid_from:new Date('2027-01-01'),valid_to:null}]}};
 const load=sourceLoader({'@/lib/prisma':{prisma:p},'@/lib/auth':{requireRole:async()=>{}},'@/app/agencija/plate/_shared':{getPlateContext:async()=>({firma:{id:'f'},godina:{id:'y'},user:{agencija_id:'a'},allowed}),MissingPlateContext:()=>null},'@/app/agencija/plate/actions':{},'@/lib/posting-schemes':{activeScheme:async()=>null},'@/components/PostingTemplateNotice':{PostingTemplateNotice:()=>null}});
 const page=load('src/app/agencija/plate/podesavanja/page.tsx').default;
 const html=renderToStaticMarkup(await page({searchParams:Promise.resolve({sekcija:'pravila'})}));
 assert.match(html,/Pravila po periodima/);assert.match(html,/2027-01-01/);assert.match(html,/9.00%/);assert.match(html,/0.00%/);assert.match(html,/predlogu/);
 allowed=false;const denied=renderToStaticMarkup(await page({searchParams:Promise.resolve({sekcija:'pravila'})}));
 assert.match(denied,/Nemate pravo/);assert.equal(queries,1);
});

const payrollLoader = sourceLoader({'@/lib/prisma':{prisma:{}}});
const {simulate,simulationTotals,parseSalary}=payrollLoader('src/lib/payroll-simulation.ts');
const scenario={name:'Test',place:'PODGORICA',level:3,mode:'net',value:'600',years:0,share:100,count:1};
const models=[0,1].map(i=>{
 const cutoff=i?1200000:100000;
 return {
  places:{PODGORICA:.15,BUDVA:.10,BAR:.13},
  rates:Object.entries({EMPLOYEE_PIO:i?0:.1,EMPLOYEE_UNEMPLOYMENT:i?0:.005,EMPLOYER_UNEMPLOYMENT:i?0:.005,
   LABOR_FUND:.002,UNION:.002,CHAMBER:.0027}).map(([sifra,stopa])=>({sifra,stopa})),
  taxBrackets:[{bruto_od:0,bruto_do:70000,stopa:0},{bruto_od:70000,bruto_do:cutoff,stopa:.09},
   {bruto_od:cutoff,bruto_do:null,stopa:.15}]
 };
});
test('salary simulation: 600 net, minimum, employer surtax and company totals',()=>{
 const result=simulate(models,scenario,'cost');
 assert.equal(result.old.grossAmountCents,67039);
 assert.equal(result.old.totalCostCents,67823);
 assert.equal(result.next.grossAmountCents,130440);
 assert.equal(result.next.netAmountCents,125000);
 assert.equal(result.next.totalCostCents,132130);
 assert.equal(result.next.surtaxCents,816);
 const missing={...scenario,level:0};
 assert.equal(simulate(models,missing,'gross'),null);
 assert.equal(simulate(models,{...scenario,place:'unknown'},'gross'),null);
 const totals=simulationTotals([{data:{...scenario,count:2},result},{data:missing,result:null}]);
 assert.equal(totals.newCost*12,3171120);
 assert.equal(totals.missing,1);
});
test('salary simulation: forward, reverse, manual, cost and municipality',()=>{
 assert.equal(parseSalary('13.000,00'),1300000);
 assert.equal(parseSalary('1,200.09'),null);
 const gross={...scenario,mode:'gross',value:'13000'};
 const next=simulate(models,gross,'gross','new').next;
 assert.equal(next.personalIncomeTaxCents,116700);
 assert.equal(next.netAmountCents,1183300);
 assert.equal(simulate(models,{...gross,place:'BUDVA'},'gross','new').next.surtaxCents,11670);
 assert.equal(simulate(models,gross,'gross','both','12000').next.personalIncomeTaxCents,101700);
 const budget=simulate(models,{...scenario,mode:'cost',value:'2000'},'cost');
 assert.ok(budget.old.totalCostCents<=200000 && budget.old.totalCostCents>=199997);
 assert.ok(Math.abs(budget.old.totalCostCents-budget.next.totalCostCents)<=3);
 assert.equal(simulate(models,{...scenario,share:50,seniority:false},'gross').next.netAmountCents,62500);
});
test('salary simulation: 15 years of seniority on basic salary only, half-cent up',()=>{
 const {next}=simulate(models,{...scenario,mode:'coefficient',value:'12,5',years:15},'gross');
 assert.deepEqual([next.base,next.special,next.bonus,next.grossAmountCents],[125000,7000,10938,142938]);
});
test('monthly surtax tracks workplaces, tax remains cumulative',()=>{
 const {payrollTaxHistory}=payrollLoader('src/lib/payroll-monthly-tax.ts');
 const lines=['NIKŠIĆ','BAR'].map((place,i)=>({id:String(i),radnik_id:'r',oporezivi_bruto_cent:100000,
  porez_cent:2700,prirez_cent:351,detalji:{monthlyProgressiveTax:true,surtaxMunicipality:place}}));
 assert.deepEqual(payrollTaxHistory(lines,'r','Niksic'),{baseCents:200000,taxCents:5400,localTaxCents:2700,surtaxCents:351});
});
test('posting distinguishes employer surtax from direct deductions and aggregate cost',()=>{
 const {hasPayrollPostingAggregateConflict:conflict}=payrollLoader('src/lib/payroll-posting.ts');
 const amounts=new Map([['BRUTO_ZARADA',100000],['PRIREZ',351],['UKUPNI_TROSAK',101521]]);
 const components=new Set(['BRUTO_ZARADA','PRIREZ']);
 assert.equal(conflict(components,amounts,true),false);
 assert.equal(conflict(components,amounts,false),true);
 assert.equal(conflict(new Set(amounts.keys()),amounts,true),true);
});
test('unconfirmed rates only affect payrolls using the Euro model',()=>{
 const {provisionalPayroll}=payrollLoader('src/lib/payroll-legislation.ts');
 const basis=type=>[{detalji:{basisRule:{rates:[{type}]}}}];
 assert.equal(provisionalPayroll(2026,basis('PIO')),false);
 assert.equal(provisionalPayroll(2027,basis('PIO')),true);
 assert.equal(provisionalPayroll(2027,basis('POREZ')),false);
 assert.equal(provisionalPayroll(2027,[{detalji:{basisRule:null}}]),true);
});

test('simulation reports every blocking field and clears errors independently',()=>{
 const {simulationIssues}=payrollLoader('src/lib/payroll-simulation.ts');
 const fields=patch=>simulationIssues(models,{...scenario,...patch}).map(issue=>issue.field);
 assert.deepEqual(fields({level:0,place:'',share:0,years:81,value:'0,00'}),['level','share','years','place','value']);
 assert.deepEqual(fields({place:'',level:0}),['level','place']);
 assert.deepEqual(fields({level:0}),['level']);
 assert.deepEqual(fields({mode:'coefficient',value:'-1'}),['value']);
 assert.deepEqual(fields({}),[]);
 assert.deepEqual(simulationIssues(models,scenario,'both','').map(i=>i.field),['newValue']);
});

test("Shared tax order includes health and monthly contribution once, with cash and two municipalities", async () => {
  const load = sourceLoader({
    "@/lib/prisma": { prisma: {} },
    "@/lib/municipalities": {
      findMunicipalitySurtax: async name => ({ opstina: name, prirez_ziro_racun: name + "-account", djp_sifra: "001" }),
      savedMunicipality: details => details.surtaxMunicipality
    }
  });
  const { buildPayrollPaymentOrders } = load("src/lib/payroll-documents.ts");
  const line = {
    neto_za_isplatu_cent: 1000, porez_cent: 100, zaposleni_pio_cent: 50, poslodavac_pio_cent: 15,
    zaposleni_nezaposleni_cent: 5, poslodavac_nezaposleni_cent: 5, fond_rada_cent: 2,
    zaposleni_zdravstvo_cent: 10, poslodavac_zdravstvo_cent: 7, sindikat_cent: 0, privredna_komora_cent: 0,
    prirez_cent: 13, ukupni_trosak_cent: 1207
  };
  const data = {
    grouped: true, firma: { naziv: "Firma", pib: "12345678", opstina: "A", bankovni_racuni: [{ broj_racuna: "111" }] },
    obracun: { mjesec: 1, godina: 2027, datum_obracuna: new Date("2027-01-31"), invalidi_cent: 3, stavke: [line, line, line] },
    totals: { privrednaKomoraCent: 0, sindikatCent: 0 },
    workers: ["A","B","A"].map((name, i) => ({
      name, employee: { id: String(i), tekuciRacun: "222", isplataGotovina: i === 1 },
      lines: [{ detalji: { surtaxMunicipality: name } }], totals: { netoZaIsplatuCent: 1000, prirezCent: 13 }
    }))
  };
  const result = await buildPayrollPaymentOrders(data);
  assert.deepEqual(result.invalidOrders, []);
  assert.equal(result.cashCent, 1000);
  assert.deepEqual(result.readyOrders.map(o => [o.recipientAccount, o.amountCent]), [
    ["820-30000-74", 585], ["A-account", 26], ["B-account", 13], ["222", 1000], ["222", 1000]
  ]);
  data.workers[0].totals.prirezCent++;
  assert.equal((await buildPayrollPaymentOrders(data)).readyOrders.length, 0);
});

test("Payroll journal rejects one cent moved to surtax even if balanced, and reused credit accounts", () => {
  const { payrollJournalLines } = sourceLoader()("src/lib/payroll-liabilities.ts");
  const expected = { amounts: { NET: 0, TAX: 100, SURTAX: 13, CHAMBER: 0, UNION: 0 }, cost: 113 };
  const tax = { component: "POREZ", label: "Porez", debit: "5220", credit: "4519", amount: 100 };
  const surtax = { component: "PRIREZ", label: "Prirez", debit: "5220", credit: "4534", amount: 13 };
  assert.equal(payrollJournalLines([tax, surtax], expected).length, 3);
  assert.throws(() => payrollJournalLines([{...tax, amount: 99}, {...surtax, amount: 14}], expected), /knjizenje_virmani/);
  assert.throws(() => payrollJournalLines([tax, {...surtax, credit: tax.credit}], expected), /knjizenje_konta/);
});
