/* eslint-disable @typescript-eslint/no-require-imports -- Rollback-only PostgreSQL integration test. */
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { PrismaClient } = require("@prisma/client");
const { sourceLoader, transactionProxy } = require("../tests/helpers/source-loader.cjs");
const { accountingSubscription } = require("../tests/helpers/accounting-subscription.cjs");

const url = new URL(process.env.TEST_DATABASE_URL);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && /_test(_|$)/.test(url.pathname));
for (const host of url.searchParams.getAll("host")) assert.match(host, /^\/(private\/)?tmp\/[\w.-]+$/);
process.env.DATABASE_URL = url.href;
process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT = "true";
const db = new PrismaClient({ datasourceUrl: url.href });
const rollback = Error("ROLLBACK_SCHEME_INHERITANCE");
const exhaustive = process.argv.includes("--all-fields");
const keys = [
  "GENERAL.DEFAULT_CUSTOMER_ACCOUNT",
  "VAT.in.21",
  "KIF.21",
  "KUF.VIRMANI.total",
  "IMPORT.IMPORT_DIRECT_CUSTOMS_ACCOUNT",
  "PAZAR.PAZAR_CARD_ACCOUNT",
  "OUTGOING_INVOICE.SERVICE.21",
  "ADVANCE_INVOICE.ADVANCE_RECEIVED",
  "CALCULATION.CALCULATION_GOODS",
  "SUPPLIER_RETURN.RETURN_INVENTORY",
  "PRICE_ADJUSTMENT.PRICE_ADJUSTMENT_INVENTORY",
  "WAREHOUSE_TRANSFER.TRANSFER_DESTINATION_INVENTORY",
  "STOCK_COUNT.STOCK_COUNT_SHORTAGE_EXPENSE",
  "WRITE_OFF.WRITE_OFF_EXPENSE",
  "PDV.VAT_PAYABLE",
  "BANK.fee",
  "PAY.liability.TAX",
  "ASSET.RACUNARI.expense",
  "TRAVEL.dnevnice",
  "CLOSE.profit"
];

