/* eslint-disable @typescript-eslint/no-require-imports -- Node regression runner. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { sourceLoader } = require("./helpers/source-loader.cjs");
const load = sourceLoader();
const { resolveModules, unavailable, pathRestriction } = load("src/lib/module-policy.ts");
const { getSubNavigation } = load("src/lib/navigation.ts");
const date = n => new Date(Date.UTC(2026, 11, n));
const common = { vrsta: "REDOVNA", pocinje_at: date(1), istice_at: date(31), samo_pregled: false,
  status: "AKTIVNA", firma_id: null, ukljucena: true, usluga: "ROBNO" };

test("Izuzetak firme važi zaključno sa krajnjim danom, potom važi ugovor agencije", () => {
  const exception = { ...common, firma_id: "A", ukljucena: false, pocinje_at: date(8), istice_at: date(12) };
  const terms = [common, exception, { ...common, firma_id: "B", status: "PONISTENA", ukljucena: false }];
  for (const day of [1, 7, 8, 12, 13, 31]) {
    assert.equal(resolveModules(terms, "A", date(day)).includes("ROBNO"), day >= 8 && day <= 12);
    assert(!resolveModules(terms, "B", date(day)).includes("ROBNO"));
  }
  const gift = { ...exception, vrsta: "GRATIS_PRIVREMENO", ukljucena: true };
  const items = [{ ...common, ukljucena: false }, gift];
  assert(!resolveModules(items, "A", date(12)).includes("ROBNO"));
  assert(resolveModules(items, "A", date(13)).includes("ROBNO"));
  assert(resolveModules(items, "B", date(12)).includes("ROBNO"));
  assert(resolveModules([common], "A", date(32)).includes("ROBNO"));
});

test("Nalozi su uslov knjiženja, PDV zavisi od oba smjera knjiga", () => {
  for (const name of ["izvodi", "izlazni_racuni", "ulazni_racuni", "pdv", "plate", "kalkulacije"]) {
    assert.equal(unavailable(["NALOZI"], name, "post"), "NALOZI");
    assert.equal(unavailable(["NALOZI"], name, "create"), undefined);
  }
  for (const code of ["IZLAZNI_RACUNI", "ULAZNI_RACUNI"]) {
    assert.equal(pathRestriction("/agencija/pdv/prijava", [code]), code);
    const links = getSubNavigation("racuni", "admin_agencije", new Set(), [code]);
    assert.equal(links.filter(link => link.label.startsWith("Novi K")).length, 1);
    assert.equal(links.filter(link => link.label.startsWith("Pregled K")).length, 2);
  }
  assert.equal(pathRestriction("/agencija/pos", ["ROBNO", "PORTAL"]), undefined);
  assert.equal(pathRestriction("/klijent/dokumentacija", ["PORTAL"]), "PORTAL");
  assert.equal(pathRestriction("/agencija/plate/kopiranje", ["PLATE"]), undefined);
});

test("Agencijske fakture ostaju dostupne bez modula Robno", () => {
  for (const path of ["nova-izlazna-faktura", "izlazne-fakture", "izlazne-fakture/id"]) {
    assert.equal(pathRestriction("/agencija/robno/" + path, ["ROBNO"]), undefined);
  }
  for (const path of ["magacini", "zalihe", "izlazne-fakture/id/storno"]) {
    assert.equal(pathRestriction("/agencija/robno/" + path, ["ROBNO"]), "ROBNO");
  }
});
