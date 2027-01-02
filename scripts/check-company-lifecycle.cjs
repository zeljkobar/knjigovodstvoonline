/* eslint-disable @typescript-eslint/no-require-imports -- Standalone PostgreSQL regression. */
// Real actions inside savepoints. Never send invoices, and roll back even the purge.
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { PrismaClient } = require("@prisma/client");
const { sourceLoader, transactionProxy } = require("../tests/helpers/source-loader.cjs");
const { accountingSubscription } = require("../tests/helpers/accounting-subscription.cjs");

const url = new URL(process.env.TEST_DATABASE_URL);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && /_test(_|$)/.test(url.pathname));
assert.ok(!url.searchParams.has("host") || /^\/(private\/)?tmp\/[\w.-]+$/.test(url.searchParams.get("host")));
process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT = "true";
const db = new PrismaClient({ datasourceUrl: url.href });
const rollback = Error("ROLLBACK_LIFECYCLE");
function form(data) {
  const f = new FormData();
  for (const [key, values] of Object.entries(data)) {
    for (const value of [values].flat()) f.append(key, String(value));
  }
  return f;
}
class Redirect extends Error {}
async function expectAction(action, data, expected) {
  await assert.rejects(action(form(data)), e => {
    if (!(e instanceof Redirect)) return false;
    assert.equal(new URL(e.message, "http://localhost").searchParams.get("poruka")?.split(":")[0], expected, e.message);
    return true;
  });
}

