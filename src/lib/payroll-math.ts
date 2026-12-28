export const contributionCodes = {
  employeePio: "EMPLOYEE_PIO",
  employeeHealth: "EMPLOYEE_HEALTH",
  employeeUnemployment: "EMPLOYEE_UNEMPLOYMENT",
  employerPio: "EMPLOYER_PIO",
  employerHealth: "EMPLOYER_HEALTH",
  employerUnemployment: "EMPLOYER_UNEMPLOYMENT",
  laborFund: "LABOR_FUND",
  union: "UNION",
  chamber: "CHAMBER"
} as const;

export type RateLike = {
  sifra: string;
  stopa: { toString(): string } | string | number;
};

export type TaxBracketLike = {
  bruto_od: number;
  bruto_do: number | null;
  stopa: { toString(): string } | string | number;
};

export type IncomeFlags = {
  sifra?: string;
  osnova_obracuna_id?: string | null;
  osnovica_porez_proc_override?: { toString(): string } | string | number | null;
  obracunski_koeficijent?: { toString(): string } | string | number | null;
  koeficijent_tip?: string | null;
  koristi_porez: boolean;
  koristi_zaposleni_pio: boolean;
  koristi_zaposleni_zdravstvo: boolean;
  koristi_zaposleni_nezaposleni: boolean;
  koristi_poslodavac_pio: boolean;
  koristi_poslodavac_zdravstvo: boolean;
  koristi_poslodavac_nezaposleni: boolean;
  koristi_fond_rada: boolean;
  koristi_sindikat: boolean;
  koristi_privredna_komora: boolean;
};

export type PayrollTaxHistory = { localTaxCents?: number; baseCents: number; taxCents: number; surtaxCents: number };

export function rateNumber(rate: { stopa: { toString(): string } | string | number } | null | undefined) {
  if (!rate) {
    return 0;
  }

  const parsed = Number(rate.stopa.toString());

  return Number.isFinite(parsed) ? parsed : 0;
}

function rateByCode(rates: RateLike[], code: string) {
  return rateNumber(rates.find((rate) => rate.sifra === code));
}

export function roundedRateAmount(cents: number, rate: number) {
  // Income multipliers have up to nine decimal places, contribution rates up to six.
  const scale = Number.isInteger(rate * 1_000_000) ? 1_000_000 : 1_000_000_000;
  const units = Math.round(rate * scale);
  if (Number.isSafeInteger(cents * units)) return Math.round(cents * units / scale);
  return Number((BigInt(cents) * BigInt(units) + BigInt(scale / 2)) / BigInt(scale));
}

export function calculateSeniorityCoefficient(completedYears: number) {
  const years = Math.max(0, Math.floor(completedYears));
  const firstIntervalYears = Math.min(years, 10);
  const secondIntervalYears = Math.min(Math.max(years - 10, 0), 10);
  const thirdIntervalYears = Math.max(years - 20, 0);

  return firstIntervalYears * 0.005 + secondIntervalYears * 0.0075 + thirdIntervalYears * 0.01;
}

function calculateTax(grossCents: number, brackets: TaxBracketLike[]) {
  return brackets.reduce((sum, bracket) => {
    const from = bracket.bruto_od;
    const to = bracket.bruto_do ?? grossCents;
    const taxable = Math.max(0, Math.min(grossCents, to) - from);

    if (taxable <= 0) {
      return sum;
    }

    return sum + roundedRateAmount(taxable, rateNumber(bracket));
  }, 0);
}

