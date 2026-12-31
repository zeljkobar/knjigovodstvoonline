/* eslint-disable @typescript-eslint/no-require-imports -- PostgreSQL regression, synthetic fixtures only. */
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { PrismaClient } = require("@prisma/client");
const { NextRequest } = require("next/server");
const { sourceLoader, transactionProxy } = require("../tests/helpers/source-loader.cjs");
const url = new URL(process.env.DATABASE_URL);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && /_test(?:_|$)/.test(url.pathname));
const db = new PrismaClient();
const rollback = new Error("ROLLBACK");
process.env.SESSION_SECRET = randomUUID();

async function verify(tx) {
  const jar = new Map();
  const local = transactionProxy(tx);
  const load = sourceLoader({
    ...(process.env.TEST_SCOPE_PDF === "true" ? {} : {
      "@/lib/fiscal-pdf": { htmlPdf: async html => Buffer.from(html) }
    }),
    "next/cache": { revalidatePath() {} },
    "@/lib/prisma": { prisma: local, rawPrisma: local },
    "next/headers": { headers: async () => new Headers(), cookies: async () => ({
      get: key => jar.get(key), set: (key, value) => jar.set(key, { value })
    }) },
    "next/navigation": {
      unstable_rethrow: error => { if (["REDIRECT", "NOT_FOUND"].includes(error.message)) throw error; },
      redirect: () => { throw Error("REDIRECT"); },
      notFound: () => { throw Error("NOT_FOUND"); }
    }
  });
  const { createSession } = load("src/lib/session.ts");
  const { getCurrentUser } = load("src/lib/auth.ts");
  const { readWorkContext, ACTIVE_YEAR_COOKIE, ACTIVE_COMPANY_COOKIE } = load("src/lib/work-context.ts");
  const { hasPermission } = load("src/lib/permissions.ts");
  const { financialReportExportContext } = load("src/lib/financial-report-export-context.ts");
  const { getAgencyFiscalReportContext } = load("src/lib/agency-fiscal-report.ts");
  const { getSepCompany } = load("src/lib/sep-context.ts");
  const { getIrmsCompany } = load("src/lib/irms-context.ts");
  const { requireImapCompany } = load("src/app/agencija/izvodi/imap/access.ts");
  const { getClientContext } = load("src/lib/client-portal.ts");
  const { getPdvContextForApi } = load("src/lib/pdv-service.ts");
  const get = (path, query = "") => load("src/app/" + path + "/route.ts").GET(new NextRequest("http://localhost/" + path + query));
  const login = async user => (await createSession({ korisnikId: user.id, rola: user.rola }, tx))();
  const agency = naziv => tx.agencija.create({ data: { naziv } });
  const a = await agency("A"), b = await agency("B");
  const make = async (tenant, naziv, pib) => {
    const firm = await tx.firma.create({ data: { agencija_id: tenant.id, naziv, pib } });
    const year = await tx.poslovnaGodina.create({ data: {
      firma_id: firm.id, godina: 2026, datum_od: new Date("2026-01-01"), datum_do: new Date("2026-12-31")
    } });
    return { agencija_id: tenant.id, firma_id: firm.id, poslovna_godina_id: year.id };
  };
  const own = await make(a, "Firma A1", "91000001");
  const sibling = await make(a, "Firma A2", "91000002");
  const foreign = await make(b, "Firma B1", "91000003");
  const user = (tenant, rola) => tx.korisnik.create({ data: {
    agencija_id: tenant.id, rola, korisnicko_ime: randomUUID(), lozinka_hash: "disabled"
  } });
  const manager = await user(a, "admin_agencije"), other = await user(b, "admin_agencije");
  const worker = await user(a, "korisnik_agencije"), client = await user(a, "klijent");
  const select = (company, year = company) => {
    jar.set(ACTIVE_COMPANY_COOKIE, { value: company.firma_id });
    jar.set(ACTIVE_YEAR_COOKIE, { value: year.poslovna_godina_id });
  };
  const empty = { firmaId: null, poslovnaGodinaId: null };
  const allowed = (person, firm, modul = "nalozi", akcija = "view") =>
    hasPermission(person, { firmaId: firm.firma_id, modul, akcija });
  const grant = (person, firm, modul, akcija) => ({
    agencija_id: a.id, firma_id: firm.firma_id, korisnik_id: person.id, modul, akcija
  });
  const assignment = await tx.korisnikFirma.create({ data: { korisnik_id: worker.id, firma_id: own.firma_id } });
  await tx.korisnikFirma.create({ data: { korisnik_id: client.id, firma_id: own.firma_id } });
  // A stale grant without a current assignment must be insufficient.
  await tx.korisnikPravo.createMany({ data: [
    grant(worker, own, "nalozi", "view"), grant(worker, sibling, "nalozi", "view"),
    grant(worker, own, "dokumentacija", "view"), grant(client, own, "dokumentacija", "view")
  ] });
  const makeDoc = (scope, poslao_id) => tx.primljeniDokument.create({ data: {
    ...scope, poslao_id, drive_id: randomUUID(), naziv: "test.pdf", kategorija: "ULAZNI",
    izvor: "PORTAL", status: "PRIMLJENO", qr_link: "https://example.test/document"
  } });
  const ownDoc = await makeDoc(own, client.id), colleague = await makeDoc(own, worker.id);
  const otherDoc = await makeDoc(sibling, manager.id), outside = await makeDoc(foreign, other.id);
  const docStatus = async doc => (await get("api/dokumentacija/original", "?id=" + doc.id)).status;
  // Digits also search PIB substrings and could match unrelated global fixtures.
  const marker = "TenantSearch" + randomUUID().replace(/[^a-f]/g, "");
  for (const [name, scope] of [["Mine", own], ["Sibling", sibling], ["Outside", foreign]]) {
    await tx.komitent.create({ data: {
      naziv: marker + name, scope: "COMPANY", firma_id: scope.firma_id, agencija_id: scope.agencija_id
    } });
  }
  const partners = async () => (await (await get("api/partners/search", "?q=" + marker)).json()).results.map(p => p.naziv);
  select(own);
  assert.deepEqual(await readWorkContext(), empty);
  await login(manager);
  assert.equal((await getCurrentUser()).id, manager.id);
  assert.equal(await allowed(manager, sibling), true);
  assert.equal(await allowed(manager, foreign), false);
  assert.deepEqual(await partners(), [marker + "Mine"]);
  assert.equal((await financialReportExportContext()).firma.id, own.firma_id);
  assert.equal((await getAgencyFiscalReportContext("export")).firma.id, own.firma_id);
  assert.equal((await getPdvContextForApi("export")).firma.id, own.firma_id);
  for (const access of [getSepCompany, getIrmsCompany, requireImapCompany]) {
    await access(own.firma_id);
    await assert.rejects(access(sibling.firma_id), /CONTEXT_CHANGED|NOT_FOUND/);
    await assert.rejects(access(foreign.firma_id), /CONTEXT_CHANGED|NOT_FOUND/);
  }
  for (const book of ["kif", "kuf"]) {
    const response = await get("api/racuni/export/" + book);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("Cache-Control"), /no-store/);
    assert.ok((await response.arrayBuffer()).byteLength > 100);
  }
  assert.equal(await docStatus(outside), 404);
  select(own, sibling);
  assert.deepEqual(await readWorkContext(), empty);
  select(foreign);
  assert.deepEqual(await readWorkContext(), empty);
  await login(other);
  assert.equal((await readWorkContext()).firmaId, foreign.firma_id);
  assert.deepEqual(await partners(), [marker + "Outside"]);
  assert.equal(await docStatus(ownDoc), 404);
  console.log("PASS agency boundaries, company years, partners, financial/fiscal reports, VAT, KIF/KUF, SEP, IRMS and mail context");

  await require("../tests/helpers/company-modules.cjs")({
    tx, load, login, select, own, sibling, foreign, worker, manager, other, client, grant, allowed, get, assignment, otherDoc, outside
  });

  await login(worker);
  for (const company of [sibling, foreign]) {
    select(company);
    assert.equal(await allowed(worker, company), false);
    assert.deepEqual(await readWorkContext(), empty);
    assert.deepEqual(await partners(), []);
    assert.equal(await financialReportExportContext(), null);
    assert.equal(await getAgencyFiscalReportContext("export"), null);
    assert.equal((await get("api/pdv/xml", "?mjesec=1")).status, 403);
    assert.equal((await get("api/plate/ioppd/xml", "?mjesec=1&godina=2026")).status, 400);
    for (const book of ["kif", "kuf"]) assert.equal((await get("api/racuni/export/" + book)).status, 400);
  }
  select(own);
  assert.deepEqual(await partners(), [marker + "Mine"]);
  assert.equal((await get("api/racuni/export/kif")).status, 403);
  assert.equal(await docStatus(ownDoc), 303);
  assert.equal(await docStatus(otherDoc), 404);
  assert.equal(await docStatus(outside), 404);
  for (const data of [{ valid_to: new Date("2000-01-01") }, { valid_to: null, valid_from: new Date("2099-01-01") },
    { valid_from: null, is_deleted: true }]) {
    await tx.korisnikFirma.update({ where: { id: assignment.id }, data });
    assert.deepEqual(await readWorkContext(), empty);
    assert.equal(await allowed(worker, own), false);
    assert.equal(await docStatus(ownDoc), 404);
  }
  await login(client);
  select(foreign);
  assert.equal((await getClientContext()).firma.id, own.firma_id);
  assert.equal((await getClientContext()).year.id, own.poslovna_godina_id);
  assert.equal(await docStatus(ownDoc), 303);
  assert.equal(await docStatus(colleague), 404);
  assert.equal(await docStatus(otherDoc), 404);
  assert.equal(await docStatus(outside), 404);
  await tx.firma.update({ where: { id: own.firma_id }, data: { aktivan: false } });
  select(own);
  assert.equal(await docStatus(ownDoc), 404);
  assert.equal((await getClientContext()).firma, null);
  await login(manager);
  assert.deepEqual(await readWorkContext(), empty);
  assert.equal(await allowed(manager, own), false);
  console.log("PASS worker and client isolation, original documents, export denial, expired/future/revoked assignments and inactive companies");
  throw rollback;
}
assert.rejects(db.$transaction(verify, { timeout: 120000 }), err => err === rollback)
  .catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.$disconnect());