async function check(tx) {
  const admin = await require("../tests/helpers/platform-owner.cjs")(tx);
  const agency = await tx.agencija.create({ data: { naziv: "A" } });
  const other = await tx.agencija.create({ data: { naziv: "B" } });
  const createFirm = (agencija_id, naziv) => tx.firma.create({ data: { agencija_id, naziv, pdv_obveznik: true } });
  const a = await createFirm(agency.id, "A1");
  const sibling = await createFirm(agency.id, "A2");
  const b = await createFirm(other.id, "B1");
  const manager = await tx.korisnik.create({
    data: { agencija_id: agency.id, korisnicko_ime: randomUUID(), lozinka_hash: "disabled", rola: "admin_agencije" },
  });
  await accountingSubscription(tx, agency, manager);
  const start = new Date("2027-01-01T00:00:00Z");
  const year = await tx.poslovnaGodina.create({
    data: { firma_id: a.id, godina: 2027, datum_od: start, datum_do: new Date("2027-12-31T00:00:00Z") },
  });
  let actor = admin;
  const load = sourceLoader({
    "@/lib/prisma": { prisma: transactionProxy(tx) },
    "@/lib/work-context": { readWorkContext: async () => ({ firmaId: a.id, poslovnaGodinaId: year.id }) },
    "@/lib/auth": {
      requireRole: async (role) => {
        assert.equal(actor.rola, role, "denied");
        return actor;
      },
      getCurrentUser: async () => actor,
    },
    "next/cache": { revalidatePath() {} },
    "next/headers": { headers: async () => new Headers() },
    "next/navigation": { redirect: (url) => { throw Object.assign(Error("redirect"), { url }); } },
  });
  const { saveGlobalScheme, saveAgencyScheme, saveFirmScheme } = load("src/app/admin/seme-knjizenja/actions.ts");
  const { activeScheme, loadScheme, marker } = load("src/lib/posting-schemes.ts");
  const { postingAccount } = load("src/lib/chart-period.ts");
  const { catalog, modules, definitions } = load("src/lib/scheme-catalog.ts");
  const { schemeIssues, schemeOptions } = load("src/lib/scheme-controls.ts");
  assert.deepEqual(keys.map(key => definitions.get(key).group).sort(), Object.keys(modules).sort());

  const global = { level: "global", scope: {}, action: saveGlobalScheme };
  const ag = { level: "agency", scope: { agency: agency.id }, action: saveAgencyScheme };
  const local = { level: "company", scope: { agency: agency.id, firm: a.id }, action: saveFirmScheme };
  const get = target => loadScheme(tx, 2, target.scope);
  const seeded = await get(global);
  const cash = "KUF.GOTOVINA.kind";
  assert.equal(seeded.active, false, "Test requires an inactive plan on a fresh test database.");
  assert.deepEqual(seeded.rows.filter(row => row.kljuc !== marker).map(row => row.kljuc), [cash]);
  assert.equal(seeded.get(cash), "CASH_REGISTER");
  const initial = load("src/lib/posting-schemes.ts").combine(2, []);
  assert.equal(await activeScheme(tx, a.id, year.id), null);

  // Each layer gets a distinct posting account of the same category, including partner requirements.
  const variants = new Map();
  const data = [];
  for (const [index, key] of keys.entries()) {
    const base = await tx.konto.findUniqueOrThrow({ where: { plan_id_sifra: { plan_id: 2, sifra: initial.get(key) } } });
    assert.equal(base.tip_konta, "analiticko", key);
    const codes = [base.sifra];
    for (let i = 1; i <= 5; i++) {
      const sifra = base.sifra + (700 + index) + i;
      codes.push(sifra);
      data.push({
        plan_id: 2, sifra, naziv: "Test " + key + " " + i, tip_konta: base.tip_konta, klasa: base.klasa,
        sinteticki_konto: base.sinteticki_konto, normalni_saldo: base.normalni_saldo,
        analitika_obavezna: base.analitika_obavezna,
      });
    }
    variants.set(key, codes);
  }
  await tx.konto.createMany({ data });
  const auditWhere = { modul: "seme_knjizenja" };
  const previousAudits = await tx.auditLog.count({ where: auditWhere });
  let successful = 0;
  async function act(target, values, expected = "ok") {
    const before = await get(target);
    const { level, scope, action } = target;
    actor = target === global ? admin : manager;
    const form = new FormData();
    const args = {
      plan: 2, modul: definitions.get(values.kljuc)?.group ?? "GENERAL", firma: a.id,
      verzija: before.revision, radnja: "save", ...values,
    };
    for (const [name, value] of Object.entries(args)) form.set(name, String(value));
    await assert.rejects(action(form), error => {
      if (!error.url) throw error;
      assert.equal(error.url.split("poruka=")[1], expected, [level, args.kljuc, args.radnja, error.url, error.stack].join(" "));
      return true;
    });
    const after = await get(target);
    if (expected !== "ok") {
      assert.equal(after.revision, before.revision);
      return;
    }
    successful++;
    const kljuc = args.kljuc ?? marker;
    const agencija_id = scope.agency ?? null;
    const firma_id = scope.firm ?? null;
    const own = row => row.kljuc === kljuc && row.agencija_id === agencija_id && row.firma_id === firma_id;
    const old = before.rows.find(own);
    const current = after.rows.find(own);
    const poslije = args.radnja === "reset" ? null : args.radnja === "activate" ? "1" : args.radnja === "pause" ? "0" : args.vrijednost;
    assert.equal(current?.vrijednost ?? null, poslije, kljuc);
    const audits = await tx.auditLog.findMany({ where: {
      ...auditWhere, korisnik_id: actor.id, agencija_id, firma_id, akcija: args.radnja,
      tip_entiteta: "SemaKnjizenja", entitet_id: (current ?? old).id,
      stara_vrijednost: { path: ["verzija"], equals: before.revision },
    } });
    assert.equal(audits.length, 1, [level, args.radnja, kljuc, "audit"].join(" "));
    assert.deepEqual(audits[0].nova_vrijednost, {
      plan: 2, level, changes: [{ kljuc, prije: old?.vrijednost ?? null, poslije }], izvor: null,
    });
  }

  async function change(target, variant) {
    for (const kljuc of keys) {
      await act(target, variant ? { kljuc, vrijednost: variants.get(kljuc)[variant] } : { kljuc, radnja: "reset" });
    }
  }
  let fresh;
  async function verify(globalCode, agencyCode = 0, firmCode = 0) {
    for (const company of [a, sibling, b, fresh].filter(Boolean)) {
      const override = company.id === a.id && firmCode;
      const parent = company.agencija_id === agency.id && agencyCode;
      const variant = override || parent || globalCode;
      const scope = { agency: company.agencija_id, firm: company.id };
      const live = await activeScheme(tx, company.id, start);
      assert.equal(live?.plan, 2);
      assert.equal(await activeScheme(tx, company.id, new Date("2026-12-31T00:00:00Z")), null);
      if (company === a) assert.equal((await activeScheme(tx, a.id, year.id)).revision, live.revision);
      assert.deepEqual([...schemeIssues(live, await schemeOptions(tx, 2, scope))], []);
      const expected = key => {
        if (variant && variants.has(key)) return variants.get(key)[variant];
        const value = definitions.get(key).value;
        return value.startsWith("@") ? expected(value.slice(1)) : value === "-" ? "" : value;
      };
      for (const { key } of catalog) assert.equal(live.get(key), expected(key), company.naziv + " " + key);
      for (const key of keys) {
        const row = live.byKey.get(key);
        assert.equal(Boolean(row), Boolean(variant), key);
        assert.equal(row?.firma_id ?? null, override ? a.id : null, key);
        assert.equal(row?.agencija_id ?? null, override || parent ? agency.id : null, key);
        if (company === a) {
          const account = await postingAccount(tx, company.id, live.get(key), year.id);
          assert.equal(account?.sifra, expected(key), key);
          assert.equal(account.firma_id, company.id);
          assert.equal(account.plan_id, 2);
        }
      }
      assert.equal(await tx.semaKnjizenja.count({ where: { firma_id: company.id } }), override ? keys.length : 0);
    }
  }

  await act(global, { radnja: "activate" }, "prava");
  await act(global, { radnja: "activate", potvrda: "on" });
  for (const company of [a, sibling, b])
    assert.equal((await activeScheme(tx, company.id, start)).get(cash), "CASH_REGISTER");
  await act(global, { kljuc: cash, radnja: "reset" });
  assert.equal((await get(global)).get(cash), "INCOMING_INVOICE");
  await verify(0);
  actor = manager;
  await assert.rejects(saveGlobalScheme(new FormData()), /denied/);
  await assert.rejects(loadScheme(tx, 2, { agency: agency.id, firm: b.id }), /Nedostupna/);
  await act(ag, { radnja: "pause", potvrda: "on" }, "prava");
  await act(local, { kljuc: keys[0], vrijednost: "2020", firma: b.id }, "kontekst");
  await act(local, { kljuc: keys[0], vrijednost: "202" }, "neispravno");
  await act(global, { kljuc: keys[0], vrijednost: "2020", plan: 1 }, "podaci");

  // The subscription starts without stock management. A grant must actually enable its writes.
  await assert.rejects(act(local, { kljuc: "CALCULATION.CALCULATION_GOODS", vrijednost: "1320" }), /nije uključeno/);
  const sub = await tx.agencijaPretplata.findFirstOrThrow({ where: { agencija_id: agency.id } });
  await tx.agencijaPretplataStavka.create({ data: {
    agencija_id: agency.id, pretplata_id: sub.id, usluga: "ROBNO", created_by: manager.id,
    vrsta: sub.vrsta, period: sub.period, pocinje_at: sub.pocinje_at, istice_at: sub.istice_at,
    redovna_cijena: "10", ugovorena_cijena: "10",
  } });

  await change(global, 1);
  await verify(1);
  const stale = (await get(local)).revision;
  await change(ag, 2);
  fresh = await createFirm(agency.id, "A3");
  await verify(1, 2);
  await act(local, { kljuc: keys[0], vrijednost: "2020", verzija: stale }, "staro");
  await change(local, 3);
  await verify(1, 2, 3);
  for (const [inventory, margin] of [
    ["PRICE_ADJUSTMENT.PRICE_ADJUSTMENT_INVENTORY", "PRICE_ADJUSTMENT.PRICE_ADJUSTMENT_MARGIN"],
    ["STOCK_COUNT.STOCK_COUNT_RETAIL", "STOCK_COUNT.STOCK_COUNT_MARGIN"],
    ["WRITE_OFF.WRITE_OFF_RETAIL", "WRITE_OFF.WRITE_OFF_MARGIN"],
  ]) {
    const vrijednost = variants.get("PRICE_ADJUSTMENT.PRICE_ADJUSTMENT_INVENTORY")[3];
    if (!variants.has(inventory)) await act(local, { kljuc: inventory, vrijednost });
    await act(local, { kljuc: margin, vrijednost }, "neispravno");
    await act(ag, { kljuc: margin, vrijednost }, "sukob");
    await act(global, { kljuc: margin, vrijednost }, "sukob");
    if (!variants.has(inventory)) await act(local, { kljuc: inventory, radnja: "reset" });
  }
  await act(ag, { kljuc: "VAT.in.15", vrijednost: variants.get("VAT.in.21")[3] }, "sukob");
  await act(global, { kljuc: "VAT.in.15", vrijednost: variants.get("VAT.in.21")[2] }, "sukob");
  await change(global, 4);
  await verify(4, 2, 3);
  await change(ag, 5);
  await verify(4, 5, 3);
  await act(global, { radnja: "pause", potvrda: "on" });
  for (const company of [a, sibling, fresh, b]) assert.equal(await activeScheme(tx, company.id, start), null);
  await act(global, { radnja: "activate", potvrda: "on" });
  await verify(4, 5, 3);
  await change(local, 0);
  await verify(4, 5);
  await change(ag, 0);
  await verify(4);
  await change(global, 0);
  await verify(0);
  // Optional slower round-trip through the actual forms, including switches,
  // journal types, aliases and deliberately empty optional fields.
  if (exhaustive) {
    const levels = [global, ag, local];
    for (const target of levels) {
      for (const {key: kljuc} of catalog) {
        const vrijednost = kljuc === cash && target !== ag ? "CASH_REGISTER" : initial.get(kljuc) || "-";
        await act(target, {kljuc, vrijednost});
      }
      const current = await activeScheme(tx, a.id, year.id);
      for (const {key} of catalog) {
        const row = current.byKey.get(key);
        assert.equal(row.agencija_id, target.scope.agency ?? null, key);
        assert.equal(row.firma_id, target.scope.firm ?? null, key);
        assert.equal(current.get(key), key === cash && target !== ag ? "CASH_REGISTER" : initial.get(key), key);
      }
      console.log("PASS", target.level, "save", catalog.length);
    }
    for (const target of levels.reverse()) {
      for (const {key: kljuc} of catalog) await act(target, {kljuc, radnja: "reset"});
      const live = await activeScheme(tx, a.id, year.id);
      assert.equal(live.get(cash), target === ag ? "CASH_REGISTER" : initial.get(cash));
      console.log("PASS", target.level, "reset", catalog.length);
    }
    await verify(0);
  }
  assert.equal(await tx.auditLog.count({ where: auditWhere }), previousAudits + successful);
  console.log("OK:", keys.length, "grupa,", catalog.length, "polja, 2 agencije, 4 firme,", successful, "akcija i audit zapisa.");
  throw rollback;
}

db.$transaction(check, { timeout: exhaustive ? 600000 : 180000 }).catch(error => {
  if (error !== rollback) {
    console.error(error);
    process.exitCode = 1;
  }
}).finally(() => db.$disconnect());
