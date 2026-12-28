/* eslint-disable @typescript-eslint/no-require-imports -- Local POS regression tests. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { sourceLoader } = require("./helpers/source-loader.cjs");

const load = sourceLoader({
  "./actions": { createAndFiscalizePosSale: () => assert.fail("Ne pokretati naplatu") },
  "@/components/PartnerSearchInput": { PartnerSearchInput: () => null },
  "@/lib/prisma": { prisma: {} }
});
const { PosTerminal, matchPosItem } = load("src/app/agencija/pos/PosTerminal.tsx");
const items = ["A1", "A10"].map((code, i) => ({
  code, id: code, name: "Blok " + code, barcode: "000" + i, registerId: "K", unit: "kom",
  group: "Pribor", netPrice: 10, grossPrice: 12.1, warehouseType: "RETAIL"
}));

test("POS Enter prihvata jedini rezultat ili jedinstvenu šifru i barkod među prikazanim artiklima", () => {
  assert.equal(matchPosItem(items, " a1 "), items[0]);
  assert.equal(matchPosItem(items, "0001"), items[1]);
  assert.equal(matchPosItem([items[0]], "Blok A1"), items[0]);
  assert.equal(matchPosItem(items, "Blok"), undefined);
  assert.equal(matchPosItem([items[0]], " "), undefined);
  assert.equal(matchPosItem([], "A1"), undefined);
  assert.equal(matchPosItem([items[0], { ...items[1], barcode: "A1" }], "A1"), undefined);
});

test("POS prikazuje aktivnu kasu, prečice i zaključanu naplatu kad smjena nije otvorena", () => {
  const html = renderToStaticMarkup(createElement(PosTerminal, {
    agency: true, items, registers: [{ id: "K", name: "Glavna kasa", defaultPayment: "CASH" }], requiresShift: true
  }));
  assert.match(html, /Glavna kasa/);
  assert.match(html, /12,10 €/);
  assert.match(html, /<kbd>Enter/);
  assert.match(html, /<kbd>Esc/);
  assert.match(html, /Otvorite smjenu/);
  assert.match(html, /pos-pay-button" disabled/);
});

test("Storno i izvještaji koriste isti prikaz iznosa i količina", () => {
  const { amount, quantity } = load("src/app/agencija/pos/format.ts");
  assert.equal(amount("-1234.50"), "-1.234,50");
  assert.equal(quantity("12.125"), "12,125");
});
