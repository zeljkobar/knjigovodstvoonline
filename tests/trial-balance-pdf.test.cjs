/* eslint-disable @typescript-eslint/no-require-imports */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {sourceLoader,noBrowser}=require('./helpers/source-loader.cjs');
function fixture(allowed=true){
 let query;
 const load=sourceLoader({
 puppeteer:noBrowser,
 '@/lib/auth':{requireAnyRole:async()=>({id:'u',agencija_id:'a',rola:'admin_agencije'})},
 '@/lib/work-context':{readWorkContext:async()=>({firmaId:'f',poslovnaGodinaId:'y'})},
 '@/lib/permissions':{hasAnyPermissionSet:async()=>allowed},
 '@/lib/prisma':{prisma:{firma:{findFirst:async()=>({naziv:'Firma <script>',pib:'001'})},kontniPlan:{findFirst:async()=>({id:1})},poslovnaGodina:{findUniqueOrThrow:async()=>({datum_od:new Date('2026-01-01')}),findFirst:async()=>({godina:2026})},firmaKonto:{findMany:async()=>[]},$queryRaw:async (strings,...args)=>{
   query=require('@prisma/client').Prisma.sql(strings,...args);
   return [{sifra:'2020',naziv:'Kupci & ostali',pocetno_duguje:0n,pocetno_potrazuje:0n,duguje:30n,potrazuje:0n}];
 }}}
 });return {lib:load('src/lib/trial-balance-print.ts'),query:()=>query};
}
test('PDF and print share escaped report, cents and posted scoped query',async()=>{
 const f=fixture();const r=await f.lib.loadTrialBalancePrint({datum_od:'2026-10-01',datum_do:'2026-10-31',nivo:'1'});
 assert(r.html.includes('Firma &lt;script&gt;'));assert(!r.html.includes('<script>'));assert(r.html.includes('0,30'));
 const {sql,values}=f.query();
 assert.deepEqual(values.slice(0,3),['a','f','y']);
 assert.match(sql,/f.agencija_id = .*n.firma_id = .*n.poslovna_godina_id = /s);
 assert.match(sql,/n.status = 'POSTED' AND NOT n.is_deleted/);
 assert.match(sql,/GROUP BY sifra, naziv/);
 assert.deepEqual(values.filter(v=>v instanceof Date).map(d=>d.toISOString().slice(0,10)),['2026-10-01','2026-10-31']);
 assert(f.lib.trialBalancePdfHtml(r.html).includes(r.html));
});
test('export denied and invalid dates fail closed',async()=>{
 await assert.rejects(()=>fixture(false).lib.loadTrialBalancePrint(),/BRUTO_PRAVA/);
 await assert.rejects(()=>fixture().lib.loadTrialBalancePrint({datum_od:'2026-02-30'}),/BRUTO_DATUM/);
 await assert.rejects(()=>fixture().lib.loadTrialBalancePrint({datum_od:'2026-11-01',datum_do:'2026-10-01'}),/BRUTO_DATUM/);
});
