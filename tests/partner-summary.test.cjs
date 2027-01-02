/* eslint-disable @typescript-eslint/no-require-imports -- Shared report regression. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {sourceLoader}=require('./helpers/source-loader.cjs');
const accountId='11111111-1111-4111-8111-111111111111';
function fixture({denyExport=false}={}) {
 const checks=[],queries=[];
 const account={id:accountId,sifra:'4330',naziv:'Dobavljači'};
 const line=(partner,debit,credit)=>({account_id:accountId,sifra:account.sifra,account_name:account.naziv,partner_id:partner,naziv:partner,pib:'12345678',foreign_tax_number:null,debit,credit});
 const db={firma:{findFirst:async q=>{assert.equal(q.where.agencija_id,'agency');assert.equal(q.where.id,'company');assert.ok(q.where.korisnici);return {id:'company',naziv:'Firma',pib:'12345678'}}},kontniPlan:{findFirst:async()=>({id:1})},poslovnaGodina:{findUniqueOrThrow:async()=>({datum_od:new Date('2026-01-01')}),findFirst:async q=>{assert.equal(q.where.firma_id,'company');return {godina:2026}}},firmaKonto:{findMany:async()=>[account]},$queryRaw:async (strings,...args)=>{
   const q=require('@prisma/client').Prisma.sql(strings,...args);
   queries.push(q);
   assert.deepEqual(q.values.slice(0,3),['agency','company','year']);
   assert.match(q.sql,/n.status = 'POSTED' AND NOT n.is_deleted/);
   assert.match(q.sql,/n.agencija_id = f.agencija_id/);
   assert.match(q.sql,/HAVING sum\(s.duguje\) <> sum\(s.potrazuje\)/);
   return [line('A',30n,0n),line('B',0n,123n)];
 }};
 const load=sourceLoader({'@/lib/prisma':{prisma:db},'@/lib/auth':{requireAnyRole:async()=>({id:'worker',agencija_id:'agency',rola:'korisnik_agencije'})},'@/lib/work-context':{readWorkContext:async()=>({firmaId:'company',poslovnaGodinaId:'year'})},'@/lib/permissions':{requirePermissionForUser:async(_u,q)=>{checks.push(q);if(denyExport&&q.akcija==='export')throw Error('DENIED')},hasPermission:async()=>!denyExport}});
 return {report:load('src/lib/partner-summary.ts'),checks,queries};
}
test('screen and print share exact cent totals, date/account filters and POSTED tenant scope',async()=>{
 const {report,checks,queries}=fixture();const params={konto:accountId,datum_od:'2026-01-01',datum_do:'2026-10-31'};
 const screen=await report.loadPartnerSummary(params),print=await report.loadPartnerSummary(params,true);
 assert.deepEqual(print.rows,screen.rows);assert.equal(print.rows.length,2);
 assert.equal(print.totalDebitBalance,30);assert.equal(print.totalCreditBalance,123);
 assert.equal(print.totalDebit,30);assert.equal(print.totalCredit,123);
 assert.equal(report.partnerSummaryMoney(30),'0,30');
 assert(queries[0].values.includes(accountId));
 assert.deepEqual(queries[0].values.filter(v=>v instanceof Date).map(d=>d.toISOString().slice(0,10)),[params.datum_od,params.datum_do]);
 assert.ok(checks.some(q=>q.modul==='nalozi'&&q.akcija==='export'));
 assert.equal(new URLSearchParams(report.partnerSummaryQuery(params)).get('konto'),accountId);
});
test('direct print requires export; invalid or reversed dates do not broaden report',async()=>{
 const denied=fixture({denyExport:true});await assert.rejects(denied.report.loadPartnerSummary({},true),/DENIED/);assert.equal(denied.queries.length,0);
 for(const params of [{datum_od:'2026-02-30'},{datum_od:'2026-10-31',datum_do:'2026-01-01'},{konto:'------------------------------------'}]){
  const f=fixture();const data=await f.report.loadPartnerSummary(params,true);assert.ok(data.filterError);assert.equal(data.rows.length,0);assert.equal(f.queries.length,0);
 }
});
