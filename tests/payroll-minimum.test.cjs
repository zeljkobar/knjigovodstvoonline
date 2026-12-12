/* eslint-disable @typescript-eslint/no-require-imports -- Independent minimum-wage fixtures. */
const test=require('node:test'),assert=require('node:assert/strict');
const {sourceLoader}=require('./helpers/source-loader.cjs');
const {checkPayrollMinimum:check}=sourceLoader()('src/lib/payroll-minimum.ts');
const base=(overrides={})=>({year:2027,month:1,category:'REDOVAN_RAD',fund:176,qualifications:[{from:'2027-01-01',level:1}],input:{confirmed:true,confirmedBy:'responsible',evidence:'Synthetic contract and applicable policy',protection:'NE',kind:'STANDARD'},employee:{datum_pocetka:new Date('2026-01-01'),datum_prestanka:null,mjesecni_sati:null,procenat_radnog_vremena:100},lines:[{sifra_primanja:'001',neto_cent:100000,neto_za_isplatu_cent:90000}],...overrides});
for(const[level,minimum]of [[1,100000],[2,100000],[3,125000],[4,125000],[5,140000],[6,140000],[7,140000],[8,140000]])for(const delta of [0,-1])test(`job level ${level}, minimum ${minimum}, difference ${delta} cents`,()=>{
 const result=check(base({qualifications:[{from:'2027-01-01',level}],lines:[{sifra_primanja:'001',neto_cent:minimum+delta,neto_za_isplatu_cent:minimum-20000}]}));
 assert.equal(result.minimumCents,minimum);assert.equal(result.shortfallCents,delta === 0 ? 0 : 1);assert.equal(result.status,delta?'BELOW':'OK');
});
test('missing, future and overlapping job qualifications block; personal education is irrelevant',()=>{
 for(const qualifications of [[],[{from:'2028-01-01',level:5}],[{from:'2027-01-01',level:1},{from:'2027-01-01',level:5}],[{from:'2027-01-01',level:1},{from:'2027-01-15',level:5}]]) assert.equal(check(base({qualifications})).status,'MISSING');
 assert.equal(check(base({personalEducationLevel:8})).minimumCents,100000);
});
test('protection uses historical job level despite renaming or re-employment and expires after 2027',()=>{
 const input={...base().input,protection:'DA',sameWork:true,historicalLevel:5,evidence:'31.08.2026 contract; renamed position; same work after re-employment'};
 const r=check(base({input}));assert.equal(r.minimumCents,140000);assert.equal(r.status,'BELOW');
 assert.equal(check(base({input:{...input,sameWork:false}})).status,'MISSING');
 assert.equal(check(base({year:2028,input})).minimumCents,100000);
});
test('50% and partial month use confirmed schedule, with cents rounded once',()=>{
 const input={...base().input,proportionalConfirmed:true};
 const half=check(base({input,employee:{...base().employee,procenat_radnog_vremena:50},lines:[{sifra_primanja:'001',neto_cent:50000,neto_za_isplatu_cent:45000}]}));
 assert.equal(half.hours,88);assert.equal(half.minimumCents,50000);assert.equal(half.status,'OK');
 const partial=check(base({input,employee:{...base().employee,datum_pocetka:new Date('2027-01-18')}}));
 assert.equal(partial.hours,84);assert.equal(partial.minimumCents,47727);
 assert.equal(check(base({employee:{...base().employee,procenat_radnog_vremena:50}})).status,'MISSING');
 const equal=check(base({input:{...input,kind:'EKVIVALENT_PUNOG'},employee:{...base().employee,procenat_radnog_vremena:50}}));assert.equal(equal.minimumCents,100000);
});
test('basic monthly installments aggregate; overtime and deductions do not hide a shortfall',()=>{
 const installments=[{sifra_primanja:'001',neto_cent:60000,neto_za_isplatu_cent:50000},{sifra_primanja:'001',neto_cent:40000,neto_za_isplatu_cent:30000}];
 const r=check(base({lines:installments}));assert.equal(r.status,'OK');assert.equal(r.payoutCents,80000);assert.equal(r.relevantNetCents,100000);
 const short=check(base({lines:[{...installments[0],neto_cent:99000},{sifra_primanja:'001.05',neto_cent:50000,neto_za_isplatu_cent:50000}]}));assert.equal(short.shortfallCents,1000);assert.equal(short.status,'BELOW');
});
test('maternity started before January requires independently confirmed benefit basis',()=>{
 const input={...base().input,kind:'NAKNADA',proportionalConfirmed:true,relevantNetCents:139999,benefitMinimumCents:140000,evidence:'Maternity started 2026; synthetic confirmed benefit/refund basis'};
 assert.equal(check(base({input,lines:[{sifra_primanja:'008',neto_cent:139999,neto_za_isplatu_cent:139999}]})).shortfallCents,1);
 assert.equal(check(base({input:{...input,relevantNetCents:140000},lines:[{sifra_primanja:'008',neto_cent:140000,neto_za_isplatu_cent:140000}]})).status,'OK');
 assert.equal(check(base({input:{...input,proportionalConfirmed:false}})).status,'MISSING');
});
test('missing confirmation blocks, while 2026 and non-salary categories retain existing behavior',()=>{
 assert.equal(check(base({input:{}})).status,'MISSING');assert.equal(check(base({year:2026,input:{}})).status,'NOT_APPLICABLE');assert.equal(check(base({category:'ZAKUP',input:{}})).status,'NOT_APPLICABLE');
});

test('benefit confirmation cannot invent net income higher than the saved calculation',()=>{
 const input={...base().input,kind:'NAKNADA',proportionalConfirmed:true,relevantNetCents:140000,benefitMinimumCents:140000};
 assert.equal(check(base({input})).status,'MISSING');
});
test('minimum panel shows relevant net separately from payout and hides edits on posted data',()=>{
 const {renderToStaticMarkup}=require('react-dom/server');
 const {PayrollMinimumPanel}=sourceLoader({'@/app/agencija/plate/actions':{savePayrollMinimumInput:async()=>{}}})('src/app/agencija/plate/obracun/PayrollMinimumPanel.tsx');
 const controls=[{workerId:'worker',employeeId:'employee',name:'Synthetic Worker',input:{},version:'v',result:check(base())}];
 const html=renderToStaticMarkup(PayrollMinimumPanel({controls,calculationId:'calculation',editable:true}));
 assert.match(html,/Relevantni neto/);assert.match(html,/poslije obustava/);assert.match(html,/31.08.2026/);assert.match(html,/minimalac_verzija/);assert.match(html,/Dopuni zahtijevani nivo/);
 const frozen=renderToStaticMarkup(PayrollMinimumPanel({controls,calculationId:'calculation',editable:false}));assert.doesNotMatch(frozen,/<form/);
});

test('confirmed composition can exclude basic-pay components but cannot inflate earned net',()=>{
 const r=check(base({input:{...base().input,relevantNetCents:99000,evidence:'Confirmed excluded component in 001'}}));
 assert.equal(r.relevantNetCents,99000);assert.equal(r.status,'BELOW');assert.equal(r.shortfallCents,1000);
 assert.equal(check(base({input:{...base().input,relevantNetCents:100001}})).status,'MISSING');
});
