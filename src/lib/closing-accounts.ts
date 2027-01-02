// The original edition (CG 2026) keeps its existing closing workflow.
export function closingEnabled(planId: number, scheme: unknown) {
  return planId !== 1 || Boolean(scheme);
}

export const closingFields = [
  ["expense", "Prenos rashoda", "5990", "5"],
  ["income", "Prenos prihoda", "6990", "6"],
  ["balance", "Rashodi i prihodi", "7100", "71"],
  ["transfer", "Prenos ukupnog rezultata", "7120", "71"],
  ["result", "Dobitak ili gubitak", "7200", "72"],
  ["tax", "Tekući porez na dobit", "7210", "72"],
  ["payable", "Obaveza za porez na dobit", "4810", "48"],
  ["net", "Prenos dobitka ili gubitka", "7240", "72"],
  ["profit", "Dobit tekuće godine", "3410", "34"],
  ["loss", "Gubitak tekuće godine", "3510", "35"],
  ["retained", "Dobit ranijih godina", "3400", "34"],
  ["pastLoss", "Gubitak ranijih godina", "3500", "35"],
] as const;

export type ClosingAccounts = Record<(typeof closingFields)[number][0], string>;

export function closingAccounts(scheme?: { get(key: string): string } | null) {
  const accounts = {} as ClosingAccounts;
  for (const [key, , code] of closingFields) accounts[key] = scheme?.get("CLOSE." + key) ?? code;
  return accounts;
}
