/* eslint-disable @typescript-eslint/no-require-imports -- Local rollback-only PostgreSQL regression. */
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { test } = require("node:test");
const { PrismaClient } = require("@prisma/client");
const load = require("../tests/helpers/source-loader.cjs").sourceLoader();
const { podgoricaBusinessDate } = load("src/lib/subscription-policy.ts");
const { dayKey, moneyInput, limitInput, standardPackage } = load("src/lib/subscription-catalog.ts");
const {
  initializeCatalog, saveCatalogPackage, setCatalogAvailability, prepareCatalogAssignment,
  catalogDifferences, previewVersion, restoreCatalogValue
} = load("src/lib/subscription-catalog-service.ts");

test("Cijene i kvote", () => {
  assert.equal(moneyInput("1,50"), "1.50");
  assert.equal(moneyInput("999999999999.99"), "999999999999.99");
  for (const raw of ["", "-1", "1e2", "2.345", "1000000000000"]) assert.throws(() => moneyInput(raw));
  assert.equal(limitInput(""), null);
  assert.equal(limitInput("0"), 0);
  assert.throws(() => limitInput("1.5"));
  for (const [code, month, year, firms, users, sep, extra] of [
    ["START", 29, 290, 10, 2, 0, "3.00"], ["PRO", 69, 690, 40, 5, 15, "2.00"],
    ["PREMIUM", 149, 1490, 100, 15, 100, "1.50"]
  ]) {
    const base = standardPackage(code);
    const row = key => base.stavke.find(x => x.usluga === key);
    assert.equal(base.mjesecna_cijena, month + ".00");
    assert.equal(base.godisnja_cijena, year + ".00");
    assert.equal(base.max_firmi, firms);
    assert.equal(base.max_korisnika, users);
    assert.equal(row("SEP_NOCNI").kvota, sep);
    assert.equal(row("DODATNA_FIRMA").mjesecna_cijena, extra);
    assert.equal(row("AUTO_IZVODI").ukljucena, code !== "START");
    assert.equal(row("ROBNO").ukljucena, false);
    assert.equal(row("ROBNO").mjesecna_cijena, "5.00");
    assert.equal(row("KOMPLET").mjesecna_cijena, "5.00");
  }
});

function edit(row) {
  const form = new FormData();
  const set = (k,v) => form.set(k, v ?? "");
  set("id", row.id);
  set("version", row.updated_at.toISOString());
  set("primjena_od", dayKey(row.primjena_od));
  set("naziv", row.naziv);
  set("mj", row.mjesecna_cijena);
  set("god", row.godisnja_cijena);
  set("max_firmi", row.max_firmi);
  set("max_korisnika", row.max_korisnika);
  set("napomena", row.napomena);
  for (const item of row.stavke) {
    const prefix = item.usluga + "_";
    if (item.ukljucena) set(prefix + "ukljucena","on");
    set(prefix + "kvota", item.kvota);
    set(prefix + "mj", item.mjesecna_cijena);
    set(prefix + "god", item.godisnja_cijena);
  }
  return form;
}

