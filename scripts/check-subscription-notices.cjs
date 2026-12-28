/* eslint-disable @typescript-eslint/no-require-imports -- PostgreSQL and Chromium regression. */
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { PrismaClient } = require("@prisma/client");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { sourceLoader } = require("../tests/helpers/source-loader.cjs");
const url = new URL(process.env.DATABASE_URL);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && /^\/summa_step11_test_\d+$/.test(url.pathname));
process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT = "true";
const db = new PrismaClient();
const rollback = Error("Rollback");
const views = [];

async function scenarios(tx) {
  let session, firmaId, poslovnaGodinaId, path;
  const css = new Proxy({}, { get: (_, key) => key === "__esModule" ? false : key });
  const load = sourceLoader({
    "./catalog.module.css": css, "./overview.module.css": css, "../catalog.module.css": css,
    "@/app/actions": { logout: "/logout" },
    "@/components/ThemePicker": { ThemePicker: () => null },
    "@/app/admin/pretplate/[agencijaId]/actions": { changeSubscription: async () => ({}) },
    "@/lib/prisma": { prisma: tx, rawPrisma: tx },
    "@/lib/session": { readSession: async () => session },
    "@/lib/work-context": { readWorkContext: async () => ({ firmaId, poslovnaGodinaId }) },
    "next/navigation": { useRouter: () => ({}), usePathname: () => path, redirect: url => { throw Error(url); } }
  });
  const { GET } = load("src/app/api/pretplata/stanje/route.ts");
  const page = load("src/app/agencija/podesavanja/pretplata/page.tsx").default;
  const { AccountingNotice } = load("src/components/AccountingNotice.tsx");
  const today = load("src/lib/subscription-policy.ts").podgoricaBusinessDate();
  const date = n => new Date(+today + n * 86400000);
  const { id: agencija_id } = await tx.agencija.create({ data: { naziv: "Agencija QA" } });
  const addUser = rola => tx.korisnik.create({ data: {
    rola, agencija_id: rola === "admin" ? null : agencija_id, korisnicko_ime: randomUUID(), lozinka_hash: "disabled"
  } });
  const admin = await addUser("admin");
  const owner = await addUser("admin_agencije");
  const worker = await addUser("korisnik_agencije");
  const client = await addUser("klijent");
  const operator = await addUser("korisnik_agencije");
  const created_by = admin.id;
  const { id: firma_id } = await tx.firma.create({ data: { agencija_id, naziv: "Primjer" } });
  const other = await tx.firma.create({ data: { agencija_id, naziv: "Druga firma" } });
  firmaId = firma_id;
  const scope = { agencija_id, firma_id };
  const year = today.getUTCFullYear();
  poslovnaGodinaId = (await tx.poslovnaGodina.create({ data: { firma_id, godina: year,
    datum_od: new Date(year + "-01-01"), datum_do: new Date(year + "-12-31") } })).id;
  for (const user of [worker, client, operator]) await tx.korisnikFirma.create({ data: {
    korisnik_id: user.id, firma_id, ...(user === operator ? { access_type: "FISCAL_OPERATOR",
      fiscal_portal_enabled: true, fiscal_portal_permissions: ["fiskalizacija:view", "pos:view", "pos:create"] } : {})
  } });
  await tx.korisnikPravo.create({ data: { ...scope, korisnik_id: worker.id, modul: "robno", akcija: "view" } });
  const pkg = await tx.pretplataPaket.create({ data: {
    created_by, sifra: randomUUID(), naziv: "PRO", mjesecna_cijena: "69", godisnja_cijena: "690"
  } });
  const terms = { agencija_id, created_by, cijene_sa_pdv: false, status: "AKTIVNA", vrsta: "REDOVNA",
    period: "MJESECNI", redovna_cijena: "69", ugovorena_cijena: "59", napomena: "TAJNO",
    pocinje_at: date(-20), istice_at: date(7) };
  const sub = await tx.agencijaPretplata.create({ data: { ...terms, paket: pkg.naziv, paket_id: pkg.id,
    max_firmi: 2, max_korisnika: 2 } });
  const update = data => tx.agencijaPretplata.update({ where: { id: sub.id }, data: { ...data, updated_by: admin.id } });
  const item = (usluga, data) => tx.agencijaPretplataStavka.create({ data: {
    ...terms, pretplata_id: sub.id, usluga, ...data
  } });
  await item("SEP_NOCNI", { kvota: 1, prati_pretplatu: true });
  await item("ROBNO", { firma_id, istice_at: date(-1) });
  await item("PLATE", { firma_id: other.id, istice_at: date(-1) });
  await tx.firmaAutomatizacija.create({ data: { ...scope, usluga: "SEP_NOCNI", ukljucena: true } });
  const request = async (user, portal = false) => {
    session = { korisnikId: user.id, rola: user.rola };
    path = portal ? "/portal/pos" : user === client ? "/klijent" : user === owner ? "/agencija/podesavanja/pretplata" : "/agencija/robno";
    return GET(new Request("http://localhost/api/pretplata/stanje" + (portal ? "?portal=1" : "")));
  };
  const snapshot = async (user, portal = false) => {
    const response = await request(user, portal);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /no-store/);
    const data = await response.json();
    assert.doesNotMatch(JSON.stringify(data), /TAJNO|cijena|popust|provizija|platilac|€/i);
    if (user !== owner) {
      assert.equal(data.details, undefined);
      assert.doesNotMatch(JSON.stringify(data), /Druga firma|PRO"|Dostignut je limit/);
      await assert.rejects(page(), /agencija|klijent|portal/);
    }
    return data;
  };
  async function view(user, portal = false) {
    const initial = await snapshot(user, portal);
    const html = renderToStaticMarkup(createElement(AccountingNotice, { initial, portal })) +
      (user === owner ? renderToStaticMarkup(await page()) : "");
    views.push({ html, role: portal ? "operater" : user.rola });
    return initial;
  }
  assert.equal((await request(admin)).status, 403);
  assert.equal((await request(worker, true)).status, 403);
  const summary = await view(owner);
  assert.equal(summary.details.name, "PRO");
  assert.deepEqual(summary.details.usage.map(u => u.used), [2, 2]);
  assert.deepEqual(summary.details.quotas.map(q => q.used), [1, 0, 0, 0]);
  assert.deepEqual(summary.details.usage.map(u => u.limit), [2, 2]);
  assert.equal(summary.details.quotas[0].free, 0);
  assert.doesNotMatch(JSON.stringify(summary.notices), /Dostignut je limit|Sva zajednička mjesta|Administratori i radnici|Aktivne firme/);
  assert.match(JSON.stringify(summary.notices), /Druga firma/);
  const operational = await view(worker);
  assert.match(JSON.stringify(operational.notices), /Robno poslovanje/);
  assert.doesNotMatch(JSON.stringify(operational.notices), /Plate|SEP/);
  assert.ok(operational.blocked.includes("ROBNO"));
  assert.ok(!operational.blocked.includes("NALOZI"));
  assert.equal(operational.reason, null);
  assert.equal((await snapshot(client)).notices.length, 0);
  firmaId = other.id;
  assert.equal((await snapshot(worker)).notices.length, 0);
  firmaId = firma_id;
  await update({ samo_pregled: true });
  assert.match((await snapshot(owner)).reason, /ograničio/);
  await update({ samo_pregled: false, istice_at: date(-1) });
  assert.match((await view(client)).reason, /istekla/);
  assert.match((await snapshot(worker)).reason, /istekla/);
  await tx.posPodesavanje.create({ data: { ...scope, aktivan: true } });
  await tx.fiscalCompanyLink.create({ data: { ...scope, fiscal_api_company_id: randomUUID(),
    fiscal_environment: "Test", onboarding_status: "TEST_ACTIVE" } });
  const license = { ...terms, firma_id, platilac: "FIRMA", istice_at: date(-1) };
  await tx.firmaOfficeLicenca.create({ data: license });
  for (const code of ["K1", "K2"]) {
    const unit = randomUUID();
    const register = await tx.posRegister.create({ data: { ...scope, sifra: code, naziv: "Kasa " + code,
      fiscal_business_unit_id: unit, fiscal_device_id: randomUUID() } });
    await tx.posLicenca.create({ data: { ...license, pos_register_id: register.id,
      fiscal_business_unit_id: unit, istice_at: code === "K1" ? date(-1) : date(25) } });
  }
  const sale = await view(operator, true);
  assert.equal(sale.reason, null);
  assert.equal(sale.notices.length, 1);
  assert.match(sale.notices[0].title, /K1/);
  assert.doesNotMatch(JSON.stringify(sale), /OFFICE|K2|Knjigovodstvo/);
  const portalPage = load("src/app/portal/layout.tsx").default;
  const portalHtml = renderToStaticMarkup(await portalPage({ children: "POS" }));
  assert.match(portalHtml, /Kasa K1/);
  assert.doesNotMatch(portalHtml, /Kasa K2|TAJNO|59,00/);
  views.push({ html: portalHtml, role: "portal" });
  const { Overview } = load("src/app/admin/pretplate/Overview.tsx");
  const { OverviewActions } = load("src/app/admin/pretplate/OverviewActions.tsx");
  const { overviewRows } = load("src/lib/subscription-overview.ts");
  const rows = await overviewRows(tx, today);
  const selected = rows.find(r => r.register?.sifra === "K2");
  const adminHtml = renderToStaticMarkup(await Overview({ params: {}, day: today }));
  const actionsHtml = renderToStaticMarkup(await OverviewActions({ row: selected, day: today, query: "" }));
  assert.match(adminHtml, /59,00 €/);
  assert.match(adminHtml, /Kasa K1/);
  assert.match(adminHtml, /Kasa K2/);
  assert.match(actionsHtml, /Produži godinu/);
  assert.match(actionsHtml, /Produži mjesec/);
  assert.match(actionsHtml, /Samo pregled/);
  views.push({ html: adminHtml, role: "pregled" }, { html: actionsHtml, role: "obnova" });
  await update({ istice_at: date(30) });
  assert.equal((await snapshot(client)).reason, null);
  assert.equal((await snapshot(owner)).details.remaining, "Još 30 dana");
  await update({ vrsta: "GRATIS_TRAJNO", istice_at: null });
  const gratis = await snapshot(owner);
  assert.equal(gratis.details.remaining, "Trajno");
  assert.doesNotMatch(renderToStaticMarkup(await page()), /Preostalo|Još \d/);
  process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT = "false";
  await update({ samo_pregled: true });
  assert.equal((await snapshot(owner)).reason, null);
  throw rollback;
}

