/* eslint-disable @typescript-eslint/no-require-imports -- Database integrity tests without the service layer. */
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { PrismaClient } = require("@prisma/client");
const { seed } = require("../tests/helpers/company-modules.cjs");
const { sourceLoader } = require("../tests/helpers/source-loader.cjs");
const url = new URL(process.env.DATABASE_URL);
assert.ok(["127.0.0.1","localhost"].includes(url.hostname) && /_test(?:_|$)/.test(url.pathname));
const db = new PrismaClient();
const rollback = Error("rollback");
const load = sourceLoader();
const { journalTypeScope } = load("src/lib/journal-type-scope.ts");
const { purgeCompanyData } = load("src/lib/company-purge.ts");

async function verify(tx) {
  let checks = 0;
  async function reject(operation, state = "23503") {
    await tx.$executeRawUnsafe("SAVEPOINT constraint_case");
    try {
      await assert.rejects(async () => {
        const count = await operation();
        assert.equal(count, 1, "test statement must affect one record");
        await tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
      }, error => error.code === "P2010" && error.meta?.code === state);
      checks++;
    } finally {
      await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT constraint_case");
      await tx.$executeRawUnsafe("RELEASE SAVEPOINT constraint_case");
    }
  }
  const a = await tx.agencija.create({ data: { naziv: "A" } });
  const b = await tx.agencija.create({ data: { naziv: "B" } });
  const user = await tx.korisnik.create({ data: {
    agencija_id: a.id, rola: "korisnik_agencije", korisnicko_ime: randomUUID(), lozinka_hash: "disabled"
  } });
  async function make(agencija_id, i) {
    const firm = await tx.firma.create({ data: { agencija_id, naziv: "Test" + i, pib: "9100000" + i } });
    const firma_id = firm.id;
    const year = await tx.poslovnaGodina.create({ data: {
      firma_id, godina: 2026, datum_od: new Date("2026-01-01"), datum_do: new Date("2026-12-31")
    } });
    const fixture = await seed(tx, { agencija_id, firma_id, poslovna_godina_id: year.id }, "Company" + i, i);
    const partner = await tx.komitent.findFirstOrThrow({ where: { firma_id } });
    const account = await tx.firmaKonto.create({ data: { firma_id, sifra: "2000", naziv: "Test", tip_konta: "analiticko" } });
    const line = await tx.stavkaNaloga.create({ data: {
      nalog_id: fixture.journal.id, konto_id: account.id, komitent_id: partner.id, redni_broj: 1
    } });
    const invoice = await tx.kifEntry.findFirstOrThrow({ where: { firma_id } });
    const bankLine = await tx.bankStatementLine.create({ data: {
      bank_statement_id: fixture.statement.id, line_number: 1, posting_date: fixture.statement.statement_date,
      description: "Test", direction: "INFLOW"
    } });
    return { ...fixture, firm, year, partner, account, line, invoice, bankLine };
  }
  const first = await make(a.id, 1), second = await make(a.id, 2), third = await make(b.id, 3);
  const localType = await tx.vrstaNaloga.create({ data: { sifra: randomUUID(), naziv: "Agency", agencija_id: a.id } });
  const remoteType = await tx.vrstaNaloga.create({ data: { sifra: randomUUID(), naziv: "Other", agencija_id: b.id } });
  const types = await tx.vrstaNaloga.findMany({ where: journalTypeScope(a.id, first.firm.id) });
  assert.ok(types.some(t => t.sistemska) && types.some(t => t.id === localType.id));
  assert.deepEqual(types.filter(t => t.firma_id).map(t => t.id), [first.journal.vrsta_naloga_id]);
  assert.ok(!types.some(t => t.id === remoteType.id));
  await reject(() => tx.$executeRaw`UPDATE komitenti SET agencija_id=NULL WHERE id=${first.partner.id}::uuid`, "23514");
  await reject(() => tx.$executeRaw`INSERT INTO bank_posting_rules(agencija_id,account_id,direction,updated_at)
    VALUES (${a.id}::uuid,${third.account.id}::uuid,'INFLOW',now())`);
  await reject(() => tx.$executeRaw`INSERT INTO vrste_naloga(agencija_id,firma_id,sifra,naziv,updated_at)
    VALUES (${a.id}::uuid,${first.firm.id}::uuid,${randomUUID()},'Invalid',now())`, "23514");
  await reject(() => tx.$executeRaw`UPDATE vrste_naloga SET firma_id=${second.firm.id}::uuid
    WHERE id=${first.journal.vrsta_naloga_id}::uuid`, "23514");
  await reject(() => tx.$executeRaw`UPDATE nalozi SET vrsta_naloga_id=${remoteType.id}::uuid WHERE id=${first.journal.id}::uuid`);
  await reject(() => tx.$executeRaw`UPDATE virmani SET agencija_id=${b.id}::uuid WHERE id=${first.order.id}::uuid`);
  const grant = await tx.korisnikFirma.create({ data: { firma_id: first.firm.id, korisnik_id: user.id } });
  await reject(() => tx.$executeRaw`UPDATE korisnik_firma SET firma_id=${third.firm.id}::uuid WHERE id=${grant.id}::uuid`);
  await reject(() => tx.$executeRaw`UPDATE korisnici SET agencija_id=${b.id}::uuid WHERE id=${user.id}::uuid`);
  await reject(() => tx.$executeRaw`INSERT INTO korisnik_prava(agencija_id,korisnik_id,firma_id,modul,akcija,updated_at)
    VALUES (${b.id}::uuid,${user.id}::uuid,${third.firm.id}::uuid,'nalozi','view',now())`);
  const credit = await tx.stavkaNaloga.create({ data: {
    nalog_id: first.journal.id, konto_id: first.account.id, komitent_id: first.partner.id, redni_broj: 2
  } });
  const settlement = await tx.zatvaranjeStavki.create({ data: {
    potrazuje_stavka_id: credit.id,
    ...first.scope, duguje_stavka_id: first.line.id, datum: first.journal.datum, iznos: 1, nacin: "TEST", created_by: user.id
  } });
  const allocation = await tx.bankStatementLineAllocation.create({ data: {
    ...first.scope, bank_statement_line_id: first.bankLine.id, document_type: "KIF", kif_entry_id: first.invoice.id, amount: 1
  } });
  await tx.nalog.update({ where: { id: first.journal.id }, data: { vrsta_naloga_id: localType.id } });
  await tx.$executeRawUnsafe("SET CONSTRAINTS firma_agencija_fk, korisnik_agencija_fk DEFERRED");
  await reject(() => tx.$executeRaw`UPDATE firme SET agencija_id=${b.id}::uuid WHERE id=${first.firm.id}::uuid`);
  await tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
  await tx.nalog.update({ where: { id: first.journal.id }, data: { vrsta_naloga_id: first.journal.vrsta_naloga_id } });
  for (const other of [second, third]) {
    await reject(() => tx.$executeRaw`UPDATE zatvaranja_stavki SET duguje_stavka_id=${other.line.id}::uuid WHERE id=${settlement.id}::uuid`);
    await reject(() => tx.$executeRaw`UPDATE zatvaranja_stavki SET potrazuje_stavka_id=${other.line.id}::uuid WHERE id=${settlement.id}::uuid`);
    await reject(() => tx.$executeRaw`INSERT INTO prenosi_otvorenih_stavki(agencija_id,firma_id,poslovna_godina_id,nalog_id,izvorna_stavka_id)
      VALUES (${a.id}::uuid,${first.firm.id}::uuid,${first.year.id}::uuid,${first.journal.id}::uuid,${other.line.id}::uuid)`);
    await reject(() => tx.$executeRaw`UPDATE bank_statement_line_allocations SET bank_statement_line_id=${other.bankLine.id}::uuid WHERE id=${allocation.id}::uuid`);
    await reject(() => tx.$executeRaw`UPDATE virmani SET poslovna_godina_id=${other.year.id}::uuid WHERE id=${first.order.id}::uuid`);
    await reject(() => tx.$executeRaw`UPDATE nalozi SET vrsta_naloga_id=${other.journal.vrsta_naloga_id}::uuid WHERE id=${first.journal.id}::uuid`);
    await reject(() => tx.$executeRaw`UPDATE stavke_naloga SET konto_id=${other.account.id}::uuid WHERE id=${first.line.id}::uuid`);
    await reject(() => tx.$executeRaw`UPDATE stavke_naloga SET komitent_id=${other.partner.id}::uuid WHERE id=${first.line.id}::uuid`);
    await reject(() => tx.$executeRaw`UPDATE bank_statements SET company_bank_account_id=${other.statement.company_bank_account_id}::uuid WHERE id=${first.statement.id}::uuid`);
    await reject(() => tx.$executeRaw`UPDATE kif_entries SET kif_book_id=${other.invoice.kif_book_id}::uuid WHERE id=${first.invoice.id}::uuid`);
    await reject(() => tx.$executeRaw`UPDATE kif_entries SET journal_id=${other.journal.id}::uuid WHERE id=${first.invoice.id}::uuid`);
    await reject(() => tx.$executeRaw`UPDATE kif_entries SET kupac_id=${other.partner.id}::uuid WHERE id=${first.invoice.id}::uuid`);
  }
  await tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
  assert.equal((await tx.korisnikFirma.findUniqueOrThrow({ where: { id: grant.id } })).firma_id, first.firm.id);
  await purgeCompanyData(tx, {
    agencijaId: a.id, firmaId: first.firm.id, potvrdaNaziva: first.firm.naziv, korisnikId: user.id
  });
  assert.equal(await tx.vrstaNaloga.count({ where: { id: first.journal.vrsta_naloga_id } }), 0);
  assert.equal(await tx.vrstaNaloga.count({ where: { id: { in: [localType.id, second.journal.vrsta_naloga_id] } } }), 2);
  console.log("PASS company constraints, rejected invalid writes:", checks);
  throw rollback;
}
db.$transaction(verify, { timeout: 60000 }).then(() => { throw Error("Expected rollback"); })
  .catch(error => { if (error !== rollback) { console.error(error); process.exitCode = 1; } })
  .finally(() => db.$disconnect());
