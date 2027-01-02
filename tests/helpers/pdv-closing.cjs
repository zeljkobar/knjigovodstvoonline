/* eslint-disable @typescript-eslint/no-require-imports -- Runs in the isolated 2027 posting fixture. */
const assert = require("node:assert/strict");
module.exports = async function checkPdvClosing({ tx, load, scope, user, firma, poslovnaGodina,
  buyer, day, post, execution, regular, expense }) {
  await tx.$executeRawUnsafe("SAVEPOINT pdv_closing");
  const date = day("2027-12-14");
  const context = { agencijaId: scope.agencija_id, user, firma, poslovnaGodina };
  const flow = load("src/lib/pdv-period-flow.ts");
  const run = (op, input = {}) => {
    const form = new FormData();
    for (const [k, v] of Object.entries(input)) form.set(k, String(v));
    return flow.mutatePdv(context, 12, op, form);
  };
  const report = () => tx.pdvPrijava.findFirstOrThrow({
    where: { ...scope, pdv_period: { mjesec: 12 } },
    include: { stavke: true, journal: { include: { stavke: { include: { firma_konto: true } } } } },
  });
  const type = await tx.vrstaNaloga.findUniqueOrThrow({ where: { sifra: "INCOMING_INVOICE" } });
  const rates = [21, 15, 7];
  const advance = await tx.racunVrsta.create({ data: {
    firma_id: firma.id, agencija_id: scope.agencija_id, dokument_tip: "KUF", sifra: "QA_AV", naziv: "Dati avansi",
    vrsta_naloga_id: type.id, kontiranjePravila: { create: [
      { polje_sifra: "UKUPAN_IZNOS", polje_naziv: "Ukupno", smjer: "P", sifra_konta: "4330" },
      ...rates.map((rate, i) => ({ polje_sifra: "PDV_R" + rate, polje_naziv: "Avans " + rate,
        smjer: "D", sifra_konta: ["2720", "2731", "2730"][i], pdv_stopa_sifra: "R" + rate })),
    ] },
  } });
  for (const [index, bookType] of [regular, advance].entries()) {
    const nr = "VAT-CLOSE-" + index;
    const book = await tx.kufBook.create({ data: { ...scope, racun_vrsta_id: bookType.id, redni_broj: 210 + index,
      mjesec: 12, internal_kuf_number: nr, kuf_date: date } });
    await tx.kufEntry.create({ data: { ...scope, kuf_book_id: book.id, dobavljac_id: buyer.id, redni_broj: 210 + index,
      internal_kuf_number: nr, supplier_invoice_number: nr, invoice_date: date, receipt_date: date,
      expense_account_id: expense.id, total_base: 300, total_gross: 343,
      total_input_vat: 43, deductible_vat: 43 - index, non_deductible_vat: index,
      tax_lines: { create: rates.map(n => ({
        vat_rate_code: "R" + n, vat_rate_name: String(n), vat_rate_percent: n, tax_base: 100,
        input_vat_amount: n, deductible_vat_amount: n === 21 ? n - index : n,
        non_deductible_vat_amount: n === 21 ? index : 0, total_with_vat: 100 + n,
      })) },
    } });
    const result = await post({ documentType: "KUF", bookId: book.id, finalize: true }, execution);
    assert.equal(result.ok, true, JSON.stringify(result));
  }
  await run("refresh");
  const initial = await report();
  const values = Object.fromEntries(initial.stavke.map(r => [r.sifra, Number(r.sistemska_vrijednost)]));
  assert.deepEqual([19, 25, 26, 27, 28, 29].map(k => values[k]), [86, 86, 1, 85, 0, 85]);
  const controls = await load("src/app/agencija/pdv/kontrole/page.tsx").default({ searchParams: Promise.resolve({ mjesec: "12" }) });
  const html = await new Response(await require("react-dom/server").renderToReadableStream(controls)).text();
  assert.ok(html.includes("Sva konta su usklađena") && html.includes("2731"));
  const form = Object.fromEntries(initial.stavke.map(r => ["vrijednost_" + r.sifra + "_" + r.kolona, r.sistemska_vrijednost]));
  await run("save", { ...form, vrijednost_21_INPUT: "2,25", vrijednost_22_INPUT: "4,50", razlog: "Dodatne stavke" });
  const edited = await report();
  const xml = load("src/lib/pdv-xml.ts").buildPdvXml(edited.stavke);
  for (const tag of ["21A", "21B", "24"]) assert.ok(xml.includes("<Iznos" + tag + ">2.2500"));
  assert.equal(Number(edited.credit_vat), 89.5);
  await assert.rejects(run("post"), /Ino usluge/);
  assert.equal((await report()).journal_id, null);

  // A manual amount must be backed by a matching posted balance.
  await tx.$executeRawUnsafe("SAVEPOINT pdv_optional");
  const options = [["FOREIGN_OUTPUT", "4760"], ["FOREIGN_INPUT", "2760"], ["PAUSAL_VAT", "2770"]];
  const ids = [];
  for (const [key, code] of options) {
    await tx.semaKnjizenja.create({ data: { plan_id: 2, firma_id: firma.id, agencija_id: scope.agencija_id,
      kljuc: "PDV." + key, vrijednost: code } });
    ids.push((await load("src/lib/chart-period.ts").postingAccount(tx, firma.id, code, date)).id);
  }
  await assert.rejects(run("post"), /glavnom knjigom/);
  const manual = await tx.vrstaNaloga.findUniqueOrThrow({ where: { sifra: "MANUAL" } });
  await tx.nalog.create({ data: { ...scope, status: "POSTED", datum: date, vrsta_naloga_id: manual.id, broj: 812,
    stavke: { create: [
      { redni_broj: 1, konto_id: ids[0], potrazuje: "2.25" },
      { redni_broj: 2, konto_id: ids[1], duguje: "2.25" },
      { redni_broj: 3, konto_id: ids[2], duguje: "4.50" },
      { redni_broj: 4, konto_id: expense.id, potrazuje: "4.50" },
    ] } } });
  await run("post");
  const optional = (await report()).journal.stavke;
  assert.deepEqual(ids.map(id => optional.find(l => l.konto_id === id)).map(l => Number(l.duguje) - Number(l.potrazuje)),
    [2.25, -2.25, -4.5]);
  assert.equal(Number(optional.find(l => l.firma_konto.sifra === "4790").duguje), 89.5);
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT pdv_optional");
  await run("refresh");
  await run("post");
  const { journal } = await report();
  assert.match(journal.sifra, /^PDV-2027-/);
  assert.equal(journal.status, "POSTED");
  assert.equal(journal.stavke.length, 7);
  assert.deepEqual(Object.fromEntries(journal.stavke.map(l => [l.firma_konto.sifra, Number(l.duguje) - Number(l.potrazuje)])),
    { 2700: -21, 2711: -15, 2710: -7, 2720: -20, 2731: -15, 2730: -7, 4790: 85 });
  const balances = await tx.stavkaNaloga.groupBy({ by: ["konto_id"], where: {
    nalog: { ...scope, is_deleted: false, status: "POSTED", datum: { gte: day("2027-12-01") } },
    konto_id: { in: journal.stavke.filter(l => l.firma_konto.sifra !== "4790").map(l => l.konto_id) },
  }, _sum: { duguje: true, potrazuje: true } });
  assert.equal(balances.length, 6);
  for (const r of balances) assert.equal(Number(r._sum.duguje), Number(r._sum.potrazuje));
  await assert.rejects(run("post"), /proknjižena/);
  await run("lock", { potvrda: "DA" });
  await run("reopen", { potvrda: "DA", razlog: "Kontrola ponovnog knjiženja" });
  await run("refresh");
  await run("post");
  assert.notEqual((await report()).journal_id, journal.id);
  assert.equal(await tx.nalog.count({ where: { ...scope, source_type: "PDV_RETURN", izvorni_dokument_id: initial.id, is_deleted: false } }), 1);
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT pdv_closing");
  console.log("PASS PDV KUF + supplier advances 21/15/7, non-deductible VAT, 6 zero balances, 4790 credit, controls, XML, lock, reopen");
};
