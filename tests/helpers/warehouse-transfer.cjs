/* eslint-disable @typescript-eslint/no-require-imports -- PostgreSQL fixture in caller savepoint */
const assert = require("node:assert/strict");
module.exports = async function check({ tx, load, scope, user, day, runAction, rate }) {
  const a = load("src/app/agencija/robno/prenos/actions.ts");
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
  const first = await make("P1"),
    second = await make("P2");
  const wh = (sifra, tip_prodaje) => tx.magacin.create({ data: { ...owner, sifra, tip_prodaje, naziv: sifra } });
  const vp = await wh("V1", "WHOLESALE"),
    vp2 = await wh("V2", "WHOLESALE"),
    mp = await wh("M1", "RETAIL"),
    mp2 = await wh("M2", "RETAIL");
  const key = (w, it = first) => ({ ...scope, magacin_id: w.id, artikal_id: it.id });
  for (const it of [first, second])
    await tx.stanjeZaliha.create({
      data: { ...key(vp, it), kolicina: 10, nabavna_vrijednost: 1000, prosjecna_nabavna_cijena: 100 },
    });
  const state = async (w, it = first) => {
    const s = await tx.stanjeZaliha.findFirst({ where: key(w, it) });
    return (
      s &&
      [s.kolicina, s.nabavna_vrijednost, s.maloprodajna_vrijednost, s.razlika_u_cijeni, s.ukalkulisani_pdv].map(
        Number,
      )
    );
  };
  const latest = async (data) => {
    await runAction(a.createInventoryTransfer, { ...base, ...data }, "kreiran");
    const d = await tx.prenosRobe.findFirstOrThrow({ where: scope, orderBy: { broj: "desc" } });
    return { firma_id, prenos_id: d.id, ...(data.iz_obracuna ? { iz_obracuna: 1 } : {}) };
  };
  const route = (w, d) => ({ izvorni_magacin_id: w.id, odredisni_magacin_id: d.id });
  const add = (f, kolicina, price = "", it = first, expected = "stavka_dodata") =>
    runAction(
      a.addInventoryTransferLine,
      { ...f, artikal_id: it.id, kolicina, prodajna_cijena_sa_pdv: price },
      expected,
    );
  const draft = async (w, d, qty, price) => {
    const f = await latest(route(w, d));
    await add(f, qty, price);
    return f;
  };
  const post = (f, expected = "proknjizen") => runAction(a.postInventoryTransfer, f, expected);
  const remove = (f, expected = "ponisten") =>
    runAction(a.deleteInventoryTransfer, { ...f, razlog: "Greška u prenosu" }, expected);
  const lines = async (f) => {
    const j = await tx.nalog.findFirstOrThrow({
      where: { ...scope, izvorni_dokument_id: f.prenos_id, source_type: "WAREHOUSE_TRANSFER", is_deleted: false },
      include: { stavke: { include: { firma_konto: true }, orderBy: { redni_broj: "asc" } } },
    });
    assert.equal(j.status, "POSTED");
    assert.match(j.sifra, /^PRN/);
    return j.stavke.map((l) => [l.firma_konto.sifra, Number(l.duguje) || 0, Number(l.potrazuje) || 0]);
  };
  const journalCount = (f) =>
    tx.nalog.count({ where: { ...scope, izvorni_dokument_id: f.prenos_id, is_deleted: false } });
  const rows = (gross, margin, vat, cost) => [
    ["1340", gross, 0],
    ["1349", 0, margin],
    ...(vat ? [["1344", 0, vat]] : []),
    ["1320", 0, cost],
  ];
  await runAction(a.createInventoryTransfer, { ...base, ...route(vp, vp) }, "magacini");
  await runAction(
    a.createInventoryTransfer,
    { ...base, ...route(vp, mp), datum: "2026-01-01" },
    "datum_van_godine",
  );
  const price = await tx.cijenaArtikla.create({
    data: {
      ...owner,
      artikal_id: first.id,
      magacin_id: mp.id,
      tip: "MALOPRODAJNA",
      cijena_sa_pdv: 157.3,
      cijena_bez_pdv: 130,
      pdv_stopa_procenat: 21,
    },
  });
  const edit = await draft(vp, mp, 1);
  const original = await tx.stavkaPrenosaRobe.findFirstOrThrow({ where: { prenos_robe_id: edit.prenos_id } });
  assert.equal(Number(original.prodajna_vrijednost), 157.3);
  const line = { ...edit, stavka_id: original.id };
  await tx.cijenaArtikla.update({ where: { id: price.id }, data: { cijena_sa_pdv: 145.2, cijena_bez_pdv: 120 } });
  await post(edit, "Promijenjeno");
  await runAction(a.refreshInventoryTransferSnapshot, edit, "osvjezeno");
  assert.equal(
    Number((await tx.stavkaPrenosaRobe.findUniqueOrThrow({ where: { id: original.id } })).prodajna_vrijednost),
    145.2,
  );
  await tx.cijenaArtikla.update({ where: { id: price.id }, data: { cijena_sa_pdv: 157.3, cijena_bez_pdv: 130 } });
  await runAction(
    a.updateInventoryTransferLine,
    { ...line, kolicina: "1,25", prodajna_cijena_sa_pdv: "121" },
    "stavka_sacuvana",
  );
  assert.equal(
    Number((await tx.prenosRobe.findUniqueOrThrow({ where: { id: edit.prenos_id } })).ukupna_nabavna_vrijednost),
    125,
  );
  await runAction(a.refreshInventoryTransferSnapshot, edit, "osvjezeno");
  assert.equal(
    Number((await tx.stavkaPrenosaRobe.findUniqueOrThrow({ where: { id: original.id } })).prodajna_vrijednost),
    151.25,
  );
  await post({ ...edit, verzija: "stara" }, "Dokument");
  await runAction(a.deleteInventoryTransferLine, line, "stavka_obrisana");
  await post(edit, "Dodajte");
  await remove(edit, "obrisan");
  assert.equal(
    Number((await tx.cijenaArtikla.findUniqueOrThrow({ where: { id: price.id } })).cijena_sa_pdv),
    157.3,
  );
  const multi = await draft(vp, mp, 2, "157,30");
  await add(multi, 1, 120, first, "dupli_artikal");
  await add(multi, 2, 121, second);
  await tx.stanjeZaliha.updateMany({ where: key(vp, second), data: { kolicina: 1, nabavna_vrijednost: 100 } });
  await post(multi, "Nema");
  assert.deepEqual(await state(vp), [10, 1000, 0, 0, 0]);
  assert.equal(await state(mp), null);
  assert.equal(await tx.prometZaliha.count({ where: { dokument_id: multi.prenos_id } }), 0);
  assert.equal(await journalCount(multi), 0);
  await tx.stanjeZaliha.updateMany({ where: key(vp, second), data: { kolicina: 9, nabavna_vrijednost: 900 } });
  await post(multi, "Promijenjeno");
  await runAction(a.refreshInventoryTransferSnapshot, multi, "osvjezeno");
  await tx.$executeRawUnsafe("SAVEPOINT prnlock");
  await taxLock();
  await post(multi, "PDV");
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT prnlock");
  await post(multi);
  assert.deepEqual(await lines(multi), rows(556.6, 60, 96.6, 400));
  await remove(multi);
  assert.equal(await state(mp), null);
  assert.equal(await state(mp, second), null);
  const t = await draft(vp, mp, 10, "157.3");
  assert.match(await render("agencija/robno/prenos/[id]", t.prenos_id), /Osvježi stavke/);
  await post(t);
  await post(t, "nije_nacrt");
  assert.deepEqual(await lines(t), rows(1573, 300, 273, 1000));
  assert.deepEqual(await state(vp), [0, 0, 0, 0, 0]);
  assert.deepEqual(await state(mp), [10, 1000, 1573, 300, 273]);
  assert.match(await render("stampa/robno/prenos/[id]", t.prenos_id), /1573|1.573/);
  await runAction(a.deleteInventoryTransfer, t, "Unesite");
  const prn = await tx.nalog.findFirstOrThrow({ where: { ...scope, izvorni_dokument_id: t.prenos_id } });
  assert.equal(
    await load("src/lib/journal-reopen.ts").reopenJournalInTransaction(
      tx,
      { companyId: firma_id, agencyId: agencija_id, yearId: poslovna_godina_id, userId: user.id },
      { journalId: prn.id, version: prn.updated_at.toISOString(), revision: "", confirmed: true },
    ),
    "nalog_greska",
  );
  const back = await draft(mp, vp, 10);
  await post(back);
  assert.deepEqual(await lines(back), rows(-1573, -300, -273, -1000));
  assert.deepEqual(await state(vp), [10, 1000, 0, 0, 0]);
  await remove(t, "Lager");
  assert.equal(await journalCount(t), 1);
  await remove(back);
  const same = await draft(mp, mp2, 1, 157.3);
  await post(same, "lager");
  assert.equal(await journalCount(same), 0);
  await remove(same);
  for (const [price, dir] of [
    [181.5, 1],
    [133.1, -1],
  ]) {
    const diff = await draft(mp, mp2, 1, price);
    await post(diff);
    assert.deepEqual(await lines(diff), [
      ["1340", 24.2 * dir, 0],
      ["1349", 0, 20 * dir],
      ["1344", 0, 4.2 * dir],
    ]);
    assert.deepEqual(await state(mp), [9, 900, 1415.7, 270, 245.7]);
    await remove(diff);
  }
  const unit = await tx.poslovnaJedinica.create({ data: { ...owner, sifra: "PJ", naziv: "PJ" } });
  await tx.magacin.update({ where: { id: mp2.id }, data: { poslovna_jedinica_id: unit.id } });
  const split = await draft(mp, mp2, 1, 157.3);
  await post(split);
  assert.equal((await lines(split)).length, 6);
  await remove(split);
  assert.equal(await vat(), before);
  assert.deepEqual(await books(), oldBooks);
  await tx.$executeRawUnsafe("SAVEPOINT prnlock2");
  await taxLock();
  await remove(t, "PDV");
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT prnlock2");
  await remove(t);
  assert.equal(await journalCount(t), 0);
  assert.equal(await state(mp), null);
  const internal = await draft(vp, vp2, 3);
  await post(internal, "lager");
  assert.deepEqual(await state(vp2), [3, 300, 0, 0, 0]);
  await remove(internal);
  await tx.magacin.update({ where: { id: vp2.id }, data: { konto_prenosa: "1310" } });
  const separate = await draft(vp, vp2, 2);
  await post(separate);
  assert.deepEqual(await lines(separate), [
    ["1310", 200, 0],
    ["1320", 0, 200],
  ]);
  await remove(separate);
  await tx.$executeRawUnsafe("SAVEPOINT prn_settings");
  const settings = async () =>
    (await load("src/lib/warehouse-transfer-service.ts").transferSettings(tx, firma_id, day(base.datum))).map(
      (r) => r.sifra_konta,
    );
  assert.deepEqual(await settings(), ["1340", "1320", "1349", "1344"]);
  const override = { plan_id: 2, kljuc: "WAREHOUSE_TRANSFER.TRANSFER_SOURCE_INVENTORY", vrijednost: "1310" };
  await tx.semaKnjizenja.create({ data: override });
  assert.equal((await settings())[1], "1310");
  await tx.semaKnjizenja.create({ data: { ...override, agencija_id, vrijednost: "1320" } });
  assert.equal((await settings())[1], "1320");
  await tx.semaKnjizenja.create({ data: { ...override, ...owner } });
  const own = await draft(vp, mp, 1);
  await post(own);
  assert.deepEqual((await lines(own)).at(-1), ["1310", 0, 100]);
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT prn_settings");
  const form = {
    iz_obracuna: 1,
    vrsta: "FINANCIAL",
    smjer: "VP_MP",
    nabavna: "310",
    mp_21: "121",
    mp_15: "115",
    mp_7: "107",
    mp_0: "25",
  };
  await runAction(a.createInventoryTransfer, { ...base, ...form }, "Za");
  await tx.poslovnaGodina.update({ where: { id: poslovna_godina_id }, data: { periodicno_razduzenje: true } });
  const count = () => tx.prometZaliha.count({ where: scope });
  const prior = await count();
  const enforcement = process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT;
  try {
    process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT = "true";
    assert.equal(
      await load("src/lib/module-access.ts").moduleDenied(tx, agencija_id, firma_id, ["ROBNO"]),
      "ROBNO",
    );
    const ledger = async () =>
      (await load("src/lib/stock-ledger.ts").stockPreview(tx, scope, "STOCK_RETAIL", 9, 9)).source;
    const oldStock = await ledger();
    const f = await latest(form);
    await runAction(
      a.updateInventoryTransferHeader,
      { ...base, ...form, ...f, napomena: "QA" },
      "zaglavlje_sacuvano",
    );
    await post(f);
    const newStock = await ledger();
    assert.equal(Number(newStock.balance) - Number(oldStock.balance), 368);
    assert.equal(Number(newStock.margin) - Number(oldStock.margin), 15);
    assert.equal(Number(newStock.included) - Number(oldStock.included), 43);
    assert.equal(newStock.sales, oldStock.sales);
    assert.equal(newStock.tax, oldStock.tax);
    assert.deepEqual(await lines(f), rows(368, 15, 43, 310));
    assert.match(await render("agencija/zavrsni-racun/obracun-zaliha/prenos", f.prenos_id), /368,00/);
    assert.match(await render("stampa/zavrsni-racun/prenos/[id]", f.prenos_id), /368,00/);
    await remove(f);
    assert.deepEqual(await ledger(), oldStock);
  } finally {
    if (enforcement === undefined) delete process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT;
    else process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT = enforcement;
  }
  const reversed = await latest({ ...form, smjer: "MP_VP" });
  await post(reversed);
  assert.deepEqual(await lines(reversed), rows(-368, -15, -43, -310));
  assert.equal(await count(), prior);
  assert.equal(await vat(), before);
  assert.deepEqual(await books(), oldBooks);
  await tx.poslovnaGodina.update({ where: { id: poslovna_godina_id }, data: { zakljucena: true } });
  await remove(reversed, "zakljucana_godina");
  await tx.poslovnaGodina.update({ where: { id: poslovna_godina_id }, data: { zakljucena: false } });
  await tx.firma.update({ where: { id: firma_id }, data: { pdv_obveznik: false } });
  await runAction(a.createInventoryTransfer, { ...base, ...form }, "Firma");
  const free = await draft(vp, mp, 2, "125");
  await post(free);
  assert.deepEqual(await lines(free), rows(250, 50, 0, 200));
  await load("src/lib/company-purge.ts").purgeCompanyData(tx, {
    agencijaId: agencija_id,
    firmaId: firma_id,
    potvrdaNaziva: "A",
    korisnikId: user.id,
  });
  assert.equal(await tx.prenosRobe.count({ where: { firma_id } }), 0);
  assert.equal(await tx.stavkaPrenosaRobe.count({ where: { prenos_robe_id: t.prenos_id } }), 0);
  console.log(
    "PASS PRN all directions, units, cost, margin, VAT, rollback, reversal, locks, financial transfers without ROBNO, purge",
  );
};
