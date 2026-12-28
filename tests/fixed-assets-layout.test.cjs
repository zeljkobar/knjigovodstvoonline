/* eslint-disable @typescript-eslint/no-require-imports -- Render the asset editors without a running server. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { sourceLoader } = require("./helpers/source-loader.cjs");

const load = sourceLoader({
  "@/app/agencija/osnovna-sredstva/actions": {},
  "@/app/agencija/osnovna-sredstva/poreska-amortizacija/actions": {}
});
const { NewAssetForm } = load("src/components/fixed-assets/NewAssetForm.tsx");
const { TaxInputsForm } = load("src/components/fixed-assets/TaxInputsForm.tsx");

test("Novo sredstvo zadržava redosljed unosa i eksplicitno čuvanje", () => {
  for (const canOpening of [true, false]) {
    const html = renderToStaticMarkup(createElement(NewAssetForm, {
      companyId: "company", yearId: "year", categories: [], units: [], canOpening,
      cutoff: "2025-12-31", yearStart: "2026-01-01", yearEnd: "2026-12-31", locked: false
    }));
    const fields = [...html.matchAll(/<(?:select|input|textarea)\b[^>]*name="([^"]+)"[^>]*>/g)]
      .filter(([tag]) => !/readonly|type="hidden"/i.test(tag)).map(([, name]) => name);
    assert.deepEqual(fields, [
      "nacin_unosa", "inventarski_broj", "naziv", "vrsta_imovine", "kategorija_id", "poslovna_jedinica_id",
      "datum_nabavke", "datum_raspolozivosti", ...(canOpening ? ["akumulirana_amortizacija"] : []),
      "nabavna_vrijednost", "metoda", "ostatak_vrijednosti", "godisnja_stopa", "poreska_klasifikacija",
      "broj_dokumenta", "serijski_broj", "lokacija", "zaduzena_osoba", "opis"
    ]);
    assert.match(html, /Shift \+ Enter/);
    assert.doesNotMatch(html, /F8/);
  }
});

test("F8 u poreskim stanjima označava samo čuvanje i ne nudi se u zaključanoj godini", () => {
  for (const locked of [true, false]) {
    const html = renderToStaticMarkup(createElement(TaxInputsForm, {
      companyId: "company", yearId: "year", version: 0, locked, carried: false,
      input: { openingSource: "", pools: [], assets: [], events: [] },
      automaticEvents: [], automaticErrors: [], assets: [], from: "2026-01-01", to: "2026-12-31"
    }));
    if (locked) {
      assert.match(html, /<fieldset disabled/);
      assert.doesNotMatch(html, /<kbd>F8/);
    } else {
      assert.equal(html.match(/aria-keyshortcuts="F8"/g)?.length, 1);
      assert.match(html, /aria-keyshortcuts="F8">Sačuvaj poreska stanja i promjene/);
    }
  }
});
