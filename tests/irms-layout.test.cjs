/* eslint-disable @typescript-eslint/no-require-imports -- Local UI regression tests. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { sourceLoader } = require("./helpers/source-loader.cjs");

const load = sourceLoader({ "next/navigation": { useRouter: () => ({}) } });
const Layout = load("src/app/agencija/irms/layout.tsx").default;
const { ReturnsPreview } = load("src/app/agencija/irms/prijave/ReturnsPreview.tsx");
const { InsuredTable } = load("src/app/agencija/irms/osiguranici/InsuredTable.tsx");

test("IRMS Enter advances filters, only submits the final date and ignores other commands", () => {
  const original = global.HTMLInputElement;
  global.HTMLInputElement = class {};
  try {
    const calls = [];
    const fields = [];
    const group = { method: "get", querySelectorAll: () => fields, requestSubmit: () => calls.push("submit") };
    for (const name of ["od", "do", "dospijece_do"]) {
      fields.push(Object.assign(new HTMLInputElement(), {
        type: "date", closest: () => group, form: group, focus: () => calls.push(name)
      }));
    }
    const keyDown = Layout({}).props.onKeyDown;
    const press = (index, options) => keyDown({
      target: fields[index], currentTarget: { contains: () => true }, key: "Enter",
      nativeEvent: {}, preventDefault() {}, ...options
    });
    press(0);
    press(1);
    press(2);
    press(2, { repeat: true });
    press(2, { ctrlKey: true });
    press(2, { nativeEvent: { isComposing: true } });
    for (const key of ["Escape", "F8", "F9", "F10", "ArrowDown"]) press(2, { key });
    group.method = "post";
    press(2);
    fields[2].type = "search";
    fields[2].form = null;
    press(2);
    assert.deepEqual(calls, ["do", "dospijece_do", "submit"]);
  } finally {
    if (original === undefined) delete global.HTMLInputElement;
    else global.HTMLInputElement = original;
  }
});

test("IRMS prijave zadržavaju kategoriju, firmu, iznos i ograničenje od 50 redova", () => {
  const rows = Array.from({ length: 52 }, (_, i) => ({
    id: String(i), type: i ? "PR-PDV2" : "IOPPD", number: "Test " + i,
    created: "", submitted: "", amount: "-1234567.8", status: "Podnesena"
  }));
  const html = renderToStaticMarkup(createElement(ReturnsPreview, {
    firmaId: "demo", initial: { rows }, category: "pdv"
  }));
  assert.match(html, /data-accounting-write/);
  assert.match(html, /detalji\/1\?firma_id=demo/);
  assert.match(html, /-1\.234\.567,80/);
  assert.equal(html.match(/detalji\//g).length, 50);
  assert.doesNotMatch(html, /IOPPD/);
  assert.match(html, /Stranica 1 od 2/);
});

test("IRMS prikazuje samo zapise traženog statusa i čuva početne nule JMB-a", () => {
  const rows = [true, false].map((active, i) => ({
    id: String(i), fullName: active ? "Ana" : "Ivan", idNumber: "000000000000" + i, active
  }));
  const render = view => renderToStaticMarkup(createElement(InsuredTable, { rows, view }));
  assert.match(render("aktivni"), /0000000000000/);
  assert.doesNotMatch(render("aktivni"), /Ivan/);
  assert.match(render("neaktivni"), /Ivan/);
  assert.doesNotMatch(render("neaktivni"), /0000000000000/);
  assert.match(render("svi"), /2 od 2/);
});