async function run(tx) {
  const agency = await tx.agencija.create({ data: { naziv: "Lifecycle regression" } });
  const agencija_id = agency.id;
  const user = await tx.korisnik.create({ data: {
    agencija_id, korisnicko_ime: randomUUID(), rola: "admin_agencije", lozinka_hash: "disabled"
  } });
  await accountingSubscription(tx, agency, user);
  const sibling = await tx.firma.create({ data: { agencija_id, naziv: "Control" } });
  const control = await tx.poslovnaGodina.create({ data: {
    firma_id: sibling.id, godina: 2026, datum_od: new Date("2026-01-01"), datum_do: new Date("2026-12-31")
  } });
  const shared = await tx.komitent.create({ data: { agencija_id, scope: "AGENCY", naziv: "Shared" } });
  const ctx = {};
  let actor = user;
  const cookies = new Map();
  const load = sourceLoader({
    "@/lib/prisma": { prisma: transactionProxy(tx) },
    "@/lib/auth": {
      getCurrentUser: async () => actor, isDirectFiscalTenantUser: () => false,
      requireRole: async role => { assert.equal(role, actor.rola); return actor; },
      requireAnyRole: async roles => { assert.ok(roles.includes(actor.rola)); return actor; }
    },
    "@/lib/work-context": { readWorkContext: async () => ctx, ACTIVE_COMPANY_COOKIE: "firm", ACTIVE_YEAR_COOKIE: "year" },
    "@/lib/fiscal-admin-api": { fiscalAdminApi: {}, fiscalReviewApi: {} },
    "next/headers": { headers: async () => new Map(), cookies: async () => cookies },
    "next/cache": { revalidatePath() {} },
    "next/navigation": { redirect(path) { throw new Redirect(path); } }
  });
  const companies = load("src/app/agencija/actions.ts");
  const journals = load("src/app/agencija/nalozi/actions.ts");
  const { generateOpeningBalance } = load("src/app/agencija/nalozi/pocetno-stanje/actions.ts");
  const settlements = load("src/lib/settlements.ts");
  const naziv = "QA " + randomUUID();
  await expectAction(companies.createCompany, {
    naziv, poslovna_godina: 2026, pdv_obveznik: "on", izvrsni_direktor: "QA"
  }, "firma_kreirana");
  const { id: firma_id } = await tx.firma.findFirstOrThrow({ where: { naziv, agencija_id } });
  ctx.firmaId = firma_id;
  const sub = await tx.agencijaPretplata.findFirstOrThrow({ where: { agencija_id } });
  await tx.agencijaPretplataStavka.create({ data: {
    agencija_id, firma_id, pretplata_id: sub.id, usluga: "ROBNO", created_by: user.id,
    vrsta: sub.vrsta, period: sub.period, pocinje_at: sub.pocinje_at, istice_at: sub.istice_at,
    redovna_cijena: "10", ugovorena_cijena: "10"
  } });
  const yearForm = { firma_id, poslovna_godina: 2027 };
  await expectAction(companies.createBusinessYear, yearForm, "godina_kreirana");
  await expectAction(companies.createBusinessYear, yearForm, "godina_postoji");
  const years = await tx.poslovnaGodina.findMany({ where: { firma_id }, orderBy: { godina: "asc" } });
  assert.deepEqual(years.map(y => y.godina), [2026, 2027]);
  const [source, target] = years;
  for (const y of years) {
    assert.equal(y.datum_od.toISOString().slice(0,10), y.godina + "-01-01");
    assert.equal(y.datum_do.toISOString().slice(0,10), y.godina + "-12-31");
  }
  async function lock(year, closed) {
    await expectAction(companies.toggleBusinessYear, { firma_id, godina_id: year.id, zakljucena: closed },
      closed ? "godina_zakljucena" : "godina_otvorena");
  }
  const scope = { agencija_id, firma_id, poslovna_godina_id: source.id };
  const carry = { firma_id, poslovna_godina_id: target.id };
  ctx.poslovnaGodinaId = target.id;
  await expectAction(generateOpeningBalance, carry, "nema_salda");
  await lock(target, true);
  await expectAction(generateOpeningBalance, carry, "godina_zakljucena");
  await lock(target, false);
  console.log("PASS company, year boundaries, duplicate year, empty and locked destination");

  ctx.poslovnaGodinaId = source.id;
  const buyer = await tx.komitent.create({ data: { scope: "COMPANY", agencija_id, firma_id, naziv: "Buyer", pib: "00000001" } });
  const manual = await tx.vrstaNaloga.findFirstOrThrow({ where: { sifra: "MANUAL", sistemska: true } });
  const addAccount = sifra => tx.firmaKonto.create({ data: {
    firma_id, sifra, naziv: "QA " + sifra, tip_konta: "analiticko", analitika_obavezna: sifra === "2010"
  } });
  for (const code of ["2010", "2410", "3000", "6000"]) await addAccount(code);
  async function draft(opis, konto_sifra, amount, komitent_id = ["", ""]) {
    await expectAction(journals.createJournal, {
      ...scope, opis, vrsta_naloga_id: manual.id, datum: "2026-12-31", konto_sifra,
      duguje: [amount, ""], potrazuje: ["", amount], komitent_id, broj_dokumenta: [opis, opis]
    }, "nalog_kreiran");
    return (await tx.nalog.findFirstOrThrow({ where: { ...scope, opis } })).id;
  }
  const post = nalog_id => expectAction(journals.postJournal, { nalog_id }, "nalog_proknjizen");
  const reopen = async (nalog_id, result) => {
    const n = await tx.nalog.findUniqueOrThrow({ where: { id: nalog_id } });
    await expectAction(journals.reopenJournal, { nalog_id, verzija_naloga: n.updated_at.toISOString() }, result);
  };
  const remove = async nalog_id => {
    await expectAction(journals.deleteJournal, { nalog_id }, "nalog_obrisan");
    assert.equal(await tx.nalog.count({ where: { id: nalog_id } }), 0);
    assert.equal(await tx.stavkaNaloga.count({ where: { nalog_id } }), 0);
  };
  const manualEntry = { ...scope, vrsta_naloga_id: manual.id, datum: "2026-12-31",
    konto_sifra: ["2410","3000"], duguje: ["1",""], potrazuje: ["","1"] };
  await expectAction(journals.createJournal, { ...manualEntry, datum:"2027-01-01" }, "datum_godine");
  await expectAction(journals.createJournal, { ...manualEntry, plan_id:"2" }, "plan_promijenjen");
  assert.equal(await tx.nalog.count({ where: scope }), 0);
  const invoice = await draft("F1", ["2010", "6000"], "1234,56", [buyer.id, ""]);
  await post(invoice);
  await expectAction(journals.deleteJournal, { nalog_id: invoice }, "nalog_greska");
  ctx.poslovnaGodinaId = target.id;
  await expectAction(generateOpeningBalance, carry, "saldo_nebalansiran");
  ctx.poslovnaGodinaId = source.id;
  await post(await draft("Close revenue", ["6000", "3000"], "1234.56"));
  await post(await draft("Payment", ["2410", "2010"], "234.55", ["", buyer.id]));
  const ignored = await draft("Draft", ["2410", "3000"], "9999.99");
  const ledgerScope = { agencyId: agencija_id, companyId: firma_id, yearId: source.id, userId: user.id };
  const { items } = await settlements.loadSettlementLedger(tx, ledgerScope, "2026-12-31");
  assert.equal(items.length, 2);
  await settlements.writeSettlementPair(tx, ledgerScope, items, {
    debitId: items.find(i => i.signedCents > 0).id, creditId: items.find(i => i.signedCents < 0).id, cents: 23455
  }, "2026-12-31", "MANUAL");
  await lock(source, true);
  await expectAction(journals.deleteJournal, { nalog_id: ignored }, "nalog_greska");
  ctx.poslovnaGodinaId = target.id;
  actor = await tx.korisnik.create({ data: {
    agencija_id, korisnicko_ime: randomUUID(), rola: "korisnik_agencije", lozinka_hash: "disabled"
  } });
  await tx.korisnikFirma.create({ data: { firma_id, korisnik_id: actor.id } });
  await expectAction(generateOpeningBalance, carry, "prava");
  assert.equal(await tx.nalog.count({ where: carry }), 0);
  actor = user;
  async function generate() {
    await expectAction(generateOpeningBalance, carry, "drugi_plan");
    const sourceLines=await tx.stavkaNaloga.findMany({where:{nalog:{...scope,status:"POSTED",is_deleted:false},firma_konto:{sifra:{lt:"5"}}},include:{firma_konto:true,komitent:true}});
    const opening=load("src/lib/opening-balance.ts").buildOpeningBalanceLines(sourceLines);
    const mapping=await load("src/lib/chart-mapping.ts").transferMap(tx,agencija_id,firma_id,2,sourceLines,opening);
    const mapped={...carry,potvrda_plana:"2",verzija:mapping.revision};
    for(const {key,line} of mapping.rows) mapped[key]=JSON.stringify([{code:line.accountCode==="2010"?"2011":line.accountCode,amount:((line.debitCents||line.creditCents)/100).toFixed(2)}]);
    await expectAction(generateOpeningBalance,{...mapped,verzija:"stara"},"drugi_plan");
    await expectAction(generateOpeningBalance,{...mapped,[mapping.rows[0].key]:"[]"},"drugi_plan");
    const receivable=mapping.rows.find(r=>r.line.accountCode==="2010");
    assert.ok(receivable.single);
    await expectAction(generateOpeningBalance,{...mapped,[receivable.key]:JSON.stringify([{code:"2010",amount:"500"},{code:"2011",amount:"500.01"}])},"drugi_plan");
    await expectAction(generateOpeningBalance,mapped,"nalog_kreiran");
    const n = await tx.nalog.findFirstOrThrow({ where: carry, include: { stavke: { include: { firma_konto: true } } } });
    assert.equal(n.status, "DRAFT");
    assert.ok(n.stavke.every(s => s.firma_konto.plan_id === 2));
    assert.equal(n.datum.toISOString().slice(0,10), "2027-01-01");
    assert.deepEqual(n.stavke.map(s => [s.firma_konto.sifra, s.komitent_id, s.duguje.toFixed(2), s.potrazuje.toFixed(2)]).sort(),
      [["2011", buyer.id, "1000.01", "0.00"], ["2410", null, "234.55", "0.00"], ["3000", null, "0.00", "1234.56"]]);
    return n.id;
  }
  const opening = await generate();
  await expectAction(generateOpeningBalance, carry, "pocetno_postoji");
  const ledger = () => settlements.loadSettlementLedger(tx, { ...ledgerScope, yearId: target.id }, "2027-01-01");
  assert.equal((await ledger()).items.length, 0);
  await post(opening);
  assert.deepEqual((await ledger()).items.filter(i => i.remainingCents).map(i => [i.document, i.remainingCents]), [["F1", 100001]]);
  const carried=(await ledger()).items.find(i=>i.document==="F1");
  assert.equal(carried.accountCode,"2011");
  assert.notEqual(carried.accountId,carried.sourceAccountId);
  const findByAccount=id=>settlements.loadSettlementLedger(tx,{...ledgerScope,yearId:target.id},"2027-01-01",id,buyer.id);
  assert.equal((await findByAccount(carried.accountId)).items.find(i=>i.document==="F1").remainingCents,100001);
  assert.equal((await findByAccount(carried.sourceAccountId)).items.length,0);
  await reopen(opening, "nalog_nacrt");
  await remove(opening);
  assert.equal(await tx.prenosOtvorenihStavki.count({ where: carry }), 0);
  await post(await generate());
  ctx.poslovnaGodinaId = source.id;
  await lock(source, false);
  await reopen(invoice, "stavke_prenesene");
  await remove(ignored);
  console.log("PASS posting, closing, partial payment, carry to the cent, duplicate guard, reopen, delete and regenerate");

  await inventory({ tx, load, scope, buyer, user, addAccount });
  const link={agencija_id,firma_id,iz_plan_id:1,u_plan_id:2,sifra:"2010"};
  await tx.preslikavanjeKonta.create({data:{...link,ciljevi:["2011"],vrsta:"QA",opis:"QA"}});
  await tx.uporednaRaspodjela.create({data:{...link,poslovna_godina_id:target.id,verzija:"QA",raspodjela:{}}});
  const purge = { firma_id, potvrda_naziva: naziv };
  await expectAction(companies.purgeCompany, { ...purge, potvrda_naziva: "Wrong" }, "firma_brisanje_naziv");
  assert.ok(await tx.nalog.count({ where: scope }));
  await lock(source, true);
  cookies.set("firm", { value: firma_id });
  cookies.set("year", { value: source.id });
  const tables = await tx.$queryRaw`SELECT table_name FROM information_schema.columns
    WHERE table_schema='public' AND column_name='firma_id' ORDER BY table_name`;
  const counts = async () => {
    const result = {};
    for (const { table_name: name } of tables) {
      assert.match(name, /^[a-z_0-9]+$/);
      const [row] = await tx.$queryRawUnsafe('SELECT count(*)::int n FROM public."' + name + '" WHERE firma_id=$1::uuid', firma_id);
      if (row.n) result[name] = row.n;
    }
    return result;
  };
  const before = await counts();
  assert.equal(before.poslovne_godine, 2);
  assert.equal(before.uporedne_raspodjele,1);
  assert.equal(before.preslikavanja_konta,1);
  assert.equal(before.prenosi_otvorenih_stavki, 2);
  const { purgeCompanyData } = load("src/lib/company-purge.ts");
  await assert.rejects(transactionProxy(tx).$transaction(async inner => {
    const interrupted = new Proxy(inner, { get(target, key) {
      if (key === "aktivnostDogadjaj") return { create: async () => { throw Error("FINAL_ACTIVITY_FAILURE"); } };
      return target[key];
    } });
    await purgeCompanyData(interrupted, {
      firmaId: firma_id, agencijaId: agencija_id, korisnikId: user.id, potvrdaNaziva: naziv
    });
  }), /FINAL_ACTIVITY_FAILURE/);
  assert.deepEqual(await counts(), before);
  const journalIds = (await tx.nalog.findMany({ where: { firma_id }, select: { id: true } })).map(n => n.id);
  const purchase = await tx.kalkulacija.findFirstOrThrow({ where: scope });
  const sale = await tx.fiskalniIzlazniRacun.findFirstOrThrow({ where: scope });
  await expectAction(companies.purgeCompany, purge, "firma_obrisana");
  await tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
  assert.deepEqual(await counts(), {});
  assert.equal(await tx.stavkaNaloga.count({ where: { nalog_id: { in: journalIds } } }), 0);
  assert.equal(await tx.stavkaKalkulacije.count({ where: { kalkulacija_id: purchase.id } }), 0);
  assert.equal(await tx.stavkaIzlazneFakture.count({ where: { izlazna_faktura_id: sale.id } }), 0);
  assert.equal(cookies.size, 0);
  assert.equal(await tx.firma.count({ where: { id: firma_id } }), 0);
  assert.deepEqual(await tx.firma.findUnique({ where: { id: sibling.id } }), sibling);
  assert.deepEqual(await tx.poslovnaGodina.findUnique({ where: { id: control.id } }), control);
  assert.deepEqual(await tx.komitent.findUnique({ where: { id: shared.id } }), shared);
  await expectAction(companies.purgeCompany, purge, "firma_brisanje_greska");
  const audit = { agencija_id, firma_id: null, entitet_id: firma_id, akcija: "purge" };
  assert.equal(await tx.auditLog.count({ where: audit }), 1);
  assert.equal(await tx.aktivnostDogadjaj.count({ where: audit }), 1);
  console.log("PASS company purge, confirmed name, audit, cookies, control company and shared partner", {
    populated: Object.keys(before).length, checked: tables.length
  });
  throw rollback;
}

