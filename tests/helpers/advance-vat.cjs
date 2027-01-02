/* eslint-disable @typescript-eslint/no-require-imports -- Run inside the posting schemes rollback fixture. */
const { randomUUID } = require("node:crypto");
const assert = require("node:assert/strict");
module.exports = async function advanceVat({
  tx,
  load,
  scope,
  user,
  buyer,
  foreign,
  day,
  runAction,
  invoices,
  type,
  firma,
  poslovnaGodina,
}) {
  const ctx = {
    agencijaId: scope.agencija_id,
    firmaId: firma.id,
    poslovnaGodinaId: poslovnaGodina.id,
    userId: user.id,
    userName: user.korisnicko_ime,
  };
  const { finishAdvanceAccounting, materializeAdvanceSettlement } = load(
    "src/lib/advance-invoice-accounting.ts",
  );
  const form = new FormData();
  form.set("potvrda", "DA");
  const pdv = (op, month) =>
    load("src/lib/pdv-period-flow.ts").mutatePdv(
      { agencijaId: ctx.agencijaId, user, firma, poslovnaGodina },
      month,
      op,
      form,
    );
  const book = (mjesec) =>
    tx.kifBook.create({
      data: {
        ...scope,
        racun_vrsta_id: type.id,
        redni_broj: 60 + mjesec,
        mjesec,
        kif_date: day("2027-0" + mjesec + "-28"),
        internal_kif_number: "KIF-AV-" + mjesec,
      },
    });
  const transfer = (b, id) =>
    runAction(
      invoices.importFiscalInvoicesToKif,
      { kif_book_id: b.id, fiscal_invoice_id: id },
      "kif_fiskalni_preuzeti",
    );
  const lines = (nalog_id) =>
    tx.stavkaNaloga.findMany({ where: { nalog_id }, include: { firma_konto: true } });
  const values = (rows) =>
    Object.fromEntries(rows.map((r) => [r.firma_konto.sifra, Number(r.duguje) - Number(r.potrazuje)]));
  const post = async (id, prefix, expected, customer) => {
    const j = await tx.nalog.findUniqueOrThrow({ where: { id } });
    assert.ok(j.sifra.startsWith(prefix), j.sifra);
    const rows = await lines(id);
    assert.deepEqual(values(rows), expected);
    for (const r of rows.filter((r) => ["2020", "2030", "4350"].includes(r.firma_konto.sifra)))
      assert.equal(r.komitent_id, customer.id);
    if (j.status === "DRAFT")
      assert.equal(
        await load("src/lib/post-journal.ts").postJournalInTransaction(
          tx,
          user,
          { ...scope, id, is_deleted: false },
          poslovnaGodina.id,
        ),
        null,
      );
  };
  const advance = async (id, expected, partner = buyer) => {
    const j = await finishAdvanceAccounting(ctx, id);
    assert.equal(j.existing, false);
    assert.equal((await finishAdvanceAccounting(ctx, id)).journalId, j.journalId);
    await post(j.journalId, "AV", expected, partner);
  };
  const create = async (partner, broj, mixed = false) =>
    tx.fiskalniIzlazniRacun.create({
      data: {
        ...scope,
        kupac_id: partner.id,
        broj,
        interni_broj: "QA-AV-" + broj,
        broj_racuna: "QA-AV-" + broj,
        datum_racuna: day("2027-01-10"),
        datum_prometa: day("2027-01-10"),
        vrsta_racuna: "ADVANCE",
        document_type: "INVOICE",
        sales_channel: "OFFICE",
        fiscal_status: "Fiscalized",
        fiscal_api_invoice_id: randomUUID(),
        iic: randomUUID(),
        jikr: randomUUID(),
        fiskalizacija_rezim: "SUMMA",
        fiscal_environment: "Test",
        status: "FINALIZED",
        kif_status: "ACCOUNTING_PENDING",
        ukupno_osnovica: mixed ? 300 : 200,
        ukupno_izlazni_pdv: mixed ? 43 : 42,
        ukupno_sa_pdv: mixed ? 343 : 242,
        poreske_stavke: {
          create: mixed
            ? [7, 15, 21].map((rate) => ({
                vat_rate_code: "R" + rate,
                vat_rate_name: rate + "%",
                vat_rate_percent: rate,
                tax_base: 100,
                output_vat_amount: rate,
                total_with_vat: 100 + rate,
              }))
            : [
                {
                  vat_rate_code: "R21",
                  vat_rate_name: "21%",
                  vat_rate_percent: 21,
                  tax_base: 200,
                  output_vat_amount: 42,
                  total_with_vat: 242,
                },
              ],
        },
      },
    });
  const xmlStatus = async (month) =>
    (
      await load("src/app/api/pdv/xml/route.ts").GET({
        nextUrl: new URL("http://localhost/api/pdv/xml?mjesec=" + month),
      })
    ).status;
  const close = async (month, vat, expected, byRate = [vat, 0, 0]) => {
    await pdv("refresh", month);
    const page = load("src/app/agencija/pdv/kontrole/page.tsx").default;
    const tree = await page({ searchParams: Promise.resolve({ mjesec: String(month) }) });
    const html = await new Response(await require("react-dom/server").renderToReadableStream(tree)).text();
    assert.ok(html.includes("Sva konta su usklađena"), html.slice(-850));
    if (expected[4720]) assert.ok(html.includes("4720"));
    assert.equal(await xmlStatus(month), 200);
    await pdv("post", month);
    const tax = await tx.pdvPrijava.findFirstOrThrow({
      where: { ...scope, pdv_period: { mjesec: month } },
      include: { stavke: true },
    });
    const rows = Object.fromEntries(tax.stavke.map((r) => [r.sifra, Number(r.sistemska_vrijednost)]));
    assert.deepEqual([rows[16], rows[17], rows[18], rows[24], rows[28]], [...byRate, vat, vat]);
    assert.ok(
      load("src/lib/pdv-xml.ts")
        .buildPdvXml(tax.stavke)
        .includes("<Iznos24>" + vat + ".0000"),
    );
    assert.deepEqual(values(await lines(tax.journal_id)), expected);
    await pdv("lock", month);
    return rows[24];
  };
  await tx.$executeRawUnsafe("SAVEPOINT ino_avans");
  await advance((await create(foreign, 64)).id, { 2030: 242, 4350: -200, 4720: -42 }, foreign);
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT ino_avans");
  await tx.$executeRawUnsafe("SAVEPOINT mixed");
  const mixed = await create(buyer, 65, true);
  await advance(mixed.id, { 2020: 343, 4350: -300, 4720: -21, 4730: -7, 4731: -15 });
  await transfer(await book(1), mixed.id);
  await close(1, 43, { 4720: 21, 4730: 7, 4731: 15, 4790: -43 }, [21, 15, 7]);
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT mixed");

  for (const scenario of ["sameMonth", "partial", "full"]) {
    await tx.$executeRawUnsafe("SAVEPOINT scenario");
    const same = scenario === "sameMonth";
    const partial = scenario === "partial";
    const applied = partial ? 121 : 242;
    const vat = partial ? 21 : 42;
    const base = applied - vat;
    const date = same ? "2027-01-14" : "2027-02-04";
    const source = await create(buyer, 65);
    await advance(source.id, { 2020: 242, 4350: -200, 4720: -42 });
    const firstBook = await book(1);
    if (!same) {
      await transfer(firstBook, source.id);
      const january = await close(1, 42, { 4720: 42, 4790: -42 });
      assert.equal(january, 42);
      await assert.rejects(finishAdvanceAccounting(ctx, source.id), /zaključan/);
      await tx.semaKnjizenja.create({
        data: {
          firma_id: firma.id,
          agencija_id: ctx.agencijaId,
          plan_id: 2,
          kljuc: "ADVANCE_INVOICE.vat.21",
          vrijednost: "4740",
        },
      });
    }
    const item = await tx.artikal.findFirstOrThrow({ where: { firma_id: firma.id, sifra: "1" } });
    const sale = await tx.fiskalniIzlazniRacun.create({
      data: {
        ...scope,
        kupac_id: buyer.id,
        broj: 66,
        interni_broj: "QA-66",
        broj_racuna: "QA-66",
        datum_racuna: day(date),
        datum_prometa: day(date),
        ukupno_osnovica: 300,
        ukupno_izlazni_pdv: 63,
        ukupno_sa_pdv: 363,
        stavke: {
          create: {
            artikal_id: item.id,
            redni_broj: 1,
            sifra_artikla: "1",
            naziv_artikla: "QA",
            jedinica_mjere: "kom",
            usluga: true,
            kolicina: 1,
            jedinicna_cijena_bez_pdv: 300,
            jedinicna_cijena_sa_pdv: 363,
            osnovica: 300,
            pdv_iznos: 63,
            ukupno_sa_pdv: 363,
            pdv_stopa_sifra: "R21",
            pdv_stopa_naziv: "21%",
            pdv_stopa_procenat: 21,
          },
        },
      },
    });
    await runAction(
      load("src/app/agencija/robno/izlazne-fakture/actions.ts").finalizeOutgoingInvoice,
      { firma_id: firma.id, faktura_id: sale.id },
      "zavrsena",
    );
    const final = await tx.fiskalniIzlazniRacun.update({
      where: { id: sale.id },
      data: {
        avansni_racun_id: source.id,
        iznos_avansa: applied,
        avans_umanjenje: {
          key: "qa",
          allocations: [],
          status: "Fiscalized",
          remoteId: randomUUID(),
          iic: randomUUID(),
          jikr: randomUUID(),
          qrCodeData: "test",
        },
      },
    });
    await post(final.nalog_id, "IR", { 2020: 363, 61293: -300, 4700: -63 }, buyer);
    const snap = {
      issueDateTime: date + "T12:00:00Z",
      net: String(-base),
      vat: String(-vat),
      gross: String(-applied),
      taxes: [{ rate: "21", base: String(-base), vat: String(-vat), gross: String(-applied) }],
    };
    const offset = await materializeAdvanceSettlement(ctx, sale.id, snap);
    assert.equal(await materializeAdvanceSettlement(ctx, sale.id, snap), offset);
    await advance(offset, { 2020: -applied, 4350: base, 4720: vat });
    if (same) {
      await transfer(firstBook, [sale.id, offset]);
      await assert.rejects(pdv("refresh", 1), /izvornog avansa/);
      await transfer(firstBook, source.id);
      await close(1, 63, { 4700: 63, 4790: -63 });
    } else {
      const feb = await book(2);
      await pdv("refresh", 2);
      await tx.$executeRawUnsafe("SAVEPOINT samo_umanjenje");
      await transfer(feb, offset);
      await assert.rejects(pdv("refresh", 2), /nedostaje odgovarajući konačni/);
      await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT samo_umanjenje");
      await transfer(feb, sale.id);
      await assert.rejects(pdv("refresh", 2), /umanjenje avansa/);
      assert.equal(await xmlStatus(2), 409);
      await transfer(feb, offset);
      assert.equal(await xmlStatus(2), 409);
      const february = await close(2, 63 - vat, { 4700: 63, 4720: -vat, 4790: vat - 63 });
      assert.equal(42 + february, partial ? 84 : 63);
    }
    const ledger = await tx.stavkaNaloga.findMany({
      where: {
        nalog: {
          ...scope,
          status: "POSTED",
          is_deleted: false,
          datum: { gte: day("2027-01-01"), lte: day("2027-02-28") },
        },
      },
      include: { firma_konto: true },
    });
    const balance = (code) =>
      ledger
        .filter((l) => l.firma_konto.sifra === code)
        .reduce((n, l) => n + Number(l.duguje) - Number(l.potrazuje), 0);
    assert.deepEqual(["4350", "4700", "4720", "61293"].map(balance), [partial ? -100 : 0, 0, 0, -300]);
    await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT scenario");
  }
  console.log(
    "PASS AV 2020/2030, 4350 partner, locked January 42 + February IR 63 minus AV 42 = 63 once, XML and original 4720 after scheme change",
  );
};
