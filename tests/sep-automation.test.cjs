/* eslint-disable @typescript-eslint/no-require-imports -- Source-loader regression. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const XLSX=require('xlsx');
const {sourceLoader}=require('./helpers/source-loader.cjs');
const {sepAutomationDay,sepAutomationPeriods,sepAutomationScheduledAt,parseSepAutomationExcel}=sourceLoader()('src/lib/sep-automation-policy.ts');
function excel(rows){const b=XLSX.utils.book_new();XLSX.utils.book_append_sheet(b,XLSX.utils.json_to_sheet(rows),'SEP');return XLSX.write(b,{type:'buffer',bookType:'xlsx'});}
const row=(overrides={})=>({Status:'CORRECT','IKOF računa':'A'.repeat(32),'Datum fiskalizovanja':'2026-10-15 12:00:00','Redni broj':1,'Kod poslovne jedinice':'bu','ENU kod':'cr','Ukupna cijena (€)':121,'Ime kupca':'Kupac','PIB kupca':'01234567',...overrides});
test('04:00 uses Podgorica time, month-to-yesterday and previous month only on the first',()=>{
 assert.equal(sepAutomationScheduledAt('2026-10-16').toISOString(),'2026-10-16T02:00:00.000Z');
 assert.equal(sepAutomationScheduledAt('2026-12-16').toISOString(),'2026-12-16T03:00:00.000Z');
 assert.equal(sepAutomationDay(new Date('2026-10-16T01:59Z')).due,false);
 assert.equal(sepAutomationDay(new Date('2026-10-16T02:00Z')).due,true);
 assert.equal(sepAutomationDay(new Date('2026-12-16T03:00Z')).due,true);
 assert.deepEqual(sepAutomationPeriods('2026-10-16'),[{from:'2026-10-01',to:'2026-10-15'}]);
 assert.deepEqual(sepAutomationPeriods('2026-11-01'),[{from:'2026-10-01',to:'2026-10-31'}]);
 assert.deepEqual(sepAutomationPeriods('2026-01-01'),[{from:'2025-12-01',to:'2025-12-31'}]);
 assert.deepEqual(sepAutomationPeriods('2024-03-01'),[{from:'2024-02-01',to:'2024-02-29'}]);
 assert.throws(()=>sepAutomationPeriods('2026-02-30'));
});
test('Excel is read in memory; local times are independent of host/browser timezone',()=>{
 const result=parseSepAutomationExcel(excel([row(),row(),row({Status:'REJECTED'}),row({'IKOF računa':'B'.repeat(32),'Datum fiskalizovanja':'2026-10-15 12:00:00','Ukupna cijena (€)':-121})]),'12345678','2026-10-01','2026-10-15');
 assert.equal(result.invoices.length,2);assert.equal(result.skipped,2);assert.deepEqual(result.errors,[]);
 const params=new URL(result.invoices[0].link).hash.split('?')[1];
 assert.equal(new URLSearchParams(params).get('crtd'),'2026-10-15T10:00:00.000Z');
 assert.equal(new URLSearchParams(result.invoices[1].link.split('?')[1]).get('prc'),'-121.00');
});
test('incomplete, wrong-period and ambiguous daylight-saving rows are reported, not silently lost',()=>{
 const result=parseSepAutomationExcel(excel([row({'Datum fiskalizovanja':'2026-10-25 02:30:00'}),row({'IKOF računa':''}),row({'Datum fiskalizovanja':'2026-09-30 12:00:00'})]),'12345678','2026-10-01','2026-10-31');
 assert.equal(result.invoices.length,0);assert.equal(result.errors.length,3);
});

test("Istek tokom preuzimanja zaustavlja noćni SEP prije prvog poslovnog upisa", async () => {
  const { AccountingReadOnly } = sourceLoader()("src/lib/accounting-restriction.ts");
  let expired=false, downloads=0;
  const db={
    $queryRaw:async()=>[{definition:"CREATE UNIQUE INDEX kif_entries_active_ikof_key ON public.kif_entries USING btree (agencija_id, firma_id, fiscal_iic) WHERE ((is_deleted = false) AND (fiscal_iic IS NOT NULL))"}],
    sepAutomatikaPodesavanje:{count:async()=>1},
    sepAutomatikaObrada:{upsert:async()=>({id:"run"})},
    firma:{findFirst:async()=>({id:"f",pib:"12345678"})},
    agencijaSepSertifikat:{findFirst:async()=>({korisnik_id:"owner",sifrovani_podaci:"test"}),count:async()=>1},
    poslovnaGodina:{findFirst:async()=>({id:"year",zakljucena:false})}
  };
  const load=sourceLoader({
    "@/lib/prisma":{prisma:db},
    "@/lib/accounting-restriction":{AccountingReadOnly,requireAccountingAgency:async()=>{}},
    "@/lib/automation-access":{requireAutomation:async()=>{if(expired)throw new AccountingReadOnly("Istek");}},
    "@/lib/permissions":{hasPermission:async()=>true},
    "@/lib/invoice-execution":{invoiceExecutionUser:async()=>({rola:"admin_agencije"})},
    "@/lib/sep-secrets":{decryptSepCredentials:()=>({})},
    "@/lib/sep-client":{downloadSepExcel:async()=>{downloads++; expired=true; return {excel:excel([row()])};}}
  });
  const {processSepAutomationCompany}=load("src/lib/sep-automation.ts");
  await assert.rejects(processSepAutomationCompany({agencija_id:"a",firma_id:"f"},"2026-10-16"),AccountingReadOnly);
  assert.equal(downloads,1);
});

test('cutover waits for 04:00 in Podgorica, including after a restart', () => {
  const {sepDue}=sourceLoader()('src/lib/sep-automation-policy.ts');
  const first='2026-12-23';
  assert.equal(sepDue(new Date('2026-12-22T18:00:00Z'),first),false);
  assert.equal(sepDue(new Date('2026-12-23T02:59:59Z'),first),false);
  assert.equal(sepDue(new Date('2026-12-23T03:00:00Z'),first),true);
  assert.equal(sepDue(new Date('2026-07-23T02:00:00Z')),true);
  assert.throws(()=>sepDue(new Date(),'2026-02-31'));
});
