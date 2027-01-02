import assert from "node:assert/strict";
import test from "node:test";
import { calculateWriteOffSlice } from "../src/lib/inventory-write-off";

const source = {
  quantityMilli: BigInt(10000),
  averageCostTenThousand: BigInt(25000),
  costCents: BigInt(2500),
  retailCents: BigInt(4000),
  marginCents: BigInt(1200),
  includedVatCents: BigInt(300),
};

test("djelimični otpis koristi prosječnu cijenu i proporcionalne maloprodajne vrijednosti", () => {
  const result = calculateWriteOffSlice({ source, quantityMilli: BigInt(4000) });
  assert.equal(result.costCents, BigInt(1000));
  assert.equal(result.retailCents, BigInt(1600));
  assert.equal(result.marginCents, BigInt(480));
  assert.equal(result.includedVatCents, BigInt(120));
});

test("otpis cijelog stanja uklanja tačne vrijednosti bez ostatka", () => {
  const result = calculateWriteOffSlice({
    source: { ...source, quantityMilli: BigInt(3000), costCents: BigInt(749), retailCents: BigInt(1199) },
    quantityMilli: BigInt(3000),
  });
  assert.equal(result.costCents, BigInt(749));
  assert.equal(result.retailCents, BigInt(1199));
});

test("procijenjena cijena se koristi samo kada prosječna ne postoji", () => {
  const result = calculateWriteOffSlice({
    source: {
      ...source,
      quantityMilli: BigInt(0),
      averageCostTenThousand: BigInt(0),
      costCents: BigInt(0),
      retailCents: BigInt(0),
      marginCents: BigInt(0),
      includedVatCents: BigInt(0),
    },
    quantityMilli: BigInt(2000),
    fallbackUnitCostTenThousand: BigInt(30000),
  });
  assert.equal(result.costCents, BigInt(600));
  assert.throws(() =>
    calculateWriteOffSlice({
      source: { ...source, averageCostTenThousand: BigInt(0) },
      quantityMilli: BigInt(1000),
    }),
  );
});

test("nulta količina nije dozvoljena", () => {
  assert.throws(() => calculateWriteOffSlice({ source, quantityMilli: BigInt(0) }));
});

import { writeResult, financialWrite } from "../src/lib/write-off-values";
const part = {
  short: true,
  rate: 21,
  cost: BigInt(50000),
  gross: BigInt(78650),
  margin: BigInt(15000),
  included: BigInt(13650),
  total: BigInt(5000),
  taxable: BigInt(1000),
};
test("OTP 1 od 5 komada oporeziv, trošak je 500 + 21", () => {
  const r = writeResult([part], "PARTIAL");
  assert.deepEqual([r.taxable, r.excluded, r.tax, r.expense], ["100.00", "400.00", "21.00", "521.00"]);
});
test("OTP MP ukupna i oporeziva vrijednost sa PDV-om koriste isti prosječni RUC", () => {
  const r = financialWrite(
    { mp: true, amounts: [{ rate: 21, amount: "786.50", taxable: "157.30" }] },
    { balance: "1573", margin: "300", included: "273" },
    "PARTIAL",
  );
  assert.deepEqual(r.result, writeResult([part], "PARTIAL"));
});
test("OTP po stopama ne sabira neoporezive dijelove sa osnovicom", () => {
  const amounts = [21, 15, 7, 0].map((rate) => ({ rate, amount: "125", taxable: rate ? "100" : "0" }));
  const { result } = financialWrite(
    { mp: false, amounts },
    { balance: "500", margin: "0", included: "0" },
    "PARTIAL",
  );
  assert.deepEqual([result.taxable, result.excluded, result.expense], ["300.00", "200.00", "543.00"]);
  assert.deepEqual(
    result.taxes.map((t) => t.pdv),
    ["21.00", "15.00", "7.00"],
  );
});
test("OTP zaokružuje PDV jednom po stopi i čuva posljednji cent podjele", () => {
  const row = { ...part, cost: BigInt(10) };
  const r = writeResult([row, row], "PARTIAL");
  assert.equal(r.tax, "0.01");
  assert.equal(r.excluded, "0.16");
  const t = writeResult([{ ...part, total: BigInt(3), taxable: BigInt(1), cost: BigInt(100) }], "PARTIAL");
  assert.deepEqual([t.taxable, t.excluded, t.tax], ["0.33", "0.67", "0.07"]);
});
test("OTP odbija negativnu, previsoku i pogrešno deklarisanu osnovicu", () => {
  for (const taxable of [-1, 0, 5000, 5001])
    assert.throws(() => writeResult([{ ...part, taxable: BigInt(taxable) }], "PARTIAL"));
  for (const mode of ["NONE", "FULL"] as const) assert.throws(() => writeResult([part], mode));
  assert.throws(() => writeResult([{ ...part, rate: 0 }], "PARTIAL"));
});
test("OTP može imati jedan cijeli artikal bez PDV-a i drugi sav oporeziv", () => {
  const r = writeResult(
    [
      { ...part, taxable: BigInt(0) },
      { ...part, taxable: part.total },
    ],
    "PARTIAL",
  );
  assert.equal(r.expense, "1105.00");
  assert.equal(r.taxable, "500.00");
});
