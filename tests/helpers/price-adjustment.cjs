/* eslint-disable @typescript-eslint/no-require-imports -- PostgreSQL fixture in caller savepoint */
const assert = require("node:assert/strict");
module.exports = async function check({ tx, load, scope, user, day, runAction, rate }) {
  const a = load("src/app/agencija/robno/nivelacija/actions.ts");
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
  const first = await make("N1"),
    second = await make("N2");
  const wh = async (tip_prodaje) =>
    tx.magacin.create({ data: { ...owner, tip_prodaje, sifra: tip_prodaje, naziv: tip_prodaje } });
  const mp = await wh("RETAIL"),
    vp = await wh("WHOLESALE");
  const key = (item = first) => ({ ...scope, magacin_id: mp.id, artikal_id: item.id });
  for (const it of [first, second])
    await tx.stanjeZaliha.create({
      data: {
        ...key(it),
        kolicina: 10,
        nabavna_vrijednost: 80,
        prosjecna_nabavna_cijena: 8,
        maloprodajna_vrijednost: 121,
        razlika_u_cijeni: 20,
        ukalkulisani_pdv: 21,
      },
    });
  const prior = await tx.cijenaArtikla.create({
    data: {
      ...owner,
      artikal_id: first.id,
      magacin_id: mp.id,
      tip: "MALOPRODAJNA",
      cijena_sa_pdv: 12.1,
      cijena_bez_pdv: 10,
      pdv_stopa_procenat: 21,
    },
  });
  const active = () =>
    tx.cijenaArtikla.findFirstOrThrow({
      where: { ...owner, magacin_id: mp.id, artikal_id: first.id, aktivna: true, is_deleted: false },
    });
  const state = async () => {
    const s = await tx.stanjeZaliha.findFirstOrThrow({ where: key() });
    return [
      s.kolicina,
      s.nabavna_vrijednost,
      s.maloprodajna_vrijednost,
      s.razlika_u_cijeni,
      s.ukalkulisani_pdv,
    ].map(Number);
  };
  const create = async (fields) => {
    await runAction(
      a.createInventoryPriceAdjustment,
      { ...base, ...fields },
      fields.vrsta ? "zbirna" : "kreirana",
    );
    const d = await tx.nivelacijaCijena.findFirstOrThrow({ where: scope, orderBy: { broj: "desc" } });
    return { firma_id, nivelacija_id: d.id };
  };
  const add = (f, it, price, expected = "stavka_dodata") =>
    runAction(a.addInventoryPriceAdjustmentLine, { ...f, artikal_id: it.id, nova_cijena: price }, expected);
  const post = (f, result = "proknjizena") => runAction(a.postInventoryPriceAdjustment, f, result);
  const remove = (f, result = "ponistena") =>
    runAction(a.deleteInventoryPriceAdjustment, { razlog: "QA", ...f }, result);
  const journal = async (f) => {
    const j = await tx.nalog.findFirstOrThrow({
      where: {
        ...scope,
        izvorni_dokument_id: f.nivelacija_id,
        source_type: "PRICE_ADJUSTMENT",
        is_deleted: false,
      },
      include: { stavke: { include: { firma_konto: true }, orderBy: { redni_broj: "asc" } } },
    });
    assert.equal(j.status, "POSTED");
    assert.ok(j.proknjizen_at);
    assert.match(j.sifra, /^NIV/);
    return j.stavke.map((l) => [l.firma_konto.sifra, Number(l.duguje), Number(l.potrazuje)]);
  };
  const taxLock = async () => {
    await tx.pdvPeriod.upsert({
      where: { firma_id_poslovna_godina_id_mjesec: { firma_id, poslovna_godina_id, mjesec: 9 } },
      create: { ...scope, mjesec: 9, datum_od: day("2027-09-01"), datum_do: day("2027-09-30"), status: "LOCKED" },
      update: { status: "LOCKED" },
    });
  };
  const defaults = load("src/lib/price-adjustment-service.ts").adjustmentAccounts;
  await tx.$executeRawUnsafe("SAVEPOINT niv_template");
  await tx.semaKnjizenja.deleteMany({ where: { kljuc: "@active" } });
  await tx.firmaPodrazumijevanoKonto.create({
    data: {
      firma_id,
      dokument_tip: "PRICE_ADJUSTMENT",
      podvrsta: "RETAIL",
      pdv_stopa_sifra: "GENERAL",
      namjena: "PRICE_ADJUSTMENT_INVENTORY",
      sifra_konta: "1310",
      smjer: "D",
      napomena: "Kod smanjenja smjer se automatski obrće.",
    },
  });
  assert.equal((await defaults(tx, firma_id, day("2026-12-31")))[0].sifra_konta, "1310");
  assert.equal((await defaults(tx, firma_id, day(base.datum)))[0].sifra_konta, "1340");
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT niv_template");
  await runAction(
    a.createInventoryPriceAdjustment,
    { ...base, datum: "2026-12-31", magacin_id: mp.id },
    "datum_van_godine",
  );
  const scratch = await create({ magacin_id: mp.id });
  await add(scratch, first, "12.10", "bez_promjene");
  await add(scratch, first, "10.005", "Unesite");
  await add(scratch, first, "12.20");
  const line = await tx.stavkaNivelacijeCijena.findFirstOrThrow({
    where: { nivelacija_cijena_id: scratch.nivelacija_id },
  });
  await runAction(
    a.updateInventoryPriceAdjustmentLine,
    { ...scratch, stavka_id: line.id, nova_cijena: "13" },
    "stavka_sacuvana",
  );
  await runAction(a.deleteInventoryPriceAdjustmentLine, { ...scratch, stavka_id: line.id }, "stavka_obrisana");
  await post(scratch, "bez_stavki");
  await remove(scratch, "obrisana");
  const draft = await create({ magacin_id: mp.id });
  await add(draft, first, "14,52");
  await add(draft, first, "15", "dupli_artikal");
  await add(draft, second, "10,89");
  await tx.stanjeZaliha.updateMany({ where: key(second), data: { kolicina: 9 } });
  await post(draft, "Stanje");
  assert.deepEqual(await state(), [10, 80, 121, 20, 21]);
  assert.equal((await active()).id, prior.id);
  assert.equal(await tx.prometZaliha.count({ where: { dokument_id: draft.nivelacija_id } }), 0);
  assert.equal(await tx.nalog.count({ where: { izvorni_dokument_id: draft.nivelacija_id } }), 0);
  await tx.stanjeZaliha.updateMany({ where: key(second), data: { kolicina: 10 } });
  await runAction(a.refreshInventoryPriceAdjustmentSnapshot, draft, "stanje_osvjezeno");
  await tx.$executeRawUnsafe("SAVEPOINT niv_lock");
  await taxLock();
  await post(draft, "PDV");
  await remove(draft, "PDV");
  await add(draft, second, "12", "PDV");
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT niv_lock");
  await post(draft);
  await post(draft, "nije_nacrt");
  assert.deepEqual(await state(), [10, 80, 145.2, 40, 25.2]);
  assert.deepEqual(await journal(draft), [
    ["1340", 24.2, 0],
    ["1340", -12.1, 0],
    ["1349", 0, 20],
    ["1349", 0, -10],
    ["1344", 0, 4.2],
    ["1344", 0, -2.1],
  ]);
  assert.equal(await vat(), before);
  assert.deepEqual(await books(), oldBooks);
  assert.equal(Number((await active()).cijena_bez_pdv), 12);
  const postedNiv = await tx.nalog.findFirstOrThrow({
    where: { ...scope, izvorni_dokument_id: draft.nivelacija_id },
  });
  assert.equal(
    await load("src/lib/journal-reopen.ts").reopenJournalInTransaction(
      tx,
      { companyId: firma_id, agencyId: agencija_id, yearId: poslovna_godina_id, userId: user.id },
      { journalId: postedNiv.id, version: postedNiv.updated_at.toISOString(), confirmed: true, revision: "" },
    ),
    "nalog_greska",
  );
  await tx.$executeRawUnsafe("SAVEPOINT later_niv");
  await taxLock();
  await remove(draft, "PDV");
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT later_niv");
  const next = await create({ magacin_id: mp.id, datum: "2027-09-06" });
  await add(next, first, "16.94");
  await post(next);
  await remove(draft, "Cjenovnik");
  await remove(next);
  assert.deepEqual(await state(), [10, 80, 145.2, 40, 25.2]);
  await tx.$executeRawUnsafe("SAVEPOINT niv_changed");
  const movement = await tx.prometZaliha.findFirstOrThrow({
    where: { ...key(), dokument_id: draft.nivelacija_id },
  });
  await tx.prometZaliha.create({
    data: { ...movement, id: undefined, tip_dokumenta: "OUTGOING_INVOICE", datum_prometa: day("2027-09-07") },
  });
  await remove(draft, "Postoji");
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT niv_changed");
  await tx.cijenaArtikla.updateMany({
    where: { ...owner, artikal_id: second.id, aktivna: true },
    data: { cijena_bez_pdv: 2 },
  });
  await remove(draft, "Cjenovnik");
  assert.deepEqual(await state(), [10, 80, 145.2, 40, 25.2]);
  await journal(draft);
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT niv_changed");
  await remove(draft);
  assert.deepEqual(await state(), [10, 80, 121, 20, 21]);
  assert.equal((await active()).id, prior.id);
  assert.equal(
    await tx.prometZaliha.count({
      where: { dokument_id: draft.nivelacija_id, tip_dokumenta: "PRICE_ADJUSTMENT_REVERSAL" },
    }),
    2,
  );
  assert.equal(
    await tx.nalog.count({ where: { izvorni_dokument_id: draft.nivelacija_id, is_deleted: false } }),
    0,
  );
  const below = await create({ magacin_id: mp.id });
  await add(below, first, "6.05");
  await post(below, "Potvrdite");
  assert.match(await render("agencija/robno/nivelacija/[id]", below.nivelacija_id), /ispod nabavne/);
  await post({ ...below, ispod_nabavne: "on" });
  assert.deepEqual(await journal(below), [
    ["1340", -60.5, 0],
    ["1349", 0, -50],
    ["1344", 0, -10.5],
  ]);
  await remove(below);
  const wholesale = await create({ magacin_id: vp.id });
  await add(wholesale, first, "24.20");
  await post(wholesale, "cjenovnik");
  assert.equal(await tx.nalog.count({ where: { izvorni_dokument_id: wholesale.nivelacija_id } }), 0);
  assert.equal(await tx.prometZaliha.count({ where: { magacin_id: vp.id } }), 0);
  assert.equal(await tx.stanjeZaliha.count({ where: { magacin_id: vp.id } }), 0);
  const vpPrice = await tx.cijenaArtikla.findFirstOrThrow({
    where: { magacin_id: vp.id, aktivna: true, tip: "VELEPRODAJNA" },
  });
  assert.equal(Number(vpPrice.cijena_bez_pdv), 20);
  await remove(wholesale);
  assert.equal(await tx.cijenaArtikla.count({ where: { magacin_id: vp.id, aktivna: true } }), 0);
  const form = { vrsta: "FINANCIAL", plus_21: "121", minus_15: "115", plus_7: "107", minus_0: "10" };
  await runAction(a.createInventoryPriceAdjustment, { ...base, ...form }, "Za");
  await tx.poslovnaGodina.update({ where: { id: poslovna_godina_id }, data: { periodicno_razduzenje: true } });
  const balanced = await create({ vrsta: "FINANCIAL", plus_21: "121", minus_21: "121" });
  await post(balanced);
  assert.equal((await journal(balanced)).length, 6);
  await remove(balanced);
  const viaLedger = { iz_obracuna: "1" };
  // Simulate an accounting contract with the core modules and no ROBNO add-on.
  const enforcement = process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT;
  try {
    process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT = "true";
    const modules = load("src/lib/module-access.ts");
    assert.equal(await modules.moduleDenied(tx, agencija_id, firma_id, ["ROBNO"]), "ROBNO");
    assert.equal(await modules.moduleDenied(tx, agencija_id, firma_id, ["ZAVRSNI_RACUN", "NALOZI"]), undefined);
    const limited = { ...(await create({ vrsta: "FINANCIAL", plus_21: "24.20", ...viaLedger })), ...viaLedger };
    await post(limited);
    assert.deepEqual(await journal(limited), [
      ["1340", 24.2, 0],
      ["1349", 0, 20],
      ["1344", 0, 4.2],
    ]);
    await remove(limited);
  } finally {
    if (enforcement === undefined) delete process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT;
    else process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT = enforcement;
  }
  const financePath = "agencija/zavrsni-racun/obracun-zaliha/nivelacija";
  await runAction(a.createInventoryPriceAdjustment, { ...base, magacin_id: mp.id, ...viaLedger }, "prava");
  const itemDraft = await create({ magacin_id: mp.id });
  await post({ ...itemDraft, ...viaLedger }, "nije_nacrt");
  await remove({ ...itemDraft, ...viaLedger }, "nije_nacrt");
  await remove(itemDraft, "obrisana");
  const sum = { ...(await create({ ...form, ...viaLedger })), ...viaLedger };
  assert.match(await render(financePath), /Nova nivelacija maloprodaje/);
  assert.match(await render(financePath, sum.nivelacija_id), /Proknjiži prikazane iznose/);
  assert.match(await render("stampa/zavrsni-racun/nivelacija/[id]", sum.nivelacija_id), /ZBIRNA FINANSIJSKA/);
  await runAction(
    a.updateInventoryPriceAdjustmentHeader,
    { ...sum, ...base, ...form, napomena: "QA zbirna" },
    "zaglavlje_sacuvano",
  );
  const ledger = async () =>
    (await load("src/lib/stock-ledger.ts").stockPreview(tx, scope, "STOCK_RETAIL", 9, 9)).source;
  const oldStock = await ledger();
  await add(sum, first, 15, "prava");
  await add({ firma_id, nivelacija_id: sum.nivelacija_id }, first, 15, "Zbirna");
  assert.match(await render("agencija/robno/nivelacija"), /Zbirna finansijska/);
  assert.match(await render("agencija/robno/nivelacija/[id]", sum.nivelacija_id), /Pregled za knjiženje/);
  await post(sum);
  assert.deepEqual(await journal(sum), [
    ["1340", 228, 0],
    ["1340", -125, 0],
    ["1349", 0, 200],
    ["1349", 0, -110],
    ["1344", 0, 28],
    ["1344", 0, -15],
  ]);
  assert.equal(await tx.prometZaliha.count({ where: { dokument_id: sum.nivelacija_id } }), 0);
  assert.equal(await tx.stavkaNivelacijeCijena.count({ where: { nivelacija_cijena_id: sum.nivelacija_id } }), 0);
  assert.match(await render("stampa/robno/nivelacija/[id]", sum.nivelacija_id), /ZBIRNA FINANSIJSKA/);
  assert.equal(await vat(), before);
  assert.deepEqual(await books(), oldBooks);
  await tx.$executeRawUnsafe("SAVEPOINT niv_year");
  await tx.poslovnaGodina.update({ where: { id: poslovna_godina_id }, data: { zakljucena: true } });
  await remove(sum, "zakljucana_godina");
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT niv_year");
  const newStock = await ledger();
  assert.equal(Number(newStock.balance) - Number(oldStock.balance), 103);
  assert.equal(Number(newStock.margin) - Number(oldStock.margin), 90);
  assert.equal(Number(newStock.included) - Number(oldStock.included), 13);
  assert.equal(newStock.sales, oldStock.sales);
  assert.equal(newStock.tax, oldStock.tax);
  await tx.$executeRawUnsafe("SAVEPOINT niv_settled");
  await tx.nalog.update({
    where: { id: postedNiv.id },
    data: {
      source_type: "STOCK_RETAIL",
      razduzenje_od: day("2027-09-01"),
      is_deleted: false,
      status: "POSTED",
      datum: day("2027-09-30"),
    },
  });
  await remove(sum, "Prvo");
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT niv_settled");
  await remove(sum);
  assert.deepEqual(await ledger(), oldStock);
  await tx.firma.update({ where: { id: firma_id }, data: { pdv_obveznik: false } });
  const simple = await create({ vrsta: "FINANCIAL", minus_0: "35.42" });
  await post(simple);
  assert.deepEqual(await journal(simple), [
    ["1340", -35.42, 0],
    ["1349", 0, -35.42],
  ]);
  await tx.stanjeZaliha.updateMany({ where: key(), data: { maloprodajna_vrijednost: 100, ukalkulisani_pdv: 0 } });
  const free = await create({ magacin_id: mp.id });
  await add(free, first, 15);
  await post(free);
  assert.deepEqual(await journal(free), [
    ["1340", 50, 0],
    ["1349", 0, 50],
  ]);
  assert.deepEqual(await state(), [10, 80, 150, 70, 0]);
  await load("src/lib/company-purge.ts").purgeCompanyData(tx, {
    agencijaId: agencija_id,
    firmaId: firma_id,
    potvrdaNaziva: "A",
    korisnikId: user.id,
  });
  assert.equal(await tx.nivelacijaCijena.count({ where: { firma_id } }), 0);
  assert.equal(await tx.stavkaNivelacijeCijena.count({ where: { nivelacija_cijena_id: free.nivelacija_id } }), 0);
  console.log(
    "PASS NIV retail, mixed signs, atomic rollback, price restoration, below cost, VP, summary, locks, no VAT duplication, nonpayer, purge",
  );
};
