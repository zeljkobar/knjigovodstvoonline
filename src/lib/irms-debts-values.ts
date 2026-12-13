export type IrmsDebtRow = { revenueCode: string; mainDebit: number; bookedInterest: number; notBookedInterest: number; totalPerRevenueCode: number };

// The IRMS API returns decimal currency; convert to integer cents without float multiplication.
export function irmsDebtCents(value: unknown): number {
  if (typeof value !== "string" && typeof value !== "number") throw new Error("INVALID_IRMS_AMOUNT");
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(String(value));
  if (!match) throw new Error("INVALID_IRMS_AMOUNT");
  const cents = (BigInt(match[2]) * BigInt(100) + BigInt((match[3] ?? "").padEnd(2, "0"))) * BigInt(match[1] ? -1 : 1);
  const result = Number(cents);
  if (!Number.isSafeInteger(result)) throw new Error("INVALID_IRMS_AMOUNT");
  return result;
}

export function formatIrmsDebt(cents: number) {
  const digits = String(Math.abs(cents)).padStart(3, "0");
  return `${cents < 0 ? "-" : ""}${digits.slice(0,-2).replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${digits.slice(-2)}`;
}
