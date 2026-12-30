/* eslint-disable @typescript-eslint/no-require-imports -- Rollback-only local database with mocked fiscal transport. */
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { renderToStaticMarkup } = require("react-dom/server");
const { sourceLoader } = require("./source-loader.cjs");

module.exports = async function checkAuto({tx,agency,firm,year,user,book,bookType,ctx,options,
  unit,vat,stock,draft,fiscal,svc,actionLoad,importKif,finish,proxy,salesActions,Redirect,denied,
  withJournal,accounts,counts}) {
  const company = {agencija_id:agency.id, firma_id:firm.id};
  const scope = {...company, poslovna_godina_id:year.id};
  const read = id => tx.fiskalniIzlazniRacun.findUniqueOrThrow({where:{id}});
  const settings = id => tx.firma.findUniqueOrThrow({ where:{id},
    select:{fiskalno_auto_knjizenje:true,fiskalni_kif_vrsta_id:true} });
  const {saveFiscalAutomation} = actionLoad("src/app/agencija/racuni/actions.ts");
  const {invoiceEntryPostingLabel,loadInvoiceJournalStatuses} = actionLoad("src/lib/invoice-posting-status.ts");
  async function run(action, form, expected) {
    try { await action(form); } catch (e) {
      if (!(e instanceof Redirect)) throw e;
      assert.ok(e.url.includes("poruka="+expected),e.url+" expected "+expected);
      return;
    }
    assert.fail("Expected redirect");
  }
  async function configure(post,transfer,type=bookType.id,expected="automatika_sacuvana",id=firm.id) {
    const form = new FormData();
    form.set("firma_id",id);
    if(post) form.set("knjizenje","on");
    if(transfer) form.set("prenos","on");
    form.set("kif_vrsta_id",type);
    await run(saveFiscalAutomation,form,expected);
  }
  const other = await tx.firma.create({data:{agencija_id:agency.id,naziv:"QA neighbour"}});
  const otherType = await tx.racunVrsta.create({data:{...company,firma_id:other.id,dokument_tip:"KIF",sifra:"O",naziv:"O"}});
  const off = {fiskalno_auto_knjizenje:false,fiskalni_kif_vrsta_id:null};
  assert.deepEqual(await settings(firm.id),off);
  denied.add("izlazni_racuni:manage");
  await configure(true,true,bookType.id,"prava");
  denied.clear();
  await configure(true,true,otherType.id,"kif_vrsta");
  await configure(true,true,bookType.id,"prava",other.id);
  await configure(true,true,"","kif_vrsta");
  denied.add("nalozi:post");
  await configure(true,true,bookType.id,"prava");
  denied.clear();
  assert.deepEqual(await settings(firm.id),off);
  await configure(true,true);
  assert.deepEqual(await settings(other.id),off);
  const ui = sourceLoader({"@/lib/prisma":{prisma:proxy},
    "@/lib/auth":{requireRole:async role=>{assert.equal(role,"admin_agencije");return user},getCurrentUser:async()=>user},
    "@/lib/permissions":{hasPermission:async()=>true},
    "@/lib/work-context":{readWorkContext:async()=>({firmaId:firm.id,poslovnaGodinaId:year.id})},
    "@/app/agencija/robno/_shared":{getInventoryContext:async()=>({allowed:true,firma:firm,user})},
    "@/components/PostingTemplateNotice":{PostingTemplateNotice:()=>null},
    "@/components/InvoiceAdvancePanel":{InvoiceAdvancePanel:()=>null}});
  const page = ui("src/app/agencija/racuni/podesavanja/page.tsx").default;
  const html = renderToStaticMarkup(await page({searchParams:Promise.resolve({})}));
  assert.ok(html.includes("Automatski proknjiži") && html.includes("Automatski prenesi"));
  assert.ok(html.includes(bookType.id) && !html.includes(otherType.id));
  assert.match(html, /<input[^>]*name="knjizenje"[^>]*checked/);
  assert.match(html, /<input[^>]*name="prenos"[^>]*checked/);
  const summary=renderToStaticMarkup(await ui("src/app/agencija/firme/podesavanja/page.tsx").default());
  assert.ok(summary.includes("podesavanja#fiskalna-automatika") && summary.includes("Automatsko"));
  assert.equal(await tx.auditLog.count({where:{...company,akcija:"save_fiscal_automation"}}),1);
  console.log("PASS settings defaults, persistence, permissions, cross-company form/type, audit and rendered page");

  const service = await tx.artikal.create({data:{...company,sifra:"S",naziv:"Service",jedinica_mjere_id:unit.id,
    pdv_stopa_id:vat.id,usluga:true,prati_zalihe:false}});
  options.accountingMode="CONFIGURED";
  options.partnerAccess="AGENCY";
  const make = (goods=false,date="2026-10-14") => draft(false,1,null,date,goods?undefined:service.id);
  async function request(id) {
    const form = new FormData();
    form.set("firma_id",firm.id);
    form.set("faktura_id",id);
    form.set("expected_updated_at",(await read(id)).updated_at.toISOString());
    return form;
  }
  async function issue(id,expected="zavrsena") {
    await run(salesActions.fiscalizeOutgoingInvoice,await request(id),expected);
  }
  const test = await make();
  await issue(test);
  assert.equal((await withJournal(test)).nalog.status,"DRAFT");
  assert.equal((await read(test)).kif_entry_id,null);
  const link=await tx.fiscalCompanyLink.update({where:{firma_id:firm.id},data:{fiscal_environment:"Production",onboarding_status:"PRODUCTION_ACTIVE"}});
  fiscal.getCompany=async()=>({data:{id:link.fiscal_api_company_id,tin:firm.pib,isActive:true,environment:"Production"}});
  const detail = ui("src/app/agencija/robno/izlazne-fakture/[id]/page.tsx").default;
  const render = async (id,poruka) => renderToStaticMarkup(await detail({params:Promise.resolve({id}),searchParams:Promise.resolve({poruka})}));
  for(const [post,transfer] of [[false,false],[true,false],[false,true],[true,true]]) {
    await configure(post,transfer);
    assert.deepEqual(await settings(firm.id),{fiskalno_auto_knjizenje:post,fiskalni_kif_vrsta_id:transfer?bookType.id:null});
    const id=await make();
    const before=counts();
    await issue(id);
    const row=await withJournal(id);
    assert.equal(row.fiscal_status,"Fiscalized");
    assert.ok(row.jikr && row.iic);
    assert.equal(row.nalog.status,post?"POSTED":"DRAFT");
    assert.equal(row.nalog.proknjizen_by,post?user.id:null);
    assert.equal(row.kif_status,transfer?"IMPORTED":"WAITING_KIF");
    assert.equal(!!row.kif_entry_id,transfer);
    assert.equal(row.nalog.stavke.length,3);
    for(const [code,d,c] of [["2020",121,0],["6000",0,100],["4700",0,21]]) {
      const line=row.nalog.stavke.find(l=>l.konto_id===accounts[code].id);
      assert.equal(+line.duguje,d);
      assert.equal(+line.potrazuje,c);
      if(d) assert.equal(line.komitent_id,row.kupac_id);
    }
    const rendered=await render(id,"zavrsena:"+row.nalog.sifra);
    assert.ok(rendered.includes(post?"Proknjižen je nalog":"Kreiran je nacrt naloga"));
    assert.ok(rendered.includes(transfer?"Račun je prenesen u KIF":"Račun čeka preuzimanje u KIF"));
    assert.equal(await tx.auditLog.count({where:{...company,akcija:"post",entitet_id:row.nalog_id}}),Number(post));
    await issue(id,"nije_nacrt");
    await finish(id,"nije_nacrt");
    assert.equal(await tx.nalog.count({where:{...scope,izvorni_dokument_id:id}}),1);
    assert.equal(await tx.kifEntry.count({where:{...scope,source_id:id}}),Number(transfer));
    if(!transfer) await importKif([id]);
    await importKif([id],"kif_fiskalni_greska");
    const entry=await tx.kifEntry.findFirstOrThrow({where:{...scope,source_id:id},include:{tax_lines:true}});
    assert.equal(entry.journal_id,row.nalog_id);
    assert.equal(entry.kif_book_id,book.id);
    assert.equal(entry.fiscal_iic,row.iic);
    assert.equal(entry.posting_mode,"SOURCE_DOCUMENT");
    assert.equal(entry.tax_lines.length,1);
    assert.equal(+entry.tax_lines[0].output_vat_amount,21);
    assert.equal(invoiceEntryPostingLabel(entry,await loadInvoiceJournalStatuses([entry],agency.id)),post?"Knjiženo":"U nacrtu naloga");
    if(!post) {
      const form=new FormData();
      form.set("nalog_id",row.nalog_id);
      await run(actionLoad("src/app/agencija/nalozi/actions.ts").postJournal,form,"nalog_proknjizen");
      assert.equal(invoiceEntryPostingLabel(entry,await loadInvoiceJournalStatuses([entry],agency.id)),"Knjiženo");
    }
    assert.deepEqual(counts(),before.map(n=>n+1));
  }
  console.log("PASS test environment excluded, all four modes, source accounts/VAT, journal F9, labels, manual KIF and replay");

  const id=await make(true);
  const stockQty=async()=>+(await tx.stanjeZaliha.findUniqueOrThrow({where:{id:stock.id}})).kolicina;
  const qty=await stockQty();
  const bookState = status => tx.kifBook.update({where:{id:book.id},data:{status}});
  const clean = async () => {
    const row=await read(id);
    assert.equal(row.fiscal_status,"Fiscalized");
    assert.ok(row.iic && row.jikr);
    assert.equal(row.nalog_id,null);
    assert.equal(row.kif_entry_id,null);
    assert.equal(await tx.nalog.count({where:{...scope,izvorni_dokument_id:id}}),0);
    assert.equal(await tx.kifEntry.count({where:{...scope,source_id:id}}),0);
    assert.equal(await tx.prometZaliha.count({where:{...scope,dokument_id:id}}),0);
    assert.equal(await stockQty(),qty);
  };
  await bookState("CLOSED");
  await issue(id,"auto_zatvorena");
  const saved=await read(id);
  const sent=counts();
  await clean();
  const pending=await render(id,"auto_zatvorena");
  assert.ok(pending.includes("Završi knjiženje") && pending.includes("knjiga je zatvorena") && !pending.includes(">Fiskalizuj<"));
  await bookState("OPEN");
  for(const right of ["nalozi:create","nalozi:post","izlazni_racuni:create"]) {
    denied.add(right);
    await finish(id,"auto_prava");
    denied.clear();
  }
  const period=await tx.pdvPeriod.create({data:{...scope,mjesec:10,datum_od:new Date("2026-10-01"),datum_do:new Date("2026-10-31"),status:"LOCKED"}});
  await finish(id,"pdv_period");
  await tx.pdvPeriod.update({where:{id:period.id},data:{status:"OPEN"}});
  const lockYear = zakljucena => tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena}});
  await lockYear(true);
  await finish(id,"zakljucana");
  await lockYear(false);
  await tx.$executeRawUnsafe("SAVEPOINT auto_conflicts");
  await tx.kifEntry.create({data:{...scope,kif_book_id:book.id,kupac_id:saved.kupac_id,redni_broj:70,internal_kif_number:"QA70",
    customer_invoice_number:"QA70",invoice_date:saved.datum_racuna,total_gross:saved.ukupno_sa_pdv,fiscal_iic:saved.iic.toLowerCase()}});
  await finish(id,"auto_duplikat");
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT auto_conflicts");
  await tx.kifBook.create({data:{...scope,racun_vrsta_id:bookType.id,redni_broj:90,internal_kif_number:"QA90",mjesec:10,kif_date:book.kif_date}});
  await finish(id,"auto_vise_knjiga");
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT auto_conflicts");
  await tx.racunVrsta.update({where:{id:bookType.id},data:{aktivna:false}});
  await finish(id,"auto_vrsta");
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT auto_conflicts");
  await tx.firmaKonto.update({where:{id:accounts["6000"].id},data:{koristi_radnu_jedinicu:true}});
  await finish(id,"poslovna_jedinica_obavezna");
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT auto_conflicts");
  await tx.firmaPodrazumijevanoKonto.deleteMany({where:{firma_id:firm.id,namjena:"INVOICE_REVENUE"}});
  await finish(id,"podesavanja");
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT auto_conflicts");
  await tx.pdvStopa.update({where:{id:vat.id},data:{aktivna:false}});
  await finish(id,"auto_pdv");
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT auto_conflicts");
  await tx.fiskalniIzlazniRacun.update({where:{id},data:{jikr:null}});
  await finish(id,"lokalno_uskladjivanje");
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT auto_conflicts");
  await clean();
  const recovered=await finish(id);
  assert.equal(recovered.nalog.status,"POSTED");
  assert.equal(recovered.jikr,saved.jikr);
  assert.equal(recovered.iic,saved.iic);
  assert.ok(recovered.kif_entry_id);
  await finish(id,"nije_nacrt");
  assert.deepEqual(counts(),sent);
  assert.equal(await stockQty(),qty-1);
  assert.equal(await tx.prometZaliha.count({where:{...scope,dokument_id:id}}),1);
  assert.equal(await tx.auditLog.count({where:{...company,akcija:"import_fiscal_invoice",entitet_id:id}}),1);
  console.log("PASS rollback after posting, stock, period/year, duplicate IKOF, invalid book, VAT, accounts, rights and local recovery without resend");

  const special=await tx.racunVrsta.create({data:{...company,dokument_tip:"KIF",sifra:"AUTO",naziv:"Automatic"}});
  await configure(true,true,special.id);
  const first=await make(), second=await make();
  await issue(first);
  await issue(second);
  const books=await tx.kifBook.findMany({where:{...scope,racun_vrsta_id:special.id},include:{entries:true}});
  assert.equal(books.length,1);
  assert.equal(books[0].mjesec,10);
  assert.equal(books[0].kif_date.toISOString().slice(0,10),"2026-10-31");
  assert.equal(books[0].entries.length,2);
  assert.equal(await tx.auditLog.count({where:{...company,entitet_id:books[0].id,akcija:"AUTO_CREATE_KIF"}}),1);
  assert.deepEqual(books[0].entries.map(e=>e.source_id).sort(),[first,second].sort());
  const client=await tx.korisnik.create({data:{agencija_id:agency.id,korisnicko_ime:randomUUID(),lozinka_hash:"disabled",rola:"klijent"}});
  ctx.userId=client.id;
  options.accountingMode="FISCAL_ONLY";
  options.partnerAccess="DIRECT";
  const portal=await make();
  const formData=await request(portal);
  formData.set("reviewed","yes");
  formData.set("confirmation","CONFIRM_PRODUCTION");
  await svc.fiscalizeOutgoingInvoiceDocument({context:ctx,formData,options});
  const portalRow=await read(portal);
  assert.equal(portalRow.kif_status,"WAITING_KIF");
  assert.equal(portalRow.nalog_id,null);
  assert.equal(portalRow.kif_entry_id,null);
  console.log("PASS selected monthly KIF created once and reused, client portal kept for review");
};
