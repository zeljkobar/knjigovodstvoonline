/* eslint-disable @typescript-eslint/no-require-imports -- Local server component tests. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes, randomUUID } = require("node:crypto");
const { renderToStaticMarkup } = require("react-dom/server");
const { sourceLoader } = require("./helpers/source-loader.cjs");

function production(t, settings) {
  const original = process.env;
  process.env = { ...original, NODE_ENV: "production", ...settings };
  t.after(() => { process.env = original; });
}

test("Produkcija prikazuje meni i stranicu samo vlasniku sa aktivnom 2FA", async t => {
  const user = { id: randomUUID(), rola: "admin", agencija_id: null, korisnicko_ime: "Demo" };
  production(t, {
    PLATFORM_ADMIN_ID: user.id, LOCAL_2FA_ADMIN_ID: user.id,
    TOTP_ENCRYPTION_KEY: randomBytes(32).toString("hex"), DATABASE_URL: "postgresql://db.example.test/app",
    ADMIN_SECURITY_EMAIL_MODE: "preview"
  });
  let active = true;
  const empty = { findMany: async () => [] };
  const load = sourceLoader({
    "@/lib/auth": { requireRole: async () => user },
    "@/lib/prisma": { rawPrisma: {
      drugiFaktor: { findUnique: async () => active ? { aktivirano_at: new Date(), rezervni_kodovi: [] } : null },
      korisnickaSesija: empty, pouzdaniUredjaj: empty, auditLog: empty, adminObavjestenje: empty
    } },
    "@/app/actions": { logout: async () => {} },
    "@/components/ThemePicker": { ThemePicker: () => null },
    "next/headers": { cookies: async () => new Map() },
    "next/navigation": { usePathname: () => "/admin/bezbjednost", notFound: () => { throw Error("NOT_FOUND"); } }
  });
  const layout = load("src/app/admin/layout.tsx").default;
  const { AccountSecurity } = load("src/components/account-security/AccountSecurity.tsx");
  const { OwnerAlerts } = load("src/components/account-security/OwnerAlerts.tsx");
  const sidebar = async () => renderToStaticMarkup(await layout({ children: null }));
  const page = () => AccountSecurity({ role: "admin", recovery: false });
  assert.match(await sidebar(), /href="\/admin\/bezbjednost"/);
  assert.ok(await page());
  const preview = renderToStaticMarkup(await OwnerAlerts({ ownerId: user.id }));
  assert.match(preview, /Slanje emailom nije uključeno/);
  assert.doesNotMatch(preview, /Lokalni email/);
  active = false;
  await assert.rejects(page(), /NOT_FOUND/);
  active = true;
  for (const owner of [randomUUID(), ""]) {
    process.env.PLATFORM_ADMIN_ID = owner;
    assert.doesNotMatch(await sidebar(), /href="\/admin\/bezbjednost"/);
    await assert.rejects(page(), /NOT_FOUND/);
    assert.equal(await OwnerAlerts({ ownerId: user.id }), null);
  }
  process.env.PLATFORM_ADMIN_ID = user.id;
  process.env.TOTP_ENCRYPTION_KEY = "";
  await assert.rejects(page(), /NOT_FOUND/);
});

test("Servis emaila se pokreće samo uz izričit izbor SMTP u aktivnoj produkciji", async t => {
  production(t, {
    NEXT_RUNTIME: "nodejs", NEXT_PHASE: "phase-production-build", ADMIN_SECURITY_EMAIL_MODE: "smtp",
    SEP_AUTOMATION_ENABLED: "false", BANK_AUTOMATION_ENABLED: "false", PORTAL_BACKGROUND_DISABLED: "false"
  });
  let starts = 0;
  const load = sourceLoader({
    "./lib/security-alert-worker": { startOwnerAlerts() { starts++; } },
    "./lib/fiscal-delivery-worker": { startFiscalDeliveryWorker() {} },
    "./lib/mail-document-reception": { startMailDocumentReception() {} },
    "./lib/dokumentacija-arhiva": { startDocumentationMaintenance() {} },
    "./lib/bank-statement-archive": { startBankStatementArchive() {} }
  });
  const { register } = load("src/instrumentation.ts");
  await register();
  process.env.NEXT_PHASE = "phase-production-server";
  process.env.PORTAL_BACKGROUND_DISABLED = "true";
  await register();
  process.env.PORTAL_BACKGROUND_DISABLED = "false";
  process.env.ADMIN_SECURITY_EMAIL_MODE = "preview";
  await register();
  assert.equal(starts, 0);
  process.env.ADMIN_SECURITY_EMAIL_MODE = "smtp";
  await register();
  assert.equal(starts, 1);
});
