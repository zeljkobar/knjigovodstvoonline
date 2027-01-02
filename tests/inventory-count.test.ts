import assert from "node:assert/strict";
import test from "node:test";
import { calculateInventoryCountAdjustment } from "../src/lib/inventory-count";

const book = {
  quantityMilli: BigInt(10000),
  averageCostTenThousand: BigInt(25000),
  costCents: BigInt(2500),
  retailCents: BigInt(4000),
  marginCents: BigInt(1200),
  includedVatCents: BigInt(300),
};

test("manjak skida proporcionalne količinske i vrijednosne komponente", () => {
  const result = calculateInventoryCountAdjustment({ book, actualQuantityMilli: BigInt(6000) });
  assert.equal(result.kind, "SHORTAGE");
  assert.equal(result.differenceMilli, BigInt(-4000));
  assert.equal(result.costCents, BigInt(1000));
  assert.equal(result.retailCents, BigInt(1600));
});

test("višak koristi prosječnu cijenu i postojeću strukturu prodajne vrijednosti", () => {
  const result = calculateInventoryCountAdjustment({ book, actualQuantityMilli: BigInt(12000) });
  assert.equal(result.kind, "SURPLUS");
  assert.equal(result.costCents, BigInt(500));
  assert.equal(result.retailCents, BigInt(800));
  assert.equal(result.includedVatCents, BigInt(60));
});

test("višak na nultom stanju zahtijeva ručnu cijenu", () => {
  const empty = {
    quantityMilli: BigInt(0),
    averageCostTenThousand: BigInt(0),
    costCents: BigInt(0),
    retailCents: BigInt(0),
    marginCents: BigInt(0),
    includedVatCents: BigInt(0),
  };
  assert.throws(() => calculateInventoryCountAdjustment({ book: empty, actualQuantityMilli: BigInt(1000) }));
  const result = calculateInventoryCountAdjustment({
    book: empty,
    actualQuantityMilli: BigInt(1000),
    surplusUnitCostTenThousand: BigInt(30000),
  });
  assert.equal(result.costCents, BigInt(300));
  assert.equal(result.retailCents, BigInt(300));
});

test("jednako stanje nema korekciju", () => {
  const result = calculateInventoryCountAdjustment({ book, actualQuantityMilli: BigInt(10000) });
  assert.equal(result.kind, "NONE");
  assert.equal(result.costCents, BigInt(0));
});

import { countResult, financialDifferences } from "../src/lib/count-values";
const base = { balance: "1573.00", included: "273.00", margin: "300.00" };
const loss = { short: true, rate: 21, amount: "157.30" };
test("Prosječna stopa se primjenjuje na neto MP. Višak ne smanjuje osnovicu manjka", () => {
  const rows = financialDifferences({ mp: true, amounts: [loss, { ...loss, short: false }] }, base);
  const r = countResult(rows, true);
  assert.deepEqual(r.shortage, { gross: "157.30", included: "27.30", margin: "30.00", cost: "100.00" });
  assert.deepEqual(r.surplus, r.shortage);
  assert.deepEqual(r.taxes, [{ stopa: 21, osnovica: "100.00", pdv: "21.00" }]);
  assert.deepEqual(countResult(rows, false).taxes, []);
});
test("PDV se zaokružuje na zbir nabavne vrijednosti po stopi", () => {
  const rows = financialDifferences(
    { mp: false, amounts: [21, 21, 0, 15, 7].map((rate) => ({ ...loss, amount: "0.02", rate })) },
    base,
  );
  assert.deepEqual(
    countResult(rows, true).taxes.map((t) => t.pdv),
    ["0.01", "0.00", "0.00"],
  );
});
test("Nema razduženja mimo salda ili bez osnovice za RUC", () => {
  for (const b of [
    { ...base, balance: "100.00", included: "0", margin: "1" },
    { ...base, included: base.balance },
    { ...base, included: "0.00" },
  ])
    assert.throws(() => financialDifferences({ mp: true, amounts: [loss] }, b));
});
test("Negativna razlika u cijeni ostaje predznačena", () => {
  const rows = financialDifferences({ mp: true, amounts: [loss] }, { ...base, margin: "-300.00" });
  assert.equal(countResult(rows, true).shortage.cost, "160.00");
});
test("Potpuni manjak na više stopa ne ostavlja cent RUC-a", () => {
  const amounts = [21, 15, 7].map((rate) => ({ ...loss, rate, amount: "0.10" }));
  const rows = financialDifferences({ mp: true, amounts }, { balance: "0.30", included: "0.04", margin: "0.01" });
  assert.equal(countResult(rows, true).shortage.margin, "0.01");
});
