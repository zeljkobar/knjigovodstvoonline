/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS regression loader. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { renderToStaticMarkup } = require("react-dom/server");
const { sourceLoader } = require("./helpers/source-loader.cjs");

async function render(route, firmaId, firma) {
  const firms = ["A", "B"].map(id => ({
    id, naziv: "Firma " + id, bankovni_racuni: [], poslovne_godine: []
  }));
  const empty = { findMany: async () => [] };
  const load = sourceLoader({
    "@/lib/auth": { requireRole: async () => ({ rola: "admin_agencije", agencija_id: "agency" }) },
    "@/lib/work-context": { readWorkContext: async () => ({ firmaId }) },
    "@/lib/prisma": { prisma: {
      firma: { findMany: async () => firms },
      korisnik: empty, korisnikFirma: empty, firmaKonto: empty, konto: empty, agencijaKonto: empty,
      kontniPlan: { findFirst: async () => ({ id: 1 }), findMany: async () => [{ id: 1, naziv: "Plan" }] }
    } },
    "@/app/agencija/actions": {},
    "@/components/AutoSubmitFilterForm": { AutoSubmitFilterForm: ({ children }) => children },
    "@/components/AgencyCapacity": {},
    "next/link": ({ children }) => children
  });
  const Page = load("src/app/agencija/firme/" + route + "/page.tsx").default;
  return renderToStaticMarkup(await Page({ searchParams: Promise.resolve({ firma }) }));
}

test("Bankovni račun prati aktivnu firmu čak i uz staru adresu stranice", async () => {
  const html = await render("bankovni-racuni", "B", "A");
  assert.match(html, /name="firma_id" value="B"/);
  assert.match(html, /value="Firma B"/);
  for (const id of [null, "nedostupna"]) {
    assert.doesNotMatch(await render("bankovni-racuni", id, "A"), /class="admin-form bank-form"/);
  }
});

test("Obrasci koriste aktivnu firmu, bez automatskog izbora prve firme", async () => {
  for (const route of ["poslovne-godine", "radnici", "klijenti", "ugovori", "kontni-plan"]) {
    const html = await render(route, "B");
    assert.match(html, /<option value="B" selected="">Firma B/, route);
    assert.doesNotMatch(await render(route, null), /<option value="A" selected/, route);
  }
});

test("Namjerni izbor u ugovoru i kontnom planu važi samo za dostupnu firmu", async () => {
  for (const route of ["ugovori", "kontni-plan"]) {
    assert.match(await render(route, "B", "A"), /name="firma_id" value="A"/, route);
    assert.doesNotMatch(await render(route, "B", "nedostupna"), /name="firma_id"/, route);
  }
});
