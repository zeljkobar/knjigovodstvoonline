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

test('Privremene greške prate lokalne termine i preskaču propuštene termine',()=>{
 const {nextSepAttempt}=sourceLoader()('src/lib/sep-automation-policy.ts');
 for(const [day,hour] of [['2026-12-26',3],['2026-03-29',2],['2026-10-25',3]]) {
   const at=minutes=>new Date(Date.parse(day+'T00:00:00Z')+(hour*60+minutes)*60000);
   for(const code of ['TIMEOUT','NETWORK_ERROR','HTTP_404','HTTP_408','HTTP_429','HTTP_503','TABLE_CHANGED_RETRY','PAGINATION_INCONSISTENT','EXCEL_ROW_COUNT_MISMATCH','DUPLICATE_EXCEL_ID']){
     for(const [now,next] of [[0,15],[15,60],[76,120],[120,180],[194,240]])
       assert.deepEqual(nextSepAttempt(day,at(now),code),at(next));
     assert.equal(nextSepAttempt(day,at(240),code),null);
   }
   for(const code of ['HTTP_403','LOGIN_FAILED','TLS_ERROR','NOT_AUTHORIZED','INVALID_PERIOD','kif_fiskalni_period'])
     assert.equal(nextSepAttempt(day,at(1),code),null);
 }
});

test('SEP bilježi bezbjedan naziv koraka na kojem je zahtjev istekao',async()=>{
 const {SepError}=sourceLoader()('src/lib/sep-transport.ts');
 const transport=async path=>{
   if(path.endsWith('/tables')) throw new SepError('TIMEOUT');
   return true;
 };
 const {downloadSepExcel}=sourceLoader({'@/lib/sep-transport':{SepError,withSepTransport:async(e,p,k,run)=>run(transport)}})('src/lib/sep-client.ts');
 await assert.rejects(downloadSepExcel({pfx:'AA==',password:'secret',jmbg:'1111111111111'},'12345678','2026-12-01','2026-12-25'),
   e=>e.code==='TIMEOUT'&&e.step==='čitanje računa, strana 1');
});

test('Mail koristi samo adresu administratora, TLS i stabilnu oznaku obrade',async()=>{
 const sent=[];
 const load=sourceLoader({nodemailer:{createTransport:settings=>({sendMail:async msg=>{
   assert.equal(settings.requireTLS,true);sent.push(msg);return {accepted:[msg.to]};
 },close(){}})}});
 const env=['SMTP_HOST','SMTP_PORT','SMTP_USER','SMTP_PASS'];
 const saved=env.map(k=>process.env[k]);
 try {
   env.forEach(k=>{process.env[k]=k==='SMTP_PORT'?'587':'test';});
   await load('src/lib/email.ts').sendSepWarning('test@example.invalid','fixture','2026-12-26','QA');
   assert.deepEqual(sent[0].to,[{name:'',address:'test@example.invalid'}]);
   assert.match(sent[0].messageId,/sep-fixture/);
   assert.match(sent[0].text,/2026-12-26/);
   assert.equal(sent[0].attachments,undefined);
 } finally {env.forEach((k,i)=>{if(saved[i]===undefined)delete process.env[k];else process.env[k]=saved[i];});}
});

test('Pregled prikazuje ručne i automatske pokušaje samo pripadajuće firme',async()=>{
 const {renderToStaticMarkup}=require('react-dom/server');
 const firm={id:'f',naziv:'Test firma',aktivan:true,poslovne_godine:[{godina:2026,id:'g'}]};
 const start=new Date('2026-12-26T03:00:00Z'),end=new Date(+start+35000);
 const run={id:'r',firma:firm,firma_id:'f',dan:start,created_at:start,pocetak:start,kraj:end,pokusaji:2,
  sljedeci_pokusaj:new Date('2026-12-26T03:15:00Z'),status:'PENDING',rezultat:{greske:['TIMEOUT']}};
 const event=(id,firma_id,rucno)=>({id,firma_id,entitet_id:'r',created_at:end,akcija:'AUTO_SEP_RUN',
  nova_vrijednost:{rucno,pocetak:start.toISOString(),kraj:end.toISOString(),greske:[id]}});
 const load=sourceLoader({
   '@/lib/sep-context':{getSepAdmin:async()=>({agencyId:'a',user:{agencija_id:'a'}})},
   '@/lib/work-context':{readWorkContext:async()=>({firmaId:'f',poslovnaGodinaId:'g'})},
   '@/lib/imap-access-policy':{canAccessAgencyImap:()=>false},
   '@/app/agencija/podesavanja/sep-automatika/actions':{retrySepAutomation:async()=>{}},
   'next/link':({children})=>children,
   '@/lib/prisma':{prisma:{firma:{findMany:async()=>[firm]},sepAutomatikaObrada:{findMany:async()=>[run]},
    sepAutomatikaPodesavanje:{findMany:async()=>[{firma_id:'f'}]},auditLog:{findMany:async({where})=>{
     assert.equal(where.agencija_id,'a');assert.equal(where.firma_id,'f');assert.deepEqual(where.entitet_id.in,['r']);
     return [event('auto','f',false),event('manual','f',true),event('SECRET','other',false)];
    }}}}
 });
 const page=load('src/app/agencija/automatski-obradjena-dokumenta/page.tsx').default;
 const html=renderToStaticMarkup(await page({searchParams:Promise.resolve({izvor:'SEP'})}));
 for(const text of ['04:00:00','04:00:35','35 s','04:15:00','Automatski','Ručno','Istorija pokušaja (2)'])assert(html.includes(text),text);
 assert(!html.includes('SECRET'));
});
