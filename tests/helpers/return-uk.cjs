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
}) {
  const c = { userId: user.id, agencyId: scope.agencija_id, companyId: firma.id, yearId: poslovnaGodina.id };
  const api = load("src/lib/supplier-return-service.ts");
  const reverse = load("src/lib/supplier-return-reversal.ts").reverseSupplierReturn;
  const atomic = (fn) => transactionProxy(tx).$transaction(fn);
  const source = entries.find((e) => e.dobavljac_id === other.id);
  const credit = {
    date: day("2027-03-10"),
    warehouseId: wh.id,
    supplierId: other.id,
    calculationId: doc.id,
    originalKufId: source.id,
    bookId: book.id,
    creditNumber: "ST-1",
    note: null,
  };
  const correction = {
    number: "JCI-ISPRAVKA",
    date: "2027-03-10",
    base: "100",
    duty: mode === "mp" ? "0" : "4",
    vat21: "2.10",
    vat15: "1.50",
    vat7: "0.70",
  };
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
  await assert.rejects(
    atomic((t) => api.saveReturnHeader(t, c, credit)),
    /mjesecu povrata/,
  );
  credit.bookId = march.id;
  if (!(await tx.pdvStopa.count({ where: { agencija_id: c.agencyId, procenat: 0 } })))
    await tx.pdvStopa.create({ data: { agencija_id: c.agencyId, procenat: 0, sifra: "ZERO", naziv: "0%" } });
  const id = await atomic((t) => api.saveReturnHeader(t, c, credit));
  const old = await state();
  await tx.$executeRawUnsafe("SAVEPOINT wrong_line");
  await atomic((t) =>
    api.saveReturnLine(t, c, id, {
      itemId: item.id,
      quantity: 1000n,
      creditPrice: 1000000n,
      calculationLineId: doc.stavke[0].id,
    }),
  );
  await assert.rejects(
    atomic((t) => api.postSupplierReturn(t, c, id)),
    /ne pripada izabranoj ino fakturi/,
  );
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT wrong_line");
  await atomic((t) =>
    api.saveReturnLine(t, c, id, {
      itemId: item.id,
      quantity: 1000n,
      creditPrice: 1000000n,
      calculationLineId: doc.stavke[1].id,
    }),
  );
  async function post() {
    let token;
    await assert.rejects(
      atomic((t) => api.postSupplierReturn(t, c, id)),
      (e) => {
        if (!e.confirmation) throw e;
        token = e.confirmation;
        return true;
      },
    );
    assert.equal((await state()).kolicina.toString(), old.kolicina.toString());
    await atomic((t) => api.postSupplierReturn(t, c, id, token));
    const pov = await tx.povratDobavljacu.findUniqueOrThrow({
      where: { id },
      include: { nalog: { include: { stavke: { include: { firma_konto: true } } } }, kuf_entry: true },
    });
    const lines = Object.fromEntries(
      pov.nalog.stavke.map((l) => [l.firma_konto.sifra, [Number(l.duguje), Number(l.potrazuje)]]),
    );
    assert.deepEqual(lines[4340], [0, -100]);
    assert.equal(Number(pov.kuf_entry.total_gross), -100);
    assert.equal(pov.nalog.stavke.find((l) => l.firma_konto.sifra === "4340").komitent_id, other.id);
    assert.equal(Number((await state()).kolicina), Number(old.kolicina) - 1);
    assert.ok(lines[5799][0] > 0);
    assert.ok(lines[retail ? 1340 : 1320][0] < 0);
    if (retail) assert.ok(lines[1349][1] < 0);
    return { pov, lines };
  }
  await tx.$executeRawUnsafe("SAVEPOINT only_invoice");
  const plain = await post();
  assert.equal(Number(plain.pov.kuf_entry.customs_vat_amount), 0);
  for (const code of [4823, 4330, 2740, 2751, 2750, 5556]) assert.equal(plain.lines[code], undefined);
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT only_invoice");
  await atomic((t) => api.saveReturnHeader(t, c, { ...credit, correction: { ...correction, vat7: "999" } }, id));
  await assert.rejects(
    atomic((t) => api.postSupplierReturn(t, c, id)),
    /preostale iznose/,
  );
  await atomic((t) => api.saveReturnHeader(t, c, { ...credit, correction }, id));
  const { pov, lines } = await post();
  assert.deepEqual(lines[retail ? 4330 : 4823], [0, mode === "mp" ? -4.3 : -8.3]);
  assert.equal(Number(pov.kuf_entry.customs_vat_amount), -4.3);
  assert.equal(Number(pov.kuf_entry.deductible_vat), payer ? -4.3 : 0);
  if (mode === "expense" || !payer) assert.deepEqual(lines[5556], [-4, 0]);
  else assert.equal(lines[5556], undefined);
  if (payer) {
    for (const [code, v] of [
      [2740, 2.1],
      [2751, 1.5],
      [2750, 0.7],
    ])
      assert.deepEqual(lines[code], [-v, 0]);
    await tx.$executeRawUnsafe("SAVEPOINT ret_vat");
    const pdv = (op) =>
      load("src/lib/pdv-period-flow.ts").mutatePdv(
        { agencijaId: c.agencyId, user, firma, poslovnaGodina },
        3,
        op,
        new FormData(),
      );
    await pdv("refresh");
    await pdv("post");
    const tax = await tx.pdvPrijava.findFirstOrThrow({
      where: { ...scope, pdv_period: { mjesec: 3 } },
      include: { stavke: true },
    });
    assert.equal(Number(tax.stavke.find((r) => r.sifra === "20").sistemska_vrijednost), -4.3);
    await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT ret_vat");
  } else assert.equal(lines[2740], undefined);
  await atomic((t) => reverse(t, c, id, "Poništavanje"));
  assert.equal(Number((await state()).nabavna_vrijednost), Number(old.nabavna_vrijednost));
  assert.equal(await tx.kufEntry.count({ where: { journal_id: doc.nalog_id, is_deleted: false } }), 2);
  assert.ok((await tx.nalog.findUniqueOrThrow({ where: { id: pov.nalog_id } })).is_deleted);
  console.log("PASS UK to red POV, second invoice, no correction + customs, separate months and reversal", mode);
};
