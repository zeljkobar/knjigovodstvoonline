/* eslint-disable @typescript-eslint/no-require-imports -- Isolated PostgreSQL fixture, rolled back on completion. */
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { PrismaClient } = require("@prisma/client");
const { renderToStaticMarkup } = require("react-dom/server");
const { sourceLoader, transactionProxy } = require("../tests/helpers/source-loader.cjs");

const url = new URL(process.env.TEST_DATABASE_URL);
if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || !/_test(?:_|$)/i.test(url.pathname)) {
  throw Error("Expected a dedicated local test database");
}
const db = new PrismaClient({ datasourceUrl: url.href });
const rollback = Error("ROLLBACK_PORTAL_DRAFT");

async function check(tx) {
  const agency = await tx.agencija.create({ data: { naziv: "Portal fixture" } });
  const firm = await tx.firma.create({ data: { agencija_id: agency.id, naziv: "Portal fixture" } });
  const user = await tx.korisnik.create({ data: {
    agencija_id: agency.id, rola: "klijent", korisnicko_ime: randomUUID(), lozinka_hash: "disabled"
  } });
  const { podgoricaBusinessDate } = sourceLoader()("src/lib/direct-portal-policy.ts");
  const yearNumber = podgoricaBusinessDate().getUTCFullYear();
  const date = (month, day = 1) => new Date(Date.UTC(yearNumber, month - 1, day));
  const year = await tx.poslovnaGodina.create({ data: {
    firma_id: firm.id, godina: yearNumber, datum_od: date(1), datum_do: date(12, 31)
  } });
  const scope = { agencija_id: agency.id, firma_id: firm.id, poslovna_godina_id: year.id };
  const buyer = await tx.komitent.create({ data: {
    scope: "COMPANY", firma_id: firm.id, agencija_id: agency.id, naziv: "Test kupac"
  } });
  const link = await tx.fiscalCompanyLink.create({ data: {
    firma_id: firm.id, agencija_id: agency.id, fiscal_api_company_id: randomUUID(),
    fiscal_environment: "Test", onboarding_status: "TEST_ACTIVE"
  } });
  const prisma = transactionProxy(tx);
  const paths = [];
  const mocks = {
    "@/lib/prisma": { prisma },
    "@/lib/auth": { getCurrentUser: async () => user, isFiscalPortalUser: () => true },
    "@/lib/work-context": { readWorkContext: async () => ({ firmaId: firm.id, poslovnaGodinaId: year.id }) },
    "@/lib/fiscal-admin-api": {},
    "@/components/InvoiceAdvancePanel": { InvoiceAdvancePanel: () => null },
    "@/components/OutgoingInvoiceLinesEditor": { OutgoingInvoiceLinesEditor: () => null },
    "@/components/PartnerSearchInput": { PartnerSearchInput: () => null },
    "next/cache": { revalidatePath: path => paths.push(path) },
    "next/navigation": { redirect: path => { throw Error("Redirect " + path); } }
  };
  const load = sourceLoader(mocks);
  const permissions = load("src/lib/platform-fiscal-access-policy.ts").platformFiscalPermissions(["fakture"]);
  const grant = await tx.korisnikFirma.create({ data: {
    korisnik_id: user.id, firma_id: firm.id, access_type: "FISCAL_CLIENT",
    fiscal_portal_enabled: true, fiscal_portal_permissions: permissions
  } });
  const actionFile = "src/app/portal/fakture/actions.ts";
  const remove = load(actionFile).deletePortalOutgoingInvoiceDraft;
  const editor = load("src/app/portal/fakture/[id]/page.tsx").default;
  const render = async id => renderToStaticMarkup(await editor({ params: { id }, searchParams: {} }));
  let number = 0;
  const draft = (data = {}) => tx.fiskalniIzlazniRacun.create({ data: {
    ...scope, kupac_id: buyer.id, broj: ++number, interni_broj: "IF-" + number, broj_racuna: "IF-" + number,
    datum_racuna: date(2), datum_prometa: date(1), created_by: user.id,
    fiskalizacija_rezim: "SUMMA", fiscal_status: "DRAFT", kif_status: "DRAFT", ...data
  } });
  const submit = (row, overrides = {}, action = remove) => {
    const form = new FormData();
    const values = { faktura_id: row.id, potvrda_brisanja: row.id, expected_updated_at: row.updated_at.toISOString(), ...overrides };
    for (const [key, value] of Object.entries(values)) form.set(key, value);
    return action(form);
  };
  const original = await draft();
  const where = { id: original.id };
  const current = () => tx.fiskalniIzlazniRacun.findUniqueOrThrow({ where });
  const auditWhere = { entitet_id: original.id, akcija: "delete" };
  assert.match(await render(original.id), /Obriši nacrt/);
  await assert.rejects(submit(original, { potvrda_brisanja: "" }), /poruka=potvrda_brisanja/);
  await assert.rejects(submit(original, { potvrda_brisanja: randomUUID() }), /poruka=potvrda_brisanja/);
  await assert.rejects(submit(original, { faktura_id: "../" }), /poruka=nije_nacrt/);
  await assert.rejects(submit(original, { expected_updated_at: "" }), /poruka=izmijenjena/);
  await assert.rejects(submit({ ...original, id: randomUUID() }), /poruka=nije_nacrt/);
  const setPermissions = keys => tx.korisnikFirma.update({ where: { id: grant.id }, data: { fiscal_portal_permissions: keys } });
  await setPermissions(["robno:view", "fiskalizacija:view"]);
  assert.doesNotMatch(await render(original.id), /Obriši nacrt/);
  await assert.rejects(submit(original), /permission_denied/);
  await setPermissions(permissions.filter(key => key !== "robno:manage"));
  await assert.rejects(submit(original), /permission_denied/);
  await setPermissions(permissions);
  await tx.fiscalCompanyLink.update({ where: { id: link.id }, data: { is_suspended: true } });
  await assert.rejects(submit(original), /poruka=podesavanje/);
  await tx.fiscalCompanyLink.update({ where: { id: link.id }, data: { is_suspended: false } });
  await tx.poslovnaGodina.update({ where: { id: year.id }, data: { zakljucena: true } });
  await assert.rejects(submit(original), /poruka=zakljucana/);
  await tx.poslovnaGodina.update({ where: { id: year.id }, data: { zakljucena: false } });
  for (const month of [1, 2]) {
    const period = await tx.pdvPeriod.create({ data: {
      ...scope, mjesec: month, status: "LOCKED", datum_od: date(month), datum_do: date(month + 1, 0)
    } });
    await assert.rejects(submit(original), /poruka=pdv_period/);
    await tx.pdvPeriod.update({ where: { id: period.id }, data: { status: "OPEN" } });
  }
  for (const data of [
    { created_by: randomUUID() }, { fiscal_status: "Fiscalized", jikr: randomUUID() },
    { fiscal_status: "FiscalizationPending" }, { fiscal_status: "FiscalizationFailed", fiscal_api_invoice_id: randomUUID() },
    { status: "POSTED" }, { posted_at: new Date() }, { kif_status: "IMPORTED" },
    { iic: "IKOF" }, { official_invoice_number: "123" }, { avansni_racun_id: original.id, iznos_avansa: "1" }
  ]) {
    const row = await draft(data);
    await assert.rejects(submit(row), /poruka=brisanje_nedozvoljeno/);
    assert.doesNotMatch(await render(row.id), /Obriši nacrt/);
  }
  await assert.rejects(submit(original), /poruka=brisanje_nedozvoljeno/);
  assert.doesNotMatch(await render(original.id), /Obriši nacrt/);
  const otherFirm = await tx.firma.create({ data: { agencija_id: agency.id, naziv: "Other fixture" } });
  const otherYear = await tx.poslovnaGodina.create({ data: {
    firma_id: otherFirm.id, godina: yearNumber, datum_od: date(1), datum_do: date(12, 31)
  } });
  const otherBuyer = await tx.komitent.create({ data: {
    scope: "COMPANY", firma_id: otherFirm.id, agencija_id: agency.id, naziv: "Other buyer"
  } });
  const foreign = await draft({ firma_id: otherFirm.id, poslovna_godina_id: otherYear.id, kupac_id: otherBuyer.id });
  await assert.rejects(submit(foreign, { firma_id: otherFirm.id, poslovna_godina_id: otherYear.id }), /poruka=nije_nacrt/);
  const pos = await draft({ sales_channel: "POS", document_type: "POS_RECEIPT" });
  await assert.rejects(submit(pos), /poruka=nije_nacrt/);
  const attempted = await draft();
  await tx.fiscalizationAttempt.create({ data: {
    fiskalni_izlazni_racun_id: attempted.id, attempt_number: 1, status: "FAILED", idempotency_key: randomUUID()
  } });
  await assert.rejects(submit(attempted), /poruka=brisanje_nedozvoljeno/);
  assert.equal(paths.length, 0);
  assert.equal((await current()).is_deleted, false);
  assert.equal(await tx.auditLog.count({ where: auditWhere }), 0);

  const unit = await tx.jedinicaMjere.create({ data: { sifra: randomUUID(), naziv: "Komad", oznaka: "kom" } });
  const item = await tx.artikal.create({ data: {
    agencija_id: agency.id, firma_id: firm.id, sifra: "1", naziv: "Usluga", jedinica_mjere_id: unit.id, usluga: true, prati_zalihe: false
  } });
  const fresh = await draft({ ukupno_osnovica: "100", ukupno_izlazni_pdv: "21", ukupno_sa_pdv: "121" });
  const line = await tx.stavkaIzlazneFakture.create({ data: {
    izlazna_faktura_id: fresh.id, redni_broj: 1, artikal_id: item.id, sifra_artikla: "1", naziv_artikla: item.naziv,
    jedinica_mjere: "kom", usluga: true, kolicina: "1", jedinicna_cijena_bez_pdv: "100", osnovica: "100",
    pdv_stopa_sifra: "21", pdv_stopa_naziv: "Opšta", pdv_stopa_procenat: "21", pdv_iznos: "21",
    jedinicna_cijena_sa_pdv: "121", ukupno_sa_pdv: "121"
  } });
  assert.match(await render(fresh.id), /Obriši nacrt/);
  const modified = await tx.fiskalniIzlazniRacun.update({ where: { id: fresh.id }, data: {
    napomena: "Updated", updated_at: new Date(fresh.updated_at.getTime() + 1000)
  } });
  await assert.rejects(submit(fresh), /poruka=izmijenjena/);
  const failAudit = sourceLoader({ ...mocks, "@/lib/audit": {
    auditLogInTransaction: async () => { throw Error("AUDIT_FAILED"); }
  } })(actionFile).deletePortalOutgoingInvoiceDraft;
  await assert.rejects(submit(modified, {}, failAudit), /AUDIT_FAILED/);
  const lookup = { where: { id: modified.id } };
  assert.equal((await tx.fiskalniIzlazniRacun.findUniqueOrThrow(lookup)).is_deleted, false);
  await assert.rejects(submit(modified), /Redirect \/portal\/fakture\?poruka=obrisana$/);
  await assert.rejects(submit(modified), /poruka=nije_nacrt/);
  const deleted = await tx.fiskalniIzlazniRacun.findUniqueOrThrow(lookup);
  assert.equal(deleted.is_deleted, true);
  assert.equal(deleted.deleted_by, user.id);
  assert.ok(deleted.deleted_at);
  assert.equal(await tx.stavkaIzlazneFakture.count({ where: { id: line.id } }), 1);
  const audit = await tx.auditLog.findMany({ where: { ...auditWhere, entitet_id: modified.id } });
  assert.equal(audit.length, 1);
  assert.equal(audit[0].korisnik_id, user.id);
  assert.equal(audit[0].firma_id, firm.id);
  assert.equal(audit[0].agencija_id, agency.id);
  assert.equal(audit[0].stara_vrijednost.is_deleted, false);
  assert.equal(audit[0].nova_vrijednost.is_deleted, true);
  assert.ok(paths.includes("/portal/fakture") && paths.includes("/portal/racuni"));
  const ctx = await load("src/lib/direct-portal.ts").getDirectPortalContext();
  const invoices = load("src/lib/direct-portal-invoices.ts");
  assert.equal(await invoices.findDirectPortalInvoice(ctx, modified.id), null);
  const list = load("src/app/portal/fakture/page.tsx").default;
  const html = renderToStaticMarkup(await list({ searchParams: { poruka: "obrisana" } }));
  assert.match(html, /Nacrt je obrisan/);
  assert.ok(html.includes(original.id) && !html.includes(modified.id) && !html.includes(foreign.id));
  const advance = await draft({ vrsta_racuna: "ADVANCE" });
  await assert.rejects(submit(advance, { avansi: "1" }), /avansi=1&poruka=obrisana/);
  throw rollback;
}

db.$transaction(check, { timeout: 60000 }).then(() => assert.fail("Rollback missing"), error => {
  if (error !== rollback) throw error;
  console.log("PASS: portal draft deletion, permissions, UI, locked periods, fiscal and accounting guards, stale edit, repeat, audit and rollback");
}).catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.$disconnect());
