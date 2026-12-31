/* eslint-disable @typescript-eslint/no-require-imports -- Application source loader. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { sourceLoader } = require("./helpers/source-loader.cjs");
const load = sourceLoader();
const { expiryNotice, remaining, termDescription, licenseNotice } = load("src/lib/subscription-notice-policy.ts");
const { getSubNavigation } = load("src/lib/navigation.ts");
const date = days => new Date(Date.UTC(2026, 9, 25 + days));
const term = { status: "AKTIVNA", vrsta: "REDOVNA", pocinje_at: date(-30), istice_at: date(0), samo_pregled: false };

test("Rokovi, posljednji dan, probni rad i trajni GRATIS", () => {
  const notice = days => expiryNotice("Probni rad", date(days), date(0), "Samo pregled", true);
  assert.equal(notice(16), null);
  assert.match(notice(15).title, /15 dana/);
  assert.match(notice(7).text, /izaberite paket/);
  assert.equal(notice(3).urgent, true);
  assert.match(notice(1).title, /Još 1 dan$/);
  assert.match(notice(0).title, /posljednji dan/);
  assert.equal(notice(-1), null);
  assert.equal(remaining(date(-1), date(0)), "Isteklo");
  const gratis = { ...term, vrsta: "GRATIS_TRAJNO", istice_at: null };
  assert.equal(termDescription(gratis, date(0)), "Trajno");
  assert.equal(licenseNotice("POS", "POS", [gratis], date(0), true), null);
});

test("Nastavak bez prekida, pauza, istek i ručna zabrana na jednoj kasi", () => {
  const notice = (current, start, day = 0) => licenseNotice("K1", "POS", [
    { ...term, pocinje_at: date(start), istice_at: date(50) }, current
  ], date(day), true);
  assert.equal(notice(term, 1), null);
  assert.match(notice(term, 2).title, /posljednji dan/);
  assert.match(notice(term, 2, 1).text, /smjenu/);
  assert.equal(notice(term, 2, 2), null);
  assert.match(notice({ ...term, samo_pregled: true }, 1).title, /ograničenje/);
  assert.doesNotMatch(licenseNotice("OFFICE", "OFFICE", [term], date(1), false).text, /zaustavljena/);
});

test("Samo administrator agencije vidi Moju pretplatu", () => {
  for (const section of ["dashboard", "podesavanja"]) {
    for (const role of ["admin_agencije", "klijent", "korisnik_agencije"]) {
      assert.equal(getSubNavigation(section, role).some(i => i.label === "Moja pretplata"), role === "admin_agencije");
    }
  }
});

test("Robno nema stalnu traku zbog isključenog dodatka, a ostala upozorenja ostaju", () => {
  const { createElement } = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  let path = "/agencija/robno";
  const { AccountingNotice } = sourceLoader({
    "next/navigation": { usePathname: () => path, useRouter: () => ({}) }
  })("src/components/AccountingNotice.tsx");
  const render = (extra = {}) => renderToStaticMarkup(createElement(AccountingNotice, {
    initial: { blocked: ["ROBNO"], reason: null, notices: [], contact: "admin@example.test", ...extra }
  }));
  assert.equal(render(), "");
  path = "/agencija/robno/artikli";
  assert.equal(render(), "");
  assert.match(render({ notices: [{ title: "Ističe pretplata", text: "Još 3 dana" }] }), /Ističe pretplata/);
  assert.match(render({ reason: "Istekla pretplata" }), /Istekla pretplata/);
  path = "/agencija/izvodi";
  assert.match(render({ blocked: ["IZVODI"] }), /Samo pregled/);
});

test("Obnova otvorene stranice uklanja upozorenje na sljedećoj provjeri bez ponovnog osvježavanja", async t => {
  const initial = { blocked: [], reason: "Istekla", notices: [], contact: "admin@example.test" };
  const next = { ...initial, reason: null };
  const effects = [];
  let value, tick, refresh = 0;
  const events = new EventTarget();
  const { AccountingNotice } = sourceLoader({
    react: { ...require("react"), useEffect: fn => effects.push(fn), useState: v => [v, x => { value = x; }] },
    "next/navigation": { usePathname: () => "/agencija", useRouter: () => ({ refresh: () => refresh++ }) }
  })("src/components/AccountingNotice.tsx");
  global.window = events;
  global.document = events;
  t.after(() => { delete global.window; delete global.document; });
  t.mock.method(global, "setInterval", (fn, ms) => { assert.equal(ms, 30000); tick = fn; });
  const request = t.mock.method(global, "fetch", async () => Response.json(next));
  AccountingNotice({ initial });
  const cleanup = effects[0]();
  assert.equal(request.mock.callCount(), 0);
  assert.deepEqual(value, initial);
  events.hidden = true;
  await tick();
  assert.equal(request.mock.callCount(), 0);
  events.hidden = false;
  events.dispatchEvent(new Event("visibilitychange"));
  events.dispatchEvent(new Event("focus"));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(request.mock.callCount(), 1);
  assert.deepEqual(value, next);
  await tick();
  assert.equal(request.mock.callCount(), 2);
  assert.equal(refresh, 1);
  cleanup();
  events.dispatchEvent(new Event("focus"));
  assert.equal(request.mock.callCount(), 2);
});
