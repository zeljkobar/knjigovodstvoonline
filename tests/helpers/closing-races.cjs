/* eslint-disable @typescript-eslint/no-require-imports -- Real concurrent transactions in the accounting test database. */
const assert = require("node:assert/strict");
const { sourceLoader } = require("./source-loader.cjs");

exports.checkClosingRaces = async function ({ db, mocks, agency, firm, type, user, response }) {
  const year = godina => db.poslovnaGodina.create({ data: {
    godina, firma_id: firm.id, datum_od: new Date(godina + "-01-01"), datum_do: new Date(godina + "-12-31")
  } });
  const source = await year(2027), next = await year(2028);
  const context = { firmaId: firm.id, poslovnaGodinaId: source.id };
  const load = sourceLoader({ ...mocks, "@/lib/work-context": { readWorkContext: async () => context } });
  const { createFinalClosingJournal } = load("src/app/agencija/zavrsni-racun/actions.ts");
  const { generateOpeningBalance } = load("src/app/agencija/nalozi/pocetno-stanje/actions.ts");
  const { postJournal } = load("src/app/agencija/nalozi/actions.ts");
  const { closingPreview } = load("src/lib/final-closing.ts");
  const { postingAccount } = load("src/lib/chart-period.ts");
  const owner = { firma_id: firm.id, agencija_id: agency.id };
  const cash = await postingAccount(db, firm.id, "2410", source.datum_do);
  const revenue = await postingAccount(db, firm.id, "6123", source.datum_do);
  const sale = await db.nalog.create({ data: {
    ...owner, poslovna_godina_id: source.id, vrsta_naloga_id: type.id, broj: 1, sifra: "CQ-2027-1",
    datum: source.datum_do, status: "DRAFT", kreirao_korisnik_id: user.id,
    stavke: { create: [
      { konto_id: cash.id, duguje: "10.01", potrazuje: "0", redni_broj: 1 },
      { konto_id: revenue.id, potrazuje: "10.01", duguje: "0", redni_broj: 2 }
    ] }
  } });
  assert.match(await response(postJournal, { nalog_id: sale.id }), /nalog_proknjizen/);
  const { revision } = await closingPreview(db, { agencyId: agency.id, companyId: firm.id, yearId: source.id });
  async function compete(fn, data, expected) {
    const results = await Promise.all(Array.from({length: 3}, () => response(fn, data)));
    assert.equal(results.filter(url => url.includes(expected)).length, 1, results.join(" "));
  }
  for (const [yearId, kind, action, form] of [
    [source.id, "FINAL_ACCOUNT", createFinalClosingJournal, { godina_id: source.id, porez: "0", verzija: revision }],
    [next.id, "OPENING_BALANCE", generateOpeningBalance, { poslovna_godina_id: next.id }]
  ]) {
    context.poslovnaGodinaId = yearId;
    await compete(action, { firma_id: firm.id, ...form }, "nalog_kreiran");
    const records = await db.nalog.findMany({where: { ...owner, poslovna_godina_id: yearId, vrsta_naloga: { sifra: kind } }});
    assert.equal(records.length, 1);
    await compete(postJournal, { nalog_id: records[0].id }, "nalog_proknjizen");
    assert.equal(await db.auditLog.count({where:{entitet_id:records[0].id, akcija:"post"}}), 1);
  }
  console.log("PASS three concurrent requests for ZR and PS, one journal and one posting each");
};
