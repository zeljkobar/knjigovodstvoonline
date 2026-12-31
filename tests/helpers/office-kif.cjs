/* eslint-disable @typescript-eslint/no-require-imports -- Rollback fixture with a simulated issuer. */
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

module.exports = async function checkOfficeKif({tx, agency, firm, year, user, book, bookType,
  ctx, options, unit, vat, stock, draft, fiscal, svc, actionLoad, importKif, finish, requests}) {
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
  assert.doesNotMatch(await overview(),/>Obriši</);
  const {previewBookDeletion,deleteInvoiceBook}=actionLoad('src/app/agencija/racuni/book-deletion-actions.ts');
  const form=new FormData();
  form.set('reason','Test');
  form.set('confirmed','yes');
  form.set('revision','old');
  assert.match((await deleteInvoiceBook('KIF',book.id,form)).error,/fiskalnom fakturom/);
  assert.equal(await tx.kifEntry.count({where:scope}),1);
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
  const post=()=>actionLoad('src/lib/invoice-book-posting.ts').postInvoiceBookInContext(
    {documentType:'KIF',bookId:book.id,finalize:true},{userId:user.id,agencyId:agency.id,companyId:firm.id,yearId:year.id});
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
};
