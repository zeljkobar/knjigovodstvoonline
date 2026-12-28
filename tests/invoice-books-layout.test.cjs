/* eslint-disable @typescript-eslint/no-require-imports -- Render server pages with isolated permissions. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { renderToStaticMarkup } = require("react-dom/server");
const { sourceLoader } = require("./helpers/source-loader.cjs");

async function home(context, permissions) {
  const user = { rola: "korisnik_agencije", agencija_id: "agency" };
  const load = sourceLoader({
    "@/lib/auth": { requireAnyRole: async () => user },
    "@/lib/work-context": { readWorkContext: async () => context },
    "@/lib/permissions": {
      hasPermission: async (actor, { firmaId, modul, akcija }) => {
        assert.equal(actor, user);
        assert.equal(firmaId, "firm");
        assert.equal(akcija, "view");
        return permissions.includes(modul);
      }
    },
    "next/link": "a"
  });
  const Page = load("src/app/agencija/racuni/page.tsx").default;
  return renderToStaticMarkup(await Page());
}

test("Početni ekran prikazuje samo knjige dostupne za aktivnu firmu", async () => {
  const context = { firmaId: "firm", poslovnaGodinaId: "year" };
  for (const permissions of [[], ["izlazni_racuni"], ["ulazni_racuni"], ["izlazni_racuni", "ulazni_racuni"]]) {
    const html = await home(context, permissions);
    assert.equal(html.includes("/pregled-kif"), permissions.includes("izlazni_racuni"));
    assert.equal(html.includes("/pregled-kuf"), permissions.includes("ulazni_racuni"));
    assert.equal(html.includes("Nemate pravo"), permissions.length === 0);
  }
});

test("Bez firme ili godine početni ekran upućuje na izbor u gornjoj traci", async () => {
  for (const context of [{}, { firmaId: "firm" }]) {
    const html = await home(context, ["izlazni_racuni", "ulazni_racuni"]);
    assert.match(html, /Izaberite firmu i poslovnu godinu/);
    assert.doesNotMatch(html, /href=/);
  }
});
