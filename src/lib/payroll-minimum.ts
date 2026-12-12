import { allowedPayrollPeriod, calculateAutomaticPayrollHours, employeeMonthlyScheduledHours } from "./payroll-hours";

export type Qualification = { from: string; level: number };
export type MinimumInput = {
  confirmed?: boolean;
  protection?: "DA" | "NE";
  historicalLevel?: number;
  sameWork?: boolean;
  kind?: "STANDARD" | "EKVIVALENT_PUNOG" | "NAKNADA";
  proportionalConfirmed?: boolean;
  relevantNetCents?: number;
  benefitMinimumCents?: number;
  evidence?: string;
  confirmedBy?: string;
  confirmedAt?: string;
};
export type MinimumResult = {
  version: string; status: "NOT_APPLICABLE" | "MISSING" | "BELOW" | "OK";
  issues: string[]; level: number | null; protectedLevel: number | null;
  minimumCents: number | null; relevantNetCents: number; payoutCents: number;
  qualificationFrom: string | null;
  shortfallCents: number | null; hours: number; fund: number;
};
export function qualificationHistory(value: unknown): Qualification[] {
  if (!Array.isArray(value)) return [];
  return value.filter((row): row is Qualification => Boolean(row && typeof row === "object" &&
    typeof row.from === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.from) &&
    !Number.isNaN(new Date(row.from).getTime()) && new Date(row.from).toISOString().slice(0,10) === row.from &&
    Number.isInteger(row.level) && row.level >= 1 && row.level <= 8)).sort((a,b)=>a.from.localeCompare(b.from));
}
export function minimumInput(value: unknown): MinimumInput {
  return value && typeof value === "object" && !Array.isArray(value) ? value as MinimumInput : {};
}
export function levelMinimumCents(level: number) {
  return level <= 2 ? 100000 : level <= 4 ? 125000 : 140000;
}
export function checkPayrollMinimum(args: {
  year: number; month: number; category: string; fund: number;
  qualifications: unknown; input: MinimumInput;
  employee: { datum_pocetka: Date | null; datum_prestanka: Date | null; mjesecni_sati: number | null; procenat_radnog_vremena: number };
  lines: Array<{ sifra_primanja: string; neto_cent: number; neto_za_isplatu_cent: number }>;
}): MinimumResult {
  const { year, month, category, fund, input, employee, lines } = args;
  const result: MinimumResult = { version: "EURO_2027_PROPOSAL_V1", status: "NOT_APPLICABLE", issues: [], level: null,
    protectedLevel: null, qualificationFrom: null, minimumCents: null, relevantNetCents: 0,
    payoutCents: lines.reduce((sum,line)=>sum+line.neto_za_isplatu_cent,0), shortfallCents: null, hours: 0, fund };
  if (year < 2027 || category !== "REDOVAN_RAD") return result;
  const from = new Date(Date.UTC(year,month-1,1)), to = new Date(Date.UTC(year,month,0));
  const key = from.toISOString().slice(0,10), end = to.toISOString().slice(0,10);
  const history = qualificationHistory(args.qualifications);
  const applicable = history.filter(row=>row.from<=key);
  result.level = applicable.at(-1)?.level ?? null;
  result.qualificationFrom = applicable.at(-1)?.from ?? null;
  if (result.level === null) result.issues.push("Nedostaje važeći nivo kvalifikacije radnog mjesta.");
  if (history.some(row=>row.from>key && row.from<=end) || new Set(history.map(row=>row.from)).size !== history.length)
    result.issues.push("Promjena ili preklop kvalifikacije u mjesecu zahtijeva razdvajanje i provjeru perioda.");
  if (!input.confirmed || !input.confirmedBy || !input.evidence?.trim())
    result.issues.push("Potvrdite sastav relevantnog neta i osnov kontrole.");
  if (!["STANDARD", "EKVIVALENT_PUNOG", "NAKNADA"].includes(input.kind ?? ""))
    result.issues.push("Potvrdite vrstu rada ili naknade.");
  if (year === 2027) {
    if (input.protection !== "DA" && input.protection !== "NE") result.issues.push("Potvrdite primjenu zaštite iz člana 101a (uključujući ponovno zaposlenje).");
    if (input.protection === "DA") {
      if (!input.sameWork || !Number.isInteger(input.historicalLevel) || input.historicalLevel! < 1 || input.historicalLevel! > 8)
        result.issues.push("Za zaštitu potvrdite iste/pretežno iste poslove i nivo na dan 31.08.2026.");
      else result.protectedLevel = input.historicalLevel!;
    }
  }
  const allowed = allowedPayrollPeriod({ calculationFrom: from, calculationTo: to,
    employmentFrom: employee.datum_pocetka, employmentTo: employee.datum_prestanka });
  if (!allowed || !Number.isInteger(fund) || fund <= 0) result.issues.push("Neispravan period zaposlenja ili mjesečni fond sati.");
  const scheduled = employeeMonthlyScheduledHours({ calculationFundHours: fund,
    employeeMonthlyHours: employee.mjesecni_sati, employmentPercentage: employee.procenat_radnog_vremena });
  result.hours = allowed ? calculateAutomaticPayrollHours({ calculationFrom: from, calculationTo: to,
    periodFrom: allowed.from, periodTo: allowed.to, monthlyScheduledHours: input.kind === "EKVIVALENT_PUNOG" ? fund : scheduled }) : 0;
  if (result.hours <= 0 || result.hours > fund) result.issues.push("Sati za kontrolu nijesu u okviru punog mjesečnog fonda.");
  if ((result.hours !== fund || input.kind === "EKVIVALENT_PUNOG") && !input.proportionalConfirmed)
    result.issues.push("Potvrdite primjenjivu srazmjeru za nepuno vrijeme, dio mjeseca ili vrijeme izjednačeno sa punim.");
  result.relevantNetCents = lines.filter(line=>line.sifra_primanja === "001").reduce((sum,line)=>sum+line.neto_cent,0);
  if (input.kind !== "NAKNADA" && input.relevantNetCents != null) {
    if (!Number.isSafeInteger(input.relevantNetCents) || input.relevantNetCents < 0 || input.relevantNetCents > result.relevantNetCents)
      result.issues.push("Potvrđeni relevantni neto ne može biti veći od obračunate osnovne zarade 001.");
    else result.relevantNetCents = input.relevantNetCents;
  }
  if (!lines.some(line=>line.sifra_primanja === "001") && input.kind !== "NAKNADA")
    result.issues.push("Nedostaje osnovna zarada 001 za poređenje sa minimalcem.");
  if (result.level !== null) result.minimumCents = Math.round(levelMinimumCents(Math.max(result.level,result.protectedLevel ?? 0)) * result.hours / fund);
  if (input.kind === "NAKNADA") {
    if (!Number.isSafeInteger(input.relevantNetCents) || input.relevantNetCents! < 0 ||
      !Number.isSafeInteger(input.benefitMinimumCents) || input.benefitMinimumCents! <= 0 || !input.proportionalConfirmed)
      result.issues.push("Naknada: potvrdite pravni osnov, relevantni neto i primjenjivi minimum naknade/refundacije.");
    else {
      result.relevantNetCents = input.relevantNetCents!; result.minimumCents = input.benefitMinimumCents!;
      if (input.relevantNetCents! > lines.reduce((sum,line)=>sum+line.neto_cent,0))
        result.issues.push("Relevantni neto naknade ne može biti veći od stvarno obračunatog mjesečnog neta.");
    }
  }
  result.shortfallCents = result.minimumCents === null ? null : Math.max(0,result.minimumCents-result.relevantNetCents);
  result.status = result.issues.length ? "MISSING" : result.shortfallCents! > 0 ? "BELOW" : "OK";
  if (result.status === "BELOW") result.issues.push("Relevantni neto je ispod potrebnog minimuma. Ispravite ulaze i ponovite obračun.");
  return result;
}
