/* eslint-disable @typescript-eslint/no-require-imports -- Standalone PostgreSQL regression. */
// Run against a migrated local TEST_DATABASE_URL. All test writes, including
// activation of the scheme, live inside a transaction that always rolls back.
const assert = require("node:assert/strict");
const { renderToStaticMarkup } = require("react-dom/server");
const { randomUUID } = require("node:crypto");
const { PrismaClient } = require("@prisma/client");
const { sourceLoader, transactionProxy } = require("../tests/helpers/source-loader.cjs");
const { accountingSubscription } = require("../tests/helpers/accounting-subscription.cjs");

const url = new URL(process.env.TEST_DATABASE_URL);
assert.ok(["127.0.0.1", "localhost"].includes(url.hostname) && /_test(_|$)/.test(url.pathname));
assert.ok(!url.searchParams.has("host") || /^\/(private\/)?tmp\/[\w.-]+$/.test(url.searchParams.get("host")));
process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT = "true";
const db = new PrismaClient({ datasourceUrl: url.href });
const rollback = Error("ROLLBACK_CLOSING");
const cents = decimal => decimal.times(100).toNumber();
const money = value => Math.floor(value / 100) + "." + String(value % 100).padStart(2, "0");
class Redirect extends Error {}

async function action(fn, fields, expected) {
  const form = new FormData();
  for (const [key, values] of Object.entries(fields)) {
    for (const value of [values].flat()) form.append(key, String(value));
  }
  try {
    await fn(form);
    assert.fail("Server action did not redirect");
  } catch (e) {
    if (!(e instanceof Redirect)) throw e;
    const result = new URL(e.message, "http://localhost");
    const message = result.searchParams.get("poruka");
    if (expected) assert.equal(message, expected, decodeURIComponent(e.message));
    return { path: result.pathname, message, url: decodeURIComponent(e.message) };
  }
}

function totals(rows) {
  const balance = {};
  let debit = 0, credit = 0;
  for (const row of rows) {
    const d = cents(row.duguje), c = cents(row.potrazuje);
    assert.ok((d !== 0) !== (c !== 0), "Each line must use exactly one side");
    const code = row.firma_konto.sifra;
    balance[code] = (balance[code] ?? 0) + d - c;
    debit += d;
    credit += c;
  }
  assert.ok(debit > 0);
  assert.equal(debit, credit, "Unbalanced journal");
  return Object.fromEntries(Object.entries(balance).filter(([, amount]) => amount !== 0));
}

