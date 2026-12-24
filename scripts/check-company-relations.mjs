// Local, read-only consistency check. Only model names and counts leave the database.
import { Prisma, PrismaClient } from "@prisma/client";
import assert from "node:assert/strict";

const url = new URL(process.env.DATABASE_URL);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
assert.ok(!url.searchParams.has("host") || url.searchParams.get("host").startsWith("/private/tmp/"));
const models = Prisma.dmmf.datamodel.models;
const has = (m, key) => m.fields.some(f => f.name === key);
const table = m => {
  const name = m.dbName ?? m.name;
  assert.match(name, /^[a-zA-Z_][a-zA-Z0-9_]*$/);
  return Prisma.raw('public."' + name + '"');
};
const column = name => {
  assert.match(name, /^[a-zA-Z_][a-zA-Z0-9_]*$/);
  return Prisma.raw('"' + name + '"');
};
const db = new PrismaClient();
const failures = [];
let checks = 0;
try {
  await db.$transaction(async tx => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    async function count(label, query) {
      const [row] = await tx.$queryRaw(query);
      checks++;
      if (row.n) failures.push({ label, count: Number(row.n) });
    }
    for (const model of models.filter(m => has(m, "firma_id"))) {
      const source = table(model);
      // A company-only reference may have a null agency (e.g. journal types).
      const agency = has(model, "agencija_id")
        ? Prisma.sql`OR (c.agencija_id IS NOT NULL AND c.agencija_id <> f.agencija_id)` : Prisma.empty;
      await count(model.name + ".firma", Prisma.sql`
        SELECT count(*) n FROM ${source} c LEFT JOIN public.firme f ON f.id=c.firma_id
        WHERE c.firma_id IS NOT NULL AND (f.id IS NULL ${agency})`);
      if (has(model, "poslovna_godina_id")) {
        await count(model.name + ".godina", Prisma.sql`
          SELECT count(*) n FROM ${source} c LEFT JOIN public.poslovne_godine y ON y.id=c.poslovna_godina_id
          WHERE c.poslovna_godina_id IS NOT NULL AND y.firma_id IS DISTINCT FROM c.firma_id`);
      }
      for (const relation of model.fields.filter(f => f.relationFromFields?.length === 1 && f.relationToFields[0] === "id")) {
        const parent = models.find(m => m.name === relation.type);
        if (!parent || !has(parent, "firma_id") || relation.relationFromFields[0] === "poslovna_godina_id") continue;
        // Only compare explicit company references. Shared catalog entries may have no company.
        await count(model.name + "." + relation.name, Prisma.sql`
          SELECT count(*) n FROM ${source} c JOIN ${table(parent)} p ON p.id=c.${column(relation.relationFromFields[0])}
          WHERE c.firma_id <> p.firma_id`);
      }
    }
    // Rows such as journal lines have no company column. Compare their linked parents.
    for (const model of models.filter(m => !has(m, "firma_id"))) {
      const links = model.fields.filter(f => f.relationFromFields?.length === 1 && f.relationToFields[0] === "id")
        .map(f => ({ field: f, parent: models.find(p => p.name === f.type) }))
        .filter(link => link.parent && has(link.parent, "firma_id"));
      for (const [index, a] of links.entries()) {
        for (const b of links.slice(index + 1)) {
          await count([model.name, a.field.name, b.field.name].join("."), Prisma.sql`
            SELECT count(*) n FROM ${table(model)} c
            JOIN ${table(a.parent)} x ON x.id=c.${column(a.field.relationFromFields[0])}
            JOIN ${table(b.parent)} y ON y.id=c.${column(b.field.relationFromFields[0])}
            WHERE x.firma_id <> y.firma_id`);
        }
      }
    }
    await count("KorisnikFirma.korisnik", Prisma.sql`
      SELECT count(*) n FROM ${table(models.find(m => m.name === "KorisnikFirma"))} k
      JOIN public.firme f ON f.id=k.firma_id JOIN public.korisnici u ON u.id=k.korisnik_id
      WHERE NOT k.is_deleted AND u.agencija_id IS DISTINCT FROM f.agencija_id`);
    await count("KorisnikPravo.korisnik", Prisma.sql`
      SELECT count(*) n FROM public.korisnik_prava p JOIN public.korisnici u ON u.id=p.korisnik_id
      WHERE p.agencija_id IS DISTINCT FROM u.agencija_id`);
    await count("VrstaNaloga.vlasnik", Prisma.sql`
      SELECT count(*) n FROM public.vrste_naloga
      WHERE num_nonnulls(agencija_id,firma_id) <> CASE WHEN sistemska THEN 0 ELSE 1 END`);
    await count("Komitent.vlasnik", Prisma.sql`
      SELECT count(*) n FROM public.komitenti WHERE
        (scope='COMPANY') IS DISTINCT FROM (firma_id IS NOT NULL) OR
        (scope='GLOBAL') IS DISTINCT FROM (agencija_id IS NULL)`);
    await count("KorisnikFirma.agencija_pristupa", Prisma.sql`
      SELECT count(*) n FROM public.korisnik_firma k JOIN public.firme f ON f.id=k.firma_id
      WHERE k.agencija_pristupa_id IS DISTINCT FROM CASE WHEN NOT k.is_deleted THEN f.agencija_id END`);
    await count("BankStatementLineAllocation.stavka", Prisma.sql`
      SELECT count(*) n FROM public.bank_statement_line_allocations a
        JOIN public.bank_statement_lines l ON l.id=a.bank_statement_line_id
        JOIN public.bank_statements s ON s.id=l.bank_statement_id WHERE a.firma_id<>s.firma_id`);
    await count("ZatvaranjeStavki.stavke", Prisma.sql`
      SELECT count(*) n FROM public.zatvaranja_stavki z
        JOIN public.stavke_naloga s ON s.id IN (z.duguje_stavka_id,z.potrazuje_stavka_id)
        JOIN public.nalozi n ON n.id=s.nalog_id WHERE z.firma_id<>n.firma_id`);
    await count("PrenosOtvorenihStavki.izvor", Prisma.sql`
      SELECT count(*) n FROM public.prenosi_otvorenih_stavki p
        JOIN public.stavke_naloga s ON s.id=p.izvorna_stavka_id
        JOIN public.nalozi n ON n.id=s.nalog_id WHERE p.firma_id<>n.firma_id`);
  }, { isolationLevel: "RepeatableRead", timeout: 60000 });
  console.log({ tables: models.filter(m => has(m, "firma_id")).length, checks, failures });
  if (failures.length) process.exitCode = 1;
} finally {
  await db.$disconnect();
}
