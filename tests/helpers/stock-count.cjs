/* eslint-disable @typescript-eslint/no-require-imports -- PostgreSQL fixture in caller savepoint */
const assert = require("node:assert/strict");
module.exports = async function check({
  tx,
  load,
  scope,
  user,
  day,
  runAction,
  rate,
  buyer,
  type,
  execution,
  firma,
  poslovnaGodina,
}) {
  const a = load("src/app/agencija/robno/popis/actions.ts");
  const { firma_id, agencija_id, poslovna_godina_id } = scope;
  const owner = { firma_id, agencija_id },
    base = { firma_id, datum: "2027-09-05" };
  const vat = async () =>
    JSON.stringify(
      (
        await load("src/lib/pdv-service.ts").calculatePdvReturn(
          {
            firmaId: firma_id,
            agencijaId: agencija_id,
            poslovnaGodinaId: poslovna_godina_id,
            godina: 2027,
            mjesec: 9,
          },
          tx,
        )
      ).totals,
    );
  const before = await vat();
  const books = () => Promise.all([tx.kifEntry.count({ where: scope }), tx.kufEntry.count({ where: scope })]);
  const oldBooks = await books();
  const render = async (path, id) => {
    const page = load("src/app/" + path + "/page.tsx").default;
    const tree = await page({ params: Promise.resolve({ id }), searchParams: Promise.resolve({ id }) });
    return new Response(await require("react-dom/server").renderToReadableStream(tree)).text();
  };
  const item = await tx.artikal.findFirstOrThrow({ where: { firma_id, sifra: "1" } });
  const make = async (sifra) =>
    tx.artikal.create({
      data: {
        ...owner,
        sifra,
        naziv: sifra,
        jedinica_mjere_id: item.jedinica_mjere_id,
        prati_zalihe: true,
        usluga: false,
        pdv_stopa_id: rate.id,
      },
    });
  const taxLock = async () => {
    await tx.pdvPeriod.upsert({
      where: { firma_id_poslovna_godina_id_mjesec: { firma_id, poslovna_godina_id, mjesec: 9 } },
      create: { ...scope, mjesec: 9, datum_od: day("2027-09-01"), datum_do: day("2027-09-30"), status: "LOCKED" },
      update: { status: "LOCKED" },
    });
  };
  const wh = (tip_prodaje) =>
    tx.magacin.create({ data: { ...owner, tip_prodaje, sifra: "P" + tip_prodaje, naziv: tip_prodaje } });
  const mp = await wh("RETAIL"),
    vp = await wh("WHOLESALE");
  const item21 = await make("pop21"),
    other = await make("popnew");
  const key = (w, it = item21) => ({ ...scope, magacin_id: w.id, artikal_id: it.id });
  const stock = async (w, it) => {
    const r = await tx.stanjeZaliha.findFirst({ where: key(w, it) });
    return (
      r &&
      [r.kolicina, r.nabavna_vrijednost, r.maloprodajna_vrijednost, r.razlika_u_cijeni, r.ukalkulisani_pdv].map(
        Number,
      )
    );
  };
  for (const w of [mp, vp])
    await tx.stanjeZaliha.create({
      data: {
        ...key(w),
        kolicina: 10,
        prosjecna_nabavna_cijena: 100,
        nabavna_vrijednost: 1000,
        ...(w === mp ? { maloprodajna_vrijednost: 1573, razlika_u_cijeni: 300, ukalkulisani_pdv: 273 } : {}),
      },
    });
  const create = async (data) => {
    await runAction(a.createInventoryCount, { ...base, ...data }, "kreiran");
    const c = await tx.popisRobe.findFirstOrThrow({ where: scope, orderBy: { broj: "desc" } });
    const ref = { firma_id, popis_id: c.id, ...(data.iz_obracuna ? { iz_obracuna: 1 } : {}) };
    if (!data.iz_obracuna) await runAction(a.fillInventoryCountBookQuantities, ref, "popunjeno");
    return ref;
  };
  const change = async (f, n, it = item21, props = {}, msg = "stavka_sacuvana") => {
    const line = await tx.stavkaPopisaRobe.findFirstOrThrow({
      where: { popis_robe_id: f.popis_id, artikal_id: it.id },
    });
    await runAction(a.updateInventoryCountLine, { ...f, stavka_id: line.id, stvarna_kolicina: n, ...props }, msg);
  };
  const post = (f, msg = "proknjizen") => runAction(a.postInventoryCount, f, msg);
  const undo = (f, msg = "ponisten") =>
    runAction(a.deleteInventoryCount, { ...f, razlog: "Provjera poništavanja" }, msg);
  const journal = async (f) => {
    const j = await tx.nalog.findFirstOrThrow({
      where: { ...scope, source_type: "STOCK_COUNT", izvorni_dokument_id: f.popis_id, is_deleted: false },
      include: { stavke: { include: { firma_konto: true } } },
    });
    assert.equal(j.status, "POSTED");
    assert.match(j.sifra, /^POP/);
    return Object.fromEntries(j.stavke.map((l) => [l.firma_konto.sifra, Number(l.duguje) - Number(l.potrazuje)]));
  };
  const doc = await create({ magacin_id: mp.id });
  await change(doc, 9);
  await post({ ...doc, firma_id: agencija_id }, "prava");
  await post({ ...doc, verzija: "outdated" }, "Popis");
  await tx.$executeRawUnsafe("SAVEPOINT closedyearpop");
  await tx.poslovnaGodina.update({ where: { id: poslovna_godina_id }, data: { zakljucena: true } });
  await post(doc, "zakljucana_godina");
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT closedyearpop");
  await tx.$executeRawUnsafe("SAVEPOINT stalepop");
  await tx.stanjeZaliha.create({
    data: { ...key(mp, other), kolicina: 1, prosjecna_nabavna_cijena: 1, nabavna_vrijednost: 1 },
  });
  await post(doc, "Lager");
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT stalepop");
  await tx.$executeRawUnsafe("SAVEPOINT lockpop");
  await taxLock();
  await post(doc, "PDV");
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT lockpop");
  await post(doc);
  await post(doc, "nije_nacrt");
  assert.deepEqual(await stock(mp), [9, 900, 1415.7, 270, 245.7]);
  assert.deepEqual(await journal(doc), { 5741: 121, 1340: -157.3, 1349: 30, 1344: 27.3, 4740: -21 });
  assert.equal(JSON.parse(await vat()).totalOutput, 21);
  assert.deepEqual(await books(), oldBooks);
  for (const p of ["agencija/robno/popis/[id]", "stampa/robno/popis/[id]", "agencija/racuni/kif/manjkovi"])
    assert.match(await render(p, doc.popis_id), /21,00/);
  await undo(doc);
  assert.equal(await vat(), before);
  assert.deepEqual(await stock(mp), [10, 1000, 1573, 300, 273]);
  const plus = await create({ magacin_id: mp.id });
  await change(plus, 1, other, { rucna_cijena: 100, mp_cijena: "157,30" });
  await post(plus);
  assert.deepEqual(await journal(plus), { 1340: 157.3, 1349: -30, 1344: -27.3, 6742: -100 });
  assert.equal(await vat(), before);
  await undo(plus);
  assert.equal(await stock(mp, other), null);
  const equal = await create({ magacin_id: mp.id });
  await post(equal, "zakljucen_bez_razlike");
  await undo(equal);
  await runAction(
    a.createInventoryCount,
    { ...base, magacin_id: vp.id, bez_pdv: 1 },
    encodeURIComponent("Obrazložite"),
  );
  const exempt = await create({ magacin_id: vp.id, bez_pdv: 1, razlog_pdv: "Zapisnik 123" });
  await change(exempt, 9);
  await post(exempt);
  assert.deepEqual(await journal(exempt), { 5741: 100, 1320: -100 });
  assert.equal(await vat(), before);
  await undo(exempt);
  const whDoc = await create({ magacin_id: vp.id });
  await change(whDoc, 9);
  await post(whDoc);
  assert.deepEqual(await journal(whDoc), { 5741: 121, 1320: -100, 4740: -21 });
  await undo(whDoc);
  console.log("PASS POP MP/VP, stock reversal, VAT exception, surplus with no stock and unchanged quantities");
  const financial = {
    iz_obracuna: 1,
    vrsta: "FINANCIAL",
    tip: "VP",
    manjak_21: "100",
    manjak_15: "100",
    manjak_7: "100",
  };
  await runAction(a.createInventoryCount, { ...base, ...financial }, "Za");
  await tx.poslovnaGodina.update({ where: { id: poslovna_godina_id }, data: { periodicno_razduzenje: true } });
  const movement = await tx.prometZaliha.count({ where: scope });
  const transfer = load("src/app/agencija/robno/prenos/actions.ts");
  await runAction(
    transfer.createInventoryTransfer,
    {
      ...base,
      datum: "2027-08-30",
      iz_obracuna: 1,
      vrsta: "FINANCIAL",
      smjer: "VP_MP",
      nabavna: "1000",
      mp_21: "1573",
    },
    "kreiran",
  );
  const t = await tx.prenosRobe.findFirstOrThrow({ where: scope });
  await runAction(transfer.postInventoryTransfer, { firma_id, iz_obracuna: 1, prenos_id: t.id }, "proknjizen");
  const mpForm = { ...financial, tip: "MP", manjak_21: "157.30", manjak_15: "", manjak_7: "" };
  const enf = process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT;
  try {
    process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT = "true";
    assert.equal(
      await load("src/lib/module-access.ts").moduleDenied(tx, agencija_id, firma_id, ["ROBNO"]),
      "ROBNO",
    );
    const retail = await create(mpForm);
    const stale = await create(mpForm);
    await post(retail);
    // Same percentage, different balances. Do not allow posting an outdated preview.
    await post(stale, "Promijenjena");
    await undo(stale, "obrisan");
    for (const p of ["agencija/zavrsni-racun/obracun-zaliha/popis", "stampa/zavrsni-racun/popis/[id]"])
      assert.match(await render(p, retail.popis_id), /23,08%/);
    assert.deepEqual(await journal(retail), { 5741: 121, 1340: -157.3, 1349: 30, 1344: 27.3, 4740: -21 });
    assert.equal(JSON.parse(await vat()).totalOutput, 21);
    await undo(retail);
  } finally {
    if (enf === undefined) delete process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT;
    else process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT = enf;
  }
  const wholesaleSurplus = await create({
    ...financial,
    manjak_21: "",
    manjak_15: "",
    manjak_7: "",
    visak_0: "1500",
  });
  await post(wholesaleSurplus);
  assert.deepEqual(await journal(wholesaleSurplus), { 1320: 1500, 6742: -1500 });
  const admin = load("src/lib/pdv-period-flow.ts");
  const service = load("src/lib/pdv-service.ts");
  const pdv = (op, form = new FormData()) =>
    admin.mutatePdv({ agencijaId: agencija_id, user, firma, poslovnaGodina }, 9, op, form);
  const input = {
    agencijaId: agencija_id,
    firmaId: firma_id,
    poslovnaGodinaId: poslovna_godina_id,
    godina: 2027,
    mjesec: 9,
  };
  const read = () =>
    tx.pdvPrijava.findFirstOrThrow({ where: { ...scope, pdv_period: { mjesec: 9 } }, include: { stavke: true } });
  await pdv("refresh");
  await tx.$executeRawUnsafe("SAVEPOINT otp");
  await require("./write-off.cjs")({
    tx,
    load,
    runAction,
    scope,
    base,
    mp,
    vp,
    item21,
    other,
    key,
    stock,
    taxLock,
    pdv,
    read,
    service,
    input,
    render,
    user,
  });
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT otp");
  const old = await read();
  const all = await create(financial);
  await post(all);
  assert.deepEqual(await journal(all), { 5741: 343, 1320: -300, 4740: -21, 4751: -15, 4750: -7 });
  await tx.$executeRawUnsafe("SAVEPOINT combinedOTP");
  const ot = load("src/app/agencija/robno/otpis/actions.ts");
  await runAction(
    ot.createInventoryWriteOff,
    {
      ...base,
      iz_obracuna: 1,
      vrsta: "FINANCIAL",
      tip: "VP",
      razlog: "DAMAGED",
      pdv_tretman: "PARTIAL",
      osnov_izuzeca: "Normativ",
      iznos_21: "150",
      oporezivo_21: "100",
    },
    "kreiran",
  );
  const otp = await tx.otpisRobe.findFirstOrThrow({ where: scope, orderBy: { broj: "desc" } });
  await runAction(ot.postInventoryWriteOff, { firma_id, otpis_id: otp.id, iz_obracuna: 1 }, "proknjizen");
  await pdv("refresh");
  await pdv("post");
  const both = await read();
  assert.equal(Number(both.total_output_vat), 64);
  const same = await tx.stavkaNaloga.findMany({
    where: { nalog_id: both.journal_id, firma_konto: { sifra: "4740" } },
  });
  assert.equal(same.length, 1);
  assert.equal(Number(same[0].duguje), 42);
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT combinedOTP");
  await tx.$executeRawUnsafe("SAVEPOINT regularpop");
  const book = await tx.kifBook.create({
    data: {
      ...scope,
      racun_vrsta_id: type.id,
      redni_broj: 20,
      mjesec: 9,
      kif_date: day("2027-09-30"),
      internal_kif_number: "KIF-POP",
    },
  });
  await tx.kifEntry.create({
    data: {
      ...scope,
      kif_book_id: book.id,
      kupac_id: buyer.id,
      redni_broj: 90,
      internal_kif_number: "KIF-POP-1",
      customer_invoice_number: "SALE-POP",
      invoice_date: day("2027-09-06"),
      vat_transaction_type: "DOMESTIC",
      total_base: 100,
      total_output_vat: 21,
      total_gross: 121,
      tax_lines: {
        create: {
          vat_rate_id: rate.id,
          vat_rate_code: rate.sifra,
          vat_rate_name: "21",
          vat_rate_percent: 21,
          tax_base: 100,
          output_vat_amount: 21,
          total_with_vat: 121,
        },
      },
    },
  });
  await load("src/lib/invoice-book-posting.ts").postInvoiceBookInContext(
    { documentType: "KIF", bookId: book.id, finalize: true },
    execution,
  );
  assert.equal((await service.calculatePdvReturn(input, tx)).totals.totalOutput, 64);
  await pdv("refresh");
  await pdv("post");
  const combined = await read();
  assert.equal(Number(combined.total_output_vat), 64);
  const joint = await tx.stavkaNaloga.findMany({
    where: { nalog_id: combined.journal_id },
    include: { firma_konto: true },
  });
  assert.deepEqual(
    Object.fromEntries(joint.map((l) => [l.firma_konto.sifra, Number(l.duguje) - Number(l.potrazuje)])),
    { 4700: 21, 4740: 21, 4751: 15, 4750: 7, 4790: -64 },
  );
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT regularpop");
  assert.ok(await service.advanceExportIssue(input, old.izvor_hash));
  assert.equal((await service.calculatePdvReturn({ ...input, mjesec: 8 }, tx)).totals.totalOutput, 0);
  assert.equal((await service.calculatePdvReturn({ ...input, mjesec: 10 }, tx)).totals.totalOutput, 0);
  assert.equal(await tx.prometZaliha.count({ where: scope }), movement);
  await pdv("refresh");
  await pdv("refresh");
  const declaration = await read();
  assert.equal(await service.advanceExportIssue(input, declaration.izvor_hash), null);
  const fields = Object.fromEntries(declaration.stavke.map((r) => [r.sifra, Number(r.sistemska_vrijednost)]));
  const xml = load("src/lib/pdv-xml.ts").buildPdvXml(declaration.stavke);
  for (const [k, n] of Object.entries({
    10: 121,
    11: 115,
    12: 107,
    16: 21,
    17: 15,
    18: 7,
    24: 43,
    25: 0,
    27: 0,
    28: 43,
    29: 0,
  })) {
    assert.equal(fields[k], n);
    assert.ok(xml.includes("<Iznos" + k + ">" + n + ".0000"));
  }
  await pdv("post");
  const closing = await tx.stavkaNaloga.findMany({
    where: { nalog_id: (await read()).journal_id },
    include: { firma_konto: true },
  });
  assert.deepEqual(
    Object.fromEntries(closing.map((l) => [l.firma_konto.sifra, Number(l.duguje) - Number(l.potrazuje)])),
    { 4740: 21, 4751: 15, 4750: 7, 4790: -43 },
  );
  await undo(all, "Prvo");
  const lock = new FormData();
  lock.set("potvrda", "DA");
  await pdv("lock", lock);
  await undo(all, "PDV");
  const unlock = new FormData();
  unlock.set("potvrda", "DA");
  unlock.set("razlog", "QA ispravka popisa");
  await pdv("reopen", unlock);
  await undo(all);
  assert.ok(await service.advanceExportIssue(input, declaration.izvor_hash));
  await pdv("refresh");
  assert.equal(Number((await read()).total_output_vat), 0);
  assert.equal(await vat(), before);
  console.log(
    "PASS POP average margin, VAT register, fields 10-12/16-18/24/28, XML, ledger 4740/4751/4750, locks and reversal",
  );
  await tx.firma.update({ where: { id: firma_id }, data: { pdv_obveznik: false } });
  const noVat = await create({ ...financial, manjak_21: "", manjak_15: "", manjak_7: "", manjak_0: "30" });
  await post(noVat);
  assert.deepEqual(await journal(noVat), { 5741: 30, 1320: -30 });
  assert.equal(await vat(), before);
  await load("src/lib/company-purge.ts").purgeCompanyData(tx, {
    agencijaId: agencija_id,
    firmaId: firma_id,
    potvrdaNaziva: "A",
    korisnikId: user.id,
  });
  assert.equal(await tx.popisRobe.count({ where: { firma_id } }), 0);
  assert.equal(await tx.kifManjak.count({ where: { popis_id: all.popis_id } }), 0);
  assert.equal(await tx.stavkaPopisaRobe.count({ where: { popis_robe_id: doc.popis_id } }), 0);
  console.log("PASS POP nonpayer and actual company purge");
};
