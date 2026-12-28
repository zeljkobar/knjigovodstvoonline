/* eslint-disable @typescript-eslint/no-require-imports -- Independent transactions in a disposable local database. */
const { randomUUID, randomBytes } = require("node:crypto");
const assert = require("node:assert/strict");
const { PrismaClient } = require("@prisma/client");
const { sourceLoader } = require("../tests/helpers/source-loader.cjs");
const otp = require("otplib");
const bcrypt = require("bcryptjs");
const url = new URL(process.env.DATABASE_URL);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && /_test(?:_|$)/.test(url.pathname));
process.env.NODE_ENV = "development";
process.env.ADMIN_SECURITY_EMAIL_MODE = "preview";
process.env.SESSION_SECRET = randomUUID();
process.env.TOTP_ENCRYPTION_KEY = randomBytes(32).toString("hex");
const db = new PrismaClient();
const password = randomUUID();
let secret = otp.generateSecret();
let testEpoch;
const name = randomUUID();
const jar = new Map();
const starts = [];
delete process.env.PLATFORM_ADMIN_ID;
class Redirect extends Error {}
const load = sourceLoader({
  "@/lib/backup-control": { startBackupControl: async () => { starts.push("backup"); return "accepted"; } },
  "@/lib/deploy-control": { startDeployControl: async () => { starts.push("deploy"); return "accepted"; } },
  "@/lib/prisma": { prisma: db, rawPrisma: db },
  otplib: { ...otp, generateSecret: () => secret,
    verifySync: options => otp.verifySync(testEpoch ? { ...options, epoch: testEpoch } : options) },
  "next/cache": { revalidatePath() {} },
  "next/navigation": {
    redirect: path => { throw new Redirect(path); },
    notFound: () => { throw Error("NOT_FOUND"); }
  },
  "next/headers": {
    headers: async () => new Headers(),
    cookies: async () => ({
      get: key => jar.get(key),
      set: (key, value) => jar.set(key, { value }),
      delete: key => jar.delete(key)
    })
  }
});
function form(data) {
  const body = new FormData();
  for (const [key, value] of Object.entries(data)) body.set(key, value);
  return body;
}
async function destination(action) {
  try { await action; } catch (e) {
    if (e instanceof Redirect) return e.message;
    throw e;
  }
  assert.fail("Missing redirect");
}
const { login, logout } = load("src/app/actions.ts");
const { confirmLogin } = load("src/app/potvrda-prijave/actions.ts");
const { manageSecurity } = load("src/components/account-security/actions.ts");
const { getCurrentUser } = load("src/lib/auth.ts");
const signIn = () => destination(login(form({ korisnicko_ime: name, lozinka: password })));
const confirm = kod => destination(confirmLogin(form({ kod, povjerenje: "da" })));
const manage = (radnja, kod = "", lozinka = password) => manageSecurity(form({ radnja, kod, lozinka }));