test("Katalog, ugovoreni uslovi, pregled i potvrda jedne stavke", async t => {
  const url = new URL(process.env.DATABASE_URL);
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && /_(test|check)(_|$)/.test(url.pathname));
  const db = new PrismaClient();
  t.after(() => db.$disconnect());
  const rollback = new Error("ROLLBACK");
  await assert.rejects(db.$transaction(async tx => {
    const { id: actor } = await tx.korisnik.create({ data: {
      rola: "admin", korisnicko_ime: randomUUID(), lozinka_hash: "disabled", aktivan: false
    } });
    const { id: agency } = await tx.agencija.create({ data: { naziv: "Test" } });
    const today = podgoricaBusinessDate();
    const tomorrow = new Date(+today + 86400000);
    await initializeCatalog(tx, actor);
    const pro = () => tx.pretplataPaket.findFirstOrThrow({
      where: { sifra: "PRO", primjena_od: { lte: today } }, orderBy: { primjena_od: "desc" }, include: { stavke: true }
    });
    const initial = await pro();
    const { stavke, ...snapshot } = await prepareCatalogAssignment(tx, "PRO", agency, today, "MJESECNI");
    const terms = { agencija_id: agency, created_by: actor, vrsta: "REDOVNA", pocinje_at: today, istice_at: tomorrow };
    const contract = await tx.agencijaPretplata.create({ data: { ...terms, ...snapshot, status: "AKTIVNA" } });
    await tx.agencijaPretplataStavka.createMany({
      data: stavke.map(row => ({ ...terms, ...row, pretplata_id: contract.id }))
    });
    const read = () => tx.agencijaPretplata.findUniqueOrThrow({ where: { id: contract.id }, include: { stavke: true } });
    assert.equal(catalogDifferences(await read(), initial, today).length, 0);
    const form = edit(initial);
    form.set("mj", "79,00");
    form.set("SEP_NOCNI_kvota", "20");
    form.set("max_firmi", "50");
    await saveCatalogPackage(tx, actor, form);
    await initializeCatalog(tx, actor);
    const next = await prepareCatalogAssignment(tx, "PRO", agency, today, "MJESECNI");
    assert.equal(next.ugovorena_cijena.toString(), "79");
    const old = await read();
    assert.equal(old.ugovorena_cijena.toString(), "69");
    assert.equal(old.max_firmi, 40);
    const sep = old.stavke.find(row => row.usluga === "SEP_NOCNI");
    assert.equal(sep.kvota, 15);
    assert.equal(sep.iznos_za_naplatu.toString(), "0");
    const offer = await pro();
    const differences = catalogDifferences(old, offer, today);
    assert.equal(differences.length, 3);
    const change = differences.find(diff => diff.key === sep.id);
    const confirm = new FormData();
    confirm.set("contract", contract.id);
    confirm.set("agency", agency);
    confirm.set("key", change.key);
    confirm.set("preview", "invalid");
    await assert.rejects(restoreCatalogValue(tx, actor, confirm), /promijenjeni/);
    confirm.set("preview", previewVersion(old, offer, change));
    await restoreCatalogValue(tx, actor, confirm);
    const restored = await read();
    assert.equal(restored.stavke.find(row => row.id === sep.id).kvota, 20);
    assert.equal(restored.max_firmi, 40);
    assert.equal(restored.ugovorena_cijena.toString(), "69");
    await assert.rejects(restoreCatalogValue(tx, actor, confirm), /promijenjeni/);
    const future = edit(offer);
    future.set("primjena_od", dayKey(tomorrow));
    future.set("mj", "89");
    await saveCatalogPackage(tx, actor, future);
    assert.equal((await prepareCatalogAssignment(tx, "PRO", agency, tomorrow, "MJESECNI")).ugovorena_cijena.toString(), "89");
    assert.equal((await pro()).mjesecna_cijena.toString(), "79");
    const individual = edit(offer);
    individual.delete("id");
    individual.set("agencija_id", agency);
    individual.set("naziv", "ENTERPRISE");
    const custom = await saveCatalogPackage(tx, actor, individual);
    await prepareCatalogAssignment(tx, custom.sifra, agency, today, "GODISNJI");
    await assert.rejects(prepareCatalogAssignment(tx, custom.sifra, randomUUID(), today, "GODISNJI"), /ponudi/);
    await setCatalogAvailability(tx, actor, edit(offer));
    await assert.rejects(prepareCatalogAssignment(tx, "PRO", agency, today, "MJESECNI"), /ponudi/);
    assert.equal((await read()).ugovorena_cijena.toString(), "69");
    assert.ok(await tx.auditLog.count({ where: { entitet_id: offer.id, korisnik_id: actor, akcija: "update" } }));
    throw rollback;
  }, { isolationLevel: "Serializable", timeout: 30000 }), e => e === rollback);
});