async function inventory({ tx, load, scope, buyer, user, addAccount }) {
  const { firma_id, agencija_id, poslovna_godina_id } = scope;
  const owner = { firma_id, agencija_id };
  const warehouse = await tx.magacin.create({ data: { ...owner, sifra: "1", naziv: "Retail" } });
  const rate = await tx.pdvStopa.create({ data: { agencija_id, sifra: "QA21", naziv: "QA", procenat: "21" } });
  const unit = await tx.jedinicaMjere.create({ data: { sifra: randomUUID(), naziv: "Komad", oznaka: "kom" } });
  const item = await tx.artikal.create({ data: {
    ...owner, sifra: "1", naziv: "QA", jedinica_mjere_id: unit.id, pdv_stopa_id: rate.id, usluga: false, prati_zalihe: true
  } });
  const fields = load("src/lib/inventory-calculation.ts").calculationPostingFields;
  const rules = fields.map((f,i) => ({
    namjena: f.purpose, pdv_stopa_sifra: "GENERAL", sifra_konta: String(1300+i), smjer: f.defaultDirection
  }));
  for (const rule of rules) await addAccount(rule.sifra_konta);
  const settings = load("src/app/agencija/robno/podesavanja/actions.ts");
  await expectAction(settings.saveCalculationPostingSettings, { firma_id, calculation_rules: JSON.stringify(rules) }, "sacuvano");
  const calc = load("src/app/agencija/robno/kalkulacije/actions.ts");
  const header = { firma_id, dobavljac_id: buyer.id, magacin_id: warehouse.id, broj_racuna_dobavljaca: "QA1",
    datum_racuna_dobavljaca: "2026-12-01", datum_kalkulacije: "2026-12-01", tip_prodaje: "RETAIL" };
  await expectAction(calc.createCalculation, header, "kreirana");
  await expectAction(calc.createCalculation, header, "dupli_racun");
  const { id: kalkulacija_id } = await tx.kalkulacija.findFirstOrThrow({ where: scope });
  const ref = { firma_id, kalkulacija_id };
  await expectAction(calc.addCalculationLine, {
    ...ref, artikal_id: item.id, kolicina: "2", fakturna_cijena: "100", prodajna_cijena_sa_pdv: "181.50"
  }, "stavka_dodata");
  await expectAction(calc.postCalculation, ref, "zavrsena");
  const stock = () => tx.stanjeZaliha.findFirstOrThrow({ where: { ...scope, artikal_id: item.id } });
  assert.equal((await stock()).kolicina.toString(), "2");
  assert.equal((await stock()).nabavna_vrijednost.toFixed(2), "200.00");
  const purchase = await tx.kalkulacija.findUniqueOrThrow({ where: { id: kalkulacija_id } });
  assert.ok(purchase.nalog_id);
  const lines = await tx.stavkaNaloga.findMany({ where: { nalog_id: purchase.nalog_id } });
  const { settlementCents } = load("src/lib/settlements.ts");
  const sum = field => lines.reduce((n, row) => n + settlementCents(row[field]), 0);
  assert.ok(sum("duguje") > 0);
  assert.equal(sum("duguje"), sum("potrazuje"));
  const service = load("src/lib/outgoing-invoice-service.ts");
  const input = {
    context: { agencijaId: agencija_id, firmaId: firma_id, poslovnaGodinaId: poslovna_godina_id, userId: user.id, userName: user.korisnicko_ime },
    options: { accountingMode: "CONFIGURED", partnerAccess: "AGENCY" }
  };
  const { invoiceId } = await service.createOutgoingInvoiceDraft({ ...input, formData: form({
    submission_id: randomUUID(), kupac_id: buyer.id, magacin_id: warehouse.id, datum_racuna: "2026-12-02", nacin_placanja: "BANK_TRANSFER"
  }) });
  await service.saveOutgoingInvoiceDraft({ ...input, formData: form({
    faktura_id: invoiceId, stavke_json: JSON.stringify([{ itemId: item.id, quantity: "1", netUnitPrice: "150", discountPercent: "0" }])
  }) });
  const invoice = () => tx.fiskalniIzlazniRacun.findUniqueOrThrow({ where: { id: invoiceId } });
  const saved = await invoice();
  assert.equal(saved.is_deleted, false);
  assert.equal(saved.ukupno_osnovica.toFixed(2), "150.00");
  assert.equal(saved.ukupno_izlazni_pdv.toFixed(2), "31.50");
  assert.equal(saved.ukupno_sa_pdv.toFixed(2), "181.50");
  const sale = load("src/app/agencija/robno/izlazne-fakture/actions.ts");
  await expectAction(sale.deleteOutgoingInvoiceDraft, { firma_id, faktura_id: invoiceId }, "obrisana");
  assert.equal((await invoice()).is_deleted, true);
  assert.equal((await stock()).kolicina.toString(), "2");
  await expectAction(calc.deleteCalculation, { ...ref, potvrda_brisanja: "on", delete_reason: "QA" }, "obrisana");
  assert.equal((await stock()).kolicina.toString(), "0");
  assert.equal((await stock()).nabavna_vrijednost.toFixed(2), "0.00");
  assert.equal((await tx.nalog.findUniqueOrThrow({ where: { id: purchase.nalog_id } })).status, "DELETED");
  console.log("PASS calculation, duplicate, balanced posting, invoice draft, deletion and stock reversal");
}

db.$transaction(run, { timeout: 60000 }).catch(error => {
  if (error !== rollback) { console.error(error); process.exitCode = 1; }
}).finally(() => db.$disconnect());
