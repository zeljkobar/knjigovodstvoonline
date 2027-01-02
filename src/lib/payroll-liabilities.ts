import type { PayrollPostingAmountLine } from "./payroll-posting";

export const payrollTaxAccount = "820-30000-74";
export const payrollObligations = {
  TAX: ["4519", "Porez i doprinosi · " + payrollTaxAccount],
  SURTAX: ["4534", "Prirez"],
  UNION: ["4695", "Sindikat"],
  CHAMBER: ["4692", "Privredna komora"],
} as const;

export type Liability = keyof typeof payrollObligations | "NET";
export const payrollCreditKeys = {
  TAX: "PAY.liability.TAX",
  SURTAX: "PAY.liability.SURTAX",
  UNION: "PAY.liability.UNION",
  CHAMBER: "PAY.liability.CHAMBER",
};

export function liabilityFor(component: string): Liability {
  switch (component) {
    case "NETO_ZA_ISPLATU": return "NET";
    case "PRIREZ": return "SURTAX";
    case "SINDIKAT": return "UNION";
    case "PRIVREDNA_KOMORA": return "CHAMBER";
    case "POREZ": case "FOND_RADA": case "INVALIDI":
    case "ZAPOSLENI_PIO": case "ZAPOSLENI_ZDRAVSTVO": case "ZAPOSLENI_NEZAPOSLENOST":
    case "POSLODAVAC_PIO": case "POSLODAVAC_ZDRAVSTVO": case "POSLODAVAC_NEZAPOSLENOST":
      return "TAX";
    default: throw Error("knjizenje_pravila");
  }
}

export function creditKey(category: string, component: string) {
  const group = liabilityFor(component);
  return group === "NET" ? "PAY." + category + ".NETO_ZA_ISPLATU.P" : payrollCreditKeys[group];
}

// Bank orders and the journal are checked against the same source amounts,
// independently of the chart, enabled components and number of employees.
export function payrollLiabilities(lines: PayrollPostingAmountLine[], disability: number) {
  const amounts: Record<Liability, number> = { NET: 0, TAX: disability, SURTAX: 0, UNION: 0, CHAMBER: 0 };
  let cost = disability;
  for (const l of lines) {
    amounts.NET += l.neto_za_isplatu_cent;
    amounts.TAX += l.porez_cent + l.zaposleni_pio_cent + l.poslodavac_pio_cent +
      l.zaposleni_nezaposleni_cent + l.poslodavac_nezaposleni_cent +
      l.zaposleni_zdravstvo_cent + l.poslodavac_zdravstvo_cent + l.fond_rada_cent;
    amounts.SURTAX += l.prirez_cent;
    amounts.UNION += l.sindikat_cent;
    amounts.CHAMBER += l.privredna_komora_cent;
    cost += l.ukupni_trosak_cent;
  }
  return { amounts, cost };
}

type Entry = { kontoId: string; amountCents: number; direction: "D" | "P"; description: string };
export function payrollJournalLines(parts: { component: string; debit: string; credit: string; amount: number; label: string }[],
  expected: ReturnType<typeof payrollLiabilities>) {
  const debits = new Map<string, Entry>();
  const credits = new Map<Liability, Entry>();
  for (const part of parts) {
    const group = liabilityFor(part.component);
    const credit = credits.get(group);
    if (credit && credit.kontoId !== part.credit) throw Error("knjizenje_konta");
    const debit = debits.get(part.debit);
    debits.set(part.debit, { kontoId: part.debit, direction: "D",
      amountCents: (debit?.amountCents ?? 0) + part.amount,
      description: debit ? debit.description + ", " + part.label : part.label });
    credits.set(group, { kontoId: part.credit, direction: "P",
      amountCents: (credit?.amountCents ?? 0) + part.amount,
      description: group === "NET" ? part.label : payrollObligations[group][1] });
  }
  if (new Set([...credits.values()].map(l => l.kontoId)).size !== credits.size) throw Error("knjizenje_konta");
  for (const key of Object.keys(expected.amounts) as Liability[]) {
    if ((credits.get(key)?.amountCents ?? 0) !== expected.amounts[key]) throw Error("knjizenje_virmani");
  }
  const cost = [...debits.values()].reduce((sum, row) => sum + row.amountCents, 0);
  if (!Number.isSafeInteger(cost) || cost !== expected.cost) throw Error("knjizenje_virmani");
  return [...debits.values(), ...credits.values()];
}
