/* eslint-disable @typescript-eslint/no-require-imports -- Isolated PostgreSQL regression. */
// The write barrier sees committed changes outside the caller's transaction.
// Run only on a disposable, schema-only database. Drop the database after testing.
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { mock } = require("node:test");
const { sourceLoader } = require("../tests/helpers/source-loader.cjs");
const url = new URL(process.env.DATABASE_URL);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && /^\/summa_step06_check_\d+$/.test(url.pathname));
process.env.SESSION_SECRET = randomUUID();
process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT = "true";
mock.timers.enable({ apis: ["Date"], now: new Date("2026-10-14T21:59:59Z") });
let session;
const load = sourceLoader({
  "@/lib/admin-confirmation": { requireAdminCode: async () => {} },
  "@/lib/session": { readSession: async () => session, createSession: async value => async () => { session = value; } },
  "next/cache": { revalidatePath() {} },
  "next/navigation": { redirect: path => { throw Error(path); } },
  "next/headers": { headers: async () => new Map() }
});
const { prisma, rawPrisma: db, fiscalPrisma, prismaForAgency } = load("src/lib/prisma.ts");
const { accountingRestriction, companyCanWrite, accountingJobs, AccountingReadOnly } = load("src/lib/accounting-restriction.ts");
const denied = error => error instanceof AccountingReadOnly;
const actions = load("src/app/agencija/nalozi/actions.ts");
const { processSepAutomationCompany } = load("src/lib/sep-automation.ts");

