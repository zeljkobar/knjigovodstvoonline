/* eslint-disable @typescript-eslint/no-require-imports -- Actual PostgreSQL rollback regression with simulated remote services. */
require('@next/env').loadEnvConfig(process.cwd(),false,{info(){},error(){}});
const assert=require('node:assert/strict');
const {randomUUID,randomBytes}=require('node:crypto');
const {PrismaClient}=require('@prisma/client');
const XLSX=require('xlsx');
const {sourceLoader,transactionProxy}=require('../tests/helpers/source-loader.cjs');
if(new URL(process.env.DATABASE_URL).hostname!=='127.0.0.1')throw Error('Local DB required');
const db=new PrismaClient(),rollback=new Error('ROLLBACK_SEP_AUTOMATION');
const originalFetch=global.fetch,originalKey=process.env.SEP_ENCRYPTION_KEY,originalFlag=process.env.SEP_AUTOMATION_ENABLED;
const date=s=>new Date(s+'T00:00:00Z');
(async()=>{try{
 process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT='true';
 delete process.env.SEP_FIRST_DAY;process.env.SEP_ENCRYPTION_KEY=randomBytes(32).toString('base64');delete process.env.SEP_AUTOMATION_ENABLED;
 await db.$transaction(async tx=>{
  const agency=await tx.agencija.create({data:{naziv:'SEP automation rollback QA'}});
  const firm=await tx.firma.create({data:{agencija_id:agency.id,naziv:'SEP firm fixture',pib:'12345678',pdv_obveznik:true}});
  const year=await tx.poslovnaGodina.create({data:{firma_id:firm.id,godina:2026,datum_od:date('2026-01-01'),datum_do:date('2026-12-31')}});
  const user=await tx.korisnik.create({data:{agencija_id:agency.id,email:randomUUID()+'@example.invalid',korisnicko_ime:randomUUID(),lozinka_hash:'disabled',rola:'admin_agencije'}});
  await require('../tests/helpers/sep-subscription.cjs').sepSubscription(tx,agency,user);
  const enable=firma_id=>tx.firmaAutomatizacija.create({data:{agencija_id:agency.id,firma_id,usluga:'SEP_NOCNI',ukljucena:true}});
  await enable(firm.id);
  const jt=await tx.vrstaNaloga.create({data:{sifra:randomUUID(),naziv:'SEP journal',prefiks:'SEP',agencija_id:agency.id}});
  const type=await tx.racunVrsta.create({data:{agencija_id:agency.id,firma_id:firm.id,dokument_tip:'KIF',sifra:'SEP',naziv:'SEP',vrsta_naloga_id:jt.id}});
  for(const [sifra,naziv,analytic] of [['2010','Kupci',true],['6000','Prihod',false],['2600','PDV',false]])await tx.firmaKonto.create({data:{firma_id:firm.id,sifra,naziv,tip_konta:'analiticko',analitika_obavezna:analytic}});
  await tx.pdvStopa.create({data:{agencija_id:agency.id,sifra:'R21',naziv:'PDV21',procenat:'21'}});
  for(const [field,smjer,konto]of [['UKUPAN_IZNOS','D','2010'],['OSNOVICA_R21','P','6000'],['PDV_R21','P','2600']])await tx.racunKontiranjePravilo.create({data:{racun_vrsta_id:type.id,polje_sifra:field,polje_naziv:field,smjer,konto_izvor:'FIXED',sifra_konta:konto}});
  const {encryptSepCredentials}=sourceLoader({'server-only':{}})('src/lib/sep-secrets.ts');
  const cert=await tx.agencijaSepSertifikat.create({data:{agencija_id:agency.id,korisnik_id:user.id,naziv:'Synthetic test credential',sifrovani_podaci:encryptSepCredentials({pfx:'c3ludGhldGlj',password:'test-only',jmbg:'1111111111111'},`${agency.id}:${user.id}`)}});
  const config=await tx.sepAutomatikaPodesavanje.create({data:{agencija_id:agency.id,firma_id:firm.id,sertifikat_id:cert.id,racun_vrsta_id:type.id,aktivna:true,created_at:date('2026-06-02'),updated_at:date('2026-06-02')}});
  let interruptOnCall=0,count=2,maprCalls=0,sepCalls=0,postingFailure=true,replaceCertificate=false,auditFailure=false,inFlight=0,maxInFlight=0;
  const allowedPibs=new Set([firm.pib]);
  const buffers=[],order=[];
  const jikr=i=>'11111111-2222-4333-8444-'+String(i+1).padStart(12,'0');
  const excel=(to)=>{
    const book=XLSX.utils.book_new();const rows=Array.from({length:count},(_,i)=>({JIKR:jikr(i),Status:'CORRECT','IKOF računa':String(i+1).padStart(32,'A'),'Datum fiskalizovanja':`${to} 12:00:00`,'Redni broj':i+1,'Kod poslovne jedinice':'bu','ENU kod':'cr','Ukupna cijena (€)':121,'Ime kupca':'Buyer fixture','PIB kupca':'87654321'}));
    // A stable date for all repeated June month-to-date snapshots.
    rows.forEach(r=>r['Datum fiskalizovanja']=`${to.slice(0,7)}-12 12:00:00`);
    XLSX.utils.book_append_sheet(book,XLSX.utils.json_to_sheet(rows),'SEP');return XLSX.write(book,{type:'buffer',bookType:'xlsx'});
  };
  const warnings=[];let transient=false,failMail=false;
  const mocks={'@/lib/email':{sendSepWarning:async(...args)=>{warnings.push(args);if(failMail)throw Error('SMTP');}},'@/lib/auth':{getCurrentUser:async()=>user,isDirectFiscalTenantUser:()=>false},'server-only':{},'@/lib/prisma':{prisma:transactionProxy(tx)}};
  const basePrisma=mocks['@/lib/prisma'].prisma;
  mocks['@/lib/prisma'].prisma=new Proxy(basePrisma,{get(target,key){if(key!=='sepAutomatikaPodesavanje')return target[key];return new Proxy(target[key],{get(delegate,method){if(method!=='findMany')return delegate[method];return args=>delegate.findMany({...args,where:{...args.where,agencija_id:agency.id}});}});}});
  const realLoad=sourceLoader(mocks),realPosting=realLoad('src/lib/invoice-book-posting.ts').postInvoiceBookInContext,realAudit=realLoad('src/lib/audit.ts').auditLogInTransaction;
  mocks['@/lib/sep-client']={downloadSepExcel:async(credentials,pib,from,to)=>{
    if(transient && pib===firm.pib)throw new mocks['@/lib/sep-client'].SepError('TIMEOUT','čitanje računa');
    assert.equal(credentials.jmbg,'1111111111111');assert(allowedPibs.has(pib));assert.equal(from,`${to.slice(0,7)}-01`);sepCalls++;order.push('start:'+pib);inFlight++;maxInFlight=Math.max(maxInFlight,inFlight);await tx.$queryRaw`SELECT pg_sleep(0.01)::text`;
    const bytes=excel(to);buffers.push(bytes);order.push('end:'+pib);inFlight--;
    if(replaceCertificate)await tx.agencijaSepSertifikat.update({where:{id:cert.id},data:{updated_at:new Date(Date.now()+10000)}});
    return {excel:bytes,count};
  },SepError:class SepError extends Error{constructor(code,step){super(code);this.code=code;this.step=step;}}};
  mocks['@/lib/invoice-book-posting']={postInvoiceBookInContext:async(...args)=>{if(postingFailure)throw Error('SIMULATED_CRASH_BEFORE_POST');return realPosting(...args);}};
  mocks['@/lib/audit']={auditLogInTransaction:async(t,input)=>{if(auditFailure&&input.akcija==='sep_auto_import')throw Error('SIMULATED_AUDIT_FAILURE');return realAudit(t,input);}};
  global.fetch=async(url,options)=>{
    assert.equal(url,'https://mapr.tax.gov.me/ic/api/verifyInvoice');maprCalls++;
    if(maprCalls===interruptOnCall)await tx.agencijaSepSertifikat.update({where:{id:cert.id},data:{updated_at:new Date(Date.now()+10000)}});
    const q=new URLSearchParams(options.body),iic=q.get('iic');const ordinal=Number(iic.replace(/^A+/,''));
    assert.equal(q.get('dateTimeCreated'),'2026-06-12T10:00:00Z','SEP UTC timestamps must reach MAPR without fractional seconds');
    return {ok:true,json:async()=>({iic,fic:'FIC',seller:{name:'Seller',idNum:q.get('tin')},buyer:{name:'Buyer fixture',idNum:'87654321'},dateTimeCreated:'2026-06-12T12:00:00+02:00',invoiceNumber:`bu/${ordinal}/2026/cr`,sameTaxes:[{vatRate:21,priceBeforeVat:100,vatAmount:21}],totalPrice:121})};
  };
  const load=sourceLoader(mocks),automation=load('src/lib/sep-automation.ts');
  await tx.$executeRawUnsafe('SAVEPOINT sep_group');
  {
    await load('src/lib/invoice-books.ts').ensureDefaultInvoiceBookTypes(firm.id,agency.id,user.id);
    const tape=await tx.racunVrsta.findFirstOrThrow({where:{firma_id:firm.id,sifra:'KIF_TRAKA',sistemska:true}});
    const scope={agencija_id:agency.id,firma_id:firm.id,poslovna_godina_id:year.id};
    const regular=await tx.kifBook.create({data:{...scope,racun_vrsta_id:type.id,mjesec:6,redni_broj:1,
      internal_kif_number:'TAPE',kif_date:date('2026-06-30')}});
    const buyer=await tx.komitent.create({data:{scope:'AGENCY',agencija_id:agency.id,naziv:'Pazar'}});
    await tx.kifEntry.create({data:{...scope,kif_book_id:regular.id,kupac_id:buyer.id,entry_kind:'PAZAR',redni_broj:1,
      pazar_period_type:'DAILY',pazar_period_from:date('2026-06-12'),pazar_period_to:date('2026-06-12'),
      internal_kif_number:'PAZAR',customer_invoice_number:'TAPE',invoice_date:date('2026-06-12'),
      total_gross:'242',total_base:'200',total_output_vat:'42',payment_status:'PAID',
      tax_lines:{create:{vat_rate_code:'R21',vat_rate_name:'21%',vat_rate_percent:21,tax_base:200,output_vat_amount:42,total_with_vat:242}}}});
    const cfg=await tx.sepAutomatikaPodesavanje.update({where:{id:config.id},data:{racun_vrsta_id:tape.id}});
    const calculate=()=>load('src/lib/pdv-service.ts').calculatePdvReturn({
      agencijaId:agency.id,firmaId:firm.id,poslovnaGodinaId:year.id,godina:2026,mjesec:6},tx);
    const before=await calculate();
    assert.equal(Number(before.totals.totalOutput),42);
    postingFailure=false;
    const imported=await automation.processSepAutomationCompany(cfg,'2026-06-13');
    assert.deepEqual(imported.greske,[]);
    assert.deepEqual([imported.uvezeno,imported.proknjizeno],[2,2]);
    const again=await automation.processSepAutomationCompany(cfg,'2026-06-14');
    assert.deepEqual([again.duplikati,again.uvezeno,again.proknjizeno],[2,0,0]);
    const entries=await tx.kifEntry.findMany({where:{...scope,kif_book:{racun_vrsta_id:tape.id}},include:{tax_lines:true}});
    assert.equal(entries.length,2);
    for(const e of entries){
      assert.deepEqual([e.payment_status,e.posting_status,Number(e.total_gross),Number(e.total_base),Number(e.total_output_vat),e.tax_lines.length],
        ['UNPAID','POSTED',121,0,0,0]);
      const lines=await tx.stavkaNaloga.findMany({where:{kif_entry_id:e.id},include:{firma_konto:true},orderBy:{redni_broj:'asc'}});
      assert.deepEqual(lines.map(l=>[l.firma_konto.sifra,Number(l.duguje),Number(l.potrazuje),l.komitent_id]),
        [['2020',121,0,e.kupac_id],['2419',0,121,null]]);
    }
    assert.deepEqual((await calculate()).rows,before.rows);
    console.log('PASS KIF_TRAKA: SEP with pazar, 2020/2419, no VAT or revenue, replay safe');
  }
  await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT sep_group');
  postingFailure=true;maprCalls=0;
  count=4;interruptOnCall=2;
  const interrupted=await automation.processSepAutomationCompany(config,'2026-06-13');
  assert(interrupted.greske.length);
  assert.deepEqual([interrupted.uvezeno,interrupted.proknjizeno,maprCalls],[1,0,2]);
  assert.equal(await tx.kifEntry.count({where:{firma_id:firm.id}}),1);
  await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT sep_group');
  interruptOnCall=0;maprCalls=0;
  count=12;postingFailure=false;
  const grouped=await automation.processSepAutomationCompany(config,'2026-06-13');
  assert.deepEqual([grouped.uvezeno,grouped.proknjizeno,maprCalls],[12,12,12]);
  const repeated=await automation.processSepAutomationCompany(config,'2026-06-14');
  assert.deepEqual([repeated.duplikati,repeated.uvezeno,repeated.proknjizeno,maprCalls],[12,0,0,12]);
  await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT sep_group');
  count=2;postingFailure=true;maprCalls=0;
  let r=await automation.processSepAutomationCompany(config,'2026-06-13');
  assert.equal(r.uvezeno,2);assert.equal(r.proknjizeno,0);assert(r.greske.length);
  assert.equal(await tx.kifEntry.count({where:{firma_id:firm.id,posting_status:'UNPOSTED',sep_automation:true}}),2);
  assert.equal(await tx.nalog.count({where:{firma_id:firm.id}}),0,'interrupted run must not create a draft journal');
  assert.equal(maprCalls,2);
  postingFailure=false;r=await automation.processSepAutomationCompany(config,'2026-06-14');
  assert.equal(r.duplikati,2);assert.equal(r.proknjizeno,2);assert.equal(maprCalls,2,'recovery must skip MAPR for persisted IKOFs');
  const journal=await tx.nalog.findFirstOrThrow({where:{firma_id:firm.id}});
  assert.equal(journal.status,'POSTED');assert.equal(journal.datum.toISOString().slice(0,10),'2026-06-30');
  const originalLines=await tx.stavkaNaloga.findMany({where:{nalog_id:journal.id},orderBy:{redni_broj:'asc'}});
  // Exercise the actual downloader, parser, MAPR selection and journal together.
  await tx.$executeRawUnsafe('SAVEPOINT direct_sep');
  {
    const directMocks={...mocks};
    delete directMocks['@/lib/sep-client'];
    let short=true,previews=0,exports=0;
    const {SepError}=realLoad('src/lib/sep-transport.ts');
    directMocks['@/lib/sep-transport']={SepError,withSepTransport:async(e,p,k,run)=>run(async(path,data)=>{
      if(path.startsWith('/eficg/api/check')||path==='/kickstart/login')return true;
      if(path.endsWith('/tables')){
        assert.equal(data.page,1);assert.equal(data.perPage,10);previews++;
        return [{rowCount:27,exportExcelFromBackend:true,tableColumns:[{columnName:'IVS_FIC'}],
          tableRows:Array.from({length:10},(_,i)=>({tableRowCells:[
            {columnName:'IVS_FIC',value:jikr(i)},{columnName:'IVS_FISCAL_DATE',valueDisplay:'12.06.2026 12:00:00'}
          ]}))}];
      }
      if(path.endsWith('/getI18n'))return {locales:{ME:{'INVOICES_FIS.IVS_FIC':'JIKR'}}};
      assert.equal(path,'/eficg/api/getExcel');assert.equal(data.filterColumnDataList[0].value,'01.06.2026-14.06.2026');
      exports++;count=short?26:27;const bytes=excel('2026-06-14');buffers.push(bytes);return bytes;
    })};
    const direct=sourceLoader(directMocks)('src/lib/sep-automation.ts');
    const processAt=time=>direct.processSepAutomationCompany(config,'2026-06-15',async()=>{},()=>new Date('2026-06-15T'+time+'Z'));
    const incomplete=await processAt('02:00:00');
    assert.match(incomplete.greske[0],/EXCEL_ROW_COUNT_MISMATCH/);
    const scheduled=await tx.sepAutomatikaObrada.findFirstOrThrow({where:{firma_id:firm.id,dan:date('2026-06-15')}});
    assert.equal(scheduled.status,'PENDING');assert.equal(scheduled.sljedeci_pokusaj.toISOString(),'2026-06-15T02:15:00.000Z');
    assert.equal(maprCalls,2);assert.equal(await tx.kifEntry.count({where:{firma_id:firm.id}}),2);
    short=false;
    const recovered=await processAt('02:15:00');
    assert.deepEqual(recovered.greske,[]);assert.equal(recovered.preuzeto,27);
    assert.equal(recovered.duplikati,2);assert.equal(recovered.uvezeno,25);assert.equal(recovered.proknjizeno,25);
    const replay=await processAt('03:00:00');
    assert.equal(replay.duplikati,27);assert.equal(replay.uvezeno,0);assert.equal(replay.proknjizeno,0);
    assert.equal(previews,3);assert.equal(exports,3);assert.equal(maprCalls,27);
    assert.equal(await tx.kifEntry.count({where:{firma_id:firm.id,journal_id:journal.id,posting_status:'POSTED'}}),27);
    assert.equal(await tx.nalog.count({where:{firma_id:firm.id}}),1);
    const balance=await tx.stavkaNaloga.aggregate({where:{nalog_id:journal.id},_sum:{duguje:true,potrazuje:true}});
    assert.equal(balance._sum.duguje.toString(),'3267');assert.equal(balance._sum.potrazuje.toString(),'3267');
    console.log('PASS direct SEP: short workbook rejected, recovered 27 invoices, 25 new, same balanced journal, no replay duplicates');
  }
  await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT direct_sep');
  maprCalls=2;
  count=3;r=await automation.processSepAutomationCompany(config,'2026-06-15');
  assert.equal(r.uvezeno,1);assert.equal(r.proknjizeno,1);assert.equal(r.duplikati,2);assert.equal(maprCalls,3);
  assert.equal(await tx.kifBook.count({where:{firma_id:firm.id}}),1);assert.equal(await tx.nalog.count({where:{firma_id:firm.id}}),1);
  assert.equal((await tx.nalog.findUniqueOrThrow({where:{id:journal.id}})).status,'POSTED');
  assert.deepEqual(await tx.stavkaNaloga.findMany({where:{id:{in:originalLines.map(l=>l.id)}},orderBy:{redni_broj:'asc'}}),originalLines);
  const sums=await tx.stavkaNaloga.aggregate({where:{nalog_id:journal.id},_sum:{duguje:true,potrazuje:true}});
  assert.equal(sums._sum.duguje.toString(),'363');assert.equal(sums._sum.potrazuje.toString(),'363');
  const customer=await tx.stavkaNaloga.aggregate({where:{nalog_id:journal.id,firma_konto:{sifra:'2010'},nalog:{status:'POSTED'}},_sum:{duguje:true}});assert.equal(customer._sum.duguje.toString(),'363');
  assert(buffers.every(b=>b.every(value=>value===0)),'all downloaded Excel buffers must be discarded/zeroed');
  await tx.nalog.update({where:{id:journal.id},data:{status:'DRAFT'}});
  r=await automation.processSepAutomationCompany(config,'2026-06-15');assert(r.greske.some(e=>e.includes('nije proknjižen')));assert.equal((await tx.nalog.findUniqueOrThrow({where:{id:journal.id}})).status,'DRAFT');
  await tx.nalog.update({where:{id:journal.id},data:{status:'POSTED'}});
  count=4;const period=await tx.pdvPeriod.create({data:{agencija_id:agency.id,firma_id:firm.id,poslovna_godina_id:year.id,mjesec:6,datum_od:date('2026-06-01'),datum_do:date('2026-06-30'),status:'LOCKED'}});
  r=await automation.processSepAutomationCompany(config,'2026-06-16');assert(r.greske.some(e=>e.includes('zaključan')),JSON.stringify(r));assert.equal(maprCalls,3);assert.equal(await tx.kifEntry.count({where:{firma_id:firm.id}}),3);
  await tx.pdvPeriod.update({where:{id:period.id},data:{status:'OPEN'}});
  auditFailure=true;r=await automation.processSepAutomationCompany(config,'2026-06-17');auditFailure=false;
  assert(r.greske.length);assert.equal(await tx.kifEntry.count({where:{firma_id:firm.id}}),3,'audit failure rolls back invoice');
  replaceCertificate=true;const before=maprCalls;r=await automation.processSepAutomationCompany(config,'2026-06-18');replaceCertificate=false;
  assert(r.greske.length);assert.equal(maprCalls,before,'replacement after SEP read must block MAPR/import');
  await tx.agencijaSepSertifikat.update({where:{id:cert.id},data:{updated_at:cert.updated_at}});
  await tx.korisnik.update({where:{id:user.id},data:{aktivan:false}});const remoteBefore=sepCalls;await assert.rejects(()=>automation.processSepAutomationCompany(config,'2026-06-19'),/Automatizacija/);assert.equal(sepCalls,remoteBefore);
  await tx.korisnik.update({where:{id:user.id},data:{aktivan:true}});
  // A local source invoice must never be re-posted through SEP.
  const sourceIic='A'.repeat(31)+'4';
  await tx.fiskalniIzlazniRacun.create({data:{agencija_id:agency.id,firma_id:firm.id,poslovna_godina_id:year.id,broj:1,interni_broj:'LOCAL-4',kupac_id:(await tx.komitent.findFirstOrThrow({where:{pib:'87654321'}})).id,broj_racuna:'LOCAL-4',datum_racuna:date('2026-06-12'),datum_prometa:date('2026-06-12'),iic:sourceIic,status:'FISCALIZED'}});
  r=await automation.processSepAutomationCompany(config,'2026-06-20');assert(r.greske.some(e=>e.includes('izvorni dokument')));assert.equal(maprCalls,before);
  console.log('PASS SEP company: memory-only Excel, IKOF preflight, recovery, first POSTED journal, append, balances, locks, revocation, audit rollback, local-source protection');
  // An older, non-canonical IKOF must still be detected inside the KIF transaction.
  await tx.fiskalniIzlazniRacun.updateMany({where:{firma_id:firm.id,iic:sourceIic},data:{iic:' '+sourceIic.toLowerCase()+' '}});
  r=await automation.processSepAutomationCompany(config,'2026-06-20');
  assert(r.greske.length);assert.equal(r.uvezeno,0);assert.equal(r.proknjizeno,0);
  assert.equal(await tx.kifEntry.count({where:{firma_id:firm.id}}),3);
  await tx.fiskalniIzlazniRacun.updateMany({where:{firma_id:firm.id},data:{iic:sourceIic}});
  // Run the actual scheduler over two isolated firms; every remote call must be sequential.
  const other=await tx.firma.create({data:{agencija_id:agency.id,naziv:'Second SEP fixture',pib:'22345678'}});allowedPibs.add(other.pib);
  await tx.poslovnaGodina.create({data:{firma_id:other.id,godina:2026,datum_od:date('2026-01-01'),datum_do:date('2026-12-31')}});
  const otherType=await tx.racunVrsta.create({data:{agencija_id:agency.id,firma_id:other.id,dokument_tip:'KIF',sifra:'SEP',naziv:'SEP'}});
  for(const account of await tx.firmaKonto.findMany({where:{firma_id:firm.id}}))await tx.firmaKonto.create({data:{firma_id:other.id,sifra:account.sifra,naziv:account.naziv,tip_konta:'analiticko',analitika_obavezna:account.analitika_obavezna}});
  await tx.agencijaKnjizenjeTemplate.create({data:{agencija_id:agency.id,firma_id:firm.id}});
  await tx.sepAutomatikaPodesavanje.create({data:{agencija_id:agency.id,firma_id:other.id,sertifikat_id:cert.id,racun_vrsta_id:otherType.id,aktivna:true,created_at:date('2026-06-02'),updated_at:date('2026-06-02')}});
  await enable(other.id);
  order.length=0;const queueMaprBefore=maprCalls;await automation.runDailySepAutomation(new Date('2026-06-21T02:00:00Z'));
  assert.equal(maxInFlight,1);assert.equal(order.length,4);assert(order[0].startsWith('start:'));assert.equal(order[1],order[0].replace('start:','end:'));assert.equal(order[3],order[2].replace('start:','end:'));
  assert.equal(maprCalls,queueMaprBefore+4,'the same IKOFs in a different firm must not be skipped');
  assert.equal(await tx.kifEntry.count({where:{firma_id:other.id}}),4);assert.equal(await tx.nalog.count({where:{firma_id:other.id,status:'POSTED'}}),1);
  const queueCalls=sepCalls;await automation.runDailySepAutomation(new Date('2026-06-21T03:00:00Z'));assert.equal(sepCalls,queueCalls,'completed day must not run again');
  await tx.sepAutomatikaObrada.update({where:{firma_id_dan:{firma_id:other.id,dan:date('2026-06-21')}},data:{status:'RUNNING'}});
  await automation.runDailySepAutomation(new Date('2026-06-21T03:30:00Z'));
  assert.equal(maprCalls,queueMaprBefore+4,'unfinished RUNNING work resumes without MAPR duplicates');assert.equal(await tx.nalog.count({where:{firma_id:other.id}}),1);
  await tx.sepAutomatikaPodesavanje.update({where:{id:config.id},data:{updated_at:new Date('2026-06-22T06:00:00Z')}});
  await automation.runDailySepAutomation(new Date('2026-06-22T08:00:00Z'));
  assert.equal(await tx.sepAutomatikaObrada.count({where:{firma_id:firm.id,dan:date('2026-06-22')}}),0,'new settings after 04:00 start next night');
  const whereDay=day=>({firma_id_dan:{firma_id:firm.id,dan:date('2026-06-'+day)}});
  const job=day=>tx.sepAutomatikaObrada.findUniqueOrThrow({where:whereDay(day)});
  const tick=(day,time)=>automation.runDailySepAutomation(new Date('2026-06-'+day+'T'+time+':00Z'));
  transient=true;
  await tick(23,'02:00');
  assert.equal((await job(23)).sljedeci_pokusaj.toISOString(),'2026-06-23T02:15:00.000Z');
  await tick(23,'02:14');assert.equal((await job(23)).pokusaji,1);
  for(const time of ['02:15','03:00','04:00','05:00'])await tick(23,time);
  assert.equal((await job(23)).pokusaji,5);assert.equal(warnings.length,0);
  await tick(23,'06:00');await tick(23,'06:01');
  const failed=await job(23);
  assert.equal(failed.pokusaji,6);assert.equal(failed.status,'REVIEW');assert.equal(failed.sljedeci_pokusaj,null);
  assert.equal(failed.obavjestenje,'SENT');assert.equal(warnings.length,1);assert.equal(warnings[0][0],user.email);
  const events=await tx.auditLog.findMany({where:{firma_id:firm.id,entitet_id:failed.id,akcija:'AUTO_SEP_RUN'}});
  assert.equal(events.length,6);assert(events.every(e=>e.nova_vrijednost.pocetak&&e.nova_vrijednost.kraj&&!e.nova_vrijednost.rucno&&e.nova_vrijednost.korak==='čitanje računa'));
  failMail=true;await tick(24,'06:00');assert.equal((await job(24)).obavjestenje,'READY');
  failMail=false;await tick(24,'06:16');assert.equal((await job(24)).obavjestenje,'SENT');assert.equal((await job(24)).pokusaji,1);
  await tick(25,'02:00');transient=false;
  const officeNumber='bu/4/2026/cr';
  const source=await tx.fiskalniIzlazniRacun.findFirstOrThrow({where:{firma_id:firm.id,iic:sourceIic}});
  await tx.fiskalniIzlazniRacun.update({where:{id:source.id},data:{
    broj_racuna:officeNumber,official_invoice_number:officeNumber,fiscal_environment:'Production',fiscal_status:'Fiscalized',
    fiscal_api_invoice_id:randomUUID(),jikr:randomUUID(),status:'FINALIZED',kif_status:'NOT_REQUIRED',fiskalizacija_rezim:'SUMMA',
    ukupno_osnovica:100,ukupno_izlazni_pdv:21,ukupno_sa_pdv:120,
    poreske_stavke:{create:{vat_rate_code:'R21',vat_rate_name:'PDV21',vat_rate_percent:21,tax_base:100,output_vat_amount:21,total_with_vat:121}}
  }});
  await tick(25,'02:15');
  assert.equal((await job(25)).status,'REVIEW');assert.match((await job(25)).rezultat.greske[0],/LOCAL-4.*OFFICE/);
  assert.equal((await job(25)).sljedeci_pokusaj,null);
  const opt=await tx.sepAutomatikaPodesavanje.update({where:{id:config.id},data:{office_bez_naloga:true,updated_at:date('2026-06-23')}});
  r=await automation.processSepAutomationCompany(opt,'2026-06-25');assert.equal(r.uvezeno,0);assert.match(r.greske[0],/iznos/);
  await tx.fiskalniIzlazniRacun.update({where:{id:source.id},data:{ukupno_sa_pdv:121}});
  // A manual transfer must remain manual even if the scheduler runs before posting.
  await tx.$executeRawUnsafe('SAVEPOINT office_manual');
  const manualKif=sourceLoader({...mocks,
    'next/navigation':{redirect:url=>{throw Error('REDIRECT:'+url);}},'next/cache':{revalidatePath(){}},
    '@/lib/auth':{...mocks['@/lib/auth'],requireAnyRole:async()=>user},
    '@/lib/permissions':{hasPermission:async()=>true,requirePermissionForUser:async()=>{}},
    '@/lib/work-context':{readWorkContext:async()=>({firmaId:firm.id,poslovnaGodinaId:year.id})}
  })('src/app/agencija/racuni/actions.ts');
  const selection=new FormData();
  selection.set('kif_book_id',(await tx.kifBook.findFirstOrThrow({where:{firma_id:firm.id,racun_vrsta_id:type.id}})).id);
  selection.set('fiscal_invoice_id',source.id);
  await assert.rejects(manualKif.importFiscalInvoicesToKif(selection),/REDIRECT:.*kif_fiskalni_preuzeti/);
  r=await automation.processSepAutomationCompany(opt,'2026-06-25');
  assert.deepEqual(r.greske,[]);assert.equal(r.duplikati,4);assert.equal(r.uvezeno,0);assert.equal(r.proknjizeno,0);
  assert.equal(await tx.kifEntry.count({where:{firma_id:firm.id,source_id:source.id,posting_status:'UNPOSTED',sep_automation:false}}),1);
  await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT office_manual');
  await tx.fiskalniIzlazniRacun.update({where:{id:source.id},data:{status:'WAITING_KIF',kif_status:'WAITING_KIF'}});
  r=await automation.processSepAutomationCompany(opt,'2026-06-25');
  assert.deepEqual(r.greske,[]);assert.equal(r.uvezeno,1);assert.equal(r.proknjizeno,1);
  await assert.rejects(manualKif.importFiscalInvoicesToKif(selection),/REDIRECT:.*kif_fiskalni_greska/);
  assert.equal(await tx.kifEntry.count({where:{firma_id:firm.id,source_id:source.id}}),1);
  await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT office_manual');
  console.log('PASS manual → SEP and SEP → manual, no duplicate or automatic posting of a manual row');
  transient=true;await tick(26,'02:00');transient=false;await tick(26,'02:15');await tick(26,'06:01');
  const ok=await job(26);assert.equal(ok.status,'DONE',JSON.stringify(ok.rezultat));assert.equal(ok.pokusaji,2);
  assert.equal(ok.rezultat.uvezeno,1);assert.equal(ok.rezultat.proknjizeno,1);assert.equal(warnings.length,3);
  const linked=await tx.fiskalniIzlazniRacun.findUniqueOrThrow({where:{id:source.id},include:{kif_entry:true}});
  assert.equal(linked.kif_status,'IMPORTED');assert.equal(linked.kif_entry.source_id,source.id);
  assert.equal(linked.kif_entry.journal_id,journal.id);assert.equal(linked.kif_entry.posting_status,'POSTED');
  const final=await tx.stavkaNaloga.aggregate({where:{nalog_id:journal.id},_sum:{duguje:true,potrazuje:true}});
  assert.equal(String(final._sum.duguje),'484');assert.equal(String(final._sum.potrazuje),'484');
  r=await automation.processSepAutomationCompany(opt,'2026-06-26');assert.equal(r.duplikati,4);assert.equal(r.proknjizeno,0);
  await tx.korisnik.update({where:{id:user.id},data:{email:null}});
  transient=true;await tick(27,'06:00');transient=false;
  assert.equal((await job(27)).obavjestenje,'NO_EMAIL');assert.equal(warnings.length,3);
  await tx.korisnik.update({where:{id:user.id},data:{email:user.email}});
  console.log('PASS six slots, no early repeat, mail dedup and SMTP retry, history, OFFICE opt-in, mismatch, linking, balanced posting, idempotency');
  mocks['@/lib/prisma'].prisma=basePrisma;
  assert.equal(await tx.racunKontiranjePravilo.count({where:{racun_vrsta_id:otherType.id}}),0);
  console.log('PASS actual queue: two firms sequentially, template-only KIF scheme + journal type, no copied settings, per-firm IKOF scope, completed-day skip, RUNNING recovery');
  // Actual settings actions: optimistic concurrency, tenant/type validation, opt-in and retries.
  mocks['@/lib/sep-context']={getSepCompany:async expected=>{if(expected!==firm.id)throw Error('CONTEXT_CHANGED');return {user,agencyId:agency.id,firm,scope:`${agency.id}:${user.id}`};}};
  mocks['next/cache']={revalidatePath(){}};mocks['next/navigation']={redirect:url=>{throw Error('REDIRECT:'+url);}};
  const actions=sourceLoader(mocks)('src/app/agencija/podesavanja/sep-automatika/actions.ts');
  const form=values=>{const data=new FormData();for(const[k,v]of Object.entries(values))data.set(k,String(v));return data;};
  const reply=async(action,values)=>{try{await action(form(values));throw Error('MISSING_REDIRECT');}catch(e){if(!e.message.startsWith('REDIRECT:'))throw e;return e.message;}};
  const inputs={firma_id:firm.id,revizija:1,sertifikat_id:cert.id,racun_vrsta_id:type.id,aktivna:'on'};
  assert.match(await reply(actions.saveSepAutomation,{...inputs,revizija:0}),/revizija/);
  assert.match(await reply(actions.saveSepAutomation,{...inputs,sertifikat_id:randomUUID()}),/podaci/);
  assert.match(await reply(actions.saveSepAutomation,{...inputs,racun_vrsta_id:otherType.id}),/podaci/);
  await assert.rejects(()=>actions.saveSepAutomation(form({...inputs,firma_id:other.id})),/CONTEXT_CHANGED/);
  assert.match(await reply(actions.saveSepAutomation,{...inputs,aktivna:''}),/sacuvano/);
  assert.equal((await tx.sepAutomatikaPodesavanje.findUniqueOrThrow({where:{firma_id:firm.id}})).aktivna,false);
  assert.match(await reply(actions.saveSepAutomation,{...inputs,revizija:2}),/sacuvano/);
  assert.match(await reply(actions.retrySepAutomation,{firma_id:firm.id}),/zakazano/);
  const today=load('src/lib/sep-automation-policy.ts').sepAutomationDay().day;
  await tx.sepAutomatikaObrada.update({where:{firma_id_dan:{firma_id:firm.id,dan:date(today)}},data:{status:'RUNNING'}});
  assert.match(await reply(actions.retrySepAutomation,{firma_id:firm.id}),/u_toku/);
  assert.match(await reply(actions.retrySepAutomation,{firma_id:firm.id,dan:'2026-06-16'}),/zakazano/);
  assert.equal((await tx.sepAutomatikaObrada.findUniqueOrThrow({where:{firma_id_dan:{firma_id:firm.id,dan:date('2026-06-16')}}})).status,'PENDING');
  assert.equal((await job(16)).rucno,true);
  await automation.processSepAutomationCompany(await tx.sepAutomatikaPodesavanje.findUniqueOrThrow({where:{id:config.id}}),'2026-06-16');
  const manual=await tx.auditLog.findMany({where:{entitet_id:(await job(16)).id,akcija:'AUTO_SEP_RUN'}});
  assert(manual.some(e=>e.nova_vrijednost.rucno===true));
  console.log('PASS settings actions: revision, wrong certificate/type/context, opt-in, current/old retry, running-job protection');
  const purge=load('src/lib/company-purge.ts').purgeCompanyData;
  await purge(tx,{agencijaId:agency.id,firmaId:firm.id,potvrdaNaziva:firm.naziv,korisnikId:user.id});
  assert.equal(await tx.sepAutomatikaPodesavanje.count({where:{firma_id:firm.id}}),0);assert.equal(await tx.sepAutomatikaObrada.count({where:{firma_id:firm.id}}),0);
  assert.equal(await tx.agencijaSepSertifikat.count({where:{id:cert.id}}),1,'purge must retain agency-owned certificate');
  console.log('PASS SEP company purge: settings/results before company/type; certificate retained');
  throw rollback;
 },{timeout:120000});
}catch(error){if(error!==rollback)throw error;}
finally{global.fetch=originalFetch;if(originalKey===undefined)delete process.env.SEP_ENCRYPTION_KEY;else process.env.SEP_ENCRYPTION_KEY=originalKey;if(originalFlag===undefined)delete process.env.SEP_AUTOMATION_ENABLED;else process.env.SEP_AUTOMATION_ENABLED=originalFlag;}
try{
 const automation=sourceLoader({'server-only':{},'@/lib/prisma':{prisma:db}})('src/lib/sep-automation.ts');
 let release,ready;const released=new Promise(resolve=>{release=resolve;}),started=new Promise(resolve=>{ready=resolve;});
 const first=automation.withSepAutomationLock(async alive=>{await alive();ready();await released;});
 await Promise.race([started,new Promise((_,reject)=>setTimeout(()=>reject(Error('LOCK_TIMEOUT')),8000))]);
 let overlapped=false;assert.equal(await automation.withSepAutomationLock(async()=>{overlapped=true;}),false);assert.equal(overlapped,false);
 release();assert.equal(await first,true);assert.equal(await automation.withSepAutomationLock(async()=>{}),true);
 console.log('PASS real PostgreSQL global lock: parallel process rejected, lock released after completion');
}finally{await db.$disconnect();}
})().catch(async error=>{console.error(error);await db.$disconnect();process.exitCode=1;});
