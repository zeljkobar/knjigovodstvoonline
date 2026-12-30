/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS PostgreSQL test runner. */
// Two real PostgreSQL connections/transactions: never emulate concurrency with mocks.
require('@next/env').loadEnvConfig(process.cwd(),false,{info(){},error(){}});
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {PrismaClient}=require('@prisma/client');
const {sourceLoader}=require('../tests/helpers/source-loader.cjs');
if(!process.env.TEST_DATABASE_URL||!/_test(?:_|$)/i.test(new URL(process.env.TEST_DATABASE_URL).pathname)) throw new Error('Concurrency tests require isolated TEST_DATABASE_URL with _test in its name.');
const db=new PrismaClient({datasources:{db:{url:process.env.TEST_DATABASE_URL}}});
let agency,firm,user,year,type,partner,unit;
const form=data=>{const f=new FormData();Object.entries(data).forEach(([k,v])=>f.set(k,String(v)));return f;};
async function response(fn,data){try{await fn(form(data));throw new Error('Missing redirect');}catch(e){if(!e.message.startsWith('REDIRECT:'))throw e;return e.message;}}
(async()=>{
 agency=await db.agencija.create({data:{naziv:'Concurrent fixture'}});
 firm=await db.firma.create({data:{agencija_id:agency.id,naziv:'Concurrent fixture',pdv_obveznik:true}});
 year=await db.poslovnaGodina.create({data:{firma_id:firm.id,godina:2026,datum_od:new Date('2026-01-01'),datum_do:new Date('2026-12-31')}});
 user=await db.korisnik.create({data:{agencija_id:agency.id,korisnicko_ime:randomUUID(),lozinka_hash:'disabled',rola:'admin_agencije'}});
 type=await db.vrstaNaloga.create({data:{sifra:randomUUID(),naziv:'Concurrent journal',prefiks:'CQ',agencija_id:agency.id}});
 partner=await db.komitent.create({data:{scope:'COMPANY', naziv:'Concurrent buyer',agencija_id:agency.id,firma_id:firm.id}});
 const scope={agencija_id:agency.id,firma_id:firm.id,poslovna_godina_id:year.id};
 const accounts={};
 for(const code of ['2010','6000','2600']) accounts[code]=await db.firmaKonto.create({data:{firma_id:firm.id,sifra:code,naziv:code,tip_konta:'analiticko',analitika_obavezna:code==='2010'}});
 const load=sourceLoader({'server-only':{},'@/lib/prisma':{prisma:db},'@/lib/auth':{requireAnyRole:async()=>user,getCurrentUser:async()=>user,isDirectFiscalTenantUser:()=>false},'@/lib/work-context':{readWorkContext:async()=>({firmaId:firm.id,poslovnaGodinaId:year.id})},'next/headers':{headers:async()=>new Map()},'next/cache':{revalidatePath(){}},'next/navigation':{redirect(url){throw new Error('REDIRECT:'+url);}}});
 const journals=load('src/app/agencija/nalozi/actions.ts');
 const invoices=load('src/app/agencija/racuni/actions.ts');
 const makeJournal=number=>db.nalog.create({data:{...scope,vrsta_naloga_id:type.id,broj:number,sifra:'CQ-'+number,datum:new Date('2026-06-15'),status:'DRAFT',kreirao_korisnik_id:user.id,stavke:{create:[{konto_id:accounts['2010'].id,komitent_id:partner.id,duguje:'121',potrazuje:'0',redni_broj:1},{konto_id:accounts['6000'].id,duguje:'0',potrazuje:'121',redni_broj:2}]}}});
 const journal=await makeJournal(1);
 const replies=await Promise.all([response(journals.postJournal,{nalog_id:journal.id}),response(journals.postJournal,{nalog_id:journal.id})]);
 assert.equal(replies.filter(r=>r.includes('nalog_proknjizen')).length,1);
 assert.equal(await db.auditLog.count({where:{entitet_id:journal.id,akcija:'post'}}),1);
 assert.equal(await db.stavkaNaloga.count({where:{nalog_id:journal.id}}),2);
 console.log('PASS concurrent journal posting: exactly one transition and audit');
 // Hold the year lock in a second transaction, then close the year while posting waits.
 const stale=await makeJournal(2);
 let release,locked;
 const gate=new Promise(resolve=>{release=resolve;});
 const acquired=new Promise(resolve=>{locked=resolve;});
 const close=db.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${year.id}::uuid FOR UPDATE`;
  locked();await gate;await tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:true}});
 });
 await acquired;
 const posting=response(journals.postJournal,{nalog_id:stale.id});
 release();await close;
 assert.match(await posting,/godina_zakljucena/);
 assert.equal((await db.nalog.findUniqueOrThrow({where:{id:stale.id}})).status,'DRAFT');
 await db.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:false}});
 console.log('PASS closing year during posting prevents stale write');
 const rate=await db.pdvStopa.create({data:{agencija_id:agency.id,sifra:'R21',naziv:'21%',procenat:'21'}});
 const kind=await db.racunVrsta.create({data:{agencija_id:agency.id,firma_id:firm.id,dokument_tip:'KIF',sifra:'TEST',naziv:'Concurrent book',vrsta_naloga_id:type.id}});
 for(const [field,direction,account] of [['UKUPAN_IZNOS','D','2010'],['OSNOVICA_R21','P','6000'],['PDV_R21','P','2600']]) await db.racunKontiranjePravilo.create({data:{racun_vrsta_id:kind.id,polje_sifra:field,polje_naziv:field,smjer:direction,konto_izvor:'FIXED',sifra_konta:account}});
 const book=await db.kifBook.create({data:{...scope,racun_vrsta_id:kind.id,redni_broj:1,internal_kif_number:'CQ',mjesec:6,kif_date:new Date('2026-06-15')}});
 const entry=await db.kifEntry.create({data:{...scope,kif_book_id:book.id,kupac_id:partner.id,redni_broj:1,internal_kif_number:'CQ-1',customer_invoice_number:'1',invoice_date:new Date('2026-06-15'),total_base:'100',total_output_vat:'21',total_gross:'121',tax_lines:{create:{vat_rate_id:rate.id,vat_rate_code:'R21',vat_rate_name:'21%',vat_rate_percent:'21',tax_base:'100',output_vat_amount:'21',total_with_vat:'121'}}}});
 const books=await Promise.all([response(invoices.postInvoiceBook,{dokument_tip:'KIF',book_id:book.id}),response(invoices.postInvoiceBook,{dokument_tip:'KIF',book_id:book.id})]);
 assert.equal(books.filter(r=>r.includes('knjizenje_kreiran')).length,1);
 assert.equal(books.filter(r=>r.includes('knjizenje_nema')).length,1);
 const saved=await db.kifEntry.findUniqueOrThrow({where:{id:entry.id}});
 assert.equal(await db.stavkaNaloga.count({where:{nalog_id:saved.journal_id}}),3);
 assert.equal(await db.nalog.count({where:{izvorni_dokument_id:book.id}}),1);
 console.log('PASS concurrent KIF posting: one journal, three lines, one linked entry');
 // Two tabs try to take the same older portal invoice, then post the shared book.
 const source=await db.fiskalniIzlazniRacun.create({data:{...scope,broj:2,interni_broj:'IF-2',kupac_id:partner.id,
   broj_racuna:'bu/2/2026/device',official_invoice_number:'bu/2/2026/device',datum_racuna:new Date('2026-06-16'),
   datum_prometa:new Date('2026-06-16'),iic:randomUUID().replaceAll('-','').toUpperCase(),jikr:randomUUID(),
   fiscal_api_invoice_id:randomUUID(),fiscal_environment:'Production',fiscal_status:'Fiscalized',
   status:'FINALIZED',kif_status:'NOT_REQUIRED',fiskalizacija_rezim:'SUMMA',
   ukupno_osnovica:100,ukupno_izlazni_pdv:21,ukupno_sa_pdv:121,
   poreske_stavke:{create:{vat_rate_code:'R21',vat_rate_name:'21%',vat_rate_percent:21,tax_base:100,output_vat_amount:21,total_with_vat:121}}
 }});
 const take=()=>response(invoices.importFiscalInvoicesToKif,{kif_book_id:book.id,fiscal_invoice_id:source.id});
 const transfers=await Promise.all([take(),take()]);
 assert.equal(transfers.filter(r=>r.includes('kif_fiskalni_preuzeti')).length,1,JSON.stringify(transfers));
 assert.equal(await db.kifEntry.count({where:{...scope,source_id:source.id}}),1);
 assert.equal(await db.auditLog.count({where:{entitet_id:source.id,akcija:'import_fiscal_invoice'}}),1);
 const append=()=>response(invoices.postInvoiceBook,{dokument_tip:'KIF',book_id:book.id});
 const attempts=await Promise.all([append(),append()]);
 assert.equal(attempts.filter(r=>r.includes('knjizenje_nema')).length,1,JSON.stringify(attempts));
 const imported=await db.kifEntry.findFirstOrThrow({where:{...scope,source_id:source.id}});
 assert.equal(imported.journal_id,saved.journal_id);
 assert.equal(await db.stavkaNaloga.count({where:{nalog_id:saved.journal_id}}),6);
 assert.equal(await db.nalog.count({where:{izvorni_dokument_id:book.id}}),1);
 console.log('PASS concurrent OFFICE transfer and book append: one entry, one audit, one shared journal');

 // Concurrent local completion of an already confirmed invoice must never call the issuer.
 const {finalizeOutgoingInvoice}=load('src/app/agencija/robno/izlazne-fakture/actions.ts');
 if(!await db.vrstaNaloga.findUnique({where:{sifra:'OUTGOING_INVOICE'}}))
   await db.vrstaNaloga.create({data:{sifra:'OUTGOING_INVOICE',naziv:'QA invoice',prefiks:'IR',agencija_id:agency.id}});
 await db.firma.update({where:{id:firm.id},data:{fiskalno_auto_knjizenje:true,fiskalni_kif_vrsta_id:kind.id}});
 for(const [namjena,sifra_konta,smjer] of [['INVOICE_CUSTOMER','2010','D'],['INVOICE_REVENUE','6000','P'],['INVOICE_OUTPUT_VAT','2600','P']])
   await db.firmaPodrazumijevanoKonto.create({data:{firma_id:firm.id,dokument_tip:'OUTGOING_INVOICE',podvrsta:'GENERAL',namjena,pdv_stopa_sifra:'GENERAL',sifra_konta,smjer}});
 unit=await db.jedinicaMjere.create({data:{sifra:randomUUID(),naziv:'QA',oznaka:'kom'}});
 const item=await db.artikal.create({data:{agencija_id:agency.id,firma_id:firm.id,sifra:'S',naziv:'QA',
   jedinica_mjere_id:unit.id,pdv_stopa_id:rate.id,usluga:true,prati_zalihe:false}});
 const confirmed=await db.fiskalniIzlazniRacun.create({data:{...scope,broj:3,interni_broj:'IF-3',kupac_id:partner.id,
   broj_racuna:'bu/3/2026/device',official_invoice_number:'bu/3/2026/device',datum_racuna:new Date('2026-06-17'),
   datum_prometa:new Date('2026-06-17'),iic:randomUUID().replaceAll('-','').toUpperCase(),jikr:randomUUID(),
   fiscal_api_invoice_id:randomUUID(),fiscal_environment:'Production',fiscal_status:'Fiscalized',created_by:user.id,
   status:'DRAFT',kif_status:'ACCOUNTING_PENDING',fiskalizacija_rezim:'SUMMA',
   ukupno_osnovica:100,ukupno_izlazni_pdv:21,ukupno_sa_pdv:121,
   stavke:{create:{redni_broj:1,artikal_id:item.id,sifra_artikla:'S',naziv_artikla:'QA',jedinica_mjere:'kom',usluga:true,
     kolicina:1,jedinicna_cijena_bez_pdv:100,osnovica:100,pdv_stopa_id:rate.id,pdv_stopa_sifra:'R21',
     pdv_stopa_naziv:'21%',pdv_stopa_procenat:21,pdv_iznos:21,jedinicna_cijena_sa_pdv:121,ukupno_sa_pdv:121}}
 }});
 const results=await Promise.all(Array.from({length:5},()=>response(finalizeOutgoingInvoice,{firma_id:firm.id,faktura_id:confirmed.id})));
 assert.equal(results.filter(r=>r.includes('poruka=zavrsena')).length,1,JSON.stringify(results));
 const rows=await db.nalog.findMany({where:{...scope,izvorni_dokument_id:confirmed.id}});
 assert.equal(rows.length,1);
 assert.equal(rows[0].status,'POSTED');
 const entries=await db.kifEntry.findMany({where:{...scope,source_id:confirmed.id}});
 assert.equal(entries.length,1);
 assert.equal(entries[0].journal_id,rows[0].id);
 assert.equal(await db.auditLog.count({where:{entitet_id:rows[0].id,akcija:'post'}}),1);
 assert.equal(await db.auditLog.count({where:{entitet_id:confirmed.id,akcija:'import_fiscal_invoice'}}),1);
 console.log('PASS five simultaneous completions: one posted invoice journal, one KIF row, one audit per action');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{
 try{
  if(agency) await db.$transaction(async tx=>{
   // Delete only records belonging to this freshly created fixture, even on failure.
   if(firm){
    await tx.fiskalniIzlazniRacun.deleteMany({where:{firma_id:firm.id}});
    await tx.kifEntryTaxLine.deleteMany({where:{kif_entry:{firma_id:firm.id}}});
    await tx.kifEntry.deleteMany({where:{firma_id:firm.id}});
    await tx.kifBook.deleteMany({where:{firma_id:firm.id}});
    await tx.racunKontiranjePravilo.deleteMany({where:{racun_vrsta:{firma_id:firm.id}}});
    await tx.racunVrsta.deleteMany({where:{firma_id:firm.id}});
    await tx.stavkaNaloga.deleteMany({where:{nalog:{firma_id:firm.id}}});
    await tx.nalog.deleteMany({where:{firma_id:firm.id}});
    await tx.artikal.deleteMany({where:{firma_id:firm.id}});
    if(unit) await tx.jedinicaMjere.delete({where:{id:unit.id}});
    await tx.firmaPodrazumijevanoKonto.deleteMany({where:{firma_id:firm.id}});
    await tx.firmaKonto.deleteMany({where:{firma_id:firm.id}});
    await tx.komitent.deleteMany({where:{firma_id:firm.id}});
    await tx.poslovnaGodina.deleteMany({where:{firma_id:firm.id}});
   }
   await tx.aktivnostDogadjaj.deleteMany({where:{agencija_id:agency.id}});
   await tx.auditLog.deleteMany({where:{agencija_id:agency.id}});
   await tx.pdvStopa.deleteMany({where:{agencija_id:agency.id}});
   await tx.vrstaNaloga.deleteMany({where:{agencija_id:agency.id}});
   await tx.korisnik.deleteMany({where:{agencija_id:agency.id}});
   if(firm) await tx.firma.delete({where:{id:firm.id}});
   await tx.agencija.delete({where:{id:agency.id}});
  });
 }finally{await db.$disconnect();}
});
