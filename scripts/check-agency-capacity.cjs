/* eslint-disable @typescript-eslint/no-require-imports -- Node regression runner. */
// Uses independent, committed PostgreSQL transactions. Drop this disposable DB afterwards.
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { sourceLoader } = require("../tests/helpers/source-loader.cjs");
const url = new URL(process.env.DATABASE_URL);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && /^\/summa_step07_test_\d+$/.test(url.pathname));
process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT = "true";
let session;
const login = u => { session = { korisnikId: u.id, rola: u.rola }; };
const load = sourceLoader({
  // Only exercise capacity after the platform administrator has confirmed.
  "@/lib/admin-confirmation": { requireAdminCode: async () => {} },
  "@/lib/session": { readSession: async () => session },
  "@/lib/email": { sendInvitationEmail: async () => { throw Error("Unexpected invitation"); } },
  "@/lib/invitations": { createInvitationToken: () => ({ tokenHash: randomUUID(), token: "" }), createInvitationUrl: () => "" },
  "next/cache": { revalidatePath() {} },
  "next/navigation": { redirect: path => { throw Error(path); } },
  "next/headers": { headers: async () => new Map() }
});
const { rawPrisma: db } = load("src/lib/prisma.ts");
const { withCapacity, capacityUsage, CapacityError, agencyLimits } = load("src/lib/agency-capacity.ts");
const { withAgencyFiscalIdentity } = load("src/lib/platform-fiscal-access.ts");
const { approveCompanyAgencyTransfer } = load("src/lib/company-agency-transfer.ts");
const actions = load("src/app/agencija/actions.ts");
const platform = load("src/app/admin/actions.ts");
const { podgoricaBusinessDate } = load("src/lib/subscription-policy.ts");
const today = podgoricaBusinessDate();
const date = days => new Date(+today + days * 86400000);
function form(values) {
  const result = new FormData();
  for (const [key,value] of Object.entries(values)) result.set(key, String(value));
  return result;
}
async function test() {
  const { id: agencija_id } = await db.agencija.create({ data: { naziv: "Limit QA" } });
  const user = (rola, aktivan = true) => db.korisnik.create({ data: {
    agencija_id: rola === "admin" ? null : agencija_id, rola, aktivan,
    korisnicko_ime: randomUUID(), lozinka_hash: "disabled"
  } });
  const admin = await user("admin");
  const owner = await user("admin_agencije");
  login(owner);
  const created_by = admin.id;
  const pkg = await db.pretplataPaket.create({ data: {
    created_by, sifra: randomUUID(), naziv: "START", mjesecna_cijena: "29", godisnja_cijena: "290",
    max_firmi: 10, max_korisnika: 2
  } });
  const terms = { created_by, agencija_id, cijene_sa_pdv: false, pocinje_at: date(-10), istice_at: date(30),
    vrsta: "REDOVNA", period: "MJESECNI", redovna_cijena: "29", ugovorena_cijena: "29", status: "AKTIVNA" };
  const sub = await db.agencijaPretplata.create({ data: {
    ...terms, paket_id: pkg.id, paket: pkg.naziv, max_firmi: 10, max_korisnika: 2
  } });
  const limits = data => db.agencijaPretplata.update({ where: { id: sub.id }, data: { ...data, updated_by: created_by } });
  const usage = resource => capacityUsage(db, agencija_id, resource);
  const firm = (data = {}) => db.firma.create({ data: { agencija_id, naziv: randomUUID(), ...data } });
  const companies = [];
  for (let i = 0; i < 10; i++) companies.push(await firm());
  const firma_id = companies[0].id;
  await firm({ is_platform_demo: true });
  await firm({ is_deleted: true });
  await firm({ status_firme: "ARCHIVED" });
  const ended = await firm();
  await db.firmaUgovor.create({ data: { agencija_id, firma_id: ended.id, datum_prestanka: date(-1) } });
  await db.firmaUgovor.create({ data: { agencija_id, firma_id, datum_prestanka: today } });
  assert.deepEqual(await usage("firms"), { count: 10, limit: 10 });
  await assert.rejects(actions.createCompany(form({ naziv: "DEMO", is_platform_demo: true })), /limit_firmi/);
  await assert.rejects(actions.saveCompanyContract(form({ firma_id: ended.id })), /limit_firmi/);
  assert.equal((await db.firmaUgovor.findUnique({ where: { firma_id: ended.id } })).datum_prestanka.getTime(), +date(-1));
  const save = (f, status_firme) => actions.updateCompany(form({ firma_id: f.id, naziv: f.naziv, status_firme }));
  await assert.rejects(save(companies[1], "ARCHIVED"), /firma_sacuvana/);
  const archived = await firm({ status_firme: "ARCHIVED", aktivan: false });
  const results = await Promise.allSettled([save(companies[1], "ACTIVE"), save(archived, "ACTIVE")]);
  assert.equal(results.filter(r => /firma_sacuvana/.test(r.reason)).length, 1, JSON.stringify(results));
  assert.equal(results.filter(r => /limit_firmi/.test(r.reason)).length, 1);
  assert.deepEqual(await usage("firms"), { count: 10, limit: 10 });
  console.log("PASS START 10/10, demo, archive, contract end, concurrent reactivation");

  await db.plateRadnik.createMany({ data: Array.from({ length:150 }, (_,i) =>
    ({ agencija_id, firma_id, ime: "QA", prezime: String(i) })) });
  const client = await user("klijent");
  await user("klijent");
  const operator = await user("korisnik_agencije");
  await db.korisnikFirma.create({ data: { firma_id, korisnik_id: operator.id, access_type: "FISCAL_OPERATOR", fiscal_portal_enabled: true } });
  const workers = [await user("korisnik_agencije", false), await user("korisnik_agencije", false)];
  assert.deepEqual(await usage("users"), { count: 1, limit: 2 });
  const activate = u => actions.toggleAgencyUser(form({ id: u.id, aktivan: true }));
  const toggles = await Promise.allSettled(workers.map(activate));
  assert.equal(toggles.filter(r => r.status === "fulfilled").length, 1);
  assert.equal(toggles.filter(r => /limit_korisnika/.test(r.reason)).length, 1);
  const credentials = { agencija_id, korisnicko_ime: randomUUID(), email: randomUUID() + "@example.invalid" };
  await assert.rejects(actions.createAgencyUser(form({ ...credentials, rola: "korisnik_agencije" })), /limit_korisnika/);
  await assert.rejects(withAgencyFiscalIdentity(client.id, agencija_id, null, tx =>
    tx.korisnik.update({ where: { id: client.id }, data: { rola: "korisnik_agencije" } })), CapacityError);
  assert.equal((await db.korisnik.findUnique({ where: { id: client.id } })).rola, "klijent");
  login(admin);
  await assert.rejects(platform.createAgencijskiKorisnik(form(credentials)), /limit=users/);
  assert.equal(await db.korisnik.count({ where: { korisnicko_ime: credentials.korisnicko_ime } }), 0);
  const otherAdmin = await user("admin_agencije", false);
  await assert.rejects(platform.toggleKorisnik(form({ id: otherAdmin.id, aktivan: true })), /limit=users/);
  assert.deepEqual(await usage("users"), { count: 2, limit: 2 });
  console.log("PASS payroll x150, clients, operator, role change, staff race, admins and invitations");

  const source = await db.agencija.findFirst({ where: { is_fiscal_direct_container: true } }) ?? await db.agencija.create({ data: { naziv: "Direct QA", is_fiscal_direct_container: true } });
  const incoming = await db.$transaction(tx => withCapacity(tx, source.id, "firms", () =>
    tx.firma.create({ data: { agencija_id: source.id, naziv: "Direct QA" } })));
  await db.fiscalCompanyLink.create({ data: { firma_id: incoming.id, agencija_id: source.id, created_by } });
  const request = await db.firmaAgencyTransferRequest.create({ data: {
    firma_id: incoming.id, source_agencija_id: source.id, target_agencija_id: agencija_id,
    requested_by: created_by, accounting_start_date: today
  } });
  const transfer = () => db.$transaction(tx => approveCompanyAgencyTransfer(tx, request.id, created_by), { timeout: 30000 });
  await assert.rejects(transfer(), CapacityError);
  assert.equal((await db.firma.findUnique({ where: { id: incoming.id } })).agencija_id, source.id);
  assert.equal((await db.firmaAgencyTransferRequest.findUnique({ where: { id: request.id } })).status, "PENDING");
  const directUser = await db.korisnik.create({ data: {
    agencija_id: source.id, rola: "korisnik_agencije", korisnicko_ime: randomUUID(), lozinka_hash: "disabled"
  } });
  await db.korisnikFirma.create({ data: {
    korisnik_id: directUser.id, firma_id: incoming.id, access_type: "FISCAL_OPERATOR", fiscal_portal_enabled: true
  } });
  const privateType = await db.vrstaNaloga.create({ data: {
    firma_id: incoming.id, sifra: randomUUID(), naziv: "Transfer"
  } });
  const extra = await db.agencijaPretplataStavka.create({ data: {
    ...terms, pretplata_id: sub.id, usluga: "DODATNA_FIRMA", vrsta: "GRATIS_PRIVREMENO", kvota: 1, istice_at: today
  } });
  assert.deepEqual(await agencyLimits(db, agencija_id, date(1)), { firms: 10, users: 2 });
  assert.deepEqual(await usage("firms"), { count: 10, limit: 11 });
  await transfer();
  const moved = await db.korisnik.findUniqueOrThrow({ where: { id: directUser.id } });
  assert.equal(moved.agencija_id, agencija_id);
  assert.equal(moved.rola, "klijent");
  const movedGrant = await db.korisnikFirma.findFirstOrThrow({ where: { korisnik_id: moved.id, firma_id: incoming.id } });
  assert.equal(movedGrant.agencija_pristupa_id, agencija_id);
  const movedType = await db.vrstaNaloga.findUniqueOrThrow({ where: { id: privateType.id } });
  assert.equal(movedType.agencija_id, null);
  assert.equal(movedType.firma_id, incoming.id);
  assert.deepEqual(await usage("users"), { count: 2, limit: 2 });
  assert.deepEqual(await usage("firms"), { count: 11, limit: 11 });
  await db.agencijaPretplataStavka.update({ where: { id: extra.id }, data: { samo_pregled: true, updated_by: created_by } });
  await db.agencijaPretplataStavka.create({ data: {
    ...terms, pretplata_id: sub.id, usluga: "DODATNI_KORISNIK", firma_id: companies[2].id,
    kvota: 2, pocinje_at: today
  } });
  assert.deepEqual(await usage("users"), { count: 2, limit: 4 });
  assert.deepEqual(await agencyLimits(db, agencija_id, date(-1)), { firms: 10, users: 2 });
  login(owner);
  await assert.rejects(save(companies[2], "ARCHIVED"), /firma_sacuvana/);
  assert.deepEqual(await usage("users"), { count: 2, limit: 2 });
  await limits({ max_firmi: 11 });
  await assert.rejects(save(companies[2], "ACTIVE"), /firma_sacuvana/);
  assert.deepEqual(await usage("users"), { count: 2, limit: 4 });
  await limits({ max_firmi: 0, max_korisnika: null });
  login(owner);
  await assert.rejects(save(companies[2], "ACTIVE"), /firma_sacuvana/);
  await assert.rejects(actions.createCompany(form({ naziv: "Blocked" })), /limit_firmi/);
  assert.deepEqual(await usage("firms"), { count: 11, limit: 0 });
  await activate(await user("korisnik_agencije", false));
  assert.deepEqual(await usage("users"), { count: 3, limit: null });
  await limits({ max_firmi: 12 });
  await assert.rejects(actions.createCompany(form({ naziv: "New company" })), /firma_kreirana/);
  assert.deepEqual(await usage("firms"), { count: 12, limit: 12 });
  console.log("PASS transfer rollback, extra GRATIS, expiry, zero, unlimited, downgrade and restored capacity");
}
test().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.$disconnect());
