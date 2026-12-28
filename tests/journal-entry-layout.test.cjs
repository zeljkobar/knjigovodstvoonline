/* eslint-disable @typescript-eslint/no-require-imports -- Render the real journal with an isolated workspace. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { renderToStaticMarkup } = require("react-dom/server");
const { sourceLoader } = require("./helpers/source-loader.cjs");

async function renderJournal({ canPost, withUnit }) {
  const list = { findMany: async () => [] };
  const load = sourceLoader({
    "@/lib/auth": { requireAnyRole: async () => ({ rola: "admin_agencije", agencija_id: "agency" }) },
    "@/lib/work-context": { readWorkContext: async () => ({ firmaId: "firm", poslovnaGodinaId: "year" }) },
    "@/lib/permissions": { hasPermission: async (_, request) => request.akcija === "create" || canPost },
    "@/lib/prisma": { prisma: {
      firma: { findFirst: async () => ({ id: "firm" }) },
      poslovnaGodina: { findFirst: async () => ({ id: "year", godina: 2026, zakljucena: false }) },
      poslovnaJedinica: { findMany: async () => withUnit ? [{ id: "unit", sifra: "PJ", naziv: "Bar" }] : [] },
      konto: list, firmaKonto: list, vrstaNaloga: list
    } },
    "@/app/agencija/nalozi/actions": {},
    "next/link": ({ children }) => children
  });
  const Page = load("src/app/agencija/nalozi/novi/page.tsx").default;
  return renderToStaticMarkup(await Page({}));
}

test("Zaglavlje zadržava redosljed unosa sa poslovnom jedinicom i bez nje", async () => {
  for (const withUnit of [true, false]) {
    const html = await renderJournal({ canPost: true, withUnit });
    const header = html.split("journal-header-form")[1].split("</section>")[0];
    const names = [...header.matchAll(/name="([^"]+)"/g)].map(match => match[1]);
    assert.deepEqual(names, ["vrsta_naloga_id", "datum", ...(withUnit ? ["poslovna_jedinica_id"] : []), "opis"]);
    assert.match(html, /<kbd>F9<\/kbd> Proknjiži sačuvani nacrt/);
  }
});

test("Prečice ne uvode polja za fokus i poštuju pravo na knjiženje", async () => {
  const html = await renderJournal({ canPost: false, withUnit: false });
  const shortcuts = html.split("journal-shortcuts")[1].split("</ul>")[0];
  assert.deepEqual([...shortcuts.matchAll(/<kbd>(\w+)<\/kbd>/g)].map(match => match[1]), ["Enter", "F8", "F10"]);
  assert.doesNotMatch(shortcuts, /tabindex|<button|<input|<a\b/i);
});
