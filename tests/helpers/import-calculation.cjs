/* eslint-disable @typescript-eslint/no-require-imports -- DB fixture */
const assert = require("node:assert/strict");
module.exports = async function check({
  tx,
  load,
  scope,
  user,
  buyer,
  foreign,
  day,
  runAction,
  invoices,
  rate,
  type,
  firma,
  poslovnaGodina,
}) {
  const calc = load("src/app/agencija/robno/kalkulacije/actions.ts");
  const logic = load("src/lib/import-calculation.ts");
  const item = await tx.artikal.findFirstOrThrow({ where: { firma_id: firma.id, sifra: "1" } });
  await tx.artikal.update({ where: { id: item.id }, data: { pdv_stopa_id: rate.id } });
  const other = await tx.komitent.create({
    data: { naziv: "Ino 2", scope: "AGENCY", agencija_id: scope.agencija_id, is_foreign: true },
  });
  const date = "2027-02-12";
  const book = await tx.kufBook.create({
    data: {
      ...scope,
      racun_vrsta_id: type.id,
      redni_broj: 72,
      mjesec: 2,
      internal_kuf_number: "UK2",
      kuf_date: day(date),
    },
  });
  const render = async (file, params = {}, searchParams = {}) => {
    const tree = await load(file).default({
      params: Promise.resolve(params),
      searchParams: Promise.resolve(searchParams),
    });
    return new Response(await require("react-dom/server").renderToReadableStream(tree)).text();
  };
  const page = "src/app/agencija/robno/uvozne-kalkulacije/page.tsx";
  const pdv = (op) =>
    load("src/lib/pdv-period-flow.ts").mutatePdv(
      { agencijaId: scope.agencija_id, user, firma, poslovnaGodina },
      2,
      op,
      new FormData(),
    );
  for (const mode of ["vp", "mp", "expense", "non"]) {
    await tx.$executeRawUnsafe("SAVEPOINT uk_case");
    const payer = mode !== "non",
      retail = mode === "mp" || mode === "non",
      capitalize = mode === "vp" || mode === "mp",
      stock = capitalize ? 313 : payer ? 303 : 346;
    await tx.firma.update({ where: { id: firma.id }, data: { pdv_obveznik: payer } });
    const wh = await tx.magacin.create({
      data: {
        firma_id: firma.id,
        agencija_id: scope.agencija_id,
        sifra: "UK",
        naziv: "UK",
        tip_prodaje: retail ? "RETAIL" : "WHOLESALE",
      },
    });
    const bill = (supplier, number, price, duty) => ({
      ...logic.newImportBill(),
      supplier,
      number,
      date: "2027-01-30",
      total: price,
      lines: [{ item: item.id, qty: "1", sale: "242", price, duty }],
    });
    const f = {
      ...logic.newDeclaration(),
      date,
      jciDate: date,
      warehouse: wh.id,
      jci: "JCI-1",
      duty: "10",
      base: "310",
      transport: "3",
      vat21: "21",
      vat15: "15",
      vat7: "7",
      allocation: mode === "mp" ? "MANUAL" : "AUTO",
      creditor: retail ? "SPEDITER" : "CARINA",
      forwarder: retail ? buyer.id : "",
      treatment: capitalize ? "STOCK" : "EXPENSE",
      bills: [
        bill(foreign.id, "F1", "100", "10"),
        { ...bill(other.id, "F2", "250", "0"), currency: "USD", rate: "0,8" },
      ],
    };
    if (mode === "vp") {
      const cents = logic.computeImport(
        {
          ...f,
          duty: "0.01",
          transport: "0.02",
          base: "3.01",
          bills: ["1", "2", "3"].map((n) => bill(foreign.id, n, "1", "")),
        },
        [{ id: item.id, label: "Roba", rate: "21" }],
        true,
      );
      assert.equal(cents.stock, 303n);
      assert.equal(
        cents.lines.reduce((s, x) => s + x.assigned, 0n),
        1n,
      );
      assert.equal(
        cents.lines.reduce((s, x) => s + x.cost, 0n),
        2n,
      );
    }
    const save = async (data = f, doc = null) => {
      const form = new FormData();
      form.set("firma_id", firma.id);
      form.set("godina", poslovnaGodina.id);
      form.set("document", JSON.stringify(data));
      if (doc) {
        form.set("id", doc.id);
        form.set("version", doc.updated_at.toISOString());
      }
      try {
        return await calc.saveImportCalculation("", form);
      } catch (e) {
        if (!e.url) throw e;
        return e.url;
      }
    };
    assert.match(await save({ ...f, allocation: "MANUAL", treatment: "STOCK", duty: "11" }), /Ručna/);
    assert.match(await save({ ...f, bills: [f.bills[0], f.bills[0]] }), /dva puta/);
    assert.match(await save({ ...f, bills: [{ ...f.bills[0], supplier: buyer.id }] }), /ino dobavljača/);
    assert.match(await save(), /poruka=sacuvana/);
    assert.match(await save(), /već postoji/);
    const read = () =>
      tx.kalkulacija.findFirstOrThrow({
        where: { ...scope, tip: "IMPORT" },
        include: { stavke: { orderBy: { redni_broj: "asc" } } },
      });
    let doc = await read();
    assert.match(await save(f, doc), /poruka=sacuvana/);
    doc = await read();
    assert.equal(Number(doc.ukupno_nabavna_vrijednost), stock);
    if (mode === "mp")
      assert.deepEqual(
        doc.stavke.map((r) => Number(r.nabavna_vrijednost)),
        [111, 202],
      );
    if (mode === "vp") {
      assert.match(await render(page, {}, { nova: "1" }), /Dodaj fakturu/);
      assert.match(await render(page, {}, { id: doc.id }), /Završi uvoznu kalkulaciju/);
      const print = await render("src/app/stampa/robno/kalkulacije/[id]/page.tsx", { id: doc.id });
      assert.match(print, /JCI-1/);
      assert.match(print, /USD/);
      assert.match(print, /Ino 2/);
    }
    const form = { firma_id: firma.id, kalkulacija_id: doc.id, version: doc.updated_at.toISOString() };
    await runAction(
      calc.postCalculation,
      { ...form, version: "stale" },
      encodeURIComponent("Nacrt je promijenjen"),
    );
    assert.equal(await tx.nalog.count({ where: { izvorni_dokument_id: doc.id } }), 0);
    await runAction(calc.postCalculation, form, "zavrsena");
    await runAction(calc.postCalculation, form, "nije_nacrt");
    doc = await read();
    const j = await tx.nalog.findFirstOrThrow({
      where: { ...scope, id: doc.nalog_id },
      include: { stavke: { include: { firma_konto: true } } },
    });
    assert.match(j.sifra, /^UK/);
    const grouped = {};
    for (const l of j.stavke) {
      const code = l.firma_konto.sifra;
      grouped[code] = (grouped[code] || 0) + Number(l.duguje) - Number(l.potrazuje);
    }
    assert.deepEqual(grouped, {
      4340: -300,
      1300: -3,
      [retail ? "4330" : "4823"]: -53,
      ...(payer ? { 2740: 21, 2751: 15, 2750: 7 } : {}),
      ...(!capitalize ? { 5556: 10 } : {}),
      ...(retail ? { 1340: 484, 1349: payer ? -87 : -138, ...(payer ? { 1344: -84 } : {}) } : { 1320: stock }),
    });
    assert.deepEqual(
      j.stavke
        .filter((l) => l.firma_konto.sifra === "4340")
        .map((l) => [l.komitent_id, Number(l.potrazuje)])
        .sort(),
      [
        [foreign.id, 100],
        [other.id, 200],
      ].sort(),
    );
    assert.equal(
      j.stavke.find((l) => l.firma_konto.sifra === (retail ? "4330" : "4823")).komitent_id,
      retail ? buyer.id : null,
    );
    const state = () => tx.stanjeZaliha.findFirstOrThrow({ where: { ...scope, magacin_id: wh.id } });
    assert.equal(Number((await state()).nabavna_vrijednost), stock);
    assert.equal(
      await load("src/lib/post-journal.ts").postJournalInTransaction(
        tx,
        user,
        { ...scope, id: j.id, is_deleted: false },
        poslovnaGodina.id,
      ),
      null,
    );
    if (mode === "vp") {
      assert.match(await render(page, {}, { id: doc.id }), /Čeka prenos u KUF/);
      assert.match(await render(page), /JCI-1/);
    }
    const move = { kuf_book_id: book.id, calculation_id: [doc.id] };
    const wrong = await tx.kufBook.create({
      data: {
        ...scope,
        racun_vrsta_id: type.id,
        redni_broj: 73,
        mjesec: 1,
        internal_kuf_number: "UK1",
        kuf_date: day("2027-01-31"),
      },
    });
    await runAction(
      invoices.importCalculationsToKuf,
      { ...move, kuf_book_id: wrong.id },
      "kuf_kalkulacije_mjesec",
    );
    assert.equal(await tx.kufEntry.count({ where: { journal_id: j.id } }), 0);
    await runAction(invoices.importCalculationsToKuf, move, "kuf_kalkulacije_preuzete");
    await runAction(invoices.importCalculationsToKuf, move, "kuf_kalkulacije_greska");
    const entries = await tx.kufEntry.findMany({ where: { ...scope, journal_id: j.id, is_deleted: false } });
    assert.equal(entries.length, 2);
    assert.deepEqual(entries.map((e) => Number(e.total_gross)).sort(), [100, 200]);
    assert.ok(
      entries.every((e) => e.customs_declaration_number === "JCI-1" && e.posting_mode === "SOURCE_DOCUMENT"),
    );
    for (const [key, v] of Object.entries({
      customs_vat_amount: 43,
      goods_value: 300,
      customs_duty_amount: 10,
      total_base: 310,
      deductible_vat: payer ? 43 : 0,
      carinski_pdv_7: 7,
      carinski_pdv_15: 15,
    }))
      assert.equal(
        entries.reduce((s, e) => s + Math.round(100 * Number(e[key])), 0),
        100 * v,
        key,
      );
    await tx.$executeRawUnsafe("SAVEPOINT uk_return");
    await require("./return-uk.cjs")({
      tx,
      load,
      scope,
      user,
      day,
      firma,
      poslovnaGodina,
      mode,
      doc,
      entries,
      other,
      book,
      item,
      wh,
      state,
      retail,
      payer,
    });
    await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT uk_return");
    if (mode === "mp") {
      await tx.$executeRawUnsafe("SAVEPOINT uk_purge");
      await load("src/lib/company-purge.ts").purgeCompanyData(tx, {
        agencijaId: scope.agencija_id,
        firmaId: firma.id,
        potvrdaNaziva: firma.naziv,
        korisnikId: user.id,
      });
      assert.equal(await tx.kalkulacija.count({ where: { firma_id: firma.id } }), 0);
      assert.equal(await tx.stavkaKalkulacije.count({ where: { kalkulacija_id: doc.id } }), 0);
      assert.equal(await tx.kufEntry.count({ where: { firma_id: firma.id } }), 0);
      await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT uk_purge");
    }
    if (payer) {
      await tx.$executeRawUnsafe("SAVEPOINT uk_tax");
      await pdv("refresh");
      await pdv("post");
      const tax = await tx.pdvPrijava.findFirstOrThrow({
        where: { ...scope, pdv_period: { mjesec: 2 } },
        include: { stavke: true },
      });
      assert.equal(Number(tax.stavke.find((r) => r.sifra === "20").sistemska_vrijednost), 43);
      const lock = new FormData();
      lock.set("potvrda", "DA");
      await load("src/lib/pdv-period-flow.ts").mutatePdv(
        { agencijaId: scope.agencija_id, user, firma, poslovnaGodina },
        2,
        "lock",
        lock,
      );
      await runAction(
        calc.deleteCalculation,
        { ...form, delete_reason: "test", potvrda_brisanja: "on" },
        encodeURIComponent("PDV period je zaključan"),
      );
      assert.match(
        await save({
          ...f,
          jci: "locked",
          bills: f.bills.map((b) => ({ ...b, number: "locked-" + b.number })),
        }),
        /zaključavanje/,
      );
      await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT uk_tax");
    }
    await runAction(
      calc.deleteCalculation,
      { ...form, delete_reason: "Test brisanja", potvrda_brisanja: "on" },
      "obrisana",
    );
    assert.equal(await tx.kufEntry.count({ where: { journal_id: j.id, is_deleted: false } }), 0);
    assert.equal(Number((await state()).nabavna_vrijednost), 0);
    assert.equal((await tx.nalog.findUniqueOrThrow({ where: { id: j.id } })).is_deleted, true);
    await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT uk_case");
  }
  for (const payer of [true, false]) {
    await tx.$executeRawUnsafe("SAVEPOINT domestic_case");
    await tx.firma.update({ where: { id: firma.id }, data: { pdv_obveznik: payer } });
    const wh = await tx.magacin.create({
      data: {
        agencija_id: scope.agencija_id,
        firma_id: firma.id,
        sifra: "KAL",
        naziv: "Domaća",
        tip_prodaje: "RETAIL",
      },
    });
    await runAction(
      calc.createCalculation,
      {
        firma_id: firma.id,
        magacin_id: wh.id,
        dobavljac_id: buyer.id,
        broj_racuna_dobavljaca: "K1",
        datum_racuna_dobavljaca: date,
        datum_kalkulacije: date,
        tip_prodaje: "RETAIL",
      },
      "kreirana",
    );
    const doc = await tx.kalkulacija.findFirstOrThrow({ where: { ...scope, magacin_id: wh.id } });
    const ref = { firma_id: firma.id, kalkulacija_id: doc.id };
    await runAction(
      calc.addCalculationLine,
      {
        ...ref,
        artikal_id: item.id,
        kolicina: "1",
        fakturna_cijena: "100",
        prodajna_cijena_sa_pdv: "181.50",
      },
      "stavka_dodata",
    );
    await runAction(calc.addDependentCost, { ...ref, vrsta: "PREVOZ", iznos: "10" }, "trosak_dodat");
    await runAction(calc.postCalculation, ref, "zavrsena");
    const journal = await tx.nalog.findFirstOrThrow({
      where: { ...scope, izvorni_dokument_id: doc.id },
      include: { stavke: { include: { firma_konto: true } } },
    });
    const values = Object.fromEntries(
      journal.stavke.map((l) => [l.firma_konto.sifra, Number(l.duguje) - Number(l.potrazuje)]),
    );
    assert.deepEqual(values, {
      1340: 181.5,
      4330: -121,
      1300: -10,
      1349: payer ? -40 : -50.5,
      ...(payer ? { 1344: -31.5, 2700: 21 } : {}),
    });
    const state = await tx.stanjeZaliha.findFirstOrThrow({ where: { ...scope, magacin_id: wh.id } });
    assert.equal(Number(state.ukalkulisani_pdv), payer ? 31.5 : 0);
    assert.equal(Number(state.nabavna_vrijednost), payer ? 110 : 131);
    await runAction(
      invoices.importCalculationsToKuf,
      { kuf_book_id: book.id, calculation_id: doc.id },
      "kuf_kalkulacije_preuzete",
    );
    assert.equal(await tx.kufEntry.count({ where: { journal_id: journal.id } }), 1);
    await require("./return-domestic.cjs")({
      tx,
      load,
      scope,
      user,
      day,
      firma,
      poslovnaGodina,
      doc,
      book,
      item,
      wh,
      payer,
      rate,
      buyer,
      journal,
      runAction,
      calc,
    });
    await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT domestic_case");
  }
  console.log("PASS KAL 1300, domestic MP VAT/non-VAT, KUF, UK draft and print, stale posting and locked month");
  console.log(
    "PASS UK multiple currencies, JCI once, 3 rates, automatic/manual, 5556, 1300, 4823, 4330, MP/VP, non-VAT, GL, KUF, PDV, reversal",
  );
};
