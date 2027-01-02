import {
  cents,
  countRates,
  signedRound,
  financialDifferences,
  type CountBase,
  type Difference,
} from "./count-values";
import { money } from "./inventory-transfer";
import { roundDivision } from "./inventory-calculation";
export const treatments = {
  FULL: "Oporeziv otpis",
  PARTIAL: "Djelimično oporeziv otpis",
  NONE: "Bez izlaznog PDV-a",
};
export type Treatment = keyof typeof treatments;
type Part = Difference & { total: bigint; taxable: bigint };
export type WriteInput = { mp: boolean; amounts: { rate: number; amount: string; taxable: string }[] };
const zero = BigInt(0);
export function writeResult(rows: Part[], mode: Treatment) {
  if (!rows.length) throw Error("Unesite stavke otpisa.");
  const parts = rows.map((r) => {
    if (
      !countRates.includes(r.rate) ||
      r.cost <= zero ||
      r.total <= zero ||
      r.taxable < zero ||
      r.taxable > r.total
    )
      throw Error("Provjerite vrijednost i oporezivi dio otpisa.");
    if ((mode === "NONE" || !r.rate) && r.taxable) throw Error("Neoporeziva stavka ne može imati oporezivi dio.");
    if (mode === "FULL" && r.rate && r.taxable !== r.total) throw Error("Provjerite tretman PDV-a.");
    // The allocation is in units for an item or in VP net / MP gross cents for a summary.
    const base = roundDivision(r.cost * r.taxable, r.total);
    if ((r.taxable > zero && !base) || (r.taxable < r.total && base === r.cost))
      throw Error("Podjela je manja od jednog centa. Provjerite oporezivi dio.");
    return { rate: r.rate, cost: money(r.cost), base: money(base), excluded: money(r.cost - base) };
  });
  const sum = (k: "gross" | "cost" | "margin" | "included") => money(rows.reduce((a, r) => a + r[k], zero));
  const taxes = countRates.flatMap((stopa) => {
    const base = parts.filter((r) => r.rate === stopa).reduce((s, r) => s + cents(r.base), zero);
    return base
      ? [{ stopa, osnovica: money(base), pdv: money(roundDivision(base * BigInt(stopa), BigInt(100))) }]
      : [];
  });
  const taxable = taxes.reduce((s, t) => s + cents(t.osnovica), zero);
  const tax = taxes.reduce((s, t) => s + cents(t.pdv), zero);
  const cost = cents(sum("cost"));
  if (mode === "PARTIAL" && (!taxable || cost === taxable))
    throw Error("Za djelimičan otpis unesite i oporezivi i neoporezivi dio.");
  return {
    parts,
    taxes,
    cost: money(cost),
    gross: sum("gross"),
    margin: sum("margin"),
    included: sum("included"),
    taxable: money(taxable),
    excluded: money(cost - taxable),
    tax: money(tax),
    expense: money(cost + tax),
  };
}
export type WriteResult = ReturnType<typeof writeResult>;
export function financialWrite(input: WriteInput, base: CountBase, mode: Treatment) {
  const rows = financialDifferences(
    { mp: input.mp, amounts: input.amounts.map((a) => ({ ...a, short: true })) },
    base,
  );
  const result = writeResult(
    rows.map((row, i) => ({
      ...row,
      total: cents(input.amounts[i].amount),
      taxable: cents(input.amounts[i].taxable),
    })),
    mode,
  );
  const percent = input.mp
    ? money(signedRound(cents(base.margin) * BigInt(10000), cents(base.balance) - cents(base.included)))
    : null;
  return { ...input, base, percent, result };
}
export type WriteSummary = ReturnType<typeof financialWrite>;
