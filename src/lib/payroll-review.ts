import type { PlateObracunStavka } from "@prisma/client";

export const reviewAmounts = {
  neto_cent: "Neto",
  bruto_cent: "Bruto",
  porez_cent: "Porez",
  prirez_cent: "Prirez",
  doprinosi_zaposleni_cent: "Doprinosi zaposlenog",
  doprinosi_poslodavac_cent: "Doprinosi poslodavca",
  ukupni_trosak_cent: "Ukupan trošak"
} as const;

export const reviewKeys = Object.keys(reviewAmounts) as (keyof typeof reviewAmounts)[];
type Amounts = Pick<PlateObracunStavka, keyof typeof reviewAmounts>;

export function savedPayrollAmounts(line: PlateObracunStavka): Amounts | null {
  const before = (line.detalji as { beforeRefresh?: Amounts } | null)?.beforeRefresh;
  return before && reviewKeys.every(key => Number.isSafeInteger(before[key])) ? before : null;
}

export function payrollAmounts(line: Amounts) {
  return Object.fromEntries(reviewKeys.map(key => [key, line[key]]));
}