async function test() {
  const user = await db.korisnik.create({ data: {
    korisnicko_ime: name, lozinka_hash: await bcrypt.hash(password, 4), rola: "admin"
  } });
  const where = { korisnik_id: user.id };
  process.env.LOCAL_2FA_ADMIN_ID = user.id;
  assert.equal(await signIn(), "/?greska=prijava");
  const { sealSecret, newRecoveryCodes, canManageSecurity } = load("src/lib/two-factor.ts");
  const { codes, hashes } = newRecoveryCodes(user.id);
  await db.drugiFaktor.create({ data: { ...where, tajna_sifrovana: sealSecret(user.id, secret),
    aktivirano_at: new Date(), zadnji_korak: 0, rezervni_kodovi: hashes } });
  const update = data => db.korisnik.update({ where: { id: user.id }, data });
  await assert.rejects(db.korisnik.create({ data: {
    korisnicko_ime: randomUUID(), lozinka_hash: "disabled", rola: "admin"
  } }), e => e.code === "P2002");
  for (const data of [{ id: randomUUID() }, { korisnicko_ime: randomUUID() }, { email: "test@example.test" },
    { is_deleted: true }, { aktivan: false }, { rola: "klijent" }]) {
    await assert.rejects(update(data), /Zabranjena promjena/);
  }
  await assert.rejects(db.korisnik.delete({ where: { id: user.id } }), /Zabranjeno brisanje/);
  await assert.rejects(db.drugiFaktor.delete({ where }), /Zabranjena izmjena/);
  await assert.rejects(db.drugiFaktor.update({ where, data: { tajna_sifrovana: "invalid" } }), /Zabranjena izmjena/);
  assert.equal(await db.korisnik.count({ where: { rola: "admin" } }), 1);
  console.log("Unique owner, immutable identity, protected MFA, no password-only login passed.");
  process.env.LOCAL_2FA_ADMIN_ID = randomUUID();
  assert.equal(await signIn(), "/?greska=prijava");
  process.env.LOCAL_2FA_ADMIN_ID = user.id;
  assert.equal(canManageSecurity(user), true);
  process.env.NODE_ENV = "production";
  assert.equal(canManageSecurity(user), false);
  process.env.PLATFORM_ADMIN_ID = user.id;
  assert.equal(canManageSecurity(user), true);
  assert.equal(canManageSecurity({ ...user, id: randomUUID() }), false);
  assert.equal(canManageSecurity({ ...user, agencija_id: randomUUID() }), false);
  assert.equal(await signIn(), "/potvrda-prijave");
  const code = otp.generateSync({ secret });
  assert.equal(await confirm(code), "/admin");
  assert.equal(await db.pouzdaniUredjaj.count({ where }), 0);
  assert.equal((await getCurrentUser()).id, user.id);
  delete process.env.PLATFORM_ADMIN_ID;
  assert.equal(await getCurrentUser(), null);
  await destination(logout());
  assert.equal(await signIn(), "/?greska=prijava");
  process.env.PLATFORM_ADMIN_ID = user.id;
  assert.equal(await signIn(), "/potvrda-prijave");
  assert.equal(await getCurrentUser(), null);
  assert.equal(await confirm(code), "/potvrda-prijave?greska=kod");
  await db.provjeraPrijave.updateMany({ where, data: { expires_at: new Date(0) } });
  assert.equal(await confirm(codes[0]), "/?greska=provjera");
  assert.equal(await getCurrentUser(), null);
  assert.equal(await signIn(), "/potvrda-prijave");
  const results = await Promise.all([confirm(codes[0]), confirm(codes[0])]);
  assert.equal(results.filter(path => path === "/admin/bezbjednost?oporavak=1").length, 1);
  assert.equal(await db.pouzdaniUredjaj.count({ where }), 0);
  assert.equal((await db.drugiFaktor.findUnique({ where })).rezervni_kodovi.length, 9);
  assert.equal((await getCurrentUser()).id, user.id);
  console.log("Expired challenge, no flag bypass, OTP replay, concurrent single-use recovery passed.");

  const { startBackup } = load("src/app/admin/sajt/backup/actions.ts");
  const { startDeploy } = load("src/app/admin/sajt/deploy/actions.ts");
  const request = admin_otp => form({ admin_otp, request_id: randomUUID(), site: "knjigovodstvoonline" });
  assert.ok((await startBackup({}, request(""))).error);
  assert.ok((await startDeploy({}, request(code))).error);
  assert.ok((await startBackup({}, request(codes[1]))).error);
  assert.equal(starts.length, 0);
  const fresh = otp.generateSync({ secret, epoch: Math.floor(Date.now() / 1000) + 30 });
  const outcomes = await Promise.all([startBackup({}, request(fresh)), startDeploy({}, request(fresh))]);
  assert.equal(outcomes.filter(result => result.status === "accepted").length, 1);
  assert.equal(starts.length, 1);
  const { toggleAgencija } = load("src/app/admin/actions.ts");
  const agency = await db.agencija.create({ data: { naziv: "Test potvrde admina" } });
  const changeStatus = () => toggleAgencija(form({ id: agency.id, aktivan: "false", admin_otp: fresh }));
  assert.equal(await destination(changeStatus()), "/admin?potvrda=kod");
  assert.equal((await db.agencija.findUniqueOrThrow({ where: { id: agency.id } })).aktivan, true);
  for (let i = 0; i < 3; i++) assert.ok((await startDeploy({}, request("invalid"))).error);
  assert.match((await startBackup({}, request("invalid"))).message, /15 minuta/);
  await db.pokusajiPrijave.deleteMany({ where: { kljuc: load("src/lib/access-digest.ts").accessDigest("factor", user.id) } });
  const trail = await db.auditLog.findMany({ where: { ...where, modul: "admin.potvrde" } });
  assert.equal(trail.filter(entry => entry.akcija === "admin_2fa_verified").length, 1);
  assert.ok(trail.every(entry => Object.keys(entry.nova_vrijednost).join() === "operation"));
  await assert.rejects(db.auditLog.delete({ where: { id: trail[0].id } }), /Zabranjena izmjena/);
  console.log("Only one concurrent backup/deploy confirmation, no recovery or login-code reuse, immutable audit passed.");
  const replaced = await manage("regenerate", codes[1]);
  assert.equal(replaced.codes.length, 10);
  assert.ok((await manage("disable", codes[2])).error);
  await destination(logout());
  for (let i = 0; i < 5; i++) {
    assert.equal(await signIn(), "/potvrda-prijave");
    assert.equal(await confirm("invalid"), "/potvrda-prijave?greska=kod");
  }
  assert.equal(await confirm(replaced.codes[0]), "/?greska=previse_pokusaja");
  assert.equal(await getCurrentUser(), null);
  const { accessDigest } = load("src/lib/access-digest.ts");
  await db.pokusajiPrijave.update({ where: { kljuc: accessDigest("factor", user.id) }, data: { expires_at: new Date(0) } });
  assert.equal(await signIn(), "/potvrda-prijave");
  assert.equal(await confirm(replaced.codes[0]), "/admin/bezbjednost?oporavak=1");
  assert.ok((await manage("disable", replaced.codes[1], randomUUID())).error);
  assert.ok((await manage("disable", replaced.codes[1])).error);
  assert.equal(await db.drugiFaktor.count({ where }), 1);
  const next = randomUUID();
  const change = (lozinka, kod) => manageSecurity(form({ radnja: "password", lozinka, kod, nova: next, potvrda: next }));
  assert.ok((await change(password, "invalid")).error);
  assert.ok((await change(randomUUID(), replaced.codes[1])).error);
  const previous = jar.get("sso_session").value;
  assert.ok((await change(password, replaced.codes[1])).message);
  assert.notEqual(previous, jar.get("sso_session").value);
  assert.equal((await getCurrentUser()).id, user.id);
  await destination(logout());
  assert.equal(await signIn(), "/?greska=prijava");
  assert.equal(await destination(login(form({ korisnicko_ime: name, lozinka: next }))), "/potvrda-prijave");
  assert.equal(await confirm(replaced.codes[2]), "/admin/bezbjednost?oporavak=1");
  for (const action of ["begin", "confirm", "cancel", "disable", "revoke"]) {
    assert.ok((await manage(action, replaced.codes[3])).error);
  }
  const { createSession } = load("src/lib/session.ts");
  for (const radnja of ["signout", "revokeAll"]) {
    await createSession({ korisnikId: user.id, rola: "admin" }, db, "Other");
    const other = await db.korisnickaSesija.findFirstOrThrow({ where: { ...where, opis: "Other" } });
    const revoke = admin_otp => manageSecurity(form({ radnja, id: other.id, admin_otp }));
    assert.ok((await revoke(replaced.codes[3])).error);
    assert.equal(await db.korisnickaSesija.count({ where }), 2);
    testEpoch = (testEpoch ?? Math.floor(Date.now() / 1000)) + 90;
    const token = otp.generateSync({ secret, epoch: testEpoch });
    assert.ok((await revoke(token)).message);
    assert.equal(await db.korisnickaSesija.count({ where }), 1);
    assert.equal((await getCurrentUser()).id, user.id);
    assert.ok((await manageSecurity(form({ radnja: "revokeAll", admin_otp: token }))).error);
  }
  testEpoch = undefined;
  await destination(logout());
  const logs = JSON.stringify(await db.auditLog.findMany({ where }));
  for (const item of [secret, password, next, ...codes, ...replaced.codes]) assert.ok(!logs.includes(item));
  const notices = await db.adminObavjestenje.findMany({
    where: { audit: where }, include: { audit: { select: { akcija: true } } }
  });
  const events = notices.map(row => row.audit.akcija);
  assert.ok(notices.every(row => row.status === "PREGLED" && row.primalac_hash === null));
  assert.equal(events.filter(event => event === "new_login").length, 1);
  assert.equal(events.filter(event => event === "2fa_failed").length, 1);
  assert.ok(events.includes("2fa_recovery") && events.includes("password_changed"));
  assert.equal(events.filter(event => event.endsWith("_accepted")).length, 1);
  console.log("Code rotation, shared throttling, password change with second factor, owner alerts and audit privacy passed.");
  process.env.NODE_ENV = "development";
  delete process.env.PLATFORM_ADMIN_ID;
}

