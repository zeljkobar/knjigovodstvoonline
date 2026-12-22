/* eslint-disable @typescript-eslint/no-require-imports -- Render the real card controls without submitting changes. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { sourceLoader } = require("./helpers/source-loader.cjs");
const load = sourceLoader({ "./actions": { changeSubscription: async () => assert.fail("Unexpected change") } });
const { SubscriptionStatus } = load("src/app/admin/pretplate/[agencijaId]/SubscriptionStatus.tsx");
const day = new Date("2026-12-22");
const render = (overrides, agencyActive = true) => renderToStaticMarkup(createElement(SubscriptionStatus, {
  day, agencyActive, target: { agency: "a", contract: "c", version: "v" },
  contract: { paket_id: "p", vrsta: "REDOVNA", status: "AKTIVNA", samo_pregled: false,
    pocinje_at: new Date("2026-12-01"), istice_at: day, ...overrides }
}));

test("Aktivna do kraja posljednjeg dana, ručna zabrana se uklanja istom radnjom", () => {
  const active = render({});
  assert.match(active, /data-state="ACTIVE">Aktivna/);
  assert.match(active, /Ograniči pristup/);
  const restricted = render({ samo_pregled: true });
  assert.match(restricted, /data-state="READ_ONLY">Samo pregled/);
  assert.match(restricted, /Aktiviraj pristup/);
  for (const html of [active, restricted]) assert.match(html, /name="operation" value="review"/);
  assert.doesNotMatch(render({ status: "BLOKIRANA" }), /Aktiviraj pristup/);
  assert.doesNotMatch(render({ samo_pregled: true }, false), /Aktiviraj pristup/);
});
test("Istek traži izbor trajanja, a trajni GRATIS nema produženje", () => {
  const expired = render({ istice_at: new Date("2026-12-21"), samo_pregled: true });
  assert.match(expired, /data-state="EXPIRED">Istekla/);
  assert.match(expired, /Produži pretplatu/);
  assert.match(expired, /Produži mjesec/);
  assert.match(expired, /Produži godinu/);
  assert.doesNotMatch(expired, /Aktiviraj pristup/);
  const free = render({ vrsta: "GRATIS_TRAJNO", istice_at: null });
  assert.match(free, /Ograniči pristup/);
  assert.doesNotMatch(free, /Produži/);
});
