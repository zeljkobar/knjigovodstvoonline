/* eslint-disable @typescript-eslint/no-require-imports -- transaction fixture */
const assert = require("node:assert/strict");

module.exports = async function bankSchemes({ tx, load, bank, scope, user }) {
  await tx.$executeRawUnsafe("SAVEPOINT bank_schemes");
  const { agencija_id, firma_id, poslovna_godina_id: yearId } = scope;
  const firm = { agencija_id, firma_id };
  const { effectiveBankSetting, effectiveBankRules } = load("src/lib/posting-template.ts");
  const { postingAccount } = load("src/lib/chart-period.ts");
  const { writeRule, ruleData } = load("src/lib/bank-rule-write.ts");
  const service = load("src/lib/bank-statement-service.ts");
  const second = await tx.firmaBankovniRacun.create({ data: { ...firm, naziv_banke: "Druga", broj_racuna: "222-2-02",
    created_at: new Date(bank.created_at.getTime() + 1000) } });
  const setting = b => effectiveBankSetting(tx, firma_id, b.id, true, yearId);
  const first = await setting(bank), next = await setting(second);
  assert.equal(first.bank_account_konto.sifra, "2410");
  assert.equal(first.journal_type.prefiks, "IZV");
  assert.equal(next.bank_account_konto.sifra, "24101");
  assert.equal(next.journal_type.prefiks, "IZV2");
  for (const i of [3, 4, 5]) {
    const extra = await tx.firmaBankovniRacun.create({ data: { ...firm, naziv_banke: "Banka " + i, broj_racuna: "333-" + i + "-03",
      created_at: new Date(bank.created_at.getTime() + i * 1000) } });
    const config = await setting(extra);
    if (i === 5) {
      assert.equal(config.bank_account_konto, null);
      assert.equal(config.journal_type, null);
    } else {
      assert.equal(config.bank_account_konto.sifra, "2410" + (i - 1));
      assert.equal(config.journal_type.prefiks, "IZV" + i);
    }
    await tx.firmaBankovniRacun.update({ where: { id: extra.id }, data: { aktivan: false } });
  }
  const old = await tx.firmaKonto.create({ data: { firma_id, plan_id: 1, sifra: "241099", naziv: "Stari", tip_konta: "analiticko" } });
  await tx.bankStatementAccountSetting.create({ data: { ...firm, company_bank_account_id: second.id, plan_id: 1,
    bank_account_konto_id: old.id, journal_type_id: first.journal_type.id } });
  assert.equal((await setting(second)).bank_account_konto.id, next.bank_account_konto.id);
  const save = async (bCode, typeId, expected) => {
    const form = new FormData();
    form.set("firma_id", firma_id);
    form.set("godina_id", yearId);
    form.set("bank_mode", "scheme");
    for (const [b, code, type] of [[bank, "@scheme", "@scheme"], [second, bCode, typeId]]) {
      form.append("company_bank_account_id", b.id);
      form.append("bank_account_konto_code", code);
      form.append("journal_type_id", type);
    }
    await assert.rejects(service.saveBankStatementAccountSettings(form), e => {
      assert.equal(e.url?.split("poruka=")[1], expected, e.stack);
      return true;
    });
  };
  await save("2410", next.journal_type.id, "banka_konto");
  await save("24101", first.journal_type.id, "banka_konto");
  await save("24192", next.journal_type.id, "banka_konto");
  await save("@scheme", "@scheme", "podesavanja_sacuvana");
  const local = () => tx.bankStatementAccountSetting.findMany({where: {...firm, plan_id: 2}});
  assert.equal((await local()).length, 0);
  await tx.$executeRawUnsafe("SAVEPOINT bank_inheritance");
  // Explicit selections remain local, even when they match today's defaults.
  await save("24101", next.journal_type.id, "podesavanja_sacuvana");
  assert.deepEqual((await local()).map(r=>r.company_bank_account_id), [second.id]);
  // Swap the agency's first two slots with the two unused slots.
  const { bankSlots } = load("src/lib/scheme-catalog.ts");
  const { combine } = load("src/lib/posting-schemes.ts");
  const base = combine(2, []);
  await tx.semaKnjizenja.createMany({data: bankSlots.flatMap((slot,i) =>
    [".account", ".kind"].map(field => ({
      agencija_id, plan_id: 2, kljuc: slot + field,
      vrijednost: base.get(bankSlots[(i + 2) % 4] + field)
    })))});
  const pair = async b => {
    const current = await setting(b);
    return [current.bank_account_konto.sifra, current.journal_type.prefiks];
  };
  assert.deepEqual(await pair(bank), ["24102", "IZV3"]);
  assert.deepEqual(await pair(second), ["24101", "IZV2"]);
  await save("@scheme", next.journal_type.id, "podesavanja_sacuvana");
  assert.deepEqual(await pair(second), ["24103", "IZV2"]);
  await save("24101", "@scheme", "podesavanja_sacuvana");
  assert.deepEqual(await pair(second), ["24101", "IZV4"]);
  await save("@scheme", "@scheme", "podesavanja_sacuvana");
  assert.deepEqual(await pair(second), ["24103", "IZV4"]);
  assert.deepEqual((await local()).map(r=>[r.bank_account_konto_id,r.journal_type_id]), [[null,null]]);
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT bank_inheritance");
  await tx.$executeRawUnsafe("RELEASE SAVEPOINT bank_inheritance");
  assert.equal((await effectiveBankSetting(tx, firma_id, second.id, false, 1)).bank_account_konto.id, old.id);

  const actor = { agencyId: agencija_id, companyId: firma_id, userId: user.id };
  const rule = description => ruleData({ scope: "FIRM", direction: "BOTH", description, reference: "", account: "",
    payment: "", priority: 10, partner: null }, firma_id);
  const remember = (text, account) => writeRule(tx, actor, rule(text), account);
  const oldRule = await remember("POS terminal", old);
  assert.equal((await effectiveBankRules(tx, agencija_id, firma_id, yearId)).length, 0);
  await remember("Prenos", await postingAccount(tx, firma_id, "5530", yearId));
  const xml = async (b, number, benefit, purpose, amount, other = "") => {
    const date = "2027-12-15", credit = benefit === "credit";
    const body = `<stmtrs><acctid>${b.broj_racuna}</acctid><stmtnumber>${number}</stmtnumber>
      <ledgerbal><balamt>${credit ? "0.00" : amount}</balamt><dtasof>${date}</dtasof></ledgerbal>
      <availbal><balamt>${credit ? amount : "0.00"}</balamt><dtasof>${date}</dtasof></availbal>
      <stmttrn><benefit>${benefit}</benefit><trnamt>${amount}</trnamt><dtposted>${date}</dtposted>
      <payeeaccountinfo><acctid>${other}</acctid></payeeaccountinfo><purpose>${purpose}</purpose></stmttrn></stmtrs>`;
    const result = await service.importBankStatementFromCloud(new File([body], "izvod.xml", { type: "application/xml" }),
      { firmaId: firma_id, yearId, bankId: b.id });
    return tx.bankStatement.findUniqueOrThrow({ where: { id: result.statementId },
      include: { lines: { include: { credit_account: true, debit_account: true } } } });
  };
  const outgoing = () => xml(bank, 811, "debit", "Prenos", "123.45", "222000000000000202");
  const debit = await outgoing(), credit = await xml(second, 811, "credit", "Prenos", "123.45", bank.broj_racuna);
  assert.equal(debit.lines[0].debit_account.sifra, "24192");
  assert.equal(credit.lines[0].credit_account.sifra, "24192");
  assert.equal(debit.lines[0].partner_id, null);
  assert.equal((await outgoing()).id, debit.id);
  const posting = await service.prepareBankStatementPosting(firma_id, yearId);
  const result = await posting.post([debit.id, credit.id]);
  assert.equal(result.posted, 2, JSON.stringify(result));
  const journals = await tx.nalog.findMany({ where: { ...scope, broj: 811, status: "POSTED" },
    include: { stavke: { include: { firma_konto: true } } } });
  assert.equal(journals.length, 2);
  assert.equal(new Set(journals.map(j => j.vrsta_naloga_id)).size, 2);
  assert.deepEqual(journals.flatMap(j => j.stavke.map(l => [l.firma_konto.sifra, l.duguje.toString(), l.potrazuje.toString()].join("/"))).sort(),
    ["2410/0/123.45", "24101/123.45/0", "24192/0/123.45", "24192/123.45/0"].sort());
  const pos = await xml(bank, 812, "credit", "POS terminal", "98.00");
  assert.equal(pos.lines.length, 1);
  assert.equal(pos.lines[0].credit_account.sifra, "24191");
  assert.equal(pos.lines[0].posting_status, "NEEDS_REVIEW");
  assert.equal(pos.lines[0].inflow_amount.toString(), "98");
  assert.equal((await posting.post([pos.id])).posted, 0);
  const learned = await remember("POS terminal", pos.lines[0].credit_account);
  assert.notEqual(learned.id, oldRule.id);
  assert.equal((await effectiveBankRules(tx, agencija_id, firma_id, 1))[0].id, oldRule.id);
  const auto = await xml(bank, 813, "credit", "POS terminal", "97.99");
  assert.equal((await posting.post([auto.id])).posted, 1);
  const posted = await tx.bankStatement.findUniqueOrThrow({ where: { id: auto.id } });
  const rows = await tx.stavkaNaloga.findMany({ where: { nalog_id: posted.journal_id }, include: { firma_konto: true } });
  assert.deepEqual(rows.map(r => r.firma_konto.sifra).sort(), ["2410", "24191"]);
  assert.equal(rows.find(r => r.firma_konto.sifra === "24191").potrazuje.toString(), "97.99");
  assert.equal((await xml(bank, 814, "debit", "POS provizija", "2.01")).lines[0].debit_account.sifra, "5530");
  assert.equal((await xml(bank, 815, "credit", "Uplata pazara", "100.00")).lines[0].credit_account.sifra, "2419");
  assert.equal((await xml(bank, 816, "debit", "ATM", "50.00")).lines[0].debit_account.sifra, "2430");
  const suggestion = await xml(bank, 817, "debit", "Porez i doprinosi", "200.00", "820-30000-74");
  assert.equal(suggestion.lines[0].debit_account.sifra, "4519");
  assert.equal(suggestion.lines[0].posting_status, "NEEDS_REVIEW");
  const fullNumber = "820" + "30000".padStart(13, "0") + "74";
  assert.equal((await xml(bank, 818, "debit", "Uplata", "5.21", fullNumber)).lines[0].debit_account.sifra, "4519");
  assert.equal((await xml(bank, 819, "credit", "Povrat", "5.21", fullNumber)).lines[0].credit_account, null);
  await remember("Porez i doprinosi", suggestion.lines[0].debit_account);
  const partial = await xml(bank, 820, "debit", "Porez i doprinosi", "200.00", fullNumber);
  assert.equal((await posting.post([partial.id])).posted, 1);
  const payment = await tx.bankStatement.findUniqueOrThrow({ where: { id: partial.id } });
  const lines = await tx.stavkaNaloga.findMany({ where: { nalog_id: payment.journal_id }, include: { firma_konto: true } });
  assert.deepEqual(lines.map(l => [l.firma_konto.sifra, l.duguje.toString(), l.potrazuje.toString()].join("/")).sort(),
    ["2410/0/200", "4519/200/0"]);
  console.log("PASS PU short and padded account, inflow excluded, partial payment debits 4519 once");
  await tx.poslovnaGodina.update({ where: { id: yearId }, data: { zakljucena: true } });
  await save("24101", next.journal_type.id, "godina_zakljucena");
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT bank_schemes");
  console.log("PASS separate bank journals, transfers, duplicate XML, POS net, cash, fees and plan-specific settings and rules");
};
