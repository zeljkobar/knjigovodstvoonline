/* eslint-disable @typescript-eslint/no-require-imports -- rollback-only database integration */
const assert = require("node:assert/strict");

module.exports = async ({ tx, load, scope, args, calc, line, call, actions, docArgs, document, date, emp, income }) => {
  await tx.$executeRawUnsafe("SAVEPOINT payroll_group");
  // Exercise the new chart using the fixture's confirmed payroll period. Keep
  // provisional 2027 posting guards intact. Roll back the calendar with all rows.
  await tx.kontniPlan.update({ where: { id: 1 }, data: { datum_do: date("2025-12-31") } });
  await tx.kontniPlan.update({ where: { id: 2 }, data: { datum_od: date("2026-01-01") } });
  await tx.semaKnjizenja.create({ data: { plan_id: 2, kljuc: "@active", vrijednost: "1" } });
  await tx.firmaBankovniRacun.create({ data: { agencija_id: scope.agencija_id, firma_id: scope.firma_id,
    naziv_banke: "Test", broj_racuna: "111-1-01", glavni: true } });
  await tx.platePrirezStopa.updateMany({ where: { opstina: "FixtureTown" }, data: { prirez_ziro_racun: "222-1-02", djp_sifra: "991" } });
  await tx.plateRadnik.update({ where: { id: emp.id }, data: { tekuci_racun: "333-1-03" } });
  const read = () => tx.plateObracun.findUniqueOrThrow({ where: { id: calc.id } });
  const save = async (invalidi, version, id = calc.id) => call(actions.savePayrollDisabilityContribution, {
    obracun_id: id, invalidi, verzija_obracuna: version ?? (await read()).updated_at.toISOString()
  });
  const doc = () => document.getPayrollDocumentData(docArgs);
  const cents = decimal => decimal.times(100).toNumber();
  const cases = [
    ["REDOVAN_RAD", "5200", "4500"], ["UGOVOR_O_DJELU", "5220", "4651"],
    ["ZAKUP", "5330", "4655"], ["OSTALI_UGOVORI", "5250", "4654"]
  ];
  for (const [category, expense, net] of cases) {
    await tx.$executeRawUnsafe("SAVEPOINT payroll_category");
    const regular = category === "REDOVAN_RAD";
    await tx.plateObracun.update({ where: { id: calc.id }, data: { kategorija: category } });
    const version = (await read()).updated_at.toISOString();
    if (regular) {
      assert.match(await save("-0,01"), /invalidi_iznos/);
      assert.match(await save("2.345"), /invalidi_iznos/);
      assert.match(await save("25,17"), /invalidi_sacuvano/);
      assert.match(await save("13", version), /obracun_zastarjelo/);
      const another = await tx.plateObracun.create({ data: { ...scope, broj: 99, kategorija: category, godina: calc.godina,
        mjesec: calc.mjesec, datum_od: calc.datum_od, datum_do: calc.datum_do, datum_obracuna: calc.datum_obracuna, fond_sati: 176 } });
      assert.match(await save("1", another.updated_at.toISOString(), another.id), /invalidi_duplo/);
      const disabled = await tx.semaKnjizenja.create({ data: { plan_id: 2, kljuc: "PAY.REDOVAN_RAD.POREZ.enabled", vrijednost: "0" } });
      assert.match(await call(actions.postPayrollCalculation, args), /knjizenje_virmani/);
      assert.equal(await tx.nalog.count({ where: { izvorni_dokument_id: calc.id } }), 0);
      await tx.semaKnjizenja.delete({ where: { id: disabled.id } });
    } else {
      assert.match(await save("3"), /invalidi_sema/);
      // Isolate posting from the calculation rules for each contract.
      await tx.plateObracunStavka.update({ where: { id: line.id }, data: {
        neto_cent: 81001, neto_za_isplatu_cent: 81001, porez_cent: 12003, prirez_cent: 1560,
        zaposleni_pio_cent: 5436, zaposleni_zdravstvo_cent: 0, zaposleni_nezaposleni_cent: 0,
        poslodavac_pio_cent: 0, poslodavac_nezaposleni_cent: 0, poslodavac_zdravstvo_cent: 0,
        fond_rada_cent: 0, sindikat_cent: 0, privredna_komora_cent: 0,
        doprinosi_zaposleni_cent: 5436, doprinosi_poslodavac_cent: 0, ukupni_trosak_cent: 100000
      } });
    }
    const before = await doc();
    const preview = await document.buildPayrollPaymentOrders(before);
    const posted = await call(actions.postPayrollCalculation, args);
    assert.match(posted, /obracun_proknjizen/, category + " " + posted);
    const data = await doc();
    assert.equal(data.grouped, true);
    const rows = await tx.stavkaNaloga.findMany({ where: { nalog_id: data.obracun.nalog_id }, include: { firma_konto: true } });
    const payments = await document.buildPayrollPaymentOrders(data);
    assert.deepEqual(payments.invalidOrders, []);
    assert.deepEqual(preview.invalidOrders, []);
    const amounts = orders => orders.map(o => [o.type, o.amountCent]);
    assert.deepEqual(amounts(preview.orders), amounts(payments.orders));
    const credit = rows.filter(r => cents(r.potrazuje) > 0);
    const debit = rows.filter(r => cents(r.duguje) > 0);
    const accountByType = { NET_SALARY: net, SURTAX: "4534", TAX_AND_CONTRIBUTIONS: "4519", UNION: "4695", CHAMBER: "4692" };
    assert.equal(credit.length, payments.orders.length);
    for (const o of payments.orders) {
      const entries = credit.filter(r => r.firma_konto.sifra === accountByType[o.type]);
      assert.equal(entries.length, 1, o.type);
      assert.equal(cents(entries[0].potrazuje), o.amountCent);
    }
    const pu = payments.orders.filter(o => o.recipientAccount === "820-30000-74");
    assert.equal(pu.length, 1);
    assert.equal(pu[0].amountCent, regular ? 2700 + 10000 + 500 + 500 + 200 + 2517 : 12003 + 5436);
    assert.equal(debit.reduce((s, l) => s + cents(l.duguje), 0), regular ? 104038 : 100000);
    assert.equal(credit.reduce((s, l) => s + cents(l.potrazuje), 0), data.totals.ukupniTrosakCent);
    assert.equal(data.totals.ukupniTrosakCent, payments.orders.reduce((s, o) => s + o.amountCent, 0));
    assert(debit.some(l => l.firma_konto.sifra === expense));
    assert.equal(await tx.nalog.count({ where: { ...scope, id: data.obracun.nalog_id, vrsta_naloga: { prefiks: "PL" } } }), 1);
    if (regular) {
      assert.equal(cents(debit.find(l => l.firma_konto.sifra === "5564").duguje), 2517);
      assert.equal(data.totals.netoZaIsplatuCent, 86800);
      assert.match(await save("1"), /obracun_zakljucan/);
      const m4 = load("src/lib/payroll-m4.ts").buildM4Report({ godina: calc.godina, calculations: [data.obracun],
        employees: [emp], categoriesByIncomeTypeId: new Map([[income.id, "ZARADA_OSNOVICA"]]), payments: [] });
      assert.equal(m4.months[calc.mjesec - 1].ukupnoObracunatoCent, pu[0].amountCent);
      const cash = await document.buildPayrollPaymentOrders({ ...data, workers: data.workers.map(w =>
        ({ ...w, employee: { ...w.employee, isplataGotovina: true } })) });
      assert.equal(cash.cashCent, 86800);
      assert.equal(cash.orders.reduce((s, o) => s + o.amountCent, cash.cashCent), data.totals.ukupniTrosakCent);
      const print = load("src/lib/payroll-payment-order-print.ts");
      const original = print.serializePayrollPaymentOrder(pu[0]);
      const [merged] = print.mergeStoredPayrollPaymentOrders([original], [{ ...original, amountCent: 1, recipientAccount: "old", purpose: "Dopuna" }]);
      assert.equal(merged.amountCent, original.amountCent);
      assert.equal(merged.recipientAccount, original.recipientAccount);
      assert.equal(merged.purpose, "Dopuna");
    } else assert.equal(debit.length, 1);
    await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT payroll_category");
    console.log("PASS payroll GL matches payment orders", category, amounts(payments.orders));
  }
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT payroll_group");
};
