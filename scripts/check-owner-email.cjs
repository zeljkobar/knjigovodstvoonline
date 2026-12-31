/* eslint-disable @typescript-eslint/no-require-imports -- Local PostgreSQL and fake mail/fiscal services only. */
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { PrismaClient } = require("@prisma/client");
const { sourceLoader } = require("../tests/helpers/source-loader.cjs");
const platformOwner = require("../tests/helpers/platform-owner.cjs");
const url = new URL(process.env.DATABASE_URL);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && /_test(?:_|$)/.test(url.pathname));
const db = new PrismaClient();
const recipient = "owner@example.test";
const secret = randomUUID();
Object.assign(process.env, {
  NODE_ENV: "development", FISCAL_API_CLIENT_ID: randomUUID(), SESSION_SECRET: randomUUID(), ADMIN_SECURITY_EMAIL_MODE: "smtp",
  ADMIN_SECURITY_EMAIL: recipient, SMTP_HOST: "smtp.example.test", SMTP_PORT: "465",
  SMTP_USER: "synthetic", SMTP_PASS: secret, SMTP_SECURE: "true"
});
const sent = [];
const jar = new Map();
let apiFailure = false;
let starts = "accepted";
const load = sourceLoader({
  "@/lib/prisma": { prisma: db, rawPrisma: db },
  "@/lib/auth": { requireRole: async () => ({ id: process.env.PLATFORM_ADMIN_ID }) },
  "@/lib/admin-confirmation": { requireAdminCode: async () => {}, checkAdminCode: async () => null },
  "@/lib/backup-control": { startBackupControl: async () => starts },
  "@/lib/deploy-control": { startDeployControl: async () => starts },
  "@/lib/fiscal-admin-api": {
    FiscalAdminApiError: class extends Error {},
    fiscalAdminApi: {
      listApiClients: async () => ({ data: [] }),
      createApiClient: async () => {
        if (apiFailure) throw Error("synthetic");
        return { data: { apiKey: secret, client: { clientId: randomUUID() } } };
      },
      rotateApiClientKey: async () => ({ data: { apiKey: secret } })
    }
  },
  "next/cache": { revalidatePath() {} },
  "next/headers": {
    headers: async () => new Headers({ "x-real-ip": "192.0.2.55", "user-agent": "Firefox/" + secret }),
    cookies: async () => ({ get: key => jar.get(key), set: (key, value, options) => jar.set(key, { value, options }) })
  },
  nodemailer: { createTransport: options => ({
    sendMail: async mail => {
      assert.equal(options.requireTLS, true);
      sent.push(mail);
      return { accepted: [recipient] };
    }, close() {}
  }) }
});
const { loginMarker, alertRecipient } = load("src/lib/security-alerts.ts");
const { deliverOwnerAlert, ownerEmailPaused } = load("src/lib/security-alert-worker.ts");
const { auditLog } = load("src/lib/audit.ts");
const { startBackup } = load("src/app/admin/sajt/backup/actions.ts");
const { startDeploy } = load("src/app/admin/sajt/deploy/actions.ts");
const { createFiscalApiClient, rotateFiscalApiClientKey } = load("src/app/admin/fiskalizacija/actions.ts");
const form = () => {
  const data = new FormData();
  data.set("request_id", randomUUID());
  data.set("site", "knjigovodstvoonline");
  data.set("name", "QA");
  data.set("permissions", "read");
  data.set("client_id", randomUUID());
  return data;
};
async function check() {
  const { id } = await platformOwner(db);
  process.env.PLATFORM_ADMIN_ID = id;
  const log = (akcija, korisnikId = id) => auditLog({
    korisnikId, akcija, modul: "auth", tipEntiteta: "Korisnik", upisiAktivnost: false
  });
  const marker = await loginMarker(id, "192.0.2.1", "Firefox");
  assert.ok(marker.changed);
  marker.publish();
  assert.equal(jar.get("sso_alert_browser").options.secure, false);
  process.env.NODE_ENV = "production";
  process.env.PORTAL_BACKGROUND_DISABLED = "false";
  (await loginMarker(id, "192.0.2.1", "Firefox")).publish();
  assert.equal(jar.get("sso_alert_browser").options.secure, true);
  process.env.ADMIN_SECURITY_EMAIL_MODE = "preview";
  const previews = () => db.adminObavjestenje.count({ where: { status: "PREGLED", primalac_hash: null } });
  const existingPreviews = await previews();
  await log("new_login");
  assert.equal(await previews(), existingPreviews + 1);
  process.env.ADMIN_SECURITY_EMAIL_MODE = "smtp";
  assert.equal(await deliverOwnerAlert(db), false);
  for (const [key, value] of Object.entries({
    ADMIN_SECURITY_EMAIL: "invalid", SMTP_PORT: "0", SMTP_PASS: "", PLATFORM_ADMIN_ID: "", PORTAL_BACKGROUND_DISABLED: "true"
  })) {
    const previous = process.env[key];
    process.env[key] = value;
    assert.equal(alertRecipient(), null);
    process.env[key] = previous;
  }
  assert.equal((await loginMarker(id, "192.0.2.1", "Firefox")).changed, false);
  assert.ok((await loginMarker(id, "192.0.2.2", "Firefox")).changed);
  assert.ok((await loginMarker(id, "192.0.2.1", "Safari")).changed);
  assert.equal(await loginMarker(randomUUID(), null, "Firefox"), null);
  const count = () => db.adminObavjestenje.count({ where: { status: "CEKA" } });
  await log("login");
  await log("login_failed");
  await log("login_failed");
  assert.equal(await count(), 0);
  await log("login_failed");
  await log("2fa_failed");
  assert.equal(await count(), 1);
  starts = "already_running";
  await startBackup({}, form());
  await startDeploy({}, form());
  apiFailure = true;
  assert.ok((await createFiscalApiClient({}, form())).error);
  assert.equal(await count(), 1);
  starts = "accepted";
  apiFailure = false;
  await startBackup({}, form());
  await startDeploy({}, form());
  await createFiscalApiClient({}, form());
  await rotateFiscalApiClientKey({}, form());
  assert.equal(await count(), 5);
  process.env.ADMIN_SECURITY_EMAIL = "changed@example.test";
  assert.equal(await deliverOwnerAlert(db), false);
  process.env.ADMIN_SECURITY_EMAIL = recipient;
  assert.equal(await deliverOwnerAlert(db, async () => { throw Error("temporary"); }), false);
  assert.equal(await count(), 5);
  await db.adminObavjestenje.updateMany({ where: { status: "CEKA" }, data: { naredni_pokusaj: new Date(0) } });
  for (let index = 0; index < 5; index++) await Promise.all([deliverOwnerAlert(db), deliverOwnerAlert(db)]);
  assert.equal(sent.length, 5);
  assert.equal(new Set(sent.map(mail => mail.messageId)).size, 5);
  assert.ok(sent.every(mail => mail.to === recipient && !JSON.stringify(mail).includes(secret)));
  assert.ok(sent.every(mail => !/lokaln/i.test(mail.subject + mail.text)));
  assert.ok(sent.some(mail => mail.text.includes("Knjigovodstvo online")));
  assert.ok(sent.some(mail => mail.subject.includes("Kreiran je API ključ")));
  assert.ok(sent.some(mail => mail.subject.includes("Zamijenjen je API ključ")));
  assert.equal(await count(), 0);
  await log("password_changed");
  await deliverOwnerAlert(db, async () => { throw Object.assign(Error("rejected"), { code: "EAUTH" }); });
  assert.equal(ownerEmailPaused(), true);
  assert.equal(await deliverOwnerAlert(db), false);
  assert.equal(await count(), 1);
  console.log("PASS production-mode owner alerts, preview, browser/IP, threshold, API and server outcomes, privacy, retry, concurrency and SMTP auth pause. No network.");
}
check().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.$disconnect());
