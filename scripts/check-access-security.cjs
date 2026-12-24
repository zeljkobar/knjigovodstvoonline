/* eslint-disable @typescript-eslint/no-require-imports -- Independent transactions on a disposable test database. */
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const bcrypt = require("bcryptjs");
const { PrismaClient } = require("@prisma/client");
const { sourceLoader } = require("../tests/helpers/source-loader.cjs");

const url = new URL(process.env.DATABASE_URL);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && /_test(?:_|$)/.test(url.pathname));
process.env.SESSION_SECRET = randomUUID();
const db = new PrismaClient();
const jar = new Map();
const load = sourceLoader({
  "@/lib/prisma": { rawPrisma: db, prisma: db },
  "next/headers": {
    headers: async () => new Headers(),
    cookies: async () => ({
      set: (name, value) => jar.set(name, { value }),
      get: name => jar.get(name),
      delete: name => jar.delete(name)
    })
  },
  "next/navigation": { redirect: path => { throw new Redirect(path); } }
});
class Redirect extends Error {}
async function destination(action) {
  try { await action; } catch (error) {
    if (error instanceof Redirect) return error.message;
    throw error;
  }
  assert.fail("Očekivano preusmjeravanje");
}

const { createInvitationToken, replaceInvitation } = load("src/lib/invitations.ts");
const { setInitialPassword } = load("src/app/postavi-lozinku/actions.ts");
const { login, logout } = load("src/app/actions.ts");
const { getCurrentUser } = load("src/lib/auth.ts");
const { reserveLogin } = load("src/lib/rate-limit.ts");

async function test() {
  const agency = await db.agencija.create({ data: { naziv: "Test prijave" } });
  const password = randomUUID();
  const user = await db.korisnik.create({ data: {
    korisnicko_ime: randomUUID(), email: randomUUID() + "@example.test",
    lozinka_hash: await bcrypt.hash(password, 4), rola: "admin_agencije", agencija_id: agency.id
  } });
  const where = { id: user.id };
  const signIn = async secret => {
    const form = new FormData();
    form.set("korisnicko_ime", user.korisnicko_ime);
    form.set("lozinka", secret);
    assert.equal(await destination(login(form)), "/agencija");
    assert.equal((await getCurrentUser()).id, user.id);
    return jar.get("sso_session");
  };
  const renew = async () => {
    const invite = createInvitationToken();
    assert.equal(await db.$transaction(tx => replaceInvitation(tx, user, invite.tokenHash)), true);
    return invite;
  };
  const newPassword = randomUUID();
  const redeem = invite => {
    const form = new FormData();
    form.set("token", invite.token);
    form.set("lozinka", newPassword);
    form.set("potvrda_lozinke", newPassword);
    return destination(setInitialPassword(form));
  };
  const invalid = "/postavi-lozinku?greska=nevalidan";
  const first = await signIn(password);
  const second = await signIn(password);
  assert.equal(await destination(logout()), "/");
  jar.set("sso_session", second);
  assert.equal(await getCurrentUser(), null);
  jar.set("sso_session", first);
  assert.equal((await getCurrentUser()).id, user.id);
  console.log("Odjava zatvara samo izabranu sesiju.");

  const old = await renew();
  const failure = sourceLoader({
    "@/lib/prisma": { rawPrisma: db, prisma: db },
    "@/lib/audit": { auditLogInTransaction: async () => { throw Error("AUDIT_FAILED"); } },
    "next/headers": { headers: async () => new Headers() }
  })("src/app/postavi-lozinku/actions.ts");
  const form = new FormData();
  form.set("token", old.token);
  form.set("lozinka", newPassword);
  form.set("potvrda_lozinke", newPassword);
  await assert.rejects(failure.setInitialPassword(form), /AUDIT_FAILED/);
  assert.equal((await db.pozivnica.findUnique({ where: { token_hash: old.tokenHash } })).iskorisceno_at, null);
  assert.equal((await db.korisnik.findUnique({ where })).lozinka_hash, user.lozinka_hash);
  assert.equal((await getCurrentUser()).id, user.id);
  console.log("Greška audita poništava izmjenu lozinke, opoziv sesije i trošenje pozivnice.");
  const latest = await renew();
  assert.equal(await redeem(old), invalid);
  // Simulate a legacy record where the superseded invitation was still unexpired.
  await db.pozivnica.update({ where: { token_hash: old.tokenHash }, data: { expires_at: new Date(Date.now() + 60000) } });
  assert.equal(await redeem(old), invalid);
  const result = await Promise.all([redeem(latest), redeem(latest)]);
  assert.deepEqual(result.sort(), ["/?greska=lozinka_postavljena", invalid]);
  assert.equal(await redeem(latest), invalid);
  assert.equal(await getCurrentUser(), null);
  assert.equal(await db.auditLog.count({ where: { korisnik_id: user.id, akcija: "set_initial_password" } }), 1);
  console.log("Samo jedno iskorišćenje, jedna promjena lozinke i jedan audit. Stare sesije su opozvane.");

  await signIn(newPassword);
  const suspended = await renew();
  await db.korisnik.update({ where, data: { aktivan: false } });
  assert.equal(await redeem(suspended), invalid);
  assert.equal((await db.korisnik.findUnique({ where })).aktivan, false);
  await db.korisnik.update({ where, data: { aktivan: true } });
  assert.equal(await getCurrentUser(), null);
  assert.equal(await redeem(suspended), invalid);
  await signIn(newPassword);
  const agencyLink = await renew();
  await db.agencija.update({ where: { id: agency.id }, data: { aktivan: false } });
  await db.agencija.update({ where: { id: agency.id }, data: { aktivan: true } });
  assert.equal(await getCurrentUser(), null);
  assert.equal(await redeem(agencyLink), invalid);
  console.log("Reaktivacija naloga ili agencije ne obnavlja stare sesije ni pozivnice.");

  await signIn(newPassword);
  await db.korisnickaSesija.updateMany({ where: { korisnik_id: user.id }, data: { expires_at: new Date(0) } });
  assert.equal(await getCurrentUser(), null);
  const removed = await renew();
  await db.korisnik.update({ where, data: { is_deleted: true } });
  assert.equal(await redeem(removed), invalid);
  await assert.rejects(db.korisnik.update({ where, data: { rola: "admin", agencija_id: null } }),
    /Zabranjena promjena/);
  console.log("Obrisani korisnik i zabrana dodjele uloge admina prošli.");
  const username = randomUUID();
  const slots = await Promise.all(Array.from({ length: 8 }, (_, i) => reserveLogin(db, username, "192.0.2." + (i + 1))));
  assert.equal(slots.filter(Boolean).length, 5);
  await db.pokusajiPrijave.update({ where: { kljuc: slots.find(Boolean).user.kljuc }, data: { expires_at: new Date(0) } });
  assert.ok(await reserveLogin(db, username, "192.0.2.1"));
  const ip = "192.0.2.100";
  for (let i = 0; i < 30; i++) assert.ok(await reserveLogin(db, randomUUID(), ip));
  assert.equal(await reserveLogin(db, randomUUID(), ip), null);
  console.log("Istek sesije, konkurentni limit naloga, obnova prozora i limit adrese prošli.");
}
test().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.$disconnect());
