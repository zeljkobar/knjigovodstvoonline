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
 '@/lib/prisma':{prisma:{firma:{findFirst:async()=>({naziv:'Firma <script>',pib:'001'})},poslovnaGodina:{findFirst:async()=>({godina:2026})},firmaKonto:{findMany:async()=>[]},stavkaNaloga:{findMany:async q=>{query=q;return ['0.10','0.20'].map(duguje=>({duguje,potrazuje:'0.00',nalog:{vrsta_naloga:{sifra:'OTHER'}},firma_konto:{sifra:'2020',naziv:'Kupci & ostali'}}));}}}}
 });return {lib:load('src/lib/trial-balance-print.ts'),query:()=>query};
}
test('PDF and print share escaped report, cents and posted scoped query',async()=>{
 const f=fixture();const r=await f.lib.loadTrialBalancePrint({datum_od:'2026-10-01',datum_do:'2026-10-31',nivo:'1'});
 assert(r.html.includes('Firma &lt;script&gt;'));assert(!r.html.includes('<script>'));assert(r.html.includes('0,30'));
 assert.equal(f.query().where.nalog.firma_id,'f');assert.equal(f.query().where.nalog.status,'POSTED');assert.equal(f.query().where.nalog.poslovna_godina_id,'y');assert.equal(f.query().where.nalog.is_deleted,false);
 assert(f.lib.trialBalancePdfHtml(r.html).includes(r.html));
});
test('export denied and invalid dates fail closed',async()=>{
 await assert.rejects(()=>fixture(false).lib.loadTrialBalancePrint(),/BRUTO_PRAVA/);
 await assert.rejects(()=>fixture().lib.loadTrialBalancePrint({datum_od:'2026-02-30'}),/BRUTO_DATUM/);
 await assert.rejects(()=>fixture().lib.loadTrialBalancePrint({datum_od:'2026-11-01',datum_do:'2026-10-01'}),/BRUTO_DATUM/);
});
