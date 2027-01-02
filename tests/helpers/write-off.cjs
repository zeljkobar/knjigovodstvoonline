/* eslint-disable @typescript-eslint/no-require-imports -- integration fixture */
const assert = require("node:assert/strict");
module.exports = async function testWrite({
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
}) {
  const { firma_id } = scope;
  const a = load("src/app/agencija/robno/otpis/actions.ts");
  const header = {
    ...base,
    razlog: "BREAKAGE",
    pdv_tretman: "PARTIAL",
    osnov_izuzeca: "Zapisnik i normativ",
    broj_zapisnika: "Z-17",
    komisija: "Ana Primjer\nMarko Test\nMila Uzorak",
  };
  const create = async (data) => {
    await runAction(a.createInventoryWriteOff, { ...header, ...data }, "kreiran");
    const d = await tx.otpisRobe.findFirstOrThrow({ where: scope, orderBy: { broj: "desc" } });
    return { firma_id, otpis_id: d.id, ...(data.iz_obracuna ? { iz_obracuna: 1 } : {}) };
  };
  const add = (d, props, msg = "stavka_dodata") =>
    runAction(a.addInventoryWriteOffLine, { ...d, artikal_id: item21.id, kolicina: 5, ...props }, msg);
  const post = (d, msg = "proknjizen") => runAction(a.postInventoryWriteOff, d, msg);
  const undo = (d, msg = "ponisten") =>
    runAction(a.deleteInventoryWriteOff, { ...d, ponistenje: "Greška u obračunu" }, msg);
  const vat = async () => (await service.calculatePdvReturn(input, tx)).totals.totalOutput;
  const journal = async (d) => {
    const j = await tx.nalog.findFirstOrThrow({
      where: { ...scope, is_deleted: false, source_type: "WRITE_OFF", izvorni_dokument_id: d.otpis_id },
      include: { stavke: { include: { firma_konto: true } } },
    });
    assert.equal(j.status, "POSTED");
    assert.match(j.sifra, /^OTP/);
    return Object.fromEntries(j.stavke.map((l) => [l.firma_konto.sifra, Number(l.duguje) - Number(l.potrazuje)]));
  };
  const doc = await create({ magacin_id: mp.id });
  await add(doc, {}, "Unesite");
  await add(doc, { oporeziva_kolicina: 6 }, "Provjerite");
  await add(doc, { oporeziva_kolicina: 1 });
  const draft = await render("agencija/robno/otpis/[id]", doc.otpis_id);
  assert.equal(draft.split('name="oporeziva_kolicina"').length - 1, 2);
  const line = await tx.stavkaOtpisaRobe.findFirstOrThrow({ where: { otpis_robe_id: doc.otpis_id } });
  const change = { ...doc, stavka_id: line.id, kolicina: 5 };
  await runAction(a.updateInventoryWriteOffLine, { ...change, oporeziva_kolicina: "0,5" }, "stavka_sacuvana");
  assert.ok((await render("agencija/robno/otpis/[id]", doc.otpis_id)).includes("10,50"));
  await runAction(a.updateInventoryWriteOffLine, { ...change, oporeziva_kolicina: 1 }, "stavka_sacuvana");
  await post({ ...doc, firma_id: scope.agencija_id }, "prava");
  await tx.$executeRawUnsafe("SAVEPOINT otpyear");
  await tx.poslovnaGodina.update({ where: { id: scope.poslovna_godina_id }, data: { zakljucena: true } });
  await post(doc, "zakljucana_godina");
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT otpyear");
  await tx.$executeRawUnsafe("SAVEPOINT otplock");
  await taxLock();
  await post(doc, "PDV");
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT otplock");
  await post(doc);
  await post(doc, "nije_nacrt");
  assert.deepEqual(await stock(mp), [5, 500, 786.5, 150, 136.5]);
  assert.deepEqual(await journal(doc), { 5771: 521, 1340: -786.5, 1349: 150, 1344: 136.5, 4740: -21 });
  assert.equal(await vat(), 21);
  for (const page of ["agencija/robno/otpis/[id]", "stampa/robno/otpis/[id]", "agencija/racuni/kif/manjkovi"]) {
    const html = await render(page, doc.otpis_id);
    assert.ok(html.includes("21,00"), page);
    if (page.startsWith("stampa"))
      for (const str of [
        "Z-17",
        "Ana Primjer",
        "Marko Test",
        "Mila Uzorak",
        "400,00",
        "100,00",
        "521,00",
        "Predsjednik komisije",
      ])
        assert.ok(html.includes(str), str);
  }
  await tx.$executeRawUnsafe("SAVEPOINT changedotp");
  await tx.stanjeZaliha.updateMany({ where: key(mp), data: { kolicina: 4 } });
  await undo(doc, "Lager");
  assert.equal(await vat(), 21);
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT changedotp");
  await undo(doc);
  assert.deepEqual(await stock(mp), [10, 1000, 1573, 300, 273]);
  assert.equal(await vat(), 0);
  const blank = await create({ magacin_id: vp.id, pdv_tretman: "NONE" });
  await add(blank, {});
  await post(blank);
  assert.deepEqual(await journal(blank), { 5771: 500, 1320: -500 });
  assert.equal(await vat(), 0);
  await undo(blank);
  const full = await create({ magacin_id: vp.id, razlog: "INVENTORY_SHORTAGE", pdv_tretman: "FULL" });
  await add(full, {});
  await post(full);
  assert.deepEqual(await journal(full), { 5741: 605, 1320: -500, 4740: -105 });
  await undo(full);
  const invalid = await create({ magacin_id: vp.id });
  await add(invalid, { oporeziva_kolicina: 5 });
  await post(invalid, "Za");
  assert.equal((await stock(vp))[0], 10);
  await undo(invalid, "obrisan");
  await tx.stanjeZaliha.create({
    data: { ...key(vp, other), kolicina: 10, nabavna_vrijednost: 1000, prosjecna_nabavna_cijena: 100 },
  });
  const rollback = await create({ magacin_id: vp.id });
  await add(rollback, { oporeziva_kolicina: 1 });
  await add(rollback, { artikal_id: other.id, oporeziva_kolicina: 2 });
  await tx.stanjeZaliha.updateMany({ where: key(vp, other), data: { kolicina: 9, nabavna_vrijednost: 900 } });
  await post(rollback, "Promijenjen");
  assert.equal((await stock(vp))[0], 10);
  assert.equal(await tx.prometZaliha.count({ where: { ...scope, dokument_id: rollback.otpis_id } }), 0);
  assert.equal(await vat(), 0);
  await runAction(a.refreshWriteOff, rollback, "stavka_sacuvana");
  await post(rollback);
  assert.deepEqual(await journal(rollback), { 5771: 1063, 1320: -1000, 4740: -63 });
  assert.equal(await vat(), 63);
  await undo(rollback);
  assert.equal(await vat(), 0);
  const revision = await create({ magacin_id: vp.id, pdv_tretman: "NONE" });
  await add(revision, {});
  await runAction(a.updateInventoryWriteOffHeader, { ...header, ...revision }, "zaglavlje_sacuvano");
  await post(revision, "Unesite");
  const editLine = await tx.stavkaOtpisaRobe.findFirstOrThrow({ where: { otpis_robe_id: revision.otpis_id } });
  await runAction(a.deleteInventoryWriteOffLine, { ...revision, stavka_id: editLine.id }, "stavka_obrisana");
  assert.equal(
    Number((await tx.otpisRobe.findUniqueOrThrow({ where: { id: revision.otpis_id } })).ukupna_nabavna_vrijednost),
    0,
  );
  await undo(revision, "obrisan");
  console.log("PASS OTP physical MP, VP partial, full, exempt, 5741/5771, lock, state rollback, reversal");
  const financial = { iz_obracuna: 1, vrsta: "FINANCIAL", tip: "VP" };
  const enf = process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT;
  try {
    process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT = "true";
    const fs = await create({ ...financial, tip: "MP", iznos_21: "786,50", oporezivo_21: "157,30" });
    const stale = await create({ ...financial, tip: "MP", iznos_21: "157.30", oporezivo_21: "78.65" });
    await post(fs);
    await post(stale, "Promijenjena");
    await undo(stale, "obrisan");
    assert.deepEqual(await journal(fs), { 5771: 521, 1340: -786.5, 1349: 150, 1344: 136.5, 4740: -21 });
    assert.equal(await vat(), 21);
    for (const page of ["agencija/zavrsni-racun/obracun-zaliha/otpis", "stampa/zavrsni-racun/otpis/[id]"]) {
      const html = await render(page, fs.otpis_id);
      for (const str of ["Ana Primjer", "Marko Test", "Mila Uzorak", "400,00", "100,00", "521,00", "23,08%"])
        assert.ok(html.includes(str), page + str);
    }
    await undo(fs);
  } finally {
    if (enf === undefined) delete process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT;
    else process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT = enf;
  }
  await pdv("refresh");
  const old = await read();
  const form = {
    ...financial,
    iznos_21: 150,
    iznos_15: 150,
    iznos_7: 150,
    oporezivo_21: 100,
    oporezivo_15: 100,
    oporezivo_7: 100,
  };
  await runAction(a.createInventoryWriteOff, { ...header, ...form, oporezivo_7: 151 }, "Provjerite");
  const all = await create(form);
  await post(all);
  assert.deepEqual(await journal(all), { 5771: 493, 1320: -450, 4740: -21, 4751: -15, 4750: -7 });
  assert.equal(await vat(), 43);
  for (const mjesec of [8, 10])
    assert.equal((await service.calculatePdvReturn({ ...input, mjesec }, tx)).totals.totalOutput, 0);
  assert.ok(await service.advanceExportIssue(input, old.izvor_hash));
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
  unlock.set("razlog", "QA otpis");
  await pdv("reopen", unlock);
  await undo(all);
  assert.ok(await service.advanceExportIssue(input, declaration.izvor_hash));
  await pdv("refresh");
  assert.equal(Number((await read()).total_output_vat), 0);
  await tx.firma.update({ where: { id: firma_id }, data: { pdv_obveznik: false } });
  const no = await create({ ...financial, iznos_0: 100, pdv_tretman: "NONE" });
  await post(no);
  assert.deepEqual(await journal(no), { 5771: 100, 1320: -100 });
  assert.equal(await vat(), 0);
  await load("src/lib/company-purge.ts").purgeCompanyData(tx, {
    agencijaId: scope.agencija_id,
    firmaId: firma_id,
    potvrdaNaziva: "A",
    korisnikId: user.id,
  });
  assert.equal(await tx.otpisRobe.count({ where: { firma_id } }), 0);
  assert.equal(await tx.kifOtpis.count({ where: { otpis_id: all.otpis_id } }), 0);
  assert.equal(await tx.stavkaOtpisaRobe.count({ where: { otpis_robe_id: doc.otpis_id } }), 0);
  console.log("PASS OTP summary MP/VP, partial VAT 3 rates, XML, closing, reopen, nonpayer, purge");
};
