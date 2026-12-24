/* eslint-disable @typescript-eslint/no-require-imports -- Node test harness. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { sourceLoader } = require("./helpers/source-loader.cjs");

test("Administratorske stranice provjeravaju ulogu prije čitanja podataka", async () => {
  const load = sourceLoader({
    "@/lib/auth": { requireRole: async role => {
      assert.equal(role, "admin");
      throw Error("DENIED");
    } },
    "@/lib/prisma": { prisma: {} }, "../actions": {},
    "@/components/ImportPartnersButton": {}, "@/components/PartnerForm": {}
  });
  for (const route of ["", "agencije/", "agencijski-korisnici/", "globalni-partneri/"]) {
    await assert.rejects(load("src/app/admin/" + route + "page.tsx").default({}), /DENIED/);
  }
});

test("Sesija dobija nasumični kolačić tek nakon upisa i na serveru ostaje samo sažetak", async () => {
  process.env.SESSION_SECRET = randomUUID();
  let cookie, stored;
  const jar = {
    set: (name, value, options) => { cookie = { name, value, options }; },
    get: () => cookie,
    delete: () => { cookie = undefined; }
  };
  const load = sourceLoader({ "next/headers": { cookies: async () => jar } });
  const { createSession, readSession, destroySession } = load("src/lib/session.ts");
  const db = {
    korisnickaSesija: {
      deleteMany: async ({ where }) => { if (where.token_hash === stored?.token_hash) stored = null; },
      create: async ({ data }) => { stored = data; }
    },
    korisnik: { findFirst: async ({ where }) => {
      assert.equal(where.aktivan, true);
      assert.equal(where.is_deleted, false);
      assert.ok(where.sesije.some.expires_at.gt instanceof Date);
      return stored && stored.token_hash === where.sesije.some.token_hash
        ? { id: stored.korisnik_id, rola: "klijent", agencija_id: "agency" } : null;
    } }
  };
  const publish = await createSession({ korisnikId: "client", rola: "klijent" }, db);
  assert.equal(cookie, undefined);
  await publish();
  const original = cookie;
  assert.equal(cookie.options.httpOnly, true);
  assert.equal(cookie.options.sameSite, "lax");
  assert.equal(cookie.options.maxAge, 8 * 3600);
  assert.notEqual(stored.token_hash, cookie.value);
  assert.equal((await readSession(db)).agencijaId, "agency");
  cookie = { value: original.value + ".extra" };
  assert.equal(await readSession(db), null);
  cookie = original;
  await destroySession(db);
  assert.equal(cookie, undefined);
  cookie = original;
  assert.equal(await readSession(db), null);
});

test("Neispravna pozivnica i preduga nova lozinka se odbijaju prije upita", async () => {
  const load = sourceLoader({
    "@/lib/prisma": { rawPrisma: {} },
    "next/navigation": { redirect: url => { throw Error(url); } }
  });
  const { setInitialPassword } = load("src/app/postavi-lozinku/actions.ts");
  const form = new FormData();
  form.set("token", "nevažeći");
  await assert.rejects(setInitialPassword(form), /greska=token/);
  form.set("token", load("src/lib/invitations.ts").createInvitationToken().token);
  form.set("lozinka", "č".repeat(37));
  await assert.rejects(setInitialPassword(form), /greska=duga/);
});

test("2FA tajna je šifrovana po korisniku, a kod važi samo za novi vremenski korak", () => {
  const { randomBytes } = require("node:crypto");
  const { generateSecret, generateSync } = require("otplib");
  process.env.TOTP_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  const { sealSecret, validStep, newRecoveryCodes } = sourceLoader({ "./audit": {} })("src/lib/two-factor.ts");
  const id = randomUUID(), secret = generateSecret(), code = generateSync({ secret });
  const factor = { korisnik_id: id, tajna_sifrovana: sealSecret(id, secret), zadnji_korak: null };
  assert.ok(!factor.tajna_sifrovana.includes(secret));
  assert.notEqual(sealSecret(id, secret), factor.tajna_sifrovana);
  const step = validStep(factor, code);
  assert.ok(Number.isInteger(step));
  assert.equal(validStep({ ...factor, zadnji_korak: step }, code), null);
  assert.throws(() => validStep({ ...factor, korisnik_id: randomUUID() }, code));
  const recovery = newRecoveryCodes(id);
  assert.equal(new Set(recovery.codes).size, 10);
  assert.ok(recovery.hashes.every(item => /^[a-f0-9]{64}$/.test(item)));
});

test("Bezbjednost naloga u Podešavanjima pripada samo administratoru agencije kada je dostupna", () => {
  const { getSubNavigation } = sourceLoader()("src/lib/navigation.ts");
  const hasSecurity = (role, enabled) => getSubNavigation("podesavanja", role, new Set(), [], enabled)
    .some(item => item.href === "/agencija/podesavanja/bezbjednost");
  assert.equal(hasSecurity("admin_agencije", true), true);
  assert.equal(hasSecurity("admin_agencije", false), false);
  for (const role of ["admin", "klijent", "korisnik_agencije"]) assert.equal(hasSecurity(role, true), false);
  const { trustDays } = sourceLoader({ "./audit": {} })("src/lib/two-factor.ts");
  assert.equal(trustDays(null), 0);
  assert.equal(trustDays(randomUUID()), 30);
});
