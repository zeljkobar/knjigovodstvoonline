/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS regression infrastructure. */
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./helpers/source-loader.cjs").sourceLoader();
const { podgoricaBusinessDate, periodState } = load("src/lib/subscription-policy.ts");
const { checkSubscriptionLimit } = load("src/lib/subscription-limits.ts");

const january = {
  status: "AKTIVNA", vrsta: "REDOVNA", samo_pregled: false,
  pocinje_at: new Date("2027-01-01"), istice_at: new Date("2027-01-31")
};
const at = (instant, changes = {}, service = "ACCOUNTING") =>
  periodState({ ...january, ...changes }, podgoricaBusinessDate(new Date(instant)), service);

for (const vrsta of ["REDOVNA", "PROBNA", "GRATIS_PRIVREMENO"]) {
  test(vrsta + " važi od prve do posljednje lokalne ponoći", () => {
    assert.equal(at("2026-12-31T22:59:59.999Z", { vrsta }), "NOT_STARTED");
    assert.equal(at("2026-12-31T23:00:00Z", { vrsta }), "ACTIVE");
    assert.equal(at("2027-01-31T22:59:59.999Z", { vrsta }), "ACTIVE");
    assert.equal(at("2027-01-31T23:00:00Z", { vrsta }), "EXPIRED");
  });
}

test("Ljetnje računanje vremena i zakašnjela promjena statusa", () => {
  const terms = { istice_at: new Date("2027-06-30"), status: "ISTEKLA" };
  assert.equal(at("2027-06-30T21:59:59Z", terms), "ACTIVE");
  assert.equal(at("2027-06-30T22:00:00Z", terms), "EXPIRED");
});

test("Trajni GRATIS poštuje ručna ograničenja, fiskalne licence nemaju probni rad", () => {
  const terms = { vrsta: "GRATIS_TRAJNO", istice_at: null };
  for (const service of ["ACCOUNTING", "OFFICE", "POS"]) {
    assert.equal(at("2040-01-01", terms, service), "ACTIVE");
    assert.equal(at("2040-01-01", { ...terms, samo_pregled: true }, service), "READ_ONLY");
    for (const status of ["PAUZIRANA", "BLOKIRANA", "DEAKTIVIRANA"]) {
      assert.equal(at("2040-01-01", { ...terms, status }, service), "READ_ONLY");
    }
    if (service !== "ACCOUNTING") assert.equal(at("2027-01-01", { vrsta: "PROBNA" }, service), "INVALID_TERMS");
  }
});

test("Stari i nepotpuni ugovori ne daju pravo upisa", () => {
  assert.equal(periodState(null, january.pocinje_at, "ACCOUNTING"), "UNCONFIGURED");
  assert.equal(at("2027-02-01", { vrsta: null }), "UNCONFIGURED");
  assert.equal(at("2027-01-01", { status: "PONISTENA" }), "UNCONFIGURED");
  assert.equal(at("2027-01-01", { status: "?" }), "INVALID_TERMS");
  assert.equal(at("2027-01-01", { istice_at: null }), "INVALID_TERMS");
  assert.equal(at("2027-01-01", { vrsta: "GRATIS_TRAJNO" }), "INVALID_TERMS");
});

test("Kvote razlikuju isključenu uslugu, nulu, ograničenje i neograničeno", () => {
  const check = (kvota, used, increase) => checkSubscriptionLimit({ ukljucena: true, kvota }, used, increase);
  assert.equal(checkSubscriptionLimit({ ukljucena: false, kvota: 0 }, 0), "DISABLED");
  assert.equal(check(null, 500), "UNLIMITED");
  assert.equal(check(0, 0), "LIMIT_REACHED");
  assert.equal(check(10, 9), "AVAILABLE");
  assert.equal(check(10, 9, 2), "LIMIT_REACHED");
  assert.throws(() => check(3, -1), RangeError);
  assert.throws(() => check(3, 2, 0), RangeError);
});
