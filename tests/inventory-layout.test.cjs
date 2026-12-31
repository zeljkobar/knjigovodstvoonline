/* eslint-disable @typescript-eslint/no-require-imports -- Render the inventory views without a database. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { sourceLoader } = require("./helpers/source-loader.cjs");

function loadSection(context) {
  const load = sourceLoader({
    "@/app/agencija/robno/_shared": {
      getInventoryContext: async action => {
        assert.equal(action, "view");
        return { user: { rola: "korisnik_agencije" }, ...context };
      },
      InventoryAccessDenied: () => "Bez prava",
      MissingInventoryContext: () => "Izaberite firmu"
    },
    "next/link": "a"
  });
  const Page = load("src/app/agencija/robno/[...sekcija]/page.tsx").default;
  return async name => renderToStaticMarkup(await Page({ params: Promise.resolve({ sekcija: [name] }) }));
}

test("Pregledi Robnog nude podstranice iz menija i označavaju stavke u pripremi", async () => {
  const render = loadSection({ firma: { naziv: "Demo" }, allowed: true });
  for (const [name, count, pending] of [["nabavka", 3, 1], ["prodaja", 4, 2], ["zalihe", 4, 1]]) {
    const html = await render(name);
    assert.equal([...html.matchAll(/href="\/agencija\/robno\//g)].length, count);
    assert.equal([...html.matchAll(/U pripremi/g)].length, pending);
  }
});

test("Bez izabrane firme ili prava pregleda nema prečica do dokumenata", async () => {
  const missing = loadSection({ firma: null, allowed: false });
  const denied = loadSection({ firma: { naziv: "Demo" }, allowed: false });
  assert.equal(await missing("prodaja"), "Izaberite firmu");
  assert.equal(await denied("nabavka"), "Bez prava");
});

test("Brzi unos prenosi naziv ili brojčanu šifru sa vodećim nulama iz pretrage", () => {
  const { QuickItemCreateModal } = sourceLoader()("src/components/QuickItemCreateModal.tsx");
  for (const [initialQuery, name, code] of [["Nova usluga", "Nova usluga", ""], ["000078", "", "000078"], [undefined, "", ""]]) {
    const html = renderToStaticMarkup(createElement(QuickItemCreateModal, {
      initialQuery, groups: [], units: [], vatRates: []
    }));
    const values = [...html.matchAll(/<input\b[^>]*value="([^"]*)"/g)].map(match => match[1]);
    assert.deepEqual(values.slice(0, 2), [name, code]);
  }
});

test("Svaki red izlazne fakture ima brzi unos uz pretragu i ostaje dugme ispod tabele", () => {
  const fields = [];
  const { OutgoingInvoiceLinesEditor } = sourceLoader({
    "@/components/ItemSearchSelect": { ItemSearchSelect: props => { fields.push(props); return null; } }
  })("src/components/OutgoingInvoiceLinesEditor.tsx");
  const line = { itemId: "", quantity: "1", netUnitPrice: "", discountPercent: "0", note: "" };
  const html = renderToStaticMarkup(createElement(OutgoingInvoiceLinesEditor, {
    items: [], initialLines: [line, line], groups: [], units: [], vatRates: []
  }));
  assert.equal(fields.length, 2);
  assert(fields.every(field => typeof field.onCreateItem === "function" && typeof field.onConfirm === "function"));
  assert.match(html, /\+ Novi artikal \/ usluga/);
});

test("Samo prazan posljednji red iza već unesenog artikla može ostati bez izbora", () => {
  const { OutgoingInvoiceLinesEditor } = sourceLoader({ "@/components/QuickItemCreateModal": {} })(
    "src/components/OutgoingInvoiceLinesEditor.tsx"
  );
  const empty = { itemId: "", quantity: "1", netUnitPrice: "", discountPercent: "0", note: "" };
  const filled = { ...empty, itemId: "paper", netUnitPrice: "10" };
  function required(initialLines) {
    const html = renderToStaticMarkup(createElement(OutgoingInvoiceLinesEditor, {
      items: [], initialLines, groups: [], units: [], vatRates: []
    }));
    return [...html.matchAll(/<input\b[^>]*data-item-search="true"[^>]*>/g)].map(([tag]) => tag.includes("required"));
  }
  assert.deepEqual(required([]), [true]);
  assert.deepEqual(required([filled, empty]), [true, false]);
  assert.deepEqual(required([empty, filled]), [true, true]);
  for (const patch of [{ quantity: "2" }, { netUnitPrice: "4" }, { discountPercent: "3" }, { note: "Test" }]) {
    assert.deepEqual(required([filled, { ...empty, ...patch }]), [true, true]);
  }
});
