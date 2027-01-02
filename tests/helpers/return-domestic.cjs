/* eslint-disable @typescript-eslint/no-require-imports -- DB fixture */
const assert = require("node:assert/strict");
const { transactionProxy } = require("./source-loader.cjs");
module.exports = async function ({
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
}) {
  const c = { userId: user.id, agencyId: scope.agencija_id, companyId: firma.id, yearId: poslovnaGodina.id };
  const api = load("src/lib/supplier-return-service.ts");
  const reverse = load("src/lib/supplier-return-reversal.ts").reverseSupplierReturn;
  const atomic = (fn) => transactionProxy(tx).$transaction(fn);
  const source = await tx.kufEntry.findFirstOrThrow({ where: { journal_id: journal.id } });
  const march = await tx.kufBook.create({
    data: {
      ...scope,
      racun_vrsta_id: book.racun_vrsta_id,
      mjesec: 3,
      kuf_date: day("2027-03-31"),
      redni_broj: 87,
      internal_kuf_number: "RET-3",
    },
  });
  const header = {
    date: day("2027-03-10"),
    warehouseId: wh.id,
    supplierId: buyer.id,
    calculationId: doc.id,
    originalKufId: null,
    bookId: march.id,
    creditNumber: "ST-1",
    note: null,
  };
  const ledger = load("src/lib/ledger-totals.ts");
  const filter = {
    agency: c.agencyId,
    company: c.companyId,
    year: c.yearId,
    dateFrom: day("2027-03-01"),
    dateTo: day("2027-03-31"),
  };
  const values = async () =>
    Object.fromEntries((await ledger.ledgerTotals(filter, tx)).map((l) => [l.sifra, [l.duguje, l.potrazuje]]));
  if (payer) {
    await tx.$executeRawUnsafe("SAVEPOINT mixed");
    const warehouse = await tx.magacin.create({
      data: { firma_id: firma.id, agencija_id: c.agencyId, sifra: "POV", naziv: "POV", tip_prodaje: "WHOLESALE" },
    });
    const id = await atomic((t) =>
      api.saveReturnHeader(t, c, { ...header, calculationId: null, warehouseId: warehouse.id }),
    );
    for (const percent of [21, 15, 7, 0]) {
      const tax = await tx.pdvStopa.findFirstOrThrow({ where: { agencija_id: c.agencyId, procenat: percent } });
      const goods = await tx.artikal.create({
        data: {
          firma_id: firma.id,
          agencija_id: c.agencyId,
          sifra: "ST-" + percent,
          naziv: "POV",
          jedinica_mjere_id: item.jedinica_mjere_id,
          pdv_stopa_id: tax.id,
        },
      });
      await tx.stanjeZaliha.create({
        data: {
          ...scope,
          magacin_id: warehouse.id,
          artikal_id: goods.id,
          kolicina: 1,
          nabavna_vrijednost: 100,
          prosjecna_nabavna_cijena: 100,
        },
      });
      await atomic((t) =>
        api.saveReturnLine(t, c, id, {
          itemId: goods.id,
          quantity: 1000n,
          creditPrice: 1000000n,
          vatRateId: tax.id,
          calculationLineId: null,
        }),
      );
    }
    await atomic((t) => api.postSupplierReturn(t, c, id));
    assert.deepEqual(await values(), {
      4330: [0, -44300],
      1320: [-40000, 0],
      2700: [-2100, 0],
      2711: [-1500, 0],
      2710: [-700, 0],
    });
    const kuf = await tx.kufEntry.findFirstOrThrow({ where: { source_id: id }, include: { tax_lines: true } });
    assert.equal(kuf.tax_lines.length, 4);
    assert.equal(Number(kuf.deductible_vat), -43);
    const pdv = (op) =>
      load("src/lib/pdv-period-flow.ts").mutatePdv(
        { agencijaId: c.agencyId, user, firma, poslovnaGodina },
        3,
        op,
        new FormData(),
      );
    await pdv("refresh");
    await pdv("post");
    await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT mixed");
    console.log("PASS POV 21/15/7/0 with no differences, wholesale credit and VAT posting");
  }
  for (const ded of payer ? [21, 10.5, 0] : [0]) {
    await tx.$executeRawUnsafe("SAVEPOINT partial");
    if (payer && ded !== 21) {
      const tax = { deductible_vat: ded, non_deductible_vat: 21 - ded };
      await tx.kufEntry.update({ where: { id: source.id }, data: tax });
      await tx.kufEntryTaxLine.updateMany({
        where: { kuf_entry_id: source.id },
        data: { deductible_vat_amount: ded, non_deductible_vat_amount: 21 - ded },
      });
    }
    const id = await atomic((t) => api.saveReturnHeader(t, c, header));
    const line = {
      itemId: item.id,
      quantity: 1000n,
      creditPrice: 1000000n,
      vatRateId: rate.id,
      calculationLineId: null,
    };
    await atomic((t) => api.saveReturnLine(t, c, id, line));
    let token;
    await assert.rejects(
      atomic((t) => api.postSupplierReturn(t, c, id)),
      (e) => {
        if (!e.confirmation) throw e;
        token = e.confirmation;
        return true;
      },
    );
    await atomic((t) => api.postSupplierReturn(t, c, id, token));
    const pov = await tx.povratDobavljacu.findUniqueOrThrow({ where: { id }, include: { kuf_entry: true } });
    assert.equal(pov.originalni_kuf_id, source.id);
    assert.equal(Number(pov.kuf_entry.deductible_vat), -ded || 0);
    assert.equal(Number(pov.kuf_entry.non_deductible_vat), ded - 21);
    const totals = await values();
    assert.deepEqual(totals[4330], [0, -12100]);
    assert.deepEqual(totals[1340], [-18150, 0]);
    assert.deepEqual(totals[1349], [0, payer ? -4000 : -5050]);
    if (payer) assert.deepEqual(totals[1344], [0, -3150]);
    if (ded) assert.deepEqual(totals[2700], [-ded * 100, 0]);
    else assert.ok(!totals[2700]);
    if (!payer || ded === 21) assert.deepEqual(totals[5799], [1000, 0]);
    else assert.deepEqual(totals[6790], [0, (11 - ded) * 100]);
    const partner = (await ledger.partnerTotals({ ...filter, codes: ["4330"] })).find(
      (l) => l.partnerId === buyer.id,
    );
    assert.equal(partner.credit, -12100);
    assert.equal(partner.debit, 0);
    if (payer) {
      await tx.$executeRawUnsafe("SAVEPOINT march_pdv");
      const pdv = (op) =>
        load("src/lib/pdv-period-flow.ts").mutatePdv(
          { agencijaId: c.agencyId, user, firma, poslovnaGodina },
          3,
          op,
          new FormData(),
        );
      await pdv("refresh");
      if (ded) await pdv("post");
      const tax = await tx.pdvPrijava.findFirstOrThrow({
        where: { ...scope, pdv_period: { mjesec: 3 } },
        include: { stavke: true },
      });
      assert.equal(Number(tax.stavke.find((r) => r.sifra === "27").sistemska_vrijednost), -ded || 0);
      await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT march_pdv");
    }
    const id2 = await atomic((t) => api.saveReturnHeader(t, c, { ...header, creditNumber: "ST-2" }));
    await atomic((t) => api.saveReturnLine(t, c, id2, line));
    await assert.rejects(
      atomic((t) => api.postSupplierReturn(t, c, id2)),
      /preostalu osnovicu/,
    );
    await atomic((t) => api.deleteReturnDraft(t, c, id2));
    await atomic((t) => reverse(t, c, id, "Test brisanja"));
    assert.deepEqual(await values(), {});
    await assert.rejects(
      atomic((t) => reverse(t, c, id, "Test brisanja")),
      /već obrisan/,
    );
    const stock = await tx.stanjeZaliha.findFirstOrThrow({ where: { ...scope, magacin_id: wh.id } });
    assert.equal(Number(stock.kolicina), 1);
    assert.equal(Number(stock.nabavna_vrijednost), payer ? 110 : 131);
    assert.equal(Number(stock.maloprodajna_vrijednost), 181.5);
    assert.equal(Number(stock.ukalkulisani_pdv), payer ? 31.5 : 0);
    await runAction(
      calc.deleteCalculation,
      { firma_id: firma.id, kalkulacija_id: doc.id, delete_reason: "Test", potvrda_brisanja: "on" },
      "obrisana",
    );
    await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT partial");
  }
  console.log(
    "PASS exact red POV, partner and trial balance, partial VAT and credit cap, reversal and KAL removal",
    payer,
  );
};
