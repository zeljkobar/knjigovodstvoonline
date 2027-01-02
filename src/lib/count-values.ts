import { decimalToScaled, roundDivision } from "./inventory-calculation";
import { money, retailValue } from "./inventory-transfer";
export const countRates = [21, 15, 7, 0];
export type Difference = {
  short: boolean;
  rate: number;
  cost: bigint;
  gross: bigint;
  margin: bigint;
  included: bigint;
};
export type CountInput = { mp: boolean; amounts: { short: boolean; rate: number; amount: string }[] };
export type CountBase = { balance: string; included: string; margin: string };
export const cents = (value: { toString(): string }) => decimalToScaled(value, 2);
const zero = BigInt(0);
export const signedRound = (value: bigint, denominator: bigint) =>
  value < zero ? -roundDivision(-value, denominator) : roundDivision(value, denominator);
export function financialDifferences(input: CountInput, base: CountBase) {
  const balance = cents(base.balance),
    included = cents(base.included),
    margin = cents(base.margin),
    net = balance - included;
  if (input.mp && (net <= zero || margin >= net || included < zero))
    throw Error("Provjerite salda MP, RUC-a i ukalkulisanog PDV-a na datum popisa.");
  const rows = input.amounts.map(({ short, rate, amount }) => {
    const gross = cents(amount);
    if (!countRates.includes(rate) || gross <= zero) throw Error("Provjerite iznose i stope popisa.");
    if (!input.mp) return { short, rate, cost: gross, gross: zero, included: zero, margin: zero };
    const vat = retailValue(zero, gross, BigInt(rate * 100)).vat;
    const portion = signedRound((gross - vat) * margin, net);
    return { short, rate, cost: gross - vat - portion, gross, included: vat, margin: portion };
  });
  const shortages = rows.filter((r) => r.short);
  const missing = shortages.reduce((t, r) => t + (input.mp ? r.gross : r.cost), zero);
  const tax = shortages.reduce((t, r) => t + r.included, zero);
  if (
    missing > zero &&
    (missing > balance || tax > included || missing - tax > net || (missing === balance && tax !== included))
  )
    throw Error("Manjak prelazi raspoloživu vrijednost robe ili ukalkulisanog PDV-a.");
  // A full write-off must clear the exact remaining margin, including any rounding cent.
  if (input.mp && missing === balance && shortages.length) {
    const largest = shortages.reduce((a, b) => (a.gross > b.gross ? a : b));
    const remainder = margin - shortages.reduce((s, r) => s + r.margin, zero);
    largest.margin += remainder;
    largest.cost -= remainder;
  }
  return rows;
}
export function countResult(rows: Difference[], taxable: boolean) {
  const total = (short: boolean) => {
    const subset = rows.filter((r) => r.short === short);
    const sum = (k: "cost" | "gross" | "margin" | "included") => money(subset.reduce((t, r) => t + r[k], zero));
    return { cost: sum("cost"), gross: sum("gross"), margin: sum("margin"), included: sum("included") };
  };
  const taxes = countRates.flatMap((rate) => {
    if (!taxable || !rate) return [];
    const base = rows.filter((r) => r.short && r.rate === rate).reduce((t, r) => t + r.cost, zero);
    return base > zero
      ? [{ stopa: rate, osnovica: money(base), pdv: money(roundDivision(base * BigInt(rate), BigInt(100))) }]
      : [];
  });
  return { surplus: total(false), shortage: total(true), taxes };
}
export type CountSummary = CountInput & {
  base: CountBase;
  percent: string;
  result: ReturnType<typeof countResult>;
};
