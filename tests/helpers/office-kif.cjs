/* eslint-disable @typescript-eslint/no-require-imports -- Rollback fixture with a simulated issuer. */
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

module.exports = async function checkOfficeKif({tx, agency, firm, year, user, book, bookType,
  ctx, options, unit, vat, stock, draft, fiscal, svc, actionLoad, importKif, finish, denied, requests}) {
  const company = {agencija_id: agency.id, firma_id: firm.id};
  const scope = {...company, poslovna_godina_id: year.id};
  const read = id => tx.fiskalniIzlazniRacun.findUniqueOrThrow({where:{id}});
  const change = (id,data) => tx.fiskalniIzlazniRacun.update({where:{id},data});
  const { pendingKifInvoices, portalKifLabels } = actionLoad('src/lib/office-kif.ts');
  const { agencyInvoiceLabel } = actionLoad('src/lib/outgoing-invoice.ts');
  const { isFinalPortalFiscalDocument } = actionLoad('src/lib/direct-portal-invoices.ts');
  const queued = async () => (await tx.fiskalniIzlazniRacun.findMany({
    where: pendingKifInvoices(scope), select:{id:true}
  })).map(r=>r.id).sort();
  const service = await tx.artikal.create({data:{...company,sifra:'S',naziv:'QA service',jedinica_mjere_id:unit.id,
    pdv_stopa_id:vat.id,usluga:true,prati_zalihe:false}});
  const client = await tx.korisnik.create({data:{agencija_id:agency.id,korisnicko_ime:randomUUID(),lozinka_hash:'disabled',rola:'klijent'}});
  ctx.userId=client.id;
  const date='2026-10-14';
  // All remote methods belong to the fixture. No live client, certificate or transport.
  fiscal.getCompany=async()=>({data:{id:(await tx.fiscalCompanyLink.findUniqueOrThrow({where:{firma_id:firm.id}})).fiscal_api_company_id,
    tin:firm.pib,isActive:true,environment:'Production'}});
  await tx.fiscalCompanyLink.update({where:{firma_id:firm.id},data:{fiscal_environment:'Production',onboarding_status:'PRODUCTION_ACTIVE'}});
  async function issue(goods=false) {
    const id=await draft(false,1,null,date,goods?undefined:service.id);
    const formData=new FormData();
    formData.set('faktura_id',id);
    formData.set('reviewed','yes');
    formData.set('confirmation','CONFIRM_PRODUCTION');
    formData.set('expected_updated_at',(await read(id)).updated_at.toISOString());
    const result=await svc.fiscalizeOutgoingInvoiceDocument({context:ctx,formData,options});
    assert.equal(result.status,'fiscalized');
    return id;
  }
  const enforcement=process.env.SUBSCRIPTION_FISCAL_ENFORCEMENT;
  process.env.SUBSCRIPTION_FISCAL_ENFORCEMENT='false';
  const old=await issue();
  process.env.SUBSCRIPTION_FISCAL_ENFORCEMENT=enforcement;
  assert.equal((await read(old)).created_by,client.id);
  assert.equal((await read(old)).status,'WAITING_KIF');
  await change(old,{status:'FINALIZED',kif_status:'NOT_REQUIRED'});
  assert.equal(agencyInvoiceLabel(await read(old),true),'Čeka KIF');
  const next=await issue(true);
  assert.equal((await read(next)).kif_status,'WAITING_KIF');
  assert.ok(isFinalPortalFiscalDocument(await read(next)));
  assert.deepEqual(await queued(),[old,next].sort());
  await tx.agencija.update({where:{id:agency.id},data:{is_fiscal_direct_container:true}});
  const direct=await issue();
  assert.equal((await read(direct)).kif_status,'NOT_REQUIRED');
  assert.equal(agencyInvoiceLabel(await read(direct),false),'Završena');
  assert.deepEqual(await queued(),[]);
  await importKif([old],'kif_fiskalni_greska');
  await tx.agencija.update({where:{id:agency.id},data:{is_fiscal_direct_container:false}});
  await change(direct,{is_deleted:true});
  ctx.userId=user.id;
  options.accountingMode='CONFIGURED';
  options.partnerAccess='AGENCY';
  const own=await issue();
  await finish(own);
  const journal=(await read(own)).nalog_id;
  assert.ok(journal);
  const sent=requests();
  assert.deepEqual(await queued(),[old,next,own].sort());
  console.log('PASS portal and agency issuance, fiscal-only exclusion, legacy queue and print');
  const source=await read(old);
  const {renderToStaticMarkup}=require('react-dom/server');
  const page=actionLoad('src/app/agencija/racuni/kif/[id]/page.tsx').default;
  const render=async()=>renderToStaticMarkup(await page({params:Promise.resolve({id:book.id})}));
  const list=actionLoad('src/app/agencija/racuni/pregled-kif/page.tsx').default;
  const overview=async()=>renderToStaticMarkup(await list({searchParams:Promise.resolve({})}));
  assert.ok((await overview()).includes('/'+book.id+'#preuzmi-fakture'));
  const html=await render();
  assert.ok(html.includes(source.interni_broj));
  assert.equal((html.match(/name="fiscal_invoice_id"/g)||[]).length,3);
  assert.equal((html.match(/Čeka knjiženje kroz KIF/g)||[]).length,2);
  assert.ok(html.includes('Ima svoj nalog'));
  assert.equal((await portalKifLabels(tx,scope,[source])).get(old),'Čeka KIF');
  await change(old,{kif_status:'ACCOUNTING_PENDING'});
  assert.ok((await queued()).includes(old));
  await change(old,{kif_status:source.kif_status});
  await importKif([old],'kif_fiskalni_greska',randomUUID());
  await importKif([old,randomUUID()],'kif_fiskalni_greska');
  await tx.$executeRawUnsafe('SAVEPOINT conflict_checks');
  const manual=await tx.kifEntry.create({data:{...scope,kif_book_id:book.id,kupac_id:source.kupac_id,
    redni_broj:100,internal_kif_number:'MAN-100',customer_invoice_number:'manual',invoice_date:source.datum_racuna,
    total_gross:source.ukupno_sa_pdv,fiscal_iic:source.iic.toLowerCase()}});
  await importKif([old],'kif_fiskalni_duplikat');
  await tx.kifEntry.update({where:{id:manual.id},data:{fiscal_iic:null}});
  await importKif([old],'kif_fiskalni_duplikat');
  await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT conflict_checks');
  await tx.nalog.update({where:{id:journal},data:{izvorni_dokument_id:old}});
  await importKif([own],'kif_fiskalni_nalog');
  await importKif([old],'kif_fiskalni_duplikat');
  await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT conflict_checks');
  console.log('PASS invalid scope, prior KIF with or without IKOF and existing journal');
  for(const invalid of [{fiscal_environment:'Test'}, {sales_channel:'POS'}, {status:'DRAFT'}, {fiscal_status:'FiscalizationFailed'},
    {kif_status:'SUBSCRIPTION_DEFERRED'}, {jikr:null}, {fiscal_error_code:'LOCAL_RECONCILIATION_REQUIRED'},
    {vrsta_racuna:'ADVANCE'}, {is_deleted:true}, {document_type:'OFFICE_STORNO'}]) {
    const field=Object.keys(invalid)[0];
    await change(old,invalid);
    assert.ok(!(await queued()).includes(old),field);
    await importKif([own,old],'kif_fiskalni_greska');
    await change(old,{[field]:source[field]});
  }
  await change(old,{datum_racuna:new Date('2026-09-30')});
  await importKif([old],'kif_fiskalni_mjesec');
  await change(old,{datum_racuna:source.datum_racuna,ukupno_sa_pdv:120});
  await importKif([own,old],'kif_fiskalni_pdv');
  await change(old,{ukupno_sa_pdv:source.ukupno_sa_pdv,iic:(await read(next)).iic.toLowerCase()});
  await importKif([old],'kif_fiskalni_duplikat');
  await change(old,{iic:source.iic});
  await tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:true}});
  await importKif([old],'kif_fiskalni_greska');
  await tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:false}});
  const period=await tx.pdvPeriod.create({data:{...scope,mjesec:10,datum_od:new Date('2026-10-01'),datum_do:new Date('2026-10-31'),status:'LOCKED'}});
  await importKif([old],'kif_fiskalni_period');
  assert.match(await render(),/<button[^>]*disabled[^>]*>Preuzmi označene u KIF/);
  await tx.pdvPeriod.update({where:{id:period.id},data:{status:'OPEN'}});
  assert.equal(await tx.kifEntry.count({where:scope}),0);
  console.log('PASS invalid rows, mixed selection rollback, duplicate IKOF, month, year and VAT locks');
  await tx.$executeRawUnsafe('SAVEPOINT protected_book');
  await importKif([old]);
  assert.match(await overview(),/>Obriši</);
  const {previewBookDeletion,deleteInvoiceBook}=actionLoad('src/app/agencija/racuni/book-deletion-actions.ts');
  const form=new FormData();
  form.set('reason','Test');
  form.set('confirmed','yes');
  form.set('revision','old');
  const inspect = async () => {
    const result=await previewBookDeletion('KIF',book.id);
    assert.ok(result.preview,result.error);
    return result.preview;
  };
  const remove = revision => {
    form.set('revision',revision);
    return deleteInvoiceBook('KIF',book.id,form);
  };
  assert.match((await remove('old')).error,/izmijenjeni/);
  assert.equal(await tx.kifEntry.count({where:scope}),1);
  const unposted=await inspect();
  assert.equal(unposted.fiscalCount,1);
  assert.equal(unposted.journal,null);
  assert.deepEqual(unposted.preservedJournals,[]);
  await change(old,{kif_status:'NOT_REQUIRED'});
  assert.match((await remove(unposted.revision)).error,/Čeka KIF/);
  await change(old,{kif_status:'IMPORTED'});
  assert.deepEqual(await remove((await inspect()).revision),{success:true});
  assert.deepEqual(await queued(),[old,next,own].sort());
  await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT protected_book');
  await importKif([own]);
  const separate=await inspect();
  assert.equal(separate.journal,null);
  assert.equal(separate.preservedJournals.length,1);
  assert.equal(separate.preservedJournals[0].status,'DRAFT');
  const replacementBook=()=>tx.kifBook.create({data:{...scope,racun_vrsta_id:bookType.id,redni_broj:2,
    internal_kif_number:'KIF-QA2',mjesec:10,kif_date:book.kif_date}});
  const readOwnJournal=()=>tx.nalog.findUniqueOrThrow({where:{id:journal},include:{stavke:{orderBy:{id:'asc'}}}});
  const journalLink=({nalog_id,posted_at,posted_by})=>({nalog_id,posted_at,posted_by});
  const ownLink=journalLink(await read(own));
  const draftJournal=await readOwnJournal();
  denied.add('nalozi:delete');
  assert.deepEqual(await remove(separate.revision),{success:true});
  denied.clear();
  assert.deepEqual(journalLink(await read(own)),ownLink);
  assert.deepEqual(await readOwnJournal(),draftJournal);
  assert.deepEqual(await queued(),[old,next,own].sort());
  const onlyOwn=await replacementBook();
  await importKif([own],'kif_fiskalni_preuzeti',onlyOwn.id);
  const reimported=await tx.kifEntry.findFirstOrThrow({where:{...scope,kif_book_id:onlyOwn.id,is_deleted:false}});
  assert.equal(reimported.journal_id,journal);
  assert.equal(reimported.posting_mode,'SOURCE_DOCUMENT');
  assert.equal(await tx.nalog.count({where:scope}),1);
  assert.deepEqual(await readOwnJournal(),draftJournal);
  console.log('PASS KIF without a shared journal: own draft and posting metadata preserved through reimport without journal delete permission');
  await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT protected_book');
  const {preview}=await previewBookDeletion('KIF',book.id);
  form.set('revision',preview.revision);
  assert.equal((await deleteInvoiceBook('KIF',book.id,form)).success,true);
  assert.equal(await tx.kifBook.count({where:scope}),0);
  await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT protected_book');
  await importKif([old,old,own]);
  await importKif([next,old],'kif_fiskalni_greska');
  assert.deepEqual(await queued(),[next]);
  await importKif([next]);
  await importKif([old,next,own],'kif_fiskalni_greska');
  assert.deepEqual(await queued(),[]);
  assert.doesNotMatch(await overview(),/#preuzmi-fakture/);
  assert.doesNotMatch(await render(),/name="fiscal_invoice_id"/);
  console.log('PASS KIF page: candidates and posting labels, locked action and empty queue after import');
  const entry=source_id=>tx.kifEntry.findFirstOrThrow({where:{...scope,source_id}});
  assert.equal((await entry(own)).journal_id,journal);
  assert.equal((await entry(own)).posting_mode,'SOURCE_DOCUMENT');
  for(const id of [old,next]){
    const row=await entry(id);
    assert.equal(row.posting_mode,'KIF_RULES');
    assert.equal(row.posting_status,'UNPOSTED');
    assert.equal(row.journal_id,null);
    assert.equal(row.sep_automation,false);
    assert.equal((await read(id)).kif_entry_id,row.id);
    assert.equal(agencyInvoiceLabel(await read(id),false),'Prenesena u KIF');
    assert.ok(isFinalPortalFiscalDocument(await read(id)));
    assert.equal((await portalKifLabels(tx,scope,[await read(id)])).get(id),'Prenesena u KIF');
  }
  assert.equal(await tx.kifEntry.count({where:scope}),3);
  assert.equal(await tx.nalog.count({where:scope}),1);
  assert.equal(await tx.auditLog.count({where:{...company,akcija:'import_fiscal_invoice'}}),3);
  assert.equal(await tx.prometZaliha.count({where:{...scope,dokument_id:next}}),1);
  assert.equal((await tx.stanjeZaliha.findUniqueOrThrow({where:{id:stock.id}})).kolicina.toString(),'9');
  assert.equal(requests(),sent);
  console.log('PASS manual single, mixed batch, replay, source linkage, audit and one stock movement');
  const jt=await tx.vrstaNaloga.create({data:{agencija_id:agency.id,sifra:randomUUID(),naziv:'KIF QA',prefiks:'KA'}});
  await tx.racunVrsta.update({where:{id:bookType.id},data:{vrsta_naloga_id:jt.id}});
  for(const [field,smjer,konto] of [['UKUPAN_IZNOS','D','2020'],['OSNOVICA_S21','P','6000'],['PDV_S21','P','4700']])
    await tx.racunKontiranjePravilo.create({data:{racun_vrsta_id:bookType.id,polje_sifra:field,polje_naziv:field,smjer,konto_izvor:'FIXED',sifra_konta:konto}});
  const post=(bookId=book.id)=>actionLoad('src/lib/invoice-book-posting.ts').postInvoiceBookInContext(
    {documentType:'KIF',bookId,finalize:true},{userId:user.id,agencyId:agency.id,companyId:firm.id,yearId:year.id});
  await tx.$executeRawUnsafe('SAVEPOINT missing_cost');
  await tx.firmaPodrazumijevanoKonto.deleteMany({where:{firma_id:firm.id,namjena:'INVOICE_COGS'}});
  assert.equal((await post()).reason,'knjizenje_sema');
  assert.equal(await tx.nalog.count({where:scope}),1);
  await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT missing_cost');
  const posted=await post();
  assert.ok(posted.ok,JSON.stringify(posted));
  assert.equal(posted.appendedEntryIds.length,2);
  assert.equal((await post()).reason,'knjizenje_nema');
  assert.equal((await entry(own)).journal_id,journal);
  assert.equal((await entry(old)).journal_id,posted.journalId);
  assert.equal((await entry(next)).journal_id,posted.journalId);
  assert.equal(await tx.nalog.count({where:scope}),2);
  const totals=await tx.stavkaNaloga.aggregate({where:{nalog_id:posted.journalId},_sum:{duguje:true,potrazuje:true}});
  assert.ok(totals._sum.duguje.equals(totals._sum.potrazuje));
  assert.equal(totals._sum.duguje.toString(),'262');
  assert.equal(await tx.prometZaliha.count({where:{...scope,dokument_id:next}}),1);
  const entries=await tx.kifEntry.aggregate({where:scope,_sum:{total_gross:true,total_output_vat:true}});
  assert.equal(entries._sum.total_gross.toString(),'363');
  assert.equal(entries._sum.total_output_vat.toString(),'63');
  assert.equal(requests(),sent);
  console.log('PASS one shared balanced journal, own journal preserved, no additional VAT or fiscal request');

  const ownJournal=await readOwnJournal();
  // A manual record in the same book must be removed, never added to the fiscal queue.
  await tx.kifEntry.create({data:{...scope,kif_book_id:book.id,kupac_id:source.kupac_id,
    redni_broj:4,internal_kif_number:'MAN-4',customer_invoice_number:'manual',invoice_date:source.datum_racuna,
    total_base:10,total_output_vat:'2.10',total_gross:'12.10'}});
  const before=await inspect();
  assert.equal(before.count,4);
  assert.equal(before.fiscalCount,3);
  assert.equal(before.preservedJournals[0].code,ownJournal.sifra);
  assert.ok(before.journal);
  await tx.nalog.update({where:{id:journal},data:{status:'POSTED'}});
  assert.match((await remove(before.revision)).error,/izmijenjeni/);
  const mixed=await inspect();
  assert.equal(mixed.preservedJournals[0].status,'POSTED');
  const preserved=await readOwnJournal();
  denied.add('nalozi:delete');
  assert.match((await remove(mixed.revision)).error,/pravo brisanja/);
  denied.clear();
  await tx.$executeRawUnsafe('SAVEPOINT own_payment');
  const payment=await require('./book-payment.cjs')(tx,actionLoad,scope,user,await entry(own),820001);
  assert.equal((await entry(own)).payment_status,'PAID');
  const paidPreview=await inspect();
  assert.equal(paidPreview.settlementCount,0);
  assert.equal(paidPreview.allocationCount,0);
  // The remainder of this same receipt is allocated to the book's shared journal.
  const sharedAllocation=await payment.allocate((await entry(old)).id,9);
  const sharedPreview=await inspect();
  assert.equal(sharedPreview.allocationCount,1);
  assert.equal(sharedPreview.settlementCount,0);
  assert.match((await remove(mixed.revision)).error,/izmijenjeni/);
  assert.deepEqual(await remove(sharedPreview.revision),{success:true});
  assert.equal(await tx.bankStatementLineAllocation.findUnique({where:{id:sharedAllocation.id}}),null);
  assert.deepEqual(await payment.edges(),payment.originalEdges);
  assert.deepEqual(await payment.read(),payment.original);
  assert.deepEqual(await readOwnJournal(),preserved);
  assert.equal(await payment.remaining(),-900);
  const paidBook=await replacementBook();
  await importKif([own],'kif_fiskalni_preuzeti',paidBook.id);
  const paidAgain=await entry(own);
  assert.equal(paidAgain.payment_status,'PAID');
  assert.equal(paidAgain.journal_id,journal);
  assert.equal((await tx.bankStatementLineAllocation.findUniqueOrThrow({where:{id:payment.allocation.id}})).kif_entry_id,paidAgain.id);
  assert.deepEqual(await payment.edges(),payment.originalEdges);
  assert.deepEqual(await payment.read(),payment.original);
  assert.equal(await payment.remaining(),-900);
  await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT own_payment');
  console.log('PASS separate invoice payment: preserved allocations, manual and automatic settlements and paid status on reimport');
  await tx.$executeRawUnsafe('SAVEPOINT incorrect_owner');
  await tx.nalog.update({where:{id:journal},data:{izvorni_dokument_id:next}});
  assert.match((await remove(mixed.revision)).error,/pripadajući nalog/);
  await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT incorrect_owner');
  const ids=[old,next,own].sort();
  const identity=({iic,jikr,fiscal_api_invoice_id,fiscal_status,broj_racuna})=>({iic,jikr,fiscal_api_invoice_id,fiscal_status,broj_racuna});
  const originals=(await Promise.all(ids.map(read))).map(identity);
  const {sourceLoader,transactionProxy}=require('./source-loader.cjs');
  const proxy=transactionProxy(tx);
  const failing=sourceLoader({
    '@/lib/prisma':{prisma:proxy},
    '@/lib/permissions':{hasPermission:async()=>true},
    '@/lib/audit':{auditLogInTransaction:async()=>{throw Error('AUDIT_FAIL');}}
  })('src/lib/invoice-book-deletion.ts');
  await assert.rejects(proxy.$transaction(t=>failing.processBookDeletion(t,{kind:'KIF',scope,bookId:book.id,user},
    {reason:'Test',revision:mixed.revision})),/AUDIT_FAIL/);
  assert.equal(await tx.nalog.count({where:{...scope,is_deleted:false}}),2);
  assert.equal((await read(own)).nalog_id,journal);
  assert.equal((await entry(own)).id,(await read(own)).kif_entry_id);
  assert.deepEqual(await queued(),[]);
  assert.deepEqual(await remove(mixed.revision),{success:true});
  assert.equal(await tx.nalog.count({where:{...scope,status:'DELETED',is_deleted:true}}),1);
  assert.equal((await tx.nalog.findUniqueOrThrow({where:{id:posted.journalId}})).status,'DELETED');
  assert.deepEqual(await readOwnJournal(),preserved);
  assert.equal(await tx.kifEntry.count({where:{...scope,kif_book_id:book.id,journal_id:journal}}),0);
  assert.equal(await tx.kifEntry.count({where:{...scope,is_deleted:false}}),0);
  assert.deepEqual(await queued(),ids);
  for(const [i,id] of ids.entries()){
    const x=await read(id);
    assert.deepEqual(identity(x),originals[i]);
    assert.equal(x.kif_entry_id,null);
    if(id===own) assert.deepEqual(journalLink(x),ownLink);
    else assert.equal(x.nalog_id,null);
    assert.equal(x.status,'WAITING_KIF');
    assert.equal(x.kif_status,'WAITING_KIF');
    assert.equal((await portalKifLabels(tx,scope,[x])).get(id),'Čeka KIF');
  }
  const audit=await tx.auditLog.findFirstOrThrow({where:{...company,entitet_id:book.id,akcija:'delete_book'}});
  assert.deepEqual(audit.nova_vrijednost.waitingKif,ids);
  assert.equal(audit.stara_vrijednost.preservedJournals[0].journal.id,journal);
  assert.equal(audit.stara_vrijednost.journal.id,posted.journalId);
  const replacement=await replacementBook();
  await importKif(ids,'kif_fiskalni_preuzeti',replacement.id);
  assert.deepEqual(await queued(),[]);
  const transferred=await entry(own);
  assert.equal(transferred.posting_mode,'SOURCE_DOCUMENT');
  assert.equal(transferred.journal_id,journal);
  assert.deepEqual(journalLink(await read(own)),ownLink);
  const reposted=await post(replacement.id);
  assert.ok(reposted.ok,JSON.stringify(reposted));
  assert.deepEqual([...reposted.appendedEntryIds].sort(),[(await entry(old)).id,(await entry(next)).id].sort());
  assert.equal((await post(replacement.id)).reason,'knjizenje_nema');
  assert.equal(await tx.nalog.count({where:{...scope,is_deleted:false}}),2);
  assert.deepEqual(await readOwnJournal(),preserved);
  assert.equal((await entry(own)).journal_id,journal);
  const bookedAgain=await tx.stavkaNaloga.aggregate({where:{nalog_id:reposted.journalId},_sum:{duguje:true,potrazuje:true}});
  assert.deepEqual(bookedAgain._sum,totals._sum);
  assert.equal(await tx.prometZaliha.count({where:{...scope,dokument_id:next}}),1);
  assert.equal((await tx.stanjeZaliha.findUniqueOrThrow({where:{id:stock.id}})).kolicina.toString(),'9');
  assert.equal(requests(),sent);
  console.log('PASS mixed KIF deletion, preserved posted invoice journal, audit, three waiting invoices, reimport and repost without repeat fiscalization or stock movement');
};
