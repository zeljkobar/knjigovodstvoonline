/* eslint-disable @typescript-eslint/no-require-imports -- Render the report in an isolated workspace. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { renderToStaticMarkup } = require("react-dom/server");
const { sourceLoader } = require("./helpers/source-loader.cjs");

async function report({ obrazac, locked = false, manage = true, edit = "1" }) {
  const data = async () => ({
    templateSource: "system",
    rows: [{
      id: "row", aop: "A001", pozicija: "Test", rbr: 1, tekucaGodina: 10, prethodnaGodina: 0,
      prethodnaGodinaPocetak: 0, prethodnaGodinaKraj: 0,
      manualCorrections: { tekuca_godina: { automaticValue: 0 } }
    }]
  });
  const load = sourceLoader({
    "@/lib/auth": { requireAnyRole: async () => ({ agencija_id: "agency", rola: "korisnik_agencije" }) },
    "@/lib/work-context": { readWorkContext: async () => ({ firmaId: "firm", poslovnaGodinaId: "year" }) },
    "@/lib/permissions": { hasPermission: async (_, { akcija }) => akcija === "view" || (akcija === "manage" && manage) },
    "@/lib/prisma": { prisma: {
      firma: { findFirst: async () => ({ naziv: "Test" }) },
      poslovnaGodina: { findFirst: async () => ({
        godina: 2026, datum_od: new Date("2026-01-01"), datum_do: new Date("2026-12-31"), zakljucena: locked
      }) }
    } },
    "@/lib/financial-reports": {
      calculateIncomeStatement: data, calculateBalanceSheet: data, calculateStatisticalAnnex: data,
      financialReportTypes: { balanceSheet: "BS", incomeStatement: "BU", statisticalAnnex: "SA" }
    },
    "@/app/agencija/zavrsni-racun/actions": {},
    "next/link": ({ children }) => children
  });
  const Page = load("src/app/agencija/zavrsni-racun/obrasci/page.tsx").default;
  return renderToStaticMarkup(await Page({ searchParams: Promise.resolve({ obrazac, edit }) }));
}

test("F8 pripada čuvanju korekcija aktivnog obrasca, uz odvojen povrat vrijednosti i arhiviranje", async () => {
  for (const obrazac of ["bilans-stanja", "bilans-uspjeha", "statisticki-aneks"]) {
    const html = await report({ obrazac });
    assert.match(html, /name="reset_key"/);
    assert.match(html, /Snimi u arhivu/);
    assert.equal(html.match(/aria-keyshortcuts="F8"/g)?.length, 1);
    assert.match(html, /aria-keyshortcuts="F8">Sačuvaj korekcije/);
  }
});

test("Pregled, zaključana godina i korisnik bez prava izmjene nemaju prečicu za čuvanje", async () => {
  for (const options of [{ edit: "0" }, { locked: true }, { manage: false }]) {
    const html = await report({ obrazac: "bilans-stanja", ...options });
    assert.match(html, /income-statement-table/);
    assert.doesNotMatch(html, /aria-keyshortcuts|manual-correction-input|reset_key/);
    if (options.locked || options.manage === false) assert.doesNotMatch(html, /Snimi u arhivu|Ručne korekcije/);
  }
});
