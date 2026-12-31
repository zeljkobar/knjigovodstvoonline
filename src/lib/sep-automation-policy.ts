import * as XLSX from "xlsx";

export function sepAutomationDay(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Podgorica", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const value = (key: string) => parts.find(part => part.type === key)!.value;
  return { day: `${value("year")}-${value("month")}-${value("day")}`, due: Number(value("hour")) >= 4 };
}
// Optional cutover fence. An invalid setting must not trigger an early run.
export function sepDue(now: Date, firstDay?: string) {
  const { day, due } = sepAutomationDay(now);
  if (firstDay !== undefined) sepAutomationPeriods(firstDay);
  return due && (!firstDay || day >= firstDay);
}

export function sepAutomationPeriods(day: string) {
  const date = new Date(`${day}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) throw new Error("INVALID_DAY");
  const yesterday = new Date(date.getTime() - 86400000).toISOString().slice(0, 10);
  if (date.getUTCDate() === 1) return [{ from: `${yesterday.slice(0, 7)}-01`, to: yesterday }];
  return [{ from: `${day.slice(0, 7)}-01`, to: yesterday }];
}
const localDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Podgorica", year: "numeric", month: "2-digit", day: "2-digit" });
const localTime = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Podgorica", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

function wallTime(value: unknown) {
  let y: number, m: number, d: number, h: number, min: number, sec: number;
  if (typeof value === "number") {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (!parsed) throw new Error("Neispravan datum u SEP redu.");
    ({ y, m, d, H: h, M: min } = parsed); sec = Math.round(parsed.S);
  } else {
    const raw = String(value ?? "").trim();
    const iso = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?$/.exec(raw);
    const local = /^(\d{2})\.(\d{2})\.(\d{4})\.?\s+(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/.exec(raw);
    if (iso) [, y, m, d, h, min, sec] = iso.map(Number);
    else if (local) { const [, dd, mm, yy, hh, mi, ss] = local; [y, m, d, h, min, sec] = [Number(yy), Number(mm), Number(dd), Number(hh), Number(mi), Number(ss ?? 0)]; }
    else throw new Error("Nedostaje ispravno SEP vrijeme fiskalizovanja.");
    if (iso && /(?:Z|[+-]\d{2}:\d{2})$/.test(raw)) {
      const instant = new Date(raw);
      if (!Number.isFinite(instant.getTime()) || h > 23 || new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10) !== raw.slice(0, 10)) throw new Error("Neispravan datum u SEP redu.");
      return instant.toISOString();
    }
  }
  sec = sec || 0;
  const wall = Date.UTC(y, m - 1, d, h, min, sec);
  const expected = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")} ${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  const candidates = [60, 120].map(offset => new Date(wall - offset * 60000)).filter(date => localTime.format(date) === expected);
  if (candidates.length !== 1) throw new Error("SEP vrijeme je neispravno ili dvosmisleno pri promjeni sata.");
  return candidates[0].toISOString();
}
export function sepFiscalTimestamp(value: unknown) {
  const crtd = wallTime(value);
  return { crtd, day: localDay.format(new Date(crtd)) };
}

export function sepAutomationScheduledAt(day: string) {
  return new Date(wallTime(`${day} 04:00:00`));
}

export type SepAutomationInvoice = { day: string; number: string; cents: number; link: string; iic: string; metadata: { link: string; buyerName?: string; buyerTin?: string; invoiceNumber?: string; total?: number } };
export function parseSepAutomationExcel(bytes: Buffer, pib: string, from: string, to: string) {
  const book = XLSX.read(bytes, { type: "buffer", cellDates: false });
  const sheet = book.Sheets[book.SheetNames[0]];
  if (!sheet) throw new Error("SEP Excel nema čitljiv list.");
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: true });
  if (rows.length > 10000) throw new Error("SEP Excel ima previše redova.");
  const invoices: SepAutomationInvoice[] = [], errors: string[] = [];
  const seen = new Set<string>(); let skipped = 0;
  for (const [index, row] of rows.entries()) {
    if (String(row.Status ?? "").trim().toUpperCase() !== "CORRECT") { skipped++; continue; }
    try {
      const iic = String(row["IKOF računa"] ?? "").trim().toUpperCase();
      if (!/^[0-9A-F]{32}$/.test(iic)) throw new Error("Nedostaje ispravan IKOF.");
      const { crtd, day } = sepFiscalTimestamp(row["Datum fiskalizovanja"] || row["Datum izdavanja"]);
      if (day < from || day > to) throw new Error("Datum računa je izvan traženog perioda.");
      const bu = String(row["Kod poslovne jedinice"] ?? "").trim(), cr = String(row["ENU kod"] ?? "").trim();
      const ord = Number(row["Redni broj"]);
      const amount = /^(-?)(\d+)(?:[.,](\d{1,2}))?$/.exec(String(row["Ukupna cijena (€)"] ?? "").trim());
      if (!amount) throw new Error("Neispravan iznos računa.");
      const cents = Number(amount[1] + amount[2] + (amount[3] ?? "").padEnd(2, "0"));
      if (!Number.isSafeInteger(cents)) throw new Error("Neispravan iznos računa.");
      const total = cents / 100;
      if (row["Ukupna cijena (€)"] === "" || !bu || !cr || !Number.isSafeInteger(ord) || ord < 1 || !Number.isFinite(total)) throw new Error("Nedostaju podaci za MAPR link.");
      if (seen.has(iic)) { skipped++; continue; } seen.add(iic);
      const params = new URLSearchParams({ iic, tin: pib, crtd, ord: String(ord), bu, cr, prc: total.toFixed(2) });
      const link = `https://mapr.tax.gov.me/ic/#/verify?${params}`;
      const digits = String(row["PIB kupca"] ?? "").replace(/\D/g, "");
      invoices.push({ day, number: [bu, ord, day.slice(0,4), cr].join("/"), cents, link, iic, metadata: { link, buyerName: String(row["Ime kupca"] ?? "").trim(), buyerTin: digits.length === 7 ? `0${digits}` : digits, invoiceNumber: `${ord}/${day.slice(0, 4)}`, total } });
    } catch (error) { errors.push(`Red ${index + 2}: ${error instanceof Error ? error.message : "Neispravni podaci."}`); }
  }
  return { invoices, errors, skipped, total: rows.length };
}

