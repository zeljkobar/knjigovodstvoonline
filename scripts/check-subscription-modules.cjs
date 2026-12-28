/* eslint-disable @typescript-eslint/no-require-imports -- Node regression runner. */
// Uses independent, committed PostgreSQL transactions. Drop this disposable DB afterwards.
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { sourceLoader } = require("../tests/helpers/source-loader.cjs");
const url = new URL(process.env.DATABASE_URL);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && /^\/summa_step08_test_\d+$/.test(url.pathname));
process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT = "true";
let session, firmaId;
const login = u => { session = { korisnikId: u.id, rola: u.rola }; };
const load = sourceLoader({
  "@/lib/session": { readSession: async () => session },
  "@/lib/work-context": { readWorkContext: async () => ({ firmaId }) },
  "@/lib/email": { sendInvitationEmail: async () => { throw Error("Unexpected invitation"); } },
  "@/lib/invitations": { createInvitationToken: () => ({ tokenHash: randomUUID(), token: "" }), createInvitationUrl: () => "" },
  "next/cache": { revalidatePath() {} },
  "next/navigation": { redirect: path => { throw Error(path); } },
  "next/headers": { headers: async () => new Map() }
});
const { rawPrisma: db, prisma } = load("src/lib/prisma.ts");
const actions = load("src/app/agencija/actions.ts");
const { delegation } = load("src/lib/module-delegation.ts");
const { hasPermission } = load("src/lib/permissions.ts");
const { moduleAccess, payrollCopyAccess } = load("src/lib/module-access.ts");
const { getAgencyNavigation, getSubNavigation } = load("src/lib/navigation.ts");
const { createWarehouse } = load("src/app/agencija/robno/actions.ts");
const { POST } = load("src/app/api/inventory/items/quick-create/route.ts");
const { podgoricaBusinessDate } = load("src/lib/subscription-policy.ts");
const today = podgoricaBusinessDate();
const date = days => new Date(+today + days * 86400000);
function form(values) {
  const result = new FormData();
  for (const [key,value] of Object.entries(values)) result.set(key, String(value));
  return result;
}
async function test() {
  const { id: agencija_id } = await db.agencija.create({ data: { naziv: "Moduli QA" } });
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
  const firm = naziv => db.firma.create({ data: { agencija_id, naziv } });
  const a = await firm("A · GRATIS"), b = await firm("B · bez robnog");
  firmaId = a.id;
  const worker = await user("korisnik_agencije"), client = await user("klijent");
  for (const u of [worker, client]) {
    await db.korisnikFirma.create({ data: { firma_id: a.id, korisnik_id: u.id } });
  }
  const service = (usluga, data = {}) => db.agencijaPretplataStavka.create({ data: {
    ...terms, pretplata_id: sub.id, usluga, ukljucena: false, kvota: 0, ...data
  } });
  await service("ROBNO");
  const gift = await service("ROBNO", { firma_id: a.id, vrsta: "GRATIS_PRIVREMENO",
    ukljucena: true, kvota: null, istice_at: today });
  const change = istice_at => db.agencijaPretplataStavka.update({
    where: { id: gift.id }, data: { istice_at, updated_by: admin.id }
  });
  const can = (u, id, modul, akcija) => hasPermission(u, { firmaId: id, modul, akcija });
  const permissions = async keys => {
    const rights = await delegation(db, agencija_id, a.id, false);
    const input = form({ korisnik_id: worker.id, firma_id: a.id, matrica: "radnik", usluge: rights.version });
    for (const key of keys) input.append("prava", key);
    return actions.saveUserPermissionMatrix(input);
  };
  assert.equal(await can(owner, a.id, "robno", "create"), true);
  assert.equal(await can(owner, b.id, "kalkulacije", "create"), false);
  assert.equal(await can(worker, a.id, "robno", "create"), false);
  await assert.rejects(permissions(["robno:view", "robno:create", "robno:export"]), /prava_sacuvana/);
  assert.equal(await can(worker, a.id, "robno", "create"), true);
  const data = { agencija_id, firma_id: a.id, sifra: "1", naziv: "Istorija" };
  const warehouse = await prisma.magacin.create({ data });
  await assert.rejects(prisma.magacin.create({ data: { ...data, firma_id: b.id } }), /Samo pregled/);
  await change(date(-1));
  assert.equal(await can(worker, a.id, "robno", "create"), false);
  for (const action of ["view", "export"]) assert.equal(await can(worker, a.id, "robno", action), true);
  assert.equal(await can(owner, a.id, "izvodi", "create"), true);
  assert.equal(await can(owner, a.id, "izvodi", "post"), true);
  await assert.rejects(createWarehouse(new FormData()), /samo-pregled.*ROBNO/);
  assert.equal((await POST(new Request("http://localhost/", { method: "POST" }))).status, 403);
  await assert.rejects(prisma.magacin.update({ where: { id: warehouse.id }, data: { naziv: "Promjena" } }), /Samo pregled/);
  assert.equal((await prisma.magacin.findUniqueOrThrow({ where: { id: warehouse.id } })).naziv, data.naziv);
  const invoiceRights = await delegation(db, agencija_id, a.id, false);
  for (const action of ["view", "create", "update", "post", "export"]) assert(invoiceRights.keys.includes("robno:" + action));
  assert.equal(await hasPermission(worker, { firmaId: a.id, modul: "robno", akcija: "create", sale: true }), true);
  assert.equal(await hasPermission(worker, { firmaId: b.id, modul: "robno", akcija: "create", sale: true }), false);
  await assert.rejects(permissions(["robno:delete"]), /prava_paket/);
  await assert.rejects(permissions(["nalozi:view", "robno:view", "robno:create", "robno:export"]), /prava_sacuvana/);
  const { blocked } = await moduleAccess(db, agencija_id, a.id);
  assert.match(getAgencyNavigation("admin_agencije", new Set(), blocked).find(i => i.section === "robno").label, /pregled/);
  await change(date(2));
  assert.equal(await can(worker, a.id, "robno", "create"), true);
  assert.equal(await can(worker, a.id, "robno", "delete"), false);
  assert.equal(await can(worker, a.id, "robno", "export"), true);
  assert.equal(await can(worker, b.id, "robno", "view"), false);
  await service("NALOZI", { firma_id: b.id });
  await service("ULAZNI_RACUNI", { firma_id: b.id });
  for (const code of ["izvodi","izlazni_racuni"]) {
    assert.equal(await can(owner, b.id, code, "create"), true);
    assert.equal(await can(owner, b.id, code, "post"), false);
  }
  assert.equal(await can(owner, b.id, "pdv", "create"), false);
  const menu = getSubNavigation("racuni", "admin_agencije", new Set(), (await moduleAccess(db, agencija_id, b.id)).blocked);
  assert(!menu.some(item => item.label === "Novi KUF"));
  assert(menu.some(item => item.label === "Pregled KUF"));
  await service("MASOVNE_RADNJE", { firma_id: a.id, ukljucena: true, kvota: null });
  const access = await payrollCopyAccess(db, agencija_id, [a.id, b.id]);
  assert.deepEqual(access(a.id), { allowed: true, singleOnly: false });
  assert.deepEqual(access(b.id), { allowed: true, singleOnly: true });
  for (const akcija of ["view","create"]) await db.korisnikPravo.create({ data: {
    agencija_id, firma_id: a.id, korisnik_id: client.id, modul: "dokumentacija", akcija, dozvoljeno: true
  } });
  assert(await can(client, a.id, "dokumentacija", "create"));
  await service("PORTAL");
  assert(!await can(client, a.id, "dokumentacija", "create"));
  assert(await can(client, a.id, "dokumentacija", "view"));
  assert.equal((await delegation(db, agencija_id, a.id, true)).keys.length, 0);
  console.log("PASS: ugovor, firme, GRATIS, istek, istorija, prava, direktan upis, obnova, zavisnosti, portal i masovne radnje");
}
test().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.$disconnect());