async function checkViews() {
  const browser = await require("puppeteer").launch({ headless: true });
  try {
    const page = await browser.newPage();
    const style = readFileSync("src/app/globals.css", "utf8");
    for (const { html, role } of views) {
      for (const width of [1440, 390]) {
        await page.setViewport({ width, height: 844 });
        const admin = role === "pregled" || role === "obnova";
        const extra = admin ? ["catalog","overview"].map(file =>
          readFileSync("src/app/admin/pretplate/" + file + ".module.css", "utf8")).join("\n") : "";
        await page.setContent('<!DOCTYPE html><meta charset="utf-8"><style>' + style + extra +
          '</style><main style="padding:18px">' + html + '</main>');
        if (admin) {
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, role + " " + width);
          assert.ok(await page.$("form button"));
          console.log(role, width, "OK");
          continue;
        }
        const result = await page.evaluate(() => ({
          fits: document.documentElement.scrollWidth <= window.innerWidth,
          visible: !!document.querySelector('aside[role="status"]')?.offsetHeight,
          contact: !!document.querySelector('a[href^="mailto:"]')?.offsetWidth
        }));
        assert.deepEqual(result, { fits: true, visible: true, contact: true }, role + " " + width);
        console.log(role, width, "OK");
      }
    }
  } finally { await browser.close(); }
}
(async () => {
  await assert.rejects(db.$transaction(scenarios, { timeout: 30000 }), e => e === rollback);
  await checkViews();
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.$disconnect());