export function calculateFromGross({
  grossCents,
  rates,
  taxBrackets,
  incomeType,
  surtaxRate,
  monthlyTaxHistory
}: {
  grossCents: number;
  rates: RateLike[];
  taxBrackets: TaxBracketLike[];
  incomeType: IncomeFlags;
  surtaxRate: number;
  monthlyTaxHistory?: PayrollTaxHistory;
}) {
  const employeePioCents = incomeType.koristi_zaposleni_pio
    ? roundedRateAmount(grossCents, rateByCode(rates, contributionCodes.employeePio))
    : 0;
  const employeeHealthCents = incomeType.koristi_zaposleni_zdravstvo
    ? roundedRateAmount(grossCents, rateByCode(rates, contributionCodes.employeeHealth))
    : 0;
  const employeeUnemploymentCents = incomeType.koristi_zaposleni_nezaposleni
    ? roundedRateAmount(grossCents, rateByCode(rates, contributionCodes.employeeUnemployment))
    : 0;
  const personalIncomeTaxCents = incomeType.koristi_porez
    ? Math.max(0, calculateTax(grossCents + (monthlyTaxHistory?.baseCents ?? 0), taxBrackets) - (monthlyTaxHistory?.taxCents ?? 0))
    : 0;
  const surtaxCents = incomeType.koristi_porez
    ? Math.max(0, roundedRateAmount(personalIncomeTaxCents + (monthlyTaxHistory?.localTaxCents ?? monthlyTaxHistory?.taxCents ?? 0), surtaxRate) - (monthlyTaxHistory?.surtaxCents ?? 0))
    : 0;
  const employerPioCents = incomeType.koristi_poslodavac_pio
    ? roundedRateAmount(grossCents, rateByCode(rates, contributionCodes.employerPio))
    : 0;
  const employerHealthCents = incomeType.koristi_poslodavac_zdravstvo
    ? roundedRateAmount(grossCents, rateByCode(rates, contributionCodes.employerHealth))
    : 0;
  const employerUnemploymentCents = incomeType.koristi_poslodavac_nezaposleni
    ? roundedRateAmount(grossCents, rateByCode(rates, contributionCodes.employerUnemployment))
    : 0;
  const laborFundCents = incomeType.koristi_fond_rada
    ? roundedRateAmount(grossCents, rateByCode(rates, contributionCodes.laborFund))
    : 0;
  const unionCents = incomeType.koristi_sindikat
    ? roundedRateAmount(grossCents, rateByCode(rates, contributionCodes.union))
    : 0;
  const chamberCents = incomeType.koristi_privredna_komora
    ? roundedRateAmount(grossCents, rateByCode(rates, contributionCodes.chamber))
    : 0;
  const totalEmployeeContributionsCents =
    employeePioCents + employeeHealthCents + employeeUnemploymentCents;
  const totalEmployerContributionsCents =
    employerPioCents + employerHealthCents + employerUnemploymentCents + laborFundCents + unionCents + chamberCents;
  const netAmountCents =
    grossCents - totalEmployeeContributionsCents - personalIncomeTaxCents;

  return {
    netAmountCents,
    grossAmountCents: grossCents,
    taxableGrossCents: grossCents,
    personalIncomeTaxCents,
    surtaxCents,
    employeePioCents,
    employeeHealthCents,
    employeeUnemploymentCents,
    employerPioCents,
    employerHealthCents,
    employerUnemploymentCents,
    laborFundCents,
    unionCents,
    chamberCents,
    totalEmployeeContributionsCents,
    totalEmployerContributionsCents,
    totalCostCents: grossCents + totalEmployerContributionsCents + surtaxCents,
    netForPaymentCents: netAmountCents
  };
}

export function grossFromNetWithCalculator(
  targetNetCents: number,
  calculateNet: (grossCents: number) => number
) {
  let low = targetNetCents;
  let high = Math.max(targetNetCents * 2, 100000);

  while (calculateNet(high) < targetNetCents) {
    high *= 2;
    if (!Number.isSafeInteger(high)) throw new Error("PAYROLL_AMOUNT_RANGE");
  }

  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    const calculatedNet = calculateNet(mid);

    if (calculatedNet >= targetNetCents) {
      high = mid;
    } else {
      low = mid + 1;
    }
  }

  return low;
}

export function grossFromNet({
  targetNetCents,
  rates,
  taxBrackets,
  incomeType,
  surtaxRate,
  monthlyTaxHistory
}: {
  targetNetCents: number;
  rates: RateLike[];
  taxBrackets: TaxBracketLike[];
  incomeType: IncomeFlags;
  surtaxRate: number;
  monthlyTaxHistory?: PayrollTaxHistory;
}) {
  return grossFromNetWithCalculator(targetNetCents, (grossCents) =>
    calculateFromGross({
      grossCents,
      rates,
      taxBrackets,
      incomeType,
      surtaxRate,
      monthlyTaxHistory
    }).netAmountCents
  );
}


export function coefficientValue(year: number) {
  return year >= 2027 ? 10000 : 9000;
}

export function coefficientParts(value: number, coefficient: number) {
  return { base: roundedRateAmount(value, coefficient), special: roundedRateAmount(value, 0.7) };
}