async function run(tx) {
  const agency = await tx.agencija.create({ data: { naziv: "ZR regression" } });
  const agencija_id = agency.id;
  const user = await tx.korisnik.create({ data: {
    agencija_id, korisnicko_ime: randomUUID(), rola: "admin_agencije", lozinka_hash: "disabled"
  } });
  await accountingSubscription(tx, agency, user);
  const context = {};
  const load = sourceLoader({
    "@/lib/prisma": { prisma: transactionProxy(tx) },
    "@/lib/auth": {
      getCurrentUser: async () => user, isDirectFiscalTenantUser: () => false,
      requireAnyRole: async roles => { assert.ok(roles.includes(user.rola)); return user; }
    },
    "@/lib/work-context": { readWorkContext: async () => context },
    "next/headers": { headers: async () => new Map(), cookies: async () => new Map() },
    "next/cache": { revalidatePath() {} },
    "next/navigation": { redirect(path) { throw new Redirect(path); } }
  });
  const render = async path => renderToStaticMarkup(await load("src/app/agencija/" + path + "/page.tsx").default({ searchParams: Promise.resolve({}) }));
  const renderZR = () => render("zavrsni-racun/zakljucna-knjizenja");
  const journals = load("src/app/agencija/nalozi/actions.ts");
  const { generateOpeningBalance } = load("src/app/agencija/nalozi/pocetno-stanje/actions.ts");
  const { createFinalClosingJournal } = load("src/app/agencija/zavrsni-racun/actions.ts");
  const { closingPreview } = load("src/lib/final-closing.ts");
  const manual = await tx.vrstaNaloga.findFirstOrThrow({ where: { sistemska: true, sifra: "MANUAL" } });
  const { id: plan_id } = await tx.kontniPlan.findFirstOrThrow({ where: { naziv: "CG 2027" } });
  const include = { stavke: { include: { firma_konto: true } }, vrsta_naloga: true };
  const post = nalog_id => action(journals.postJournal, { nalog_id }, "nalog_proknjizen");
  const reopen = record => action(journals.reopenJournal, {
    nalog_id: record.id, verzija_naloga: record.updated_at.toISOString()
  });

  async function scenario(name, income, expenses, tax, { guards = false, custom = false, booked = false } = {}) {
    const { id: firma_id } = await tx.firma.create({ data: { agencija_id, naziv: name } });
    const year = godina => tx.poslovnaGodina.create({ data: {
      firma_id, godina, datum_od: new Date(godina + "-01-01"), datum_do: new Date(godina + "-12-31")
    } });
    const source = await year(2027), target = await year(2028);
    context.firmaId = firma_id;
    context.poslovnaGodinaId = source.id;
    const scope = { agencija_id, firma_id, poslovna_godina_id: source.id };
    const carry = { firma_id, poslovna_godina_id: target.id };
    const current = custom ? "3419" : "3410", retained = custom ? "3409" : "3400";
    if (custom) {
      for (const sifra of [current, retained]) {
        await tx.firmaKonto.create({ data: { firma_id, plan_id, sifra, naziv: "QA " + sifra, tip_konta: "analiticko" } });
      }
      await tx.semaKnjizenja.create({ data: { plan_id, agencija_id, kljuc: "CLOSE.profit", vrijednost: current } });
      await tx.semaKnjizenja.create({ data: { plan_id, agencija_id, firma_id, kljuc: "CLOSE.retained", vrijednost: retained } });
    }
    const existingProfit = 5000007, existingLoss = 15045;
    const zrScope = { ...scope, is_deleted: false, vrsta_naloga: { sifra: "FINAL_ACCOUNT" } };
    const findZR = () => tx.nalog.findFirstOrThrow({ where: zrScope, include });
    const preview = () => closingPreview(tx, { agencyId: agencija_id, companyId: firma_id, yearId: source.id });
    const request = async () => ({ firma_id, godina_id: source.id, porez: money(tax), verzija: (await preview()).revision });
    const lockYear = (id, zakljucena) => tx.poslovnaGodina.update({ where: { id }, data: { zakljucena } });
    async function entry(opis, pairs) {
      const result = await action(journals.createJournal, {
        ...scope, opis, vrsta_naloga_id: manual.id, datum: "2027-12-15", plan_id,
        konto_sifra: pairs.flatMap(([d, c]) => [d, c]),
        duguje: pairs.flatMap(([, , n]) => [money(n), ""]),
        potrazuje: pairs.flatMap(([, , n]) => ["", money(n)])
      }, "nalog_kreiran");
      return result.path.split("/").at(-1);
    }
    await post(await entry("Source", [
      ["2410", retained, existingProfit], ["3500", "2410", existingLoss],
      ["2410", "6123", income - (guards ? 2 : 0)], ["5530", "2410", expenses]
    ]));
    if (booked) await post(await entry("Tax already posted", [["7210", "4810", tax]]));
    const rejected = async fields => {
      const result = await action(createFinalClosingJournal, fields);
      assert.equal(result.path, "/agencija/zavrsni-racun/zakljucna-knjizenja", result.url);
      assert.ok(result.message, result.url);
    };
    if (guards) {
      const screen = await renderZR();
      assert.match(screen, /Kreiraj nacrt ZR/);
      assert.match(screen, /name="porez"/);
      const stale = await request();
      await post(await entry("Preview changed", [["2410", "6123", 1]]));
      await rejected(stale);
      const form = await request();
      for (const porez of ["", "-1", "0.001", "abc"]) await rejected({ ...form, porez });
      await rejected({ ...form, firma_id: randomUUID() });
      await rejected({ ...form, godina_id: target.id });
      await lockYear(source.id, true);
      await rejected(form);
      await lockYear(source.id, false);
      const period = await tx.pdvPeriod.create({ data: {
        ...scope, mjesec: 12, datum_od: new Date("2027-12-01"), datum_do: source.datum_do, status: "LOCKED"
      } });
      await rejected(form);
      await tx.pdvPeriod.update({ where: { id: period.id }, data: { status: "OPEN" } });
      assert.equal(await tx.nalog.count({ where: zrScope }), 0);
    }

    const form = await request();
    if (booked) await rejected({ ...form, porez: money(tax + 1) });
    const created = await action(createFinalClosingJournal, form);
    assert.match(created.path, /^\/agencija\/nalozi\/[0-9a-f-]{36}$/, created.url);
    const draft = await findZR();
    assert.equal(created.path, "/agencija/nalozi/" + draft.id, created.url);
    assert.equal(draft.status, "DRAFT");
    assert.equal(draft.source_type, "FINAL_ACCOUNT");
    assert.equal(draft.vrsta_naloga.prefiks, "ZR");
    assert.equal(+draft.datum, +source.datum_do);
    await rejected(form);
    assert.equal(await tx.nalog.count({ where: zrScope }), 1);
    context.poslovnaGodinaId = target.id;
    await action(generateOpeningBalance, carry, income === expenses ? "zakljucenje_nepotpuno" : "saldo_nebalansiran");
    context.poslovnaGodinaId = source.id;

    async function regenerate(porez) {
      const updated = await action(createFinalClosingJournal, { ...await request(), nalog_id: draft.id, porez });
      assert.equal(updated.path, created.path, updated.url);
      assert.equal(await tx.nalog.count({ where: zrScope }), 1);
    }
    if (guards) {
      const screen = await renderZR();
      assert.match(screen, /Obnovi nacrt ZR/);
      assert.match(screen, /18\.199,99/);
      const lockPeriod = status => tx.pdvPeriod.updateMany({ where:scope, data: { status } });
      await lockPeriod("LOCKED");
      await action(journals.postJournal, { nalog_id:draft.id }, "pdv_period_zakljucan");
      await lockPeriod("OPEN");
      await post(await entry("Draft changed", [["2410", "6123", 1]]));
      const stalePost = await action(journals.postJournal, { nalog_id: draft.id });
      assert.notEqual(stalePost.message, "nalog_proknjizen");
      assert.equal((await findZR()).status, "DRAFT");
      await regenerate("0");
      await post(draft.id);
      const first = await findZR();
      assert.equal(totals(first.stavke)[current], expenses - income);
      assert.equal((await reopen(first)).message, "nalog_nacrt");
      await regenerate(money(tax).replace(".", ","));
    }

    await post(draft.id);
    const zr = await findZR();
    assert.equal(zr.status, "POSTED");
    await rejected(form);
    assert.equal(await tx.nalog.count({ where: zrScope }), 1);
    const net = income - expenses - tax;
    const expectedTax = tax ? { "4810": -tax } : {};
    const expectedResult = net ? { [net > 0 ? current : "3510"]: -net } : {};
    const zrTax = booked ? { "7210": -tax } : expectedTax;
    assert.deepEqual(totals(zr.stavke), { "6123": income, "5530": -expenses, ...zrTax, ...expectedResult });
    const turnover = code => zr.stavke.filter(row => row.firma_konto.sifra === code)
      .reduce((sum, row) => sum + cents(row.duguje), 0);
    assert.equal(turnover("7210"), booked ? 0 : tax);
    if (booked) assert.ok(zr.stavke.every(row => row.firma_konto.sifra !== "4810"));
    assert.equal(turnover("5990"), expenses);
    assert.equal(turnover("6990"), income);
    assert.equal(turnover("7100"), Math.max(income, expenses));
    assert.equal(turnover("7120"), Math.abs(income - expenses));
    assert.equal(turnover("7240"), Math.abs(net));
    const bank = existingProfit - existingLoss + income - expenses;
    const posted = await tx.stavkaNaloga.findMany({ where: {
      nalog: { ...scope, status: "POSTED", is_deleted: false }
    }, include: { firma_konto: true } });
    // No account in classes 5, 6 or 7 may have a residual balance.
    assert.deepEqual(totals(posted), {
      "2410": bank, [retained]: -existingProfit, "3500": existingLoss, ...expectedTax, ...expectedResult
    });
    assert.equal(posted.filter(row => row.firma_konto.sifra === "4810").length, tax ? 1 : 0);
    assert.equal(await tx.nalog.count({ where: { ...scope, status: "POSTED", is_deleted: false,
      vrsta_naloga: { sifra: "FINAL_ACCOUNT" } } }), 1);
    if (guards) {
      assert.match(await renderZR(), /Proknjiženi nalog/);
      const controls = await render("zavrsni-racun/kontrole");
      assert.match(controls, /Klase 5, 6 i 7 su zatvorene/);
      assert.match(controls, /Klase 0–4 su u ravnoteži/);
    }
    context.poslovnaGodinaId = target.id;
    if (net) {
      const view = await render("nalozi/pocetno-stanje");
      assert.ok(view.includes(net > 0 ? current + " → " + retained : "3510 → 3500"));
    }
    await lockYear(target.id, true);
    await action(generateOpeningBalance, carry, "godina_zakljucena");
    await lockYear(target.id, false);
    const opened = await action(generateOpeningBalance, carry, "nalog_kreiran");
    const ps = await tx.nalog.findFirstOrThrow({ where: { ...carry, agencija_id, is_deleted: false,
      vrsta_naloga: { sifra: "OPENING_BALANCE" } }, include });
    assert.equal(opened.path, "/agencija/nalozi/" + ps.id);
    assert.equal(ps.status, "DRAFT");
    assert.equal(+ps.datum, +target.datum_od);
    const expectedPS = {
      "2410": bank, [retained]: -existingProfit - Math.max(net, 0),
      "3500": existingLoss + Math.max(-net, 0), ...expectedTax
    };
    assert.deepEqual(totals(ps.stavke), expectedPS);
    assert.equal(ps.stavke.length, Object.keys(expectedPS).length, "Consolidate earlier years in PS");
    assert.ok(ps.stavke.every(row => row.firma_konto.firma_id === firma_id && row.firma_konto.plan_id === plan_id));
    await action(generateOpeningBalance, carry, "pocetno_postoji");
    if (guards) {
      const period = await tx.pdvPeriod.create({ data: {
        agencija_id, ...carry, mjesec: 1, datum_od: target.datum_od, datum_do: new Date("2028-01-31"), status: "LOCKED"
      } });
      await action(journals.postJournal, { nalog_id: ps.id }, "pdv_period_zakljucan");
      await tx.pdvPeriod.update({ where: { id: period.id }, data: { status: "OPEN" } });
      context.poslovnaGodinaId = source.id;
      const late = await entry("Late income", [["2410", "6123", 1]]);
      await post(late);
      const checks = await render("zavrsni-racun/kontrole");
      assert.match(checks, /Nakon knjiženja ZR ostao je saldo/);
      assert.match(checks, /Naknadni promet poslije zaključnog naloga/);
      context.poslovnaGodinaId = target.id;
      await action(journals.postJournal, { nalog_id: ps.id }, "ps_promjena");
      context.poslovnaGodinaId = source.id;
      assert.equal((await reopen(await tx.nalog.findUniqueOrThrow({where:{id:late}}))).message, "nalog_nacrt");
      context.poslovnaGodinaId = target.id;
    }
    await post(ps.id);
    await action(generateOpeningBalance, carry, "pocetno_postoji");
    const targetLedger = await tx.stavkaNaloga.findMany({ where: {
      nalog: { ...carry, agencija_id, status: "POSTED", is_deleted: false }
    }, include: { firma_konto: true } });
    assert.deepEqual(totals(targetLedger), expectedPS);
    context.poslovnaGodinaId = source.id;
    assert.notEqual((await reopen(zr)).message, "nalog_nacrt");
    assert.equal((await findZR()).status, "POSTED", "A carried result cannot be reopened");
    for (const record of [zr, ps]) {
      assert.ok(await tx.auditLog.count({ where: {
        agencija_id, firma_id, korisnik_id: user.id, entitet_id: record.id, akcija: "post"
      } }));
    }
    console.log("PASS", name, "ZR -> PS; result in cents", net);
  }

  async function chartChange() {
    const firm = await tx.firma.create({data: { agencija_id, naziv: "Transfer across chart editions" }});
    const firma_id = firm.id;
    const year = godina => tx.poslovnaGodina.create({data:{
      firma_id, godina, datum_od: new Date(godina+"-01-01"), datum_do: new Date(godina+"-12-31")
    }});
    const source = await year(2026), target = await year(2027);
    Object.assign(context,{firmaId:firma_id, poslovnaGodinaId:source.id});
    const old = await action(journals.createJournal, {
      agencija_id, firma_id, poslovna_godina_id:source.id, opis:"Prior closing balances", vrsta_naloga_id:manual.id,
      datum:"2026-12-31", konto_sifra:["2410","3400","3410","3501","3510"],
      duguje:["140.02","","","10.01","20.02"], potrazuje:["","100.03","70.02","",""],
    }, "nalog_kreiran");
    await post(old.path.split("/").at(-1));
    context.poslovnaGodinaId = target.id;
    const { openingSource, resultMappingCode } = load("src/lib/opening-result.ts");
    const info = await openingSource(tx, agencija_id, firma_id, source, target.datum_od, false);
    assert.equal(info.invalid,false);
    assert.equal(info.transfers.length,2);
    const form = { firma_id, poslovna_godina_id: target.id, potvrda_plana:plan_id, verzija:info.mapping.revision };
    for (const {key, line, map} of info.mapping.rows) {
      const route = info.routes.get(line.accountCode);
      const code = route ? resultMappingCode(map, line.accountCode, route) : line.accountCode === "3501" ? "3500" : line.accountCode;
      form[key] = JSON.stringify([{code,amount:money(line.debitCents || line.creditCents)}]);
    }
    const result = await action(generateOpeningBalance,form,"nalog_kreiran");
    const id = result.path.split("/").at(-1);
    await post(id);
    const ps = await tx.nalog.findUniqueOrThrow({where:{id},include});
    assert.deepEqual(totals(ps.stavke),{"2410":14002,"3400":-17005,"3500":3003});
    assert.equal(ps.stavke.length,3);
    console.log("PASS CG 2026 -> 2027, confirmed chart mapping, combined prior profit and loss");
  }

  async function analyticalClosing() {
    const { id: firma_id } = await tx.firma.create({data: { agencija_id, naziv: "Mandatory dimensions" }});
    const source = await tx.poslovnaGodina.create({data:{
      firma_id, godina:2027, datum_od:new Date("2027-01-01"), datum_do:new Date("2027-12-31")
    }});
    Object.assign(context, { firmaId:firma_id, poslovnaGodinaId:source.id });
    const unit = await tx.poslovnaJedinica.create({data:{agencija_id,firma_id,sifra:"A",naziv:"Unit"}});
    const account = await tx.firmaKonto.create({data:{firma_id,plan_id,sifra:"553099",naziv:"Analitika",
      tip_konta:"analiticko",analitika_obavezna:true,koristi_radnu_jedinicu:true}});
    const rows = [];
    for (const name of ["A","B"]) {
      const partner = await tx.komitent.create({data:{agencija_id,firma_id,naziv:name,scope:"COMPANY"}});
      rows.push({ konto_id:account.id, komitent_id:partner.id, poslovna_jedinica_id:unit.id,
        duguje:name==="A"?"0.01":"0", potrazuje:name==="B"?"0.01":"0", redni_broj:rows.length+1 });
    }
    const original = await tx.nalog.create({ data: {
      agencija_id, firma_id, poslovna_godina_id:source.id, vrsta_naloga_id: manual.id, broj:1,
      datum:source.datum_do, status:"DRAFT", kreirao_korisnik_id:user.id, stavke:{create:rows}
    } });
    await post(original.id);
    const info = await closingPreview(tx,{agencyId:agencija_id,companyId:firma_id,yearId:source.id});
    assert.equal(info.sources.length,2);
    const result = await action(createFinalClosingJournal,{firma_id,godina_id:source.id,porez:"0",verzija:info.revision},"nalog_kreiran");
    const id = result.path.split("/").at(-1);
    await post(id);
    const entries = await tx.stavkaNaloga.findMany({where:{nalog_id:id}});
    assert.equal(entries.length,2);
    for (const row of rows) {
      const reverse = entries.find(r => r.komitent_id === row.komitent_id);
      assert.equal(reverse.poslovna_jedinica_id,unit.id);
      assert.ok(reverse.duguje.equals(row.potrazuje) && reverse.potrazuje.equals(row.duguje));
    }
    console.log("PASS ZR closes offsetting mandatory partner balances in their business unit");
  }

  const marker = { plan_id, kljuc: "@active", agencija_id: null, firma_id: null };
  await tx.semaKnjizenja.deleteMany({ where: marker });
  await chartChange();
  await analyticalClosing();
  await scenario("Default profit + tax, stale data, locks, reopening", 10000000, 8000000, 180000, { guards: true });
  await scenario("Default loss", 70000, 100000, 0);
  await tx.semaKnjizenja.create({ data: { ...marker, vrijednost: "1" } });
  await scenario("Tax turns profit into loss", 20001, 20000, 2);
  await scenario("Tax equals profit", 20001, 20000, 1);
  await scenario("Active scheme, zero", 55239, 55239, 0);
  await scenario("Active scheme, one-cent loss", 100000, 100001, 0);
  await scenario("Active scheme, one-cent profit", 100001, 100000, 0);
  await scenario("Tax already posted once", 90000, 80000, 900, { booked: true });
  await scenario("Agency and company overrides", 20021, 10000, 910, { custom: true });
  throw rollback;
}

db.$transaction(run, { timeout: 120000 }).catch(error => {
  if (error !== rollback) { console.error(error); process.exitCode = 1; }
}).finally(() => db.$disconnect());
