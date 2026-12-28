/* eslint-disable @typescript-eslint/no-require-imports -- Local UI regression tests. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { renderToStaticMarkup } = require("react-dom/server");
const { createElement } = require("react");
const { sourceLoader } = require("./helpers/source-loader.cjs");

test("Pet stranica Dashboarda koristi zajednički izgled i navigaciju tastaturom", () => {
  const load = sourceLoader();
  const items = load("src/lib/navigation.ts").getSubNavigation("dashboard", "admin_agencije");
  const pages = items.filter(({ href }) => href.startsWith("/agencija/") && href !== "/agencija/virmani" && !href.startsWith("/agencija/podesavanja/"));
  assert.equal(pages.length, 5);
  for (const { href } of pages) {
    const layout = load("src/app" + href + "/layout.tsx").default;
    const html = renderToStaticMarkup(createElement(layout, {}, "Test"));
    assert.match(html, /accounting-ui financial-ui agency-admin/);
    assert.match(html, /dashboard-section/);
  }
});

test("Virmani odvajaju grupnu štampu od brisanja pojedinačnog reda", async () => {
  const orders = ["prvi", "drugi"].map(id => ({ id, primalac_naziv: id, iznos: 50 }));
  const load = sourceLoader({
    "@/lib/prisma": { prisma: { virman: { findMany: async () => orders } } },
    "@/lib/permissions": { hasPermission: async () => true },
    "@/lib/manual-payment-orders": {
      manualPaymentOrderAmountInput: String,
      manualPaymentOrderStatuses: { draft: "draft", printed: "printed", template: "template" },
      getManualPaymentOrderContext: async () => ({
        user: { agencija_id: "agency" }, firma: { id: "firm", bankovni_racuni: [] },
        godina: { id: "year", datum_od: new Date("2026-01-01"), datum_do: new Date("2026-12-31") },
        allowed: true
      })
    },
    "./actions": { printManualPaymentOrders: "/print", deleteManualPaymentOrder: "/delete" },
    "@/app/agencija/virmani/actions": { saveManualPaymentOrder: "/save" },
    "@/lib/payroll": { dateInputValue: date => date.toISOString().slice(0, 10) }
  });
  const page = load("src/app/agencija/virmani/page.tsx").default;
  const editor = renderToStaticMarkup(await page({ searchParams: Promise.resolve({ tab: "novi" }) }));
  assert.match(editor, /manual-payment-order-tabs/);
  assert.match(editor, /payroll-payment-order-form-title">KREDITNI NALOG/);
  assert.match(editor, /<kbd>Enter<\/kbd> sljedeće polje/);
  assert.match(editor, /<kbd>Shift \+ Enter<\/kbd> novi red u svrsi plaćanja/);
  for (const tab of ["nacrti", "odstampano"]) {
    const html = renderToStaticMarkup(await page({ searchParams: Promise.resolve({ tab }) }));
    const rows = html.match(/<article>.*?<\/article>/gs);
    assert.equal(rows.length, 2);
    rows.forEach((row, i) => {
      assert.match(row, /form="print-payment-orders"/);
      assert.match(row, new RegExp('<form action="/delete"><input [^>]*name="delete_id" value="' + orders[i].id + '"'));
    });
    assert.match(html, /<form id="print-payment-orders"[^>]*action="\/print"/);
  }
});

test("Virmani prikazuju prečice samo za dostupne radnje i šalju odgovarajuće dugme jednom", () => {
  const load = sourceLoader({
    "@/lib/manual-payment-orders": { manualPaymentOrderAmountInput: String, manualPaymentOrderStatuses: { template: "template" } },
    "@/app/agencija/virmani/actions": { saveManualPaymentOrder: "/save" },
    "@/lib/payroll": { dateInputValue: () => "2026-12-28" }
  });
  const { ManualPaymentOrderEditor } = load("src/components/ManualPaymentOrderEditor.tsx");
  const { ManualPaymentOrderForm } = load("src/components/ManualPaymentOrderForm.tsx");
  const handleKey = ManualPaymentOrderForm({}).props.onKeyDown;
  const options = { initialOrder: { iznos: 50 }, canCreate: true, canUpdate: true, canExport: true, locked: false };
  for (const [overrides, expected] of [
    [{}, ["draft", "print", "template"]],
    [{ canExport: false }, ["draft", "template"]],
    [{ locked: true }, ["template"]],
    [{ canCreate: false }, []],
    [{ initialOrder: { id: "old", status: "template", iznos: 50 }, canUpdate: false }, ["draft", "print"]]
  ]) {
    const html = renderToStaticMarkup(createElement(ManualPaymentOrderEditor, { ...options, ...overrides }));
    const buttons = [...html.matchAll(/<button [^>]+>/g)].map(([tag]) => ({
      key: tag.match(/aria-keyshortcuts="(F\d+)"/)[1], value: tag.match(/value="(\w+)"/)[1]
    }));
    const calls = [];
    const form = {
      querySelector: selector => buttons.find(b => selector.includes('aria-keyshortcuts="' + b.key + '"')),
      requestSubmit: button => calls.push(button.value)
    };
    for (const [key, intent] of [["F8", "draft"], ["F9", "print"], ["F10", "template"]]) {
      assert.equal(html.includes("<kbd>" + key + "</kbd>"), expected.includes(intent));
      for (const modifiers of [{}, { repeat: true }, { ctrlKey: true }, { shiftKey: true }, { defaultPrevented: true }]) {
        handleKey({ key, currentTarget: form, nativeEvent: {}, preventDefault() {}, ...modifiers });
      }
    }
    assert.deepEqual(calls, expected);
  }
});