export const sepExportErrors: Record<string, string> = {
  PAGINATION_INCONSISTENT: "SEP je vratio ponovljen račun ili pogrešan broj računa na strani.",
  EXCEL_ROW_COUNT_MISMATCH: "Broj računa u Excelu se razlikuje od broja koji je prijavio SEP.",
  DUPLICATE_EXCEL_ID: "U SEP Excelu se ponavlja JIKR ili IKOF.",
  INVALID_EXCEL_ID: "Provjerite JIKR i IKOF u SEP Excelu. Jedna ili više oznaka nedostaju ili su neispravne.",
  INVALID_EXCEL_RESPONSE: "SEP nije vratio ispravan Excel sa statusima računa.",
  MISSING_EXPORT_COLUMNS: "SEP Excel nema sve potrebne kolone.",
  SEP_FILTER_NOT_APPLIED: "SEP je vratio račune van izabranog perioda.",
  UNVERIFIED_FISCAL_DATE: "Nije moguće provjeriti datum fiskalizacije u SEP izvještaju.",
  TABLE_CHANGED_RETRY: "Spisak računa promijenio se tokom preuzimanja sa SEP-a.",
};

// Fixed local slots. A late wake-up consumes just one slot, never a burst of overdue calls.
export function nextSepAttempt(day: string, finished: Date, code: string) {
  if (!/^(TIMEOUT|NETWORK_ERROR|HTTP_(404|408|425|429|5\d\d)|TABLE_CHANGED_RETRY|PAGINATION_INCONSISTENT|EXCEL_ROW_COUNT_MISMATCH|DUPLICATE_EXCEL_ID)$/.test(code)) return null;
  const start = sepAutomationScheduledAt(day).getTime();
  for (const minutes of [15, 60, 120, 180, 240]) {
    const slot = new Date(start + minutes * 60000);
    if (slot > finished) return slot;
  }
  return null;
}