async function agencies() {
  const create = async (agencija_id, rola = "admin_agencije") => db.korisnik.create({ data: {
    agencija_id, rola, korisnicko_ime: randomUUID(), lozinka_hash: await bcrypt.hash(password, 4)
  } });
  const a = await db.agencija.create({ data: { naziv: "Test 2FA A" } });
  const b = await db.agencija.create({ data: { naziv: "Test 2FA B" } });
  const owner = await create(a.id);
  const other = await create(b.id);
  const worker = await create(a.id, "korisnik_agencije");
  const client = await create(a.id, "klijent");
  const enter = u => destination(login(form({ korisnicko_ime: u.korisnicko_ime, lozinka: password })));
  const where = { korisnik_id: owner.id };
  const enroll = async user => {
    secret = otp.generateSecret();
    assert.equal(await enter(user), "/agencija");
    process.env.NODE_ENV = "production";
    await assert.rejects(manage("begin"), /NOT_FOUND/);
    process.env.NODE_ENV = "development";
    assert.ok((await manage("begin")).qr);
    const { codes } = await manage("confirm", otp.generateSync({ secret }));
    assert.equal(codes.length, 10);
    const factor = await db.drugiFaktor.findUniqueOrThrow({ where: { korisnik_id: user.id } });
    assert.equal(factor.agencija_id, user.agencija_id);
    const current = await getCurrentUser();
    assert.equal(current.rola, "admin_agencije");
    assert.equal(current.agencija_id, user.agencija_id);
    await destination(logout());
    return codes;
  };
  const codes = await enroll(owner);
  assert.equal(await enter(owner), "/potvrda-prijave");
  assert.equal(await getCurrentUser(), null);
  const next = otp.generateSync({ secret, epoch: Math.floor(Date.now() / 1000) + 30 });
  assert.equal(await confirm(next), "/agencija");
  const user = await getCurrentUser();
  assert.equal(user.rola, "admin_agencije");
  assert.equal(user.agencija_id, a.id);
  const device = await db.pouzdaniUredjaj.findFirstOrThrow({ where });
  assert.ok(Math.abs(device.expires_at.getTime() - Date.now() - 30 * 86400000) < 60000);
  await destination(logout());
  assert.equal(await enter(owner), "/agencija");
  await destination(logout());

  const otherCodes = await enroll(other);
  assert.equal(await enter(other), "/potvrda-prijave");
  assert.equal(await confirm(codes[0]), "/potvrda-prijave?greska=kod");
  assert.equal(await confirm(otherCodes[0]), "/agencija/podesavanja/bezbjednost?oporavak=1");
  assert.equal((await getCurrentUser()).agencija_id, b.id);
  assert.ok((await manageSecurity(form({ radnja: "revoke", id: device.id }))).error);
  assert.equal(await db.pouzdaniUredjaj.count({ where }), 1);
  assert.equal((await db.drugiFaktor.findUnique({ where })).rezervni_kodovi.length, 10);
  const otherSession = jar.get("sso_session");
  jar.clear();
  assert.equal(await enter(owner), "/potvrda-prijave");
  await db.agencija.update({ where: { id: a.id }, data: { aktivan: false } });
  assert.equal(await db.pouzdaniUredjaj.count({ where }), 0);
  assert.equal(await db.provjeraPrijave.count({ where }), 0);
  await db.agencija.update({ where: { id: a.id }, data: { aktivan: true } });
  assert.equal(await confirm(codes[0]), "/?greska=provjera");
  assert.equal(await enter(owner), "/potvrda-prijave");
  assert.equal(await confirm(codes[0]), "/agencija/podesavanja/bezbjednost?oporavak=1");
  const logs = await db.auditLog.findMany({ where: { ...where, modul: "auth" } });
  assert.ok(logs.some(log => log.akcija === "2fa_verified"));
  assert.ok(logs.every(log => log.agencija_id === a.id));
  jar.set("sso_session", otherSession);
  assert.equal((await getCurrentUser()).id, other.id);
  assert.ok((await manage("disable", otherCodes[1])).message);
  for (const u of [worker, client]) {
    await destination(logout());
    await enter(u);
    assert.equal((await getCurrentUser()).id, u.id);
    await assert.rejects(manage("begin"), Redirect);
    assert.equal(await db.drugiFaktor.count({ where: { korisnik_id: u.id } }), 0);
  }
  assert.equal(await db.adminObavjestenje.count({ where: { audit: { agencija_id: { not: null } } } }), 0);
  console.log("Two agencies: voluntary enrollment, correct role, scoped audits, 30-day trust, isolation, suspension and worker/client denial passed.");
}

test().then(agencies).catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.$disconnect());
