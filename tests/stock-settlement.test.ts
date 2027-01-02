import test from "node:test";
import assert from "node:assert/strict";
import { calculateSettlement, settlementPeriod, type StockOrigin } from "../src/lib/stock-settlement";
import { saleStockValues } from "../src/lib/inventory-calculation";

const origin: StockOrigin = {
  kind: "STOCK_RETAIL",
  accounts: { goods: "1340", cost: "5010", vat: "1344", margin: "1349" },
  balance: "121000.00",
  included: "21000.00",
  margin: "30000.00",
  sales: "72600.00",
  tax: "12600.00",
  payer: true,
};
const input = { sales: "72600", tax: "12600", closing: "", reason: "" };
test("MP uses net selling prices, exact ratio and only included VAT", () => {
  const result = calculateSettlement(origin, input);
  assert.equal(result.rate, "30.00%");
  assert.deepEqual(
    result.lines?.map((l) => [l.code, l.debit, l.credit]),
    [
      ["5010", "42000.00", "0.00"],
      ["1349", "18000.00", "0.00"],
      ["1344", "12600.00", "0.00"],
      ["1340", "0.00", "72600.00"],
    ],
  );
  assert.equal(result.remaining, "48400.00");
  assert.equal(result.remainingCost, "28000.00");
});
test("MP respects actual mixed VAT, nonpayer and last cent", () => {
  const mixed = calculateSettlement(
    { ...origin, balance: "1110", included: "110", margin: "123.45", sales: "550", tax: "50" },
    { ...input, sales: "550", tax: "50" },
  );
  assert.equal(mixed.lines?.[1].debit, "61.73");
  assert.equal(mixed.lines?.[0].debit, "438.27");
  const source = {
    ...origin,
    balance: "5.10",
    included: "0",
    margin: "1.11",
    payer: false,
    sales: "5.10",
    tax: "0.00",
  };
  const all = calculateSettlement(source, { ...input, sales: "5,10", tax: "0" });
  assert.equal(all.remainingCost, "0.00");
  assert.equal(all.lines?.length, 3);
  assert.equal(all.lines?.[0].debit, "3.99");
});
test("MP rejects invalid sales, unknown tax, unsubstantiated and impossible corrections", () => {
  for (const change of [
    { sales: "1.000" },
    { sales: "0" },
    { tax: "" },
    { tax: "-1" },
    { sales: "50" },
    { tax: "1" },
    { sales: "121000", tax: "20000", reason: "razlika" },
    { sales: "130000", reason: "veće" },
  ])
    assert.ok(calculateSettlement(origin, { ...input, ...change }).error);
  assert.ok(calculateSettlement({ ...origin, tax: "" }, input).error);
  assert.ok(calculateSettlement({ ...origin, tax: "" }, { ...input, reason: "Traka" }).lines);
});
test("VP requires a physical count, accepts explicit zero and limits expense", () => {
  const vp: StockOrigin = {
    ...origin,
    kind: "STOCK_WHOLESALE",
    accounts: { ...origin.accounts, goods: "1320" },
    balance: "100000",
  };
  for (const closing of ["", "-1", "100000", "100001", "25.001"])
    assert.ok(calculateSettlement(vp, { ...input, closing }).error);
  assert.equal(calculateSettlement(vp, { ...input, closing: "0" }).remainingCost, "0.00");
  assert.deepEqual(
    calculateSettlement(vp, { ...input, closing: "25000" }).lines?.map((l) => [l.code, l.debit, l.credit]),
    [
      ["5010", "75000.00", "0.00"],
      ["1320", "0.00", "75000.00"],
    ],
  );
});
test("period uses calendar months including leap day", () => {
  for (const [a, b] of [
    [0, 1],
    [1, 13],
    [4, 3],
    [2.5, 5],
  ])
    assert.equal(settlementPeriod(2027, a, b), null);
  assert.equal(settlementPeriod(2028, 1, 2)?.to.toISOString().slice(0, 10), "2028-02-29");
});
test("automatic sale releases book value and clears rounding on the last item", () => {
  const state = { nabavna_vrijednost: "140.01", maloprodajna_vrijednost: "242", ukalkulisani_pdv: "42" };
  assert.deepEqual(saleStockValues(state, BigInt(2000), BigInt(1000), BigInt(700000), true), {
    cost: BigInt(7000),
    margin: BigInt(3000),
    gross: BigInt(12100),
    vat: BigInt(2100),
  });
  assert.deepEqual(saleStockValues(state, BigInt(2000), BigInt(2000), BigInt(700000), true), {
    cost: BigInt(14001),
    margin: BigInt(5999),
    gross: BigInt(24200),
    vat: BigInt(4200),
  });
  assert.deepEqual(saleStockValues(state, BigInt(2000), BigInt(2000), BigInt(700000), false), {
    cost: BigInt(14001),
    margin: BigInt(0),
    gross: BigInt(0),
    vat: BigInt(0),
  });
});