async function test() {
  const agency = await db.agencija.create({ data: { naziv: "Read-only QA" } });
  const agencija_id = agency.id;
  const makeUser = rola => db.korisnik.create({ data: {
    agencija_id: rola === "admin" ? null : agencija_id, korisnicko_ime: randomUUID(), lozinka_hash: "disabled", rola
  } });
  const owner = await makeUser("admin_agencije");
  const secret = randomUUID();
  await db.korisnik.update({ where: { id: owner.id }, data: { lozinka_hash: await require("bcryptjs").hash(secret, 4) } });
  async function signIn(expected) {
    session = null;
    const form = new FormData();
    form.set("korisnicko_ime", owner.korisnicko_ime);
    form.set("lozinka", secret);
    await assert.rejects(load("src/app/actions.ts").login(form), e => e.message === expected);
    assert.equal(session?.korisnikId, expected === "/agencija" ? owner.id : undefined);
  }
  const worker = await makeUser("korisnik_agencije");
  const admin = await makeUser("admin");
  const login = user => { session = { korisnikId: user.id, rola: user.rola }; };
  login(owner);
  const company = await db.firma.create({ data: { agencija_id, naziv: "Read-only company" } });
  const second = await db.firma.create({ data: { agencija_id, naziv: "Other company", aktivan: false } });
  const firma_id = company.id;
  const year = await db.poslovnaGodina.create({ data: {
    firma_id, godina: 2026, datum_od: new Date("2026-01-01"), datum_do: new Date("2026-12-31")
  } });
  const type = await db.vrstaNaloga.create({ data: { agencija_id, sifra: randomUUID(), naziv: "Read-only" } });
  const created_by = admin.id;
  const pkg = await db.pretplataPaket.create({ data: {
    created_by, sifra: randomUUID(), naziv: "Test", mjesecna_cijena: "29", godisnja_cijena: "290"
  } });
  assert.ok(await accountingRestriction(db, agencija_id));
  const sub = await db.agencijaPretplata.create({ data: {
    agencija_id, paket: pkg.naziv, paket_id: pkg.id, created_by, vrsta: "REDOVNA", period: "MJESECNI",
    redovna_cijena: "29", ugovorena_cijena: "29", pocinje_at: new Date("2026-10-01"),
    istice_at: new Date("2026-10-14"), cijene_sa_pdv: false, status: "AKTIVNA"
  } });
  const update = data => db.agencijaPretplata.update({ where: { id: sub.id }, data: { ...data, updated_by: admin.id } });
  await signIn("/agencija");
  const journal = await prisma.nalog.create({ data: {
    agencija_id, firma_id, poslovna_godina_id: year.id, vrsta_naloga_id: type.id,
    datum: new Date("2026-10-14"), status: "DRAFT", broj: 1, opis: "Original"
  } });
  const where = { id: journal.id };
  const form = new FormData();
  form.set("nalog_id", journal.id);
  const mutation = { where, data: { opis: "Forbidden" } };
  assert.ok(await companyCanWrite(db, agencija_id, firma_id));
  assert.equal(await companyCanWrite(db, agencija_id, second.id), false);
  assert.equal(await companyCanWrite(db, randomUUID(), firma_id), false);
  // Cross midnight in an already open transaction. Even the first edit must roll back.
  await assert.rejects(prisma.$transaction(async tx => {
    await tx.nalog.update({ where, data: { opis: "Before midnight" } });
    mock.timers.tick(1000);
    await tx.nalog.update(mutation);
  }), denied);
  assert.match(await accountingRestriction(db, agencija_id), /istekla/);
  assert.equal((await prisma.nalog.findUniqueOrThrow({ where })).opis, "Original");
  await assert.rejects(prisma.nalog.updateMany(mutation), denied);
  await assert.rejects(prisma.nalog.delete({ where }), denied);
  await assert.rejects(prisma.$executeRaw`UPDATE nalozi SET opis='x' WHERE id=${journal.id}::uuid`, denied);
  await assert.rejects(prisma.$queryRaw`UPDATE nalozi SET opis='x' WHERE id=${journal.id}::uuid RETURNING id`, denied);
  await assert.rejects(fiscalPrisma.nalog.update(mutation), denied);
  await assert.rejects(prismaForAgency(agencija_id).nalog.update(mutation), denied);
  assert.equal((await prisma.$queryRaw`SELECT opis FROM nalozi WHERE id=${journal.id}::uuid`)[0].opis,"Original");
  await signIn("/agencija");
  await prisma.korisnik.update({ where: { id: owner.id }, data: { zadnja_prijava_at: new Date() } });
  await assert.rejects(prisma.korisnik.update({ where: { id: worker.id }, data: { aktivan: false } }), denied);
  for (const actor of [worker, owner]) {
    login(actor);
    for (const action of [actions.updateDraftJournalLines, actions.postJournal, actions.reopenJournal, actions.deleteJournal]) {
      await assert.rejects(action(form), /agencija\/samo-pregled/);
    }
  }
  const api = load("src/app/api/racuni/import/route.ts");
  const response = await api.POST(new Request("http://localhost/api/racuni/import", {method:"POST"}));
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code,"ACCOUNTING_READ_ONLY");
  session = null;
  await assert.rejects(processSepAutomationCompany({ agencija_id, firma_id }, "2026-10-15"), denied);
  assert.equal(await db.sepAutomatikaObrada.count({ where: { agencija_id, firma_id } }), 0);
  login(owner);
  await update({ istice_at: new Date("2026-11-14"), samo_pregled: true });
  await assert.rejects(prisma.nalog.update(mutation), denied);
  await update({ samo_pregled: false });
  await prisma.nalog.update({ where, data: { opis: "Renewed" } });
  const queue = [
    { id: "skipped", agencija_id: randomUUID(), firma_id },
    { id: "active", agencija_id, firma_id }
  ];
  const jobs = await accountingJobs(db, 1, async (offset, size) => queue.slice(offset, offset + size));
  assert.deepEqual(jobs, [queue[1]]);
  const renewed = await db.nalog.findUniqueOrThrow({ where });
  assert.equal(renewed.opis,"Renewed");
  assert.equal(renewed.status,"DRAFT");
  const { getCurrentUser } = load("src/lib/auth.ts");
  const { toggleAgencija } = load("src/app/admin/actions.ts");
  async function toggle(aktivan) {
    login(admin);
    const form = new FormData();
    form.set("id", agencija_id);
    form.set("aktivan", String(aktivan));
    await toggleAgencija(form);
    login(owner);
  }
  await update({ samo_pregled: true });
  assert.equal((await getCurrentUser()).id, owner.id);
  await signIn("/agencija");
  await toggle(false);
  assert.equal(await getCurrentUser(), null);
  await signIn("/nalog-deaktiviran?razlog=agencija");
  login(owner);
  await assert.rejects(prisma.nalog.update(mutation), denied);
  assert.equal(await companyCanWrite(db, agencija_id, firma_id),false);
  await toggle(true);
  await signIn("/agencija");
  assert.equal((await getCurrentUser()).id, owner.id);
  await assert.rejects(prisma.nalog.update(mutation), denied);
  await update({ samo_pregled: false });
  assert.equal(await companyCanWrite(db, agencija_id, firma_id), true);
  console.log("PASS: midnight rollback, direct actions/API, raw SQL, background, workers, manual review, renewal and deactivation");
}
test().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.$disconnect());
