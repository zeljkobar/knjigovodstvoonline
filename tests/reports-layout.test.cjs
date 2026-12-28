/* eslint-disable @typescript-eslint/no-require-imports -- Isolated UI regression tests. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { sourceLoader } = require("./helpers/source-loader.cjs");

const load = sourceLoader();
const ReportsLayout = load("src/app/agencija/izvjestaji/layout.tsx").default;
const { IosPartnerSelection } = load("src/components/IosPartnerSelection.tsx");

test("Enter u filterima pomjera fokus i primjenjuje period, bez preuzimanja drugih komandi", () => {
  const original = global.HTMLInputElement;
  global.HTMLInputElement = class {};
  try {
    const actions = [];
    const end = new HTMLInputElement();
    const form = {
      method: "get", matches: () => true, querySelector: () => end,
      requestSubmit: () => actions.push("submit")
    };
    Object.assign(end, { type: "date", form, focus: () => actions.push("focus") });
    const keyDown = ReportsLayout({}).props.onKeyDown;
    function press(target, options = {}) {
      keyDown({
        target, key: "Enter", currentTarget: { contains: () => true }, nativeEvent: {},
        preventDefault: () => actions.push("prevent"), ...options
      });
    }
    const input = new HTMLInputElement();
    Object.assign(input, { form, type: "date" });
    press(input);
    press(end);
    input.type = "search";
    press(input);
    assert.deepEqual(actions, ["prevent", "focus", "prevent", "submit", "prevent", "submit"]);
    actions.length = 0;
    press(input, { nativeEvent: { isComposing: true } });
    press(input, { shiftKey: true });
    for (const key of ["Escape", "ArrowDown", "F8", "F9", "F10"]) press(input, { key });
    input.list = {};
    press(input);
    input.type = "checkbox";
    press(input);
    form.method = "post";
    press(end);
    assert.deepEqual(actions, []);
  } finally {
    if (original === undefined) delete global.HTMLInputElement;
    else global.HTMLInputElement = original;
  }
});

test("IOS zadržava filtere za pojedinačnu i grupnu štampu", () => {
  const query = "datum=2026-06-30&vrsta=kupci";
  const render = rows => renderToStaticMarkup(createElement(IosPartnerSelection, { query, rows }));
  const html = render([{ id: "a1", name: "Adria", tax: null, count: 1, debit: 12345, credit: 0 }]);
  assert.match(html, /action="\/stampa\/ios"/);
  assert.match(html, /name="datum" value="2026-06-30"/);
  assert.match(html, /name="vrsta" value="kupci"/);
  assert.match(html, /name="partner"[^>]*value="a1"/);
  assert.match(html, /href="\/stampa\/ios\?datum=2026-06-30&amp;vrsta=kupci&amp;partner=a1"/);
  assert.match(html, /Izabrano 0 od 1/);
  assert.match(html, /<button[^>]*disabled/);
  assert.match(render([]), /Nema partnera za izabrane filtere/);
});
