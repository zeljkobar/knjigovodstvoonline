/* eslint-disable @typescript-eslint/no-require-imports -- Server component rendering with isolated data. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { sourceLoader } = require("./helpers/source-loader.cjs");

const link = { __esModule: true, default: ({ href, children }) => React.createElement("a", { href }, children) };

async function overview({ admin = false, company = true, permissions = [] } = {}) {
  const count = async ({ where }) => {
    assert.equal(where.agencija_id, "agency");
    return 2;
  };
  const load = sourceLoader({
    "next/link": link,
    "./CloudDashboard": {},
    "@/lib/auth": { requireAnyRole: async () => ({
      id: "user", agencija_id: "agency", rola: admin ? "admin_agencije" : "korisnik_agencije"
    }) },
    "@/lib/work-context": { readWorkContext: async () => ({ firmaId: company ? "firm" : null, poslovnaGodinaId: "year" }) },
    "@/lib/permissions": { hasPermission: async (_, { modul }) => permissions.includes(modul) },
    "@/lib/prisma": { prisma: {
      agencija: { findFirst: async () => null },
      firma: { count, findFirst: async ({ where }) => {
        assert.equal(where.agencija_id, "agency");
        if (!admin) assert.equal(where.korisnici.some.korisnik_id, "user");
        return { id: "firm", naziv: "Primjer" };
      } },
      poslovnaGodina: { findFirst: async () => ({ id: "year", godina: 2026 }) },
      korisnik: { count },
      nalog: { count: async () => 7, findMany: async ({ where }) => {
        assert.equal(where.firma_id, "firm");
        assert.equal(where.poslovna_godina_id, "year");
        assert.equal(where.status, "DRAFT");
        return [{ id: "draft", sifra: "OP-1", opis: "Nacrt", datum: new Date("2026-01-02") }];
      } }
    } }
  });
  return renderToStaticMarkup(await load("src/app/agencija/page.tsx").default());
}

test("Bez izbora firme ostaju agencijske prečice i uputstvo za izbor", async () => {
  const html = await overview({ admin: true, company: false });
  assert.match(html, /href="\/agencija\/firme"/);
  assert.match(html, /href="\/agencija\/korisnici\?tip=klijenti"/);
  assert.match(html, /Izaberite firmu i poslovnu godinu/);
  assert.doesNotMatch(html, /href="\/agencija\/nalozi/);
});

test("Radnik sa pravom na naloge vidi nacrt i ukupan broj bez veza za druge module", async () => {
  const html = await overview({ permissions: ["nalozi"] });
  assert.match(html, /href="\/agencija\/nalozi\/draft"/);
  assert.match(html, /<strong>7<\/strong>/);
  assert.match(html, /Bez prava pregleda/);
  assert.doesNotMatch(html, /href="\/agencija\/(korisnici|firme|racuni|robno)/);
});

test("Nedostupan OneDrive ostavlja vezu za pregled i ne prikazuje nulu", async () => {
  const load = sourceLoader({
    "next/link": link,
    "@/lib/prisma": { prisma: { dokumentaFolder: { findFirst: async () => ({ firma_id: "firm" }) } } },
    "@/lib/dokumentacija": { listIncomingFiles: async () => { throw new Error("Offline"); } },
    "@/lib/bank-statement-cloud": { statementCloudFolders: async () => { throw new Error("Offline"); } }
  });
  const { IncomingCloudCard, StatementCloudCard } = load("src/app/agencija/CloudDashboard.tsx");
  for (const card of [IncomingCloudCard, StatementCloudCard]) {
    const html = renderToStaticMarkup(await card({ scope: { agencija_id: "agency", firma_id: "firm", poslovna_godina_id: "year" }, year: 2026 }));
    assert.match(html, /Broj trenutno nije dostupan/);
    assert.match(html, /href="\/agencija\//);
    assert.doesNotMatch(html, /<strong>0<\/strong>/);
  }
});
