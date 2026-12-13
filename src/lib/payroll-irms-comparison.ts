import type { IrmsInsuredRow } from "./irms-insured-types";

export type ComparisonWorker = { id: string; ime: string; prezime: string; jmbg: string | null; aktivan: boolean; zaposlen: boolean; start: string; end: string };
export type ComparisonKind = "linked" | "new" | "terminated" | "local-only" | "review";
export type PayrollIrmsComparisonRow = {
  key: string; jmbg: string; locals: ComparisonWorker[]; insured: IrmsInsuredRow[];
  kind: ComparisonKind; matched: boolean; differences: { field: string; local: string; remote: string }[]; notes: string[];
};
export const comparisonKinds = {
  linked: "Povezan po JMB-u", new: "Nov aktivni osiguranik", terminated: "Odjavljen na IRMS-u",
  "local-only": "Samo u našoj evidenciji", review: "Za ručnu provjeru",
};
export function comparisonJmb(value: string | null) {
  const normalized = (value ?? "").trim().replace(/[\s-]/g, "");
  return /^\d{13}$/.test(normalized) ? normalized : null;
}
export function insuranceCalendarDate(value: string) {
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parsed = new Date(value.replace(" ", "T"));
  if (Number.isNaN(parsed.getTime())) return "";
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Podgorica", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(parsed).map(p=>[p.type,p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
export function comparePayrollIrms(workers: ComparisonWorker[], insured: IrmsInsuredRow[]): PayrollIrmsComparisonRow[] {
  const groups = new Map<string, PayrollIrmsComparisonRow>();
  function group(key: string, jmbg: string) {
    if (!groups.has(key)) groups.set(key,{key,jmbg,locals:[],insured:[],kind:"review",matched:false,differences:[],notes:[]});
    return groups.get(key)!;
  }
  for (const worker of workers) { const jmbg = comparisonJmb(worker.jmbg); group(jmbg ?? `local:${worker.id}`, jmbg ?? worker.jmbg ?? "").locals.push(worker); }
  for (const row of insured) { const jmbg = comparisonJmb(row.idNumber); group(jmbg ?? `irms:${row.id}`, jmbg ?? row.idNumber).insured.push(row); }
  const normalizedName = (value: string) => value.trim().replace(/\s+/g," ").toLocaleUpperCase("sr-Latn");
  for (const row of groups.values()) {
    if (!comparisonJmb(row.jmbg)) { row.notes.push("Nedostaje potpun JMB od 13 cifara. Nema povezivanja po imenu."); continue; }
    if (row.locals.length > 1) { row.notes.push("Više radnika u ovoj firmi ima isti JMB. Nijedan nije automatski izabran."); continue; }
    const active = row.insured.filter(r=>r.active);
    row.matched = row.locals.length === 1 && row.insured.length > 0;
    row.kind = row.insured.length ? active.length ? row.locals.length ? "linked" : "new" : "terminated" : "local-only";
    if (row.kind === "new") row.notes.push("Aktivan na IRMS-u; nema radnika sa ovim JMB-om u našoj firmi.");
    if (row.kind === "terminated" && !row.locals.length) row.notes.push("Istorijska odjava; nema radnika kod nas. Nije predlog za novog aktivnog radnika.");
    if (row.kind === "local-only") row.notes.push("Nije pronađen na preuzetoj IRMS listi. To nije potvrda odjave.");
    if (row.insured.length > 1) row.notes.push(`${row.insured.length} zapisa osiguranja objedinjeno po JMB-u; istorija je prikazana ispod.`);
    if (active.length > 1) row.notes.push("Više aktivnih osiguranja. Datumi nijesu automatski izabrani za poređenje.");
    const worker = row.locals[0];
    if (!row.matched || !worker) continue;
    const add = (field: string, local: string, remote: string) => { if (local !== remote) row.differences.push({field,local:local||"—",remote:remote||"—"}); };
    add("Status",worker.aktivan && worker.zaposlen ? "Aktivan" : "Neaktivan",active.length ? "Aktivan" : "Neaktivan");
    const candidates = active.length ? active : [...row.insured].sort((a,b)=>(insuranceCalendarDate(b.endDate)||insuranceCalendarDate(b.startDate)).localeCompare(insuranceCalendarDate(a.endDate)||insuranceCalendarDate(a.startDate)));
    const selected = candidates.length === 1 || !active.length && candidates.length > 1 &&
      (insuranceCalendarDate(candidates[0].endDate)||insuranceCalendarDate(candidates[0].startDate)) !== (insuranceCalendarDate(candidates[1].endDate)||insuranceCalendarDate(candidates[1].startDate)) ? candidates[0] : null;
    const names = [...new Set(row.insured.map(r=>normalizedName(r.fullName)))];
    const localName = `${worker.ime} ${worker.prezime}`;
    if (!names.includes(normalizedName(localName))) add("Ime i prezime",localName,[...new Set(row.insured.map(r=>r.fullName))].join(" / "));
    if (names.length > 1) row.notes.push("IRMS istorija sadrži različite zapise imena; provjerite podatke osobe.");
    if (selected) {
      add("Početak rada / osiguranja",worker.start,insuranceCalendarDate(selected.startDate));
      add("Prestanak rada / osiguranja",worker.end,insuranceCalendarDate(selected.endDate));
      if (!active.length && !selected.endDate) row.notes.push("IRMS označava neaktivno osiguranje, ali datum prestanka nije dostupan.");
    } else if (!active.length) row.notes.push("Posljednji istorijski zapis nije jednoznačan. Datumi nijesu poređeni.");
  }
  return [...groups.values()].sort((a,b)=>(a.locals[0] ? `${a.locals[0].prezime} ${a.locals[0].ime}` : a.insured[0]?.fullName ?? "").localeCompare(b.locals[0] ? `${b.locals[0].prezime} ${b.locals[0].ime}` : b.insured[0]?.fullName ?? "","sr-Latn"));
}
