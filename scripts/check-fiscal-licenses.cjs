/* eslint-disable @typescript-eslint/no-require-imports -- Rollback-only regression; Fiscal API is mocked. */
const assert=require('node:assert/strict');const {randomUUID}=require('node:crypto');const {PrismaClient}=require('@prisma/client');
const url = new URL(process.env.DATABASE_URL);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && /_(test|check)(_|$)/.test(url.pathname));
process.env.SUBSCRIPTION_FISCAL_ENFORCEMENT = "true";
const volume = process.argv.includes("--500");
if (volume) process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT = "true";
const {mock} = require("node:test");
mock.timers.enable({ apis: ['Date'], now: new Date('2026-10-14T10:00:00Z') });
const {sourceLoader,transactionProxy}=require('../tests/helpers/source-loader.cjs');const db=new PrismaClient();const rollback=Error('ROLLBACK');
(async()=>{try{await db.$transaction(async tx=>{
 const agency=await tx.agencija.create({data:{naziv:'QA licenses'}}),firm=await tx.firma.create({data:{agencija_id:agency.id,naziv:'QA licenses',pib:'12345678',pdv_obveznik:true}});
 const year=await tx.poslovnaGodina.create({data:{firma_id:firm.id,godina:2026,datum_od:new Date('2026-01-01'),datum_do:new Date('2026-12-31')}});
 const user=await tx.korisnik.create({data:{agencija_id:agency.id,korisnicko_ime:randomUUID(),lozinka_hash:'disabled',rola:'admin_agencije'}});
 const buyer=await tx.komitent.create({data:{agencija_id:agency.id,firma_id:firm.id,scope:'COMPANY',naziv:'QA buyer',pib:'87654321'}});
 const unit=await tx.jedinicaMjere.create({data:{sifra:randomUUID(),naziv:'komad',oznaka:'kom'}}),vat=await tx.pdvStopa.create({data:{agencija_id:agency.id,sifra:'S21',naziv:'21%',procenat:'21'}});
 const item=await tx.artikal.create({data:{agencija_id:agency.id,firma_id:firm.id,sifra:'1',naziv:'Goods',jedinica_mjere_id:unit.id,pdv_stopa_id:vat.id,usluga:false,prati_zalihe:true}});
 const wh=await tx.magacin.create({data:{agencija_id:agency.id,firma_id:firm.id,sifra:'1',naziv:'QA'}});
 const stock=await tx.stanjeZaliha.create({data:{agencija_id:agency.id,firma_id:firm.id,poslovna_godina_id:year.id,magacin_id:wh.id,artikal_id:item.id,kolicina:'10',prosjecna_nabavna_cijena:'20',nabavna_vrijednost:'200'}});
 const remoteCompany=randomUUID();await tx.fiscalCompanyLink.create({data:{agencija_id:agency.id,firma_id:firm.id,fiscal_api_company_id:remoteCompany,fiscal_environment:'Test',onboarding_status:'TEST_ACTIVE'}});
 let creates=0,sends=0,failResponse=false;const remote=new Map(),keys=new Map();
 class ApiError extends Error{constructor(code,message){super(message);this.code=code}}
 const fiscal={getCompany:async()=>({data:{id:remoteCompany,tin:firm.pib,isActive:true,environment:'Test'}}),getReadiness:async()=>({data:{isReady:true}}),listBusinessUnits:async()=>({data:[{id:'u',isActive:true}]}),listDevices:async()=>({data:[{id:'d',businessUnitId:'u',isActive:true}]}),listOperators:async()=>({data:[{id:'o',isActive:true}]}),
  createInvoice:async(payload,key)=>{if(keys.has(key))return {data:remote.get(keys.get(key))};creates++;const id=randomUUID();const data={...payload,id,status:'ReadyForFiscalization',officialInvoiceNumber:`TEST-${creates}`,totalGrossAmount:payload.items.reduce((s,i)=>s+i.quantity*i.unitPrice-i.discountAmount,0),items:payload.items.map(i=>({...i,id:randomUUID()}))};remote.set(id,data);keys.set(key,id);return {data}},
  createInvoiceStorno:async(originalInvoiceId,payload)=>{
    const source=remote.get(originalInvoiceId),id=randomUUID();
    const data={...payload,id,originalInvoiceId,companyId:remoteCompany,totalGrossAmount:-source.totalGrossAmount,officialInvoiceNumber:'ST-'+id,status:'ReadyForFiscalization'};
    remote.set(id,data);
    return {data};
  },
  getInvoice:async id=>({data:remote.get(id)}),
  fiscalizeInvoice:async id=>{sends++;const data=remote.get(id);data.status='Fiscalized';data.iic=id.replaceAll('-','').toUpperCase();data.jikr=randomUUID();data.qrCodeData='https://example.test/qr';if(failResponse){failResponse=false;throw Error('simulated transport loss after accepted fiscal result')}return {data:{status:'Fiscalized',isSuccess:true,jikr:data.jikr}}},
 };
 const proxy=transactionProxy(tx);
 const load=sourceLoader({'@/lib/prisma':{prisma:proxy},'@/lib/fiscal-admin-api':{fiscalAdminApi:fiscal,FiscalAdminApiError:ApiError},'next/headers':{headers:async()=>new Map()}});
 const svc=load("src/lib/outgoing-invoice-service.ts");
 const ctx={agencijaId:agency.id,firmaId:firm.id,poslovnaGodinaId:year.id,userId:user.id,userName:'QA'},options={accountingMode:'FISCAL_ONLY',partnerAccess:'DIRECT'};
 const day='2026-10-15';
 async function draft(isAdvance,quantity,source,date=day,article=item.id){const f=new FormData();f.set('submission_id',randomUUID());f.set('kupac_id',buyer.id);f.set('datum_racuna',date);f.set('vrsta_racuna',isAdvance?'ADVANCE':'NORMAL');if(!isAdvance)f.set('magacin_id',wh.id);if(source)f.set('avansni_racun_id',source);const result=await svc.createOutgoingInvoiceDraft({context:ctx,formData:f,options});const lines=new FormData();lines.set('faktura_id',result.invoiceId);lines.set('stavke_json',JSON.stringify([{itemId:article,quantity:String(quantity),netUnitPrice:'100',discountPercent:'0'}]));await svc.saveOutgoingInvoiceDraft({context:ctx,formData:lines,options});return result.invoiceId}
 async function fiscalize(id){const invoice=await tx.fiskalniIzlazniRacun.findUniqueOrThrow({where:{id}});const f=new FormData();f.set('faktura_id',id);f.set('reviewed','yes');f.set('confirmation','CONFIRM_TEST');f.set('expected_updated_at',invoice.updated_at.toISOString());return svc.fiscalizeOutgoingInvoiceDocument({context:ctx,formData:f,options})}
 const bookType=await tx.racunVrsta.create({data:{agencija_id:agency.id,firma_id:firm.id,dokument_tip:'KIF',sifra:'QA',naziv:'QA'}});
 const book=await tx.kifBook.create({data:{agencija_id:agency.id,firma_id:firm.id,poslovna_godina_id:year.id,racun_vrsta_id:bookType.id,redni_broj:1,internal_kif_number:'KIF-QA',mjesec:10,kif_date:new Date('2026-10-31')}});
 if(!await tx.vrstaNaloga.findFirst({where:{sifra:'OUTGOING_INVOICE',sistemska:true}})) await tx.vrstaNaloga.create({data:{sifra:'OUTGOING_INVOICE',naziv:'Izlazni računi',prefiks:'IR',sistemska:true}});
 const accounts={};for(const [code,label,analytic] of [['2020','Buyer',true],['4300','Advance',false],['4301','Changed advance',false],['4700','VAT',false],['6000','Revenue',false],['5000','Cost',false],['1300','Stock',false]]) accounts[code]=await tx.firmaKonto.create({data:{firma_id:firm.id,sifra:code,naziv:label,tip_konta:'analiticko',analitika_obavezna:analytic}});
 class Redirect extends Error {constructor(url){super(url);this.url=url}}
 const denied=new Set();
 const actionLoad=sourceLoader({'@/lib/prisma':{prisma:proxy},'@/lib/fiscal-admin-api':{fiscalAdminApi:fiscal,FiscalAdminApiError:ApiError},'next/headers':{headers:async()=>new Map()},'next/navigation':{useRouter:()=>({refresh(){}}),redirect:url=>{throw new Redirect(url)}},'next/cache':{revalidatePath(){}},'@/lib/auth':{requireRole:async role=>{assert.equal(user.rola,role);return user},requireAnyRole:async()=>user,getCurrentUser:async()=>user},'@/lib/permissions':{requirePermissionForUser:async()=>{},hasPermission:async(_,check)=>!denied.has(check.modul+':'+check.akcija)},'@/lib/work-context':{readWorkContext:async()=>({firmaId:firm.id,poslovnaGodinaId:year.id})},'@/app/agencija/robno/_shared':{getInventoryContext:async()=>({allowed:true,firma:firm,user})}});
 const salesActions=actionLoad('src/app/agencija/robno/izlazne-fakture/actions.ts'),kifActions=actionLoad('src/app/agencija/racuni/actions.ts');
 async function finish(id,expected='zavrsena'){const f=new FormData();f.set('faktura_id',id);f.set('firma_id',firm.id);await assert.rejects(salesActions.finalizeOutgoingInvoice(f),e=>e instanceof Redirect&&e.url.includes(expected));if(expected==='zavrsena')return withJournal(id)}
 async function withJournal(id){const invoice=await tx.fiskalniIzlazniRacun.findUniqueOrThrow({where:{id}});return {...invoice,nalog:await tx.nalog.findUniqueOrThrow({where:{id:invoice.nalog_id},include:{stavke:true}})}}
 for(const [namjena,code,smjer] of [['INVOICE_CUSTOMER','2020','D'],['INVOICE_REVENUE','6000','P'],['INVOICE_OUTPUT_VAT','4700','P'],['INVOICE_COGS','5000','D'],['INVOICE_INVENTORY','1300','P']])await tx.firmaPodrazumijevanoKonto.create({data:{firma_id:firm.id,dokument_tip:'OUTGOING_INVOICE',podvrsta:'GENERAL',namjena,pdv_stopa_sifra:'GENERAL',sifra_konta:code,smjer}});
 async function importKif(ids,expected='kif_fiskalni_preuzeti',bookId=book.id){const f=new FormData();f.set('kif_book_id',bookId);for(const id of ids)f.append('fiscal_invoice_id',id);await assert.rejects(kifActions.importFiscalInvoicesToKif(f),e=>e instanceof Redirect&&e.url.includes(expected));}
 const {fiscalLicenseDecision, protectedCompanies}=load('src/lib/fiscal-license-admin.ts');
 const {licenseRate}=load('src/lib/fiscal-license-policy.ts');
 const access=load('src/lib/fiscal-sale-subscription.ts');
 const {createAndFiscalizePosSale}=load('src/lib/pos-sale-service.ts');
 const {finalizePosTransferAccounting}=load('src/lib/pos-transfer-accounting.ts');
 const {generatePosKifBatch,posBatchModes}=load('src/lib/pos-batches.ts');
 const scope={agencija_id:agency.id,firma_id:firm.id};
 const admin=await require("../tests/helpers/platform-owner.cjs")(tx);
 await tx.posPodesavanje.create({data:{...scope,aktivan:true,racunovodstvena_integracija:true}});
 for(const tip of ['MALOPRODAJNA','VELEPRODAJNA']) await tx.cijenaArtikla.create({data:{...scope,tip,artikal_id:item.id,cijena_bez_pdv:'100',cijena_sa_pdv:'121',pdv_stopa_procenat:'21'}});
 const resources=['A','B'].map(code=>({code,deviceId:randomUUID(),unitId:randomUUID(),operatorId:randomUUID()}));
 const active={companyId:remoteCompany,isActive:true};
 const setup=sourceLoader({'@/lib/prisma':{prisma:proxy},'@/lib/fiscal-admin-api':{fiscalAdminApi:{
   ...fiscal,getReadiness:async()=>({data:{companyId:remoteCompany,isReady:true}}),
   listBusinessUnits:async()=>({data:resources.map(r=>({...active,id:r.unitId,name:r.code}))}),
   listOperators:async()=>({data:resources.map(r=>({...active,id:r.operatorId}))}),
   listDevices:async()=>({data:resources.map(r=>({...active,id:r.deviceId,businessUnitId:r.unitId,tcrCode:r.code,internalCode:r.code}))})
 }},"next/headers":{headers:async()=>new Map()}})('src/lib/platform-pos-setup.ts');
 const settings=()=>tx.posPodesavanje.findUniqueOrThrow({where:{firma_id:firm.id}});
 async function register(resource){
   await setup.savePlatformPosSetup({...resource,actor:{id:admin.id,rola:'admin',name:'QA'},firmaId:firm.id,enabled:true,
     registerId:'',registerVersion:'new',version:(await settings()).updated_at.toISOString(),name:'Kasa '+resource.code,makeDefault:false});
   const row=await tx.posRegister.findFirstOrThrow({where:{...scope,sifra:resource.code}});
   return tx.posRegister.update({where:{id:row.id},data:{magacin_id:wh.id}});
 }
 const a=await register(resources[0]);
 await assert.rejects(register({...resources[1],code:'a'}),/KASA/);
 await assert.rejects(register({...resources[0],code:'B'}),/ENU_ZAUZET/);
 const b=await register(resources[1]);
 assert.equal((await settings()).podrazumijevana_kasa_id,a.id);
 const terms={firm:firm.id,channel:'OFFICE',kind:'REDOVNA',payer:'FIRMA',period:'MJESECNI',start:'2026-10-14',end:'2026-11-13',price:'10',regular:'10',action:'save'};
 async function change(fields,agencyId=agency.id){
   const data=new FormData();
   for(const [key,v] of Object.entries({...terms,...fields})) data.set(key,v);
   const decide=token=>fiscalLicenseDecision(tx,admin.id,agencyId,data,token);
   const preview=await decide();
   assert.ok(preview.token && preview.summary.length);
   assert.ok((await decide(preview.token)).saved);
 }
 assert.deepEqual([0,1,2,3,4].map(i=>licenseRate(i,'GODISNJI')),['100.00','150.00','120.00','120.00','100.00']);
 await assert.rejects(change({kind:'PROBNA'}),/probni/);
 await assert.rejects(change({channel:'POS',register:randomUUID()}),/kasu/);
 await change({});
 await change({channel:'POS',register:a.id,regular:'15',price:'14',end:'2026-10-14'});
 const second={channel:'POS',register:b.id,regular:'12',price:'11',kind:'GRATIS_TRAJNO',payer:'AGENCIJA'};
 await change(second);
 assert.deepEqual(await protectedCompanies(tx,agency.id),new Set([firm.id]));
 const pos=()=>tx.posLicenca.findFirstOrThrow({where:{pos_register_id:b.id}});
 assert.equal((await pos()).iznos_za_naplatu.toString(),'0');
 const version=l=>({license:l.id,version:l.updated_at.toISOString()});
 const available=async()=> (await access.saleRegisters(tx,ctx,[a,b])).map(r=>r.sifra);
 assert.deepEqual(await available(),['A','B']);
 await change({...second,...version(await pos()),action:'review'});
 assert.deepEqual(await available(),['A']);
 await change({...second,...version(await pos()),action:'review'});
 await tx.fiscalCompanyLink.update({where:{firma_id:firm.id},data:{is_suspended:true}});
 assert.deepEqual(await available(),[]);
 await tx.fiscalCompanyLink.update({where:{firma_id:firm.id},data:{is_suspended:false}});
 const pkg=await tx.pretplataPaket.create({data:{created_by:admin.id,sifra:randomUUID(),naziv:'Test',mjesecna_cijena:'29',godisnja_cijena:'290'}});
 const sub=await tx.agencijaPretplata.create({data:{agencija_id:agency.id,paket:pkg.naziv,paket_id:pkg.id,created_by:admin.id,vrsta:'REDOVNA',period:'MJESECNI',redovna_cijena:'29',ugovorena_cijena:'29',pocinje_at:new Date('2026-10-01'),istice_at:new Date('2026-10-14'),cijene_sa_pdv:false,status:'AKTIVNA'}});
 assert.equal(await access.accountingPaused(tx,agency.id),false);
 if(process.argv.includes('--office-auto')){
   await require('../tests/helpers/office-auto.cjs')({tx,agency,firm,year,user,book,bookType,ctx,options,
     unit,vat,stock,draft,fiscal,svc,actionLoad,importKif,finish,proxy,salesActions,Redirect,denied,
     withJournal,accounts,counts:()=>[creates,sends]});
   throw rollback;
 }
 if(process.argv.includes('--office-retry')){
   await require('../tests/helpers/office-retry.cjs')({tx,firm,ctx,options,unit,vat,draft,remote,fiscal,svc,actionLoad,
     proxy,user,year,salesActions,Redirect,ApiError,counts:()=>[creates,sends]});
   throw rollback;
 }
 if(process.argv.includes('--office-kif')){
   await require('../tests/helpers/office-kif.cjs')({tx,agency,firm,year,user,book,bookType,ctx,options,
     unit,vat,stock,draft,fiscal,svc,actionLoad,importKif,finish,denied,requests:()=>sends});
   throw rollback;
 }
 mock.timers.tick(86400000);
 assert.equal(await access.accountingPaused(tx,agency.id),true);
 assert.deepEqual(await available(),['B']);
 if (!volume) {
   // Independent calendar bounds on all four services. Keep the sale scenario unchanged.
   await tx.$executeRawUnsafe("SAVEPOINT matrix");
   const office=await tx.firmaOfficeLicenca.findFirstOrThrow({where:scope});
   const first=await tx.posLicenca.findFirstOrThrow({where:{pos_register_id:a.id}});
   const last=await pos();
   const today=new Date(day),yesterday=new Date('2026-10-14');
   const on=async(table,row,enabled,vrsta='REDOVNA')=>table.update({where:{id:row.id},
     data:{vrsta,istice_at:enabled?today:yesterday,updated_by:admin.id}});
   for(let mask=0;mask<16;mask++){
     const expected=[1,2,4,8].map(bit=>!!(mask&bit));
     await on(tx.agencijaPretplata,sub,expected[0]);
     await on(tx.firmaOfficeLicenca,office,expected[1],'GRATIS_PRIVREMENO');
     await on(tx.posLicenca,first,expected[2]);
     await on(tx.posLicenca,last,expected[3],'GRATIS_PRIVREMENO');
     const sales=await available();
     assert.deepEqual([!await access.accountingPaused(tx,agency.id),await access.canStartSale(tx,ctx,{modul:'fiskalizacija'}),
       sales.includes('A'),sales.includes('B')],expected);
   }
   await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT matrix");
   await change({...second,...version(last),action:'switch',kind:'REDOVNA',end:'2026-11-14'});
   const regular=await tx.posLicenca.findFirstOrThrow({where:{pos_register_id:b.id,pocinje_at:today}});
   assert.equal(regular.iznos_za_naplatu.toFixed(2),'11.00');
   const previous=await tx.posLicenca.findUniqueOrThrow({where:{id:last.id}});
   assert.equal(+previous.istice_at,+yesterday);
   assert.equal(previous.iznos_za_naplatu.toFixed(2),'0.00');
   await change({...second,...version(regular),action:'switch',kind:'GRATIS_PRIVREMENO',end:'2026-11-14'});
   const free=await tx.posLicenca.findFirstOrThrow({where:{pos_register_id:b.id,pocinje_at:today,status:'AKTIVNA'}});
   assert.equal(free.iznos_za_naplatu.toFixed(2),'0.00');
   assert.deepEqual(await tx.firmaOfficeLicenca.findUnique({where:{id:office.id}}),office);
   assert.deepEqual(await tx.posLicenca.findUnique({where:{id:first.id}}),first);
   await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT matrix");
   console.log('PASS 16 combinations, expired free OFFICE, register B permanent → paid → free, register A and OFFICE unchanged');
 }
 const read=id=>tx.fiskalniIzlazniRacun.findUniqueOrThrow({where:{id}});
 const id=await draft(false,1);
 assert.equal((await fiscalize(id)).status,'fiscalized');
 async function sale(register,payment_method){
   const formData=new FormData();
   for(const [key,value] of Object.entries({submission_id:randomUUID(),register_id:register.id,payment_method,buyer_id:buyer.id,lines_json:JSON.stringify([{itemId:item.id,quantity:1}])})) formData.set(key,value);
   const result=await createAndFiscalizePosSale({context:ctx,formData,...options});
   assert.equal(result.status,'fiscalized');
   return result.invoiceId;
 }
 await assert.rejects(sale(a,'CASH'),e=>e.code==='pos_licenca');
 if (volume) {
   // Keep the OFFICE sale above as a separate control. All 500 POS transfers
   // pass through the sale service, simulated fiscal API and stock movements.
   await tx.stanjeZaliha.update({where:{id:stock.id},data:{kolicina:'510',nabavna_vrijednost:'10200'}});
   const ids=[];
   for(let n=0;n<500;n++) ids.push(await sale(b,'BANK_TRANSFER'));
   const where={...scope,id:{in:ids}};
   const invoices=tx.fiskalniIzlazniRacun;
   assert.equal(await invoices.count({where:{...where,fiscal_status:'Fiscalized',kif_status:'SUBSCRIPTION_DEFERRED',
     nalog_id:null,kif_entry_id:null,jikr:{not:null}}}),500);
   assert.equal(await tx.kifEntry.count({where:scope}),0);
   assert.equal(await tx.nalog.count({where:scope}),0);
   const processSale=invoiceId=>finalizePosTransferAccounting({...ctx,year:2026,invoiceId});
   assert.equal((await processSale(ids[0])).reason,'pretplata');
   await tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:true}});
   const locked=await tx.pdvPeriod.create({data:{...scope,poslovna_godina_id:year.id,mjesec:10,
     datum_od:new Date('2026-10-01'),datum_do:new Date('2026-10-31'),status:'LOCKED'}});
   await tx.agencijaPretplata.update({where:{id:sub.id},data:{updated_by:admin.id,istice_at:new Date('2026-11-30')}});
   assert.equal((await processSale(ids[0])).reason,'godina');
   await tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:false}});
   assert.equal((await processSale(ids[499])).reason,'pdv_period');
   assert.equal(await tx.nalog.count({where:scope}),0);
   await tx.pdvPeriod.update({where:{id:locked.id},data:{status:'OPEN'}});
   for(const ref of ids) assert.ok((await processSale(ref)).ok);
   for(let i=0;i<ids.length;i+=25) await importKif(ids.slice(i,i+25));
   for(const ref of ids) assert.ok((await processSale(ref)).alreadyCompleted);
   await importKif(ids,'kif_fiskalni_greska');
   const rows=await invoices.findMany({where,select:{id:true,kif_status:true,kif_entry_id:true,nalog_id:true,jikr:true,ukupno_sa_pdv:true}});
   const entries=await tx.kifEntry.findMany({where:scope,select:{id:true,source_id:true,journal_id:true,total_gross:true}});
   const journals=await tx.nalog.findMany({where:scope,select:{id:true,izvorni_dokument_id:true}});
   const sums=await tx.stavkaNaloga.groupBy({by:['nalog_id'],where:{nalog_id:{in:journals.map(j=>j.id)}},_sum:{duguje:true,potrazuje:true}});
   assert.deepEqual([rows.length,new Set(rows.map(r=>r.jikr)).size,entries.length,journals.length,sums.length],[500,500,500,500,500]);
   for(const r of rows){
     const entry=entries.find(e=>e.id===r.kif_entry_id);
     assert.equal(r.kif_status,'IMPORTED');
     assert.equal(entry.source_id,r.id);
     assert.equal(entry.journal_id,r.nalog_id);
     assert.ok(entry.total_gross.equals(r.ukupno_sa_pdv));
     assert.equal(journals.find(j=>j.id===r.nalog_id).izvorni_dokument_id,r.id);
   }
   for(const {_sum} of sums) assert.ok(_sum.duguje.gt(0) && _sum.duguje.equals(_sum.potrazuje));
   assert.equal((await tx.stanjeZaliha.findUniqueOrThrow({where:{id:stock.id}})).kolicina.toString(),'10');
   assert.deepEqual([creates,sends],[501,501]);
   console.log('PASS 500 POS + 1 OFFICE, 500 KIF, 500 balanced journals, year and VAT locks, replay and inventory');
   throw rollback;
 }
 const cash=await sale(b,'CASH');
 options.accountingMode='CONFIGURED';
 options.partnerAccess='AGENCY';
 const transfer=await sale(b,'BANK_TRANSFER');
 for(const ref of [id,cash,transfer]){
   const invoice=await read(ref);
   assert.equal(invoice.kif_status,'SUBSCRIPTION_DEFERRED');
   assert.equal(invoice.fiscal_status,'Fiscalized');
   assert.ok(invoice.jikr && !invoice.nalog_id && !invoice.kif_entry_id);
 }
 const batch=()=>generatePosKifBatch({...ctx,year:2026,selectedDate:new Date(day),businessUnitId:null,mode:posBatchModes[0]});
 const pay=()=>finalizePosTransferAccounting({...ctx,year:2026,invoiceId:transfer});
 assert.equal((await batch()).reason,'pretplata');
 assert.equal((await pay()).reason,'pretplata');
 await finish(id,'pretplata');
 assert.equal(await tx.nalog.count({where:scope}),0);
 await tx.agencijaPretplata.update({where:{id:sub.id},data:{updated_by:admin.id,istice_at:new Date('2026-11-30')}});
 await tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:true}});
 await finish(id,'zakljucana');
 assert.equal((await pay()).reason,'godina');
 assert.equal((await batch()).reason,'godina');
 await tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:false}});
 const period=await tx.pdvPeriod.create({data:{...scope,poslovna_godina_id:year.id,mjesec:10,datum_od:new Date('2026-10-01'),datum_do:new Date('2026-10-31'),status:'LOCKED'}});
 await finish(id,'pdv_period');
 assert.equal((await pay()).reason,'pdv_period');
 assert.equal((await batch()).reason,'pdv_period');
 await tx.pdvPeriod.update({where:{id:period.id},data:{status:'OPEN'}});
 await finish(id);
 await finish(id,'nije_nacrt');
 assert.ok((await pay()).ok);
 assert.ok((await pay()).alreadyCompleted);
 assert.ok((await batch()).ok);
 assert.equal((await batch()).reason,'nema_racuna');
 await importKif([id,transfer]);
 await importKif([id,transfer],'kif_fiskalni_greska');
 assert.ok((await pay()).alreadyCompleted);
 assert.equal((await read(transfer)).kif_status,'IMPORTED');
 assert.equal(await tx.kifEntry.count({where:scope}),3);
 assert.equal(await tx.nalog.count({where:scope}),2);
 assert.equal((await tx.stanjeZaliha.findUniqueOrThrow({where:{id:stock.id}})).kolicina.toString(),'7');
 assert.deepEqual([creates,sends],[3,3]);
 // The issuing firm and the subscriber are different tenants. No live Fiscal API calls.
 const {overviewRows,overviewResult,subscriptionHistory}=load('src/lib/subscription-overview.ts');
 const recipient=await tx.agencija.create({data:{naziv:'Pretplatnik QA'}});
 const customer=await tx.firma.create({data:{agencija_id:recipient.id,naziv:buyer.naziv,pib:buyer.pib}});
 const clientScope={agencija_id:recipient.id,firma_id:customer.id};
 const front=await tx.posRegister.create({data:{...clientScope,sifra:'K1',naziv:'Prva',fiscal_business_unit_id:randomUUID(),fiscal_device_id:randomUUID()}});
 const back=await tx.posRegister.create({data:{...clientScope,sifra:'K2',naziv:'Druga',fiscal_business_unit_id:randomUUID(),fiscal_device_id:randomUUID()}});
 const firstTerms={firm:customer.id,channel:'POS',register:front.id,price:'100',regular:'100',start:day,end:'2026-10-22'};
 await change({firm:customer.id,start:day,end:'2026-11-14'},recipient.id);
 await change(firstTerms,recipient.id);
 await change({...second,register:back.id,firm:customer.id,start:day},recipient.id);
 const list=async(filters={})=>overviewResult(await overviewRows(tx,new Date(day)),{q:customer.pib,...filters},new Date(day));
 const before=await list();
 assert.equal(before.count,3);
 assert.equal(before.gratis,1);
 assert.equal(before.active,3);
 assert.equal((await list({rok:'7'})).count,1);
 assert.equal((await list({rok:'30'})).count,2);
 assert.equal((await list({platilac:'AGENCIJA',vrsta:'GRATIS_TRAJNO'})).count,1);
 const selected=before.rows.find(r=>r.register?.id===front.id);
 assert.equal(selected.record.iznos_za_naplatu.toString(),'100');
 const service=await tx.artikal.create({data:{...scope,sifra:'POS-K1',naziv:'Pretplata POS K1',jedinica_mjere_id:unit.id,pdv_stopa_id:vat.id,usluga:true,prati_zalihe:false}});
 const invoice=await draft(false,1,null,day,service.id);
 assert.equal((await fiscalize(invoice)).status,'fiscalized');
 await finish(invoice);
 await importKif([invoice]);
 const entry=await tx.kifEntry.findUniqueOrThrow({where:{id:(await read(invoice)).kif_entry_id}});
 assert.equal(entry.total_gross.toFixed(2),'121.00');
 assert.equal(entry.payment_status,'UNPAID');
 const bankType=await tx.vrstaNaloga.findFirst({where:{sifra:'BANK_STATEMENT',aktivan:true}})||
   await tx.vrstaNaloga.create({data:{sifra:'BANK_STATEMENT',naziv:'Izvod',prefiks:'IZ',sistemska:true}});
 const bank=await tx.firmaBankovniRacun.create({data:{...scope,broj_racuna:'530-999-01',naziv_banke:'QA'}});
 const account=await tx.firmaKonto.create({data:{firma_id:firm.id,sifra:'2410',naziv:'Banka',tip_konta:'analiticko'}});
 await tx.bankStatementAccountSetting.create({data:{...scope,company_bank_account_id:bank.id,bank_account_konto_id:account.id,journal_type_id:bankType.id}});
 const statement=await tx.bankStatement.create({data:{...scope,poslovna_godina_id:year.id,company_bank_account_id:bank.id,
   bank_account_konto_id:account.id,statement_number:'1',statement_date:new Date(day),status:'READY',total_inflow:'121',closing_balance:'121',
   lines:{create:{line_number:1,posting_date:new Date(day),description:'POS K1',direction:'INFLOW',inflow_amount:'121',
     credit_account_id:accounts['2020'].id,partner_id:buyer.id,posting_status:'READY'}}},include:{lines:true}});
 const statements=actionLoad('src/lib/bank-statement-service.ts');
 const submit=async(action,fields)=>{
   const form=new FormData();
   for(const [key,value] of Object.entries(fields))form.set(key,value);
   await assert.rejects(action(form),e=>e instanceof Redirect);
 };
 await submit(statements.updateBankStatementLines,{statement_id:statement.id,line_id:statement.lines[0].id,
   line_direction:'INFLOW',partner_id:buyer.id,credit_account_code:'2020',allocation_target:'KIF:'+entry.id});
 await submit(statements.postSelectedBankStatements,{statement_id:statement.id});
 assert.equal((await tx.kifEntry.findUniqueOrThrow({where:{id:entry.id}})).payment_status,'PAID');
 const adminLoad=sourceLoader({
   "@/lib/admin-confirmation":{checkAdminCode:async()=>null},'@/lib/prisma':{rawPrisma:proxy,prisma:proxy},
   '@/lib/auth':{requireRole:async role=>{assert.equal(role,'admin');return admin},getCurrentUser:async()=>admin},
   'next/navigation':{redirect:url=>{throw new Redirect(url)}},'next/cache':{revalidatePath(){}}});
 const {changeSubscription}=adminLoad('src/app/admin/pretplate/[agencijaId]/actions.ts');
 const renew=new FormData();
 for(const [k,v] of Object.entries({agency:recipient.id,operation:'license',channel:'POS',firm:customer.id,register:front.id,
   action:'month',...version(selected.record),overview:'q='+buyer.pib+'&rok=7',intent:'preview'}))renew.set(k,v);
 const preview=await changeSubscription({},renew);
 assert.match(preview.summary.join(' '),/K1.*22.11.2026/);
 renew.set('intent','confirm');
 await assert.rejects(changeSubscription(preview,renew),e=>e instanceof Redirect && e.url.includes('rok=7&sacuvano=1'));
 assert.equal((await list({rok:'7'})).count,0);
 const after=await list();
 assert.equal(after.count,3);
 for(const previous of before.rows){
   const now=after.rows.find(r=>r.record.id===previous.record.id);
   if(previous===selected){
     assert.equal(now.record.istice_at.toISOString().slice(0,10),'2026-11-22');
     assert.equal(now.record.ugovorena_cijena.toFixed(2),'100.00');
     const log=await subscriptionHistory(tx,now);
     assert.ok(log.some(e=>e.stara_vrijednost?.istice_at==='2026-10-22' && e.nova_vrijednost.istice_at==='2026-11-22'));
     assert(log.every(e=>e.nova_vrijednost.pos_register_id===front.id));
   }else assert.deepEqual(now.record,previous.record);
 }
 const latest=async()=> (await list()).rows.find(r=>r.register?.id===front.id).record;
 const updateFront=async fields=>change({...firstTerms,...version(await latest()),...fields},recipient.id);
 await updateFront({action:'date',end:'2026-10-30'});
 assert.equal((await list({rok:'15'})).count,1);
 await updateFront({action:'switch',kind:'GRATIS_PRIVREMENO',end:'2026-10-31'});
 assert.equal((await latest()).iznos_za_naplatu.toFixed(2),'0.00');
 await updateFront({action:'review'});
 assert.equal((await list({stanje:'MANUAL',platilac:'FIRMA'})).count,1);
 await updateFront({action:'review'});
 await updateFront({action:'switch',kind:'REDOVNA',end:'2026-11-22'});
 assert.equal((await latest()).iznos_za_naplatu.toFixed(2),'100.00');
 assert.equal((await list()).count,3);
 console.log('PASS: ručni račun → KIF → knjižena uplata → PIB, obnova samo K1, filter i istorija');
 // A draft alone is not an attempt. A submitted request with a lost response can finish.
 const unsent=await draft(false,1);
 const started=await draft(false,1);
 failResponse=true;
 assert.equal((await fiscalize(started)).status,'failed');
 const attempts=sends;
 const office=await tx.firmaOfficeLicenca.findFirstOrThrow({where:scope});
 await change({...version(office),action:'review'});
 const accountingDraft=await draft(false,1);
 const savedDraft=await tx.fiskalniIzlazniRacun.findUniqueOrThrow({where:{id:accountingDraft},include:{stavke:true}});
 assert.equal(savedDraft.stavke.length,1);
 assert.equal(savedDraft.status,'DRAFT');
 assert.equal(savedDraft.fiskalizacija_rezim,'SUMMA');
 await assert.rejects(fiscalize(accountingDraft),e=>e.code==='office_licenca');
 await assert.rejects(draft(true,1),e=>e.code==='office_licenca');
 options.accountingMode='FISCAL_ONLY';
 options.partnerAccess='DIRECT';
 await assert.rejects(draft(false,1),e=>e.code==='office_licenca');
 options.accountingMode='CONFIGURED';
 options.partnerAccess='AGENCY';
 await finish(accountingDraft,'fiskalizacija_obavezna');
 {
   // An accounting invoice has no fiscal link. Only goods affect stock, once, at completion.
   await tx.$executeRawUnsafe("SAVEPOINT accounting_invoice");
   await tx.fiscalCompanyLink.update({where:{firma_id:firm.id},data:{fiscal_api_company_id:null}});
   const stockQuantity=async()=>Number((await tx.stanjeZaliha.findUniqueOrThrow({where:{id:stock.id}})).kolicina);
   const before=await stockQuantity();
   const mixed=await draft(false,1);
   const lines=new FormData();
   lines.set('faktura_id',mixed);
   lines.set('stavke_json',JSON.stringify([item,service].map(article=>({
     itemId:article.id,quantity:'1',netUnitPrice:'100',discountPercent:'0'
   }))));
   await svc.saveOutgoingInvoiceDraft({context:ctx,formData:lines,options});
   assert.equal(await stockQuantity(),before);
   const completed=await finish(mixed);
   assert.equal(completed.fiscal_status,'NOT_REQUIRED');
   assert.equal(completed.kif_status,'WAITING_KIF');
   assert.equal(completed.nalog.status,'DRAFT');
   await finish(mixed,'nije_nacrt');
   assert.equal(await stockQuantity(),before-1);
   const moves=await tx.prometZaliha.findMany({where:{...scope,dokument_id:mixed},select:{artikal_id:true}});
   assert.deepEqual(moves,[{artikal_id:item.id}]);
   await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT accounting_invoice");
   console.log('PASS agency draft without OFFICE, no fiscal issue, mixed invoice and one stock movement');
 }
 await assert.rejects(fiscalize(unsent),e=>e.code==='office_licenca');
 assert.equal((await fiscalize(started)).status,'fiscalized');
 assert.equal(sends,attempts);
 assert.deepEqual(await available(),['B']);
 await change({...second,...version(await pos()),action:'review'});
 assert.deepEqual(await available(),[]);
 const {createAndFiscalizePosStorno}=load('src/lib/pos-storno-service.ts');
 const posReturn=await createAndFiscalizePosStorno({context:{...ctx,year:2026},originalInvoiceId:cash,reason:'Test povrat',confirmed:true,accountingMode:'CONFIGURED'});
 assert.equal(posReturn.status,'fiscalized');
 const {createAndFiscalizeOfficeStorno}=load('src/lib/outgoing-invoice-storno.ts');
 const correction=await createAndFiscalizeOfficeStorno({context:{...ctx,yearId:year.id},originalId:id,reason:'Test storno',confirmed:true});
 assert.equal(correction.state,'complete',correction.issue);
 const old=await tx.posLicenca.findFirstOrThrow({where:{pos_register_id:a.id}});
 await change({...version(old),channel:'POS',register:a.id,action:'month'});
 assert.deepEqual(await available(),['A']);
 const renewed=await tx.posLicenca.findFirstOrThrow({where:{pos_register_id:a.id,pocinje_at:new Date(day)}});
 assert.equal(renewed.ugovorena_cijena.toString(),'14');
 await change({...version(renewed),channel:'POS',register:a.id,start:day,payer:'AGENCIJA',period:'SEZONSKI',price:'60'});
 assert.equal((await tx.posLicenca.findFirstOrThrow({where:{pos_register_id:a.id,period:'SEZONSKI'}})).platilac_agencija_id,agency.id);
 const toggle=sourceLoader({
   "@/lib/admin-confirmation":{requireAdminCode:async()=>{}},
   '@/lib/auth':{requireRole:async()=>admin}, '@/lib/prisma':{prisma:proxy},
   'next/navigation':{redirect:url=>{throw new Redirect(url)}},'next/cache':{revalidatePath(){}}
 })('src/app/admin/actions.ts').toggleAgencija;
 const off=new FormData();off.set('id',agency.id);off.set('aktivan','false');
 await assert.rejects(toggle(off),e=>e instanceof Redirect && e.url.includes('aktivne_licence'));
 assert.ok((await tx.agencija.findUniqueOrThrow({where:{id:agency.id}})).aktivan);
 const direct=await tx.agencija.create({data:{naziv:'Direct',is_fiscal_direct_container:true}});
 const directFirm=await tx.firma.create({data:{naziv:'Direct',agencija_id:direct.id}});
 await assert.rejects(change({firm:directFirm.id,payer:'AGENCIJA',start:day},direct.id),/platilac/);
 await change({firm:directFirm.id,start:day,period:'SEZONSKI'},direct.id);
 await tx.fiscalCompanyLink.create({data:{agencija_id:direct.id,firma_id:directFirm.id,fiscal_api_company_id:randomUUID(),fiscal_environment:'Test',onboarding_status:'TEST_ACTIVE'}});
 assert.ok(await access.canStartSale(tx,{agencijaId:direct.id,firmaId:directFirm.id},{modul:'fiskalizacija'}));
 const directScope={agencija_id:direct.id,firma_id:directFirm.id};
 await tx.posPodesavanje.create({data:{...directScope,aktivan:true}});
 const directRegister=await tx.posRegister.create({data:{...directScope,naziv:'Direktna',sifra:'DIRECT',fiscal_device_id:randomUUID(),fiscal_business_unit_id:randomUUID()}});
 await change({channel:'POS',register:directRegister.id,firm:directFirm.id,start:day},direct.id);
 assert.ok(await access.canStartSale(tx,{agencijaId:direct.id,firmaId:directFirm.id},{modul:'pos',kasaId:directRegister.id}));
 assert.ok(!await access.canStartSale(tx,ctx,{modul:'pos',kasaId:directRegister.id}));
 assert.equal(await access.needsAccounting(tx,direct.id,'FISCAL_ONLY'),false);
 assert.equal(await access.saleAccountingState(tx,direct.id,false),'NOT_REQUIRED');
 console.log('PASS: OFFICE + two registers, direct client, expired accounting, recovery, KIF, stock, replay and locks');
 throw rollback;
 },{timeout:volume?600000:60000})}catch(e){if(e!==rollback)throw e}finally{await db.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
