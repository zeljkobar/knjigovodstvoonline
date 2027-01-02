import assert from "node:assert/strict";
import test from "node:test";
import { calculateTransferSlice } from "../src/lib/inventory-transfer";

test("djelimični prenos koristi prosječnu cijenu i proporcionalne robne vrijednosti", () => {
  const result = calculateTransferSlice(
    {
      quantityMilli: BigInt(10000),
      averageCostTenThousand: BigInt(25000),
      costCents: BigInt(2500),
      retailCents: BigInt(4000),
      marginCents: BigInt(1200),
      includedVatCents: BigInt(300),
    },
    BigInt(4000),
  );

  assert.equal(result.costCents, BigInt(1000));
  assert.equal(result.unitCostTenThousand, BigInt(25000));
  assert.equal(result.retailCents, BigInt(1600));
  assert.equal(result.marginCents, BigInt(480));
  assert.equal(result.includedVatCents, BigInt(120));
});

test("prenos cijelog stanja prenosi tačne vrijednosti bez ostatka od zaokruživanja", () => {
  const result = calculateTransferSlice(
    {
      quantityMilli: BigInt(3000),
      averageCostTenThousand: BigInt(33300),
      costCents: BigInt(999),
      retailCents: BigInt(1500),
      marginCents: BigInt(400),
      includedVatCents: BigInt(101),
    },
    BigInt(3000),
  );

  assert.equal(result.costCents, BigInt(999));
  assert.equal(result.retailCents, BigInt(1500));
  assert.equal(result.marginCents, BigInt(400));
  assert.equal(result.includedVatCents, BigInt(101));
});

test("nulta količina nije dozvoljena", () => {
  assert.throws(() =>
    calculateTransferSlice(
      {
        quantityMilli: BigInt(1000),
        averageCostTenThousand: BigInt(10000),
        costCents: BigInt(100),
        retailCents: BigInt(0),
        marginCents: BigInt(0),
        includedVatCents: BigInt(0),
      },
      BigInt(0),
    ),
  );
});

import { financialValue, retailValue, transferEntries } from "../src/lib/inventory-transfer";

const vp = { mp: false, code: "1320", unit: null };
const mp = { mp: true, code: "1340", unit: null };
test("VP → MP i povrat koriste suprotne predznake na istim stranama bez prelaznog konta", () => {
  const v = retailValue(BigInt(100000), BigInt(157300), BigInt(2100));
  const forward = transferEntries(vp, mp, v, v, "1349", "1344");
  assert.deepEqual(
    forward.map((r) => [r.code, r.side, Number(r.amount)]),
    [
      ["1340", "D", 157300],
      ["1349", "P", 30000],
      ["1344", "P", 27300],
      ["1320", "P", 100000],
    ],
  );
  assert.deepEqual(
    transferEntries(mp, vp, v, v, "1349", "1344"),
    forward.map((r) => ({ ...r, amount: -r.amount })),
  );
});
test("MP → MP u istoj jedinici knjiži samo promjenu cijene prenesene količine", () => {
  const original = retailValue(BigInt(8000), BigInt(12100), BigInt(2100));
  const value = retailValue(BigInt(8000), BigInt(14520), BigInt(2100));
  assert.deepEqual(transferEntries(mp, mp, original, original, "1349", "1344"), []);
  assert.deepEqual(
    transferEntries(mp, mp, original, value, "1349", "1344").map((r) => Number(r.amount)),
    [2420, 2000, 420],
  );
  assert.deepEqual(
    transferEntries(mp, mp, value, original, "1349", "1344").map((r) => Number(r.amount)),
    [-2420, -2000, -420],
  );
});
test("Zbirni prenos zaokružuje svaku stopu na cent i čuva negativan RUC", () => {
  const v = financialValue({
    smjer: "MP_VP",
    nabavna: "350.00",
    stope: [
      { stopa: 21, iznos: "121.04" },
      { stopa: 15, iznos: "115.04" },
      { stopa: 7, iznos: "107.08" },
      { stopa: 0, iznos: "1.01" },
    ],
  });
  assert.deepEqual(v, { cost: BigInt(35000), gross: BigInt(34417), margin: BigInt(-4886), vat: BigInt(4303) });
  assert.throws(() => financialValue({ smjer: "VP_MP", nabavna: "10", stope: [{ stopa: 19, iznos: "20" }] }));
});
test("Bez PDV-a i pri vrlo malim iznosima nalog ostaje uravnotežen do centa", () => {
  for (const rate of [0, 700, 1500, 2100])
    for (let n = 1; n <= 250; n++) {
      const v = retailValue(BigInt(71), BigInt(n), BigInt(rate));
      const rows = transferEntries(vp, mp, v, v, "1349", "1344");
      assert.equal(
        rows.reduce((sum, r) => sum + (r.side === "D" ? r.amount : -r.amount), BigInt(0)),
        BigInt(0),
      );
      if (!rate) assert.ok(rows.every((r) => r.code !== "1344"));
    }
});
