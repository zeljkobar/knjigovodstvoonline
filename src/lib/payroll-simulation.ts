import {
  calculateFromGross, calculateSeniorityCoefficient, coefficientParts, grossFromNet,
  roundedRateAmount, type IncomeFlags
} from "./payroll-math";
import { levelMinimumCents } from "./payroll-minimum";

export type Rules = {
  rates: { sifra: string; stopa: number }[];
  taxBrackets: { bruto_od: number; bruto_do: number | null; stopa: number }[];
  places: Record<string, number>;
};
export type Models = [Rules, Rules];
export type Direction = "net" | "gross" | "cost" | "coefficient";
export type Scenario = {
  name: string; place: string; level: number; mode: Direction; value: string; years: number;
  share: number; count: number; seniority?: boolean;
};
export type Strategy = "gross" | "cost";
const incomeType: IncomeFlags = {
  sifra: "001", koristi_porez: true, koristi_zaposleni_pio: true, koristi_zaposleni_zdravstvo: false,
  koristi_zaposleni_nezaposleni: true, koristi_poslodavac_pio: false, koristi_poslodavac_zdravstvo: false,
  koristi_poslodavac_nezaposleni: true, koristi_fond_rada: true, koristi_sindikat: true, koristi_privredna_komora: true
};

export function parseSalary(text: string) {
  const clean = text.trim().replace(/\s/g, "");
  const decimal = /^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(clean) ? clean.replace(/\./g, "") : clean;
  if (!/^\d{1,7}([,.]\d{1,2})?$/.test(decimal)) return null;
  const [whole, part = ""] = decimal.split(/[,.]/);
  return Number(whole) * 100 + Number(part.padEnd(2, "0"));
}

export type SimulationField = "level" | "share" | "count" | "years" | "place" | "value" | "newValue" | "coefficientValue";
export type SimulationIssue = { field: SimulationField; message: string };

export function simulationIssues(models: Models, data: Scenario, entry: "old" | "new" | "both" = "old",
  newValue = "", values = [9000, 10000]) {
  const { level, place, mode, share, years, count, value } = data;
  const issues: SimulationIssue[] = [];
  if (!Number.isInteger(level) || level < 1 || level > 8)
    issues.push({ field: "level", message: "Izaberite nivo kvalifikacije radnog mjesta." });
  if (!(share > 0 && share <= 100))
    issues.push({ field: "share", message: "Unesite procenat radnog vremena veći od 0 i do 100%." });
  if (!Number.isInteger(count) || count < 1 || count > 999)
    issues.push({ field: "count", message: "Broj zaposlenih mora biti od 1 do 999." });
  if (!Number.isInteger(years) || years < 0 || years > 80)
    issues.push({ field: "years", message: "Unesite od 0 do 80 punih godina staža." });
  if (models.some(model => !Number.isFinite(model.places[place])))
    issues.push({ field: "place", message: "Izaberite opštinu sa stopom prireza za oba perioda." });
  if (mode === "coefficient") {
    if (!/^\d{1,3}([.,]\d{1,6})?$/.test(value) || Number(value.replace(",", ".")) <= 0)
      issues.push({ field: "value", message: "Unesite pozitivan koeficijent složenosti sa najviše 6 decimala." });
    if (values.some(v => !(v > 0 && v <= 1000000)))
      issues.push({ field: "coefficientValue", message: "Vrijednost koeficijenta za obje godine mora biti iznad 0 i do 10.000 €." });
  } else {
    const label = { net: "neto iznos", gross: "bruto 1", cost: "bruto 2" }[mode];
    if (!parseSalary(value))
      issues.push({ field: "value", message: `Unesite pozitivan ${label} sa najviše dvije decimale.` });
    if (entry === "both" && !parseSalary(newValue))
      issues.push({ field: "newValue", message: `Unesite pozitivan ${label} za 2027. godinu.` });
  }
  return issues;
}

export function simulate(models: Models, data: Scenario, strategy: Strategy, entry: "old" | "new" | "both" = "old",
  newValue = "", values = [9000, 10000]) {
  if (simulationIssues(models, data, entry, newValue, values).length) return null;
  const { level, place, mode, share, years } = data;
  const coefficient = mode === "coefficient";
  const factor = Number(data.value.replace(",", "."));
  const amount = parseSalary(data.value);
  const manual = parseSalary(newValue);

  function get(index: 0 | 1, direction: Direction, input: number, raise: boolean, fromContract = false) {
    const rules = models[index];
    const parameters = { rates: rules.rates, taxBrackets: rules.taxBrackets, incomeType, surtaxRate: rules.places[place] };
    const gross = (grossCents: number) => calculateFromGross({ ...parameters, grossCents });
    const net = (targetNetCents: number) => grossFromNet({ ...parameters, targetNetCents });
    const minimum = roundedRateAmount(index ? levelMinimumCents(level) : level >= 6 ? 80000 : 60000, share / 100);
    let base = 0, special = 0, bonus = 0, value = input;
    if (direction === "coefficient") {
      const parts = coefficientParts(values[index], factor);
      base = roundedRateAmount(parts.base, share / 100);
      special = roundedRateAmount(parts.special, share / 100);
      bonus = roundedRateAmount(base, calculateSeniorityCoefficient(years));
      value = base + special + bonus;
    } else if (fromContract) {
      value = roundedRateAmount(value, share / 100);
      if (data.seniority) {
        bonus = roundedRateAmount(value, calculateSeniorityCoefficient(years));
        value += bonus;
      }
    }
    if (direction === "net") value = net(value);
    if (direction === "cost") {
      // Largest whole cent within the budget. Some totals cannot be matched exactly.
      let lo = 0, hi = value + 1;
      while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        if (gross(mid).totalCostCents <= value) lo = mid;
        else hi = mid;
      }
      value = lo;
    }
    const before = gross(value);
    const after = raise && before.netAmountCents < minimum ? gross(net(minimum)) : before;
    return { ...after, base, special, bonus, minimum, supplement: after.grossAmountCents - value };
  }
  if (coefficient) return { old: get(0, mode, 0, true), next: get(1, mode, 0, true) };
  if (entry === "new") {
    const next = get(1, mode, amount!, false);
    return { old: get(0, strategy, strategy === "gross" ? next.grossAmountCents : next.totalCostCents, false), next };
  }
  const old = get(0, mode, amount!, false, data.seniority !== undefined);
  const next = entry === "both" ? get(1, mode, manual!, false)
    : get(1, strategy, strategy === "gross" ? old.grossAmountCents : old.totalCostCents, true);
  return { old, next };
}

export type Comparison = NonNullable<ReturnType<typeof simulate>>;
export function simulationTotals(rows: { data: Scenario; result: Comparison | null }[]) {
  const totals = { count: 0, missing: 0, net: 0, newNet: 0, cost: 0, newCost: 0 };
  for (const {data: {count}, result} of rows) {
    if (!result) { totals.missing++; continue; }
    totals.count += count;
    totals.net += result.old.netAmountCents * count;
    totals.newNet += result.next.netAmountCents * count;
    totals.cost += result.old.totalCostCents * count;
    totals.newCost += result.next.totalCostCents * count;
  }
  return totals;
}
