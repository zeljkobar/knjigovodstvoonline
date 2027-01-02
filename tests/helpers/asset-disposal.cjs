/* eslint-disable @typescript-eslint/no-require-imports -- isolated transaction */
const assert = require("node:assert/strict");
module.exports = async ({ tx, load, helper, user, scope, post, execution, buyer, type, kufType, zero, rate, day }) => {
  await tx.$executeRawUnsafe("SAVEPOINT g18_assets");
  const { reviewDisposal, saveDisposal, undoDisposal } = load("src/lib/fixed-assets-disposal.ts");
  const { buildAssetBatch } = load("src/lib/fixed-assets-batches.ts");
  const { firma_id, agencija_id, poslovna_godina_id } = scope;
  const start = day("2027-01-01"),
    end = day("2027-12-31");
  const categories = await helper.effectiveAssetCategories(tx, agencija_id, firma_id, poslovna_godina_id);
  const cat = await helper.resolveTemplateAssetCategory(
    tx,
    agencija_id,
    firma_id,
    categories.find((c) => c.sifra === "VOZILA").id,
    user.id,
    poslovna_godina_id,
  );
  await tx.$executeRawUnsafe("SAVEPOINT acquisition18");
  const urDate = day("2027-03-01");
  const urBook = await tx.kufBook.create({
    data: {
      ...scope,
      racun_vrsta_id: kufType.id,
      redni_broj: 889,
      mjesec: 3,
      internal_kuf_number: "G18-KUF",
      kuf_date: day("2027-03-31"),
    },
  });
  const ur = await tx.kufEntry.create({
    data: {
      ...scope,
      kuf_book_id: urBook.id,
      dobavljac_id: buyer.id,
      redni_broj: 889,
      internal_kuf_number: "UR-G18",
      supplier_invoice_number: "URA18",
      invoice_date: urDate,
      receipt_date: urDate,
      expense_account_id: cat.konto_sredstva_id,
      total_base: "100",
      total_gross: "121",
      total_input_vat: "21",
      deductible_vat: "21",
      tax_lines: {
        create: {
          vat_rate_id: rate.id,
          vat_rate_code: rate.sifra,
          vat_rate_name: rate.naziv,
          vat_rate_percent: "21",
          tax_base: "100",
          input_vat_amount: "21",
          deductible_vat_amount: "21",
          total_with_vat: "121",
        },
      },
    },
  });
  const urPost = await post({ documentType: "KUF", bookId: urBook.id, finalize: true, entryIds: [ur.id] }, execution);
  assert(urPost.ok, JSON.stringify(urPost));
  const purchase = () => load("src/lib/fixed-assets-acquisition.ts").assetPurchase(tx, scope, ur.id);
  const buy = async (n, value, expect) => {
    const f = new FormData();
    for (const [k, v] of Object.entries({
      nacin_unosa: "NEW",
      ocekivana_firma_id: firma_id,
      ocekivana_godina_id: poslovna_godina_id,
      kuf: ur.id,
      kategorija_id: cat.id,
      vrsta_imovine: "MATERIAL",
      datum_nabavke: "2027-03-01",
      datum_raspolozivosti: "2027-03-01",
      inventarski_broj: "ur-" + n,
      naziv: "X",
      poreska_klasifikacija: "II",
      nabavna_vrijednost: value,
      ostatak_vrijednosti: "0",
      metoda: "LINEAR",
      godisnja_stopa: "20",
    }))
      f.set(k, v);
    await assert.rejects(load("src/app/agencija/osnovna-sredstva/actions.ts").createFixedAsset(f), (e) => {
      if (!e.url) throw e;
      assert.match(e.url, expect);
      return true;
    });
  };
  const oldRows = await tx.stavkaNaloga.findMany({
    where: { nalog_id: urPost.journalId },
    orderBy: { redni_broj: "asc" },
  });
  assert.equal((await purchase()).rows[0].remaining, 10000);
  await buy(1, "60", /sredstvo_sacuvano/);
  await buy(2, "40,01", /raspodjela/);
  await buy(2, "40", /sredstvo_sacuvano/);
  assert.equal((await purchase()).rows.length, 0);
  assert.deepEqual(
    await tx.stavkaNaloga.findMany({ where: { nalog_id: urPost.journalId }, orderBy: { redni_broj: "asc" } }),
    oldRows,
  );
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT acquisition18");
  console.log("PASS posted KUF to 2 assets, one cent over blocked, original journal unchanged");
  const card = async (n, acc) => {
    const asset = await tx.osnovnoSredstvo.create({
      data: {
        firma_id,
        agencija_id,
        inventarski_broj: "G18-" + n,
        naziv: "Auto " + n,
        kategorija_id: cat.id,
        vrsta_imovine: "MATERIAL",
        datum_raspolozivosti: day("2026-01-01"),
        status: "ACTIVE",
      },
    });
    await tx.osParametar.create({
      data: {
        firma_id,
        agencija_id,
        sredstvo_id: asset.id,
        vazi_od: start,
        korisni_vijek_mjeseci: 60,
        konto_troska_id: cat.konto_troska_id,
        konto_sredstva_id: cat.konto_sredstva_id,
        konto_ispravke_id: cat.konto_ispravke_id,
        poreski_tretman: "GROUP_POOL",
        poreska_grupa: "III",
      },
    });
    await tx.osPromjena.create({
      data: {
        ...scope,
        sredstvo_id: asset.id,
        vrsta: "OPENING",
        status: "CONFIRMED",
        datum: start,
        delta_nabavna_vrijednost: 10000,
        delta_ispravka_vrijednosti: acc,
      },
    });
    return asset.id;
  };
  const excel = load("src/lib/fixed-assets-opening.ts");
  const xlsx = require("xlsx");
  const sample = (s) => {
    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, xlsx.utils.aoa_to_sheet([excel.headers, ...s]), "OS");
    return xlsx.write(wb, { type: "buffer", bookType: "xlsx" });
  };
  const opening = [
    ["A01", "Laptop", "RACUNARI", "2025-01-01", "1500,30", "500,10", 20, "V", 0],
    ["A02", "Plac", "ZEMLJISTE", "2025-01-01", 4000, 0, 0, "EXEMPT", 0],
  ];
  const importRows = (data, revision) => excel.importAssetOpening(tx, scope, user.id, sample(data), revision);
  await tx.$executeRawUnsafe("SAVEPOINT opening18");
  const journalCount = await tx.nalog.count({ where: scope });
  const check = await importRows(opening);
  assert.equal(check.totals.find((t) => t.code === "0238").register, -50010);
  await assert.rejects(importRows([...opening, opening[0]]), /Red 4/);
  await assert.rejects(importRows(opening, "abc"), /Ponovite/);
  await tx.$executeRawUnsafe("SAVEPOINT ps18");
  const psType = await tx.vrstaNaloga.findFirstOrThrow({ where: { sifra: "OPENING_BALANCE", sistemska: true } });
  const psLines = [];
  for (const t of [...check.totals, { code: "2410", register: -500019 }]) {
    const k = await load("src/lib/chart-period.ts").postingAccount(tx, firma_id, t.code, start);
    const v = t.code === "0238" ? t.register - 1 : t.register;
    psLines.push({
      konto_id: k.id,
      duguje: Math.max(v, 0) / 100,
      potrazuje: Math.max(-v, 0) / 100,
      redni_broj: psLines.length + 1,
    });
  }
  await tx.nalog.create({
    data: {
      ...scope,
      broj: 9998,
      status: "POSTED",
      source_type: "OPENING_BALANCE",
      vrsta_naloga_id: psType.id,
      datum: start,
      stavke: { create: psLines },
    },
  });
  const mismatch = await importRows(opening);
  assert.equal(mismatch.mismatch, true);
  await assert.rejects(importRows(opening, mismatch.revision), /uskladite/);
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT ps18");
  await importRows(opening, check.revision);
  assert.equal(await tx.nalog.count({ where: scope }), journalCount);
  await assert.rejects(importRows(opening), /već postoji/);
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT opening18");
  console.log("PASS Excel opening imported 2 cards, no GL, exact cents, invalid preview and duplicates blocked");
  const first = await card(1, 6000),
    second = await card(2, 7500),
    third = await card(3, 0);
  const invoice = async (n, month, base, tax, automatic, bookId) => {
    const book = bookId
      ? { id: bookId }
      : await tx.kifBook.create({
          data: {
            ...scope,
            racun_vrsta_id: type.id,
            redni_broj: n,
            mjesec: month,
            kif_date: new Date(Date.UTC(2027, month, 0)),
            internal_kif_number: "G18-" + n,
          },
        });
    const r = tax ? rate : zero;
    return tx.kifEntry.create({
      data: {
        ...scope,
        kif_book_id: book.id,
        kupac_id: buyer.id,
        redni_broj: n,
        sep_automation: automatic,
        internal_kif_number: "G18-" + n,
        customer_invoice_number: "SALE-G18-" + n,
        invoice_date: new Date(Date.UTC(2027, month - 1, 1)),
        vat_transaction_type: tax ? "DOMESTIC" : "NON_TAXABLE",
        total_base: base,
        total_gross: base + tax,
        total_output_vat: tax,
        tax_lines: {
          create: {
            vat_rate_id: r.id,
            vat_rate_code: r.sifra,
            vat_rate_name: r.naziv,
            vat_rate_percent: tax ? 21 : 0,
            tax_base: base,
            output_vat_amount: tax,
            total_with_vat: base + tax,
          },
        },
      },
    });
  };
  const a = await invoice(811, 1, 8000, 0, true),
    other = await invoice(812, 1, 100, 21, true, a.kif_book_id);
  const posted = await post(
    { documentType: "KIF", bookId: a.kif_book_id, entryIds: [a.id, other.id], finalize: true },
    execution,
  );
  assert(posted.ok, JSON.stringify(posted));
  const get = async (journal) =>
    tx.stavkaNaloga.findMany({
      where: { nalog_id: journal },
      include: { firma_konto: true },
      orderBy: { redni_broj: "asc" },
    });
  const before = await get(posted.journalId);
  const vat = (mjesec = 1) =>
    load("src/lib/pdv-service.ts").calculatePdvReturn(
      { agencijaId: agencija_id, firmaId: firma_id, poslovnaGodinaId: poslovna_godina_id, godina: 2027, mjesec },
      tx,
    );
  const pdvBefore = await vat();
  const selection = {
    invoiceId: a.id,
    date: start,
    cards: [
      { id: first, price: 600000 },
      { id: second, price: 200000 },
    ],
    revenue: {},
    reason: "",
    committee: "",
  };
  const preview = async (s) => reviewDisposal(tx, scope, s);
  const save = async (s, r, d) => saveDisposal(tx, scope, user.id, s, r, null, d);
  const rev = await preview(selection);
  await assert.rejects(preview({ ...selection, cards: [...selection.cards, { id: third, price: 1 }] }), /prelazi/);
  await assert.rejects(preview({ ...selection, cards: [selection.cards[0], selection.cards[0]] }), /jednom/);
  await assert.rejects(save(selection, "stale"), /izmijenjeni/);
  await tx.$executeRawUnsafe("SAVEPOINT assetLock");
  await tx.poslovnaGodina.update({ where: { id: poslovna_godina_id }, data: { zakljucena: true } });
  await assert.rejects(save(selection, rev.revision), /otvorenoj godini/);
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT assetLock");
  await tx.pdvPeriod.deleteMany({ where: { ...scope, mjesec: 1 } });
  await tx.pdvPeriod.create({
    data: { ...scope, mjesec: 1, datum_od: start, datum_do: day("2027-01-31"), status: "LOCKED" },
  });
  await assert.rejects(save(selection, rev.revision), /zaključan/);
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT assetLock");
  const actions = load("src/app/agencija/osnovna-sredstva/disposal-actions.ts");
  const form = new FormData();
  for (const [k, v] of Object.entries({
    ocekivana_firma_id: firma_id,
    ocekivana_godina_id: poslovna_godina_id,
    datum: "2027-01-01",
    kartica: first,
    racun: a.id,
  }))
    form.set(k, v);
  for (const row of selection.cards) {
    form.append("sredstvo", row.id);
    form.append("cijena", String(row.price / 100));
  }
  const ui = await actions.previewDisposal(form);
  assert.equal(ui.revision, rev.revision, ui.error);
  form.set("revizija", ui.revision);
  form.set("ugovor", new Blob(["%PDF-test"], { type: "application/pdf" }), "test.pdf");
  const result = {};
  await assert.rejects(actions.confirmDisposal(form), (e) => {
    result.id = e.url?.split("?zapisnik=")[1];
    assert(result.id, decodeURIComponent(e.url ?? e.message));
    return true;
  });
  await assert.rejects(save(selection, rev.revision), /već povezana/);
  assert.deepEqual(await get(posted.journalId), before);
  assert.deepEqual(await vat(), pdvBefore);
  const document = await tx.osIsknjizenje.findFirstOrThrow({
    where: { id: result.id },
    include: { nalog: true, promjene: true },
  });
  assert.equal(document.promjene.length, 2);
  assert.equal(Buffer.from(document.prilog).toString(), "%PDF-test");
  const html = async (path, id, query = {}) =>
    new Response(
      await require("react-dom/server").renderToReadableStream(
        await load(path).default({ params: Promise.resolve({ id }), searchParams: Promise.resolve(query) }),
      ),
    ).text();
  const print = await html("src/app/stampa/osnovna-sredstva/isknjizenje/[id]/page.tsx", result.id);
  assert(print.includes("Auto 1") && print.includes("Auto 2") && print.includes("Preuzmi ugovor"));
  const restoredView = await html("src/app/agencija/osnovna-sredstva/[id]/prodaja/page.tsx", second);
  assert.match(restoredView, /Poništi cijelo isknjiženje/);
  assert.match(document.nalog.sifra, /^OS-/);
  const amounts = (lines) => lines.map((l) => [l.firma_konto.sifra, Number(l.duguje), Number(l.potrazuje)]).sort();
  assert.deepEqual(
    amounts(await get(document.nalog_id)),
    [
      ["6128", 0, -8000],
      ["0234", 0, 10000],
      ["0234", 0, 10000],
      ["0238", 6000, 0],
      ["0238", 7500, 0],
      ["6701", 0, 2000],
      ["5704", 500, 0],
    ].sort(),
  );
  const removeKif = (entry) =>
    load("src/lib/kif-entry-deletion.ts").deleteKifEntryInTransaction(tx, {
      id: entry.id,
      bookId: entry.kif_book_id,
      firmaId: firma_id,
      agencijaId: agencija_id,
      godinaId: poslovna_godina_id,
      userId: user.id,
      reason: "Kontrola",
      canDeleteJournal: true,
    });
  await assert.rejects(removeKif(a), /prodajom osnovnog/);
  await tx.$executeRawUnsafe("SAVEPOINT other18");
  await removeKif(other);
  assert.deepEqual(
    await get(posted.journalId),
    before.filter((l) => l.kif_entry_id === a.id),
  );
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT other18");
  const events = await load("src/lib/fixed-assets-tax-events.ts").automaticTaxEvents(
    tx,
    scope,
    { assets: [first, second].map((id) => ({ id, classification: "III" })) },
    start,
    end,
  );
  assert.deepEqual(events.events.map((e) => e.amount).sort(), [200000, 600000]);
  await undoDisposal(tx, scope, user.id, result.id, "Pogrešan izbor");
  await assert.rejects(undoDisposal(tx, scope, user.id, result.id, "Ponovo"), /Nema aktivnog/);
  assert.equal(
    await tx.osnovnoSredstvo.count({ where: { firma_id, id: { in: [first, second] }, status: "ACTIVE" } }),
    2,
  );
  assert.deepEqual(await get(posted.journalId), before);
  console.log(
    "PASS SEP posted shared KIF two cars 8000, +2000/-500, 6128 credit -8000, original lines, buyer/VAT untouched, OA and reversal",
  );
  const b = await invoice(813, 7, 10000, 2100, true);
  const s = { ...selection, invoiceId: b.id, date: b.invoice_date };
  const bPost = await post({ documentType: "KIF", bookId: b.kif_book_id, finalize: true, entryIds: [b.id] }, execution);
  assert(bPost.ok, JSON.stringify(bPost));
  const bLines = await get(bPost.journalId);
  const julyVat = await vat(7);
  await tx.$executeRawUnsafe("SAVEPOINT office18");
  await tx.kifEntry.update({
    where: { id: b.id },
    data: { source_type: "OUTGOING_INVOICE", source_id: require("node:crypto").randomUUID() },
  });
  assert.equal((await preview(s)).record.cards.length, 2);
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT office18");
  const rendered = await html("src/app/agencija/osnovna-sredstva/[id]/prodaja/page.tsx", first, { racun: b.id });
  assert.match(rendered, /Dodaj sredstvo/);
  assert.match(rendered, /SALE-G18-813/);
  const rb = await preview(s);
  assert(rb.record.cards.every((c) => c.depreciation > 0));
  const mixed = await save(s, rb.revision);
  const m = await tx.osIsknjizenje.findFirstOrThrow({ where: { id: mixed.id } });
  const rows = amounts(await get(m.nalog_id));
  assert.equal(
    rows.filter(([k]) => k.startsWith("6") && !k.startsWith("67")).reduce((n, l) => n + l[2], 0),
    -8000,
  );
  assert(!rows.some(([k]) => k.startsWith("47") || k.startsWith("20")));
  assert.deepEqual(await get(bPost.journalId), bLines);
  assert.deepEqual(await vat(7), julyVat);
  const am = await tx.osObracun.findUniqueOrThrow({ where: { id: m.snapshot.autoBatch }, include: { pokrica: true } });
  assert.equal(am.pokrica.length, 2);
  assert(am.pokrica.every((p) => p.period_do.toISOString().startsWith("2027-06-30")));
  assert((await get(am.nalog_id)).every((l) => ["5400", "0238"].includes(l.firma_konto.sifra)));
  const annual = await buildAssetBatch(tx, scope, start, end);
  assert.deepEqual(
    annual.snapshot.coverage.map((c) => c.assetId),
    [third],
  );
  console.log(
    "PASS mixed SEP July, separate AM for both sold cards, 2000 regular sales retained, other annual AM unaffected",
  );
  const directBook = await tx.kifBook.create({
    data: {
      ...scope,
      racun_vrsta_id: type.id,
      redni_broj: 814,
      mjesec: 10,
      kif_date: day("2027-10-31"),
      internal_kif_number: "G18-814",
    },
  });
  const newInvoice = new FormData();
  for (const [k, v] of Object.entries({
    ocekivana_firma_id: firma_id,
    ocekivana_godina_id: poslovna_godina_id,
    os_sredstvo_id: third,
    kif_book_id: directBook.id,
    kupac_id: buyer.id,
    customer_invoice_number: "SALE-G18-814",
    invoice_date: "2027-10-01",
    invoice_total: "14520",
    vat_rate_id: rate.id,
    tax_base: "12000",
    output_vat_amount: "2520",
    vat_transaction_type: "DOMESTIC",
  }))
    newInvoice.set(k, v);
  await assert.rejects(load("src/app/agencija/racuni/actions.ts").createKifEntry(newInvoice), (e) => {
    if (!e.url) throw e;
    assert.match(decodeURIComponent(e.url), /prodaja$/);
    return true;
  });
  const c = await tx.kifEntry.findFirstOrThrow({ where: { ...scope, kif_book_id: directBook.id, source_id: third } });
  await tx.$executeRawUnsafe("SAVEPOINT draft18");
  await removeKif(c);
  assert.equal(
    await tx.osPromjena.count({ where: { ...scope, sredstvo_id: third, vrsta: "SALE", status: "DRAFT" } }),
    0,
  );
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT draft18");
  const direct = { ...selection, invoiceId: c.id, date: c.invoice_date, cards: [{ id: third, price: 1200000 }] };
  const view = await preview(direct);
  const out = await post(
    {
      documentType: "KIF",
      bookId: c.kif_book_id,
      finalize: true,
      entryIds: [c.id],
      assetSale: async (db, journalId, entryId, lines) =>
        (await saveDisposal(db, scope, user.id, direct, view.revision, null, { journalId, lines })).directLines,
    },
    execution,
  );
  assert(out.ok, JSON.stringify(out));
  const directRows = amounts(await get(out.journalId));
  assert.deepEqual(directRows.map((r) => r[0]).sort(), ["0234", "0238", "2020", "4700", "6701"]);
  assert.equal(directRows.find((r) => r[0] === "4700")[2], 2520);
  const directDoc = await tx.osIsknjizenje.findFirstOrThrow({ where: { kif_entry_id: c.id } });
  await undoDisposal(tx, scope, user.id, directDoc.id, "Ispravka");
  const annual2 = await buildAssetBatch(tx, scope, start, end);
  assert.equal(annual2.snapshot.coverage[0].from, "2027-10-01");
  const writeOff = {
    ...direct,
    invoiceId: null,
    cards: [{ id: third, price: 0 }],
    reason: "Kvar",
    committee: "A, B, C",
  };
  const w = await save(writeOff, (await preview(writeOff)).revision);
  const doc = await tx.osIsknjizenje.findFirstOrThrow({ where: { id: w.id } });
  assert((await get(doc.nalog_id)).some((l) => l.firma_konto.sifra === "5705"));
  console.log("PASS direct KIF posting, AM retained on undo, write-off 5705");
  await load("src/lib/company-purge.ts").purgeCompanyData(tx, {
    agencijaId: agencija_id,
    firmaId: firma_id,
    potvrdaNaziva: "A",
    korisnikId: user.id,
  });
  assert.equal(await tx.osIsknjizenje.count({ where: { firma_id } }), 0);
  assert.equal(await tx.osPromjena.count({ where: { firma_id } }), 0);
  console.log("PASS real purge after grouped OS with KIF, AM, attachment, reversal");
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT g18_assets");
};
