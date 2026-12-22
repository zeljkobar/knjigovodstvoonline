import type { VrstaPretplate } from "@prisma/client";
import { CatalogError, dayKey, shortDate } from "./subscription-catalog";

export const kinds: Record<VrstaPretplate, string> = {
  REDOVNA: "Redovna", PROBNA: "Probni rad",
  GRATIS_PRIVREMENO: "Privremeni GRATIS", GRATIS_TRAJNO: "Trajni GRATIS"
};
export const trialServices = ["SEP_NOCNI", "AUTO_IZVODI", "AUTO_DOKUMENTACIJA", "ONEDRIVE"];
export const periodLabels = {
  MJESECNI: "Mjesečno", GODISNJI: "Godišnje", TROMJESECNI: "Tromjesečno",
  POLUGODISNJI: "Polugodišnje", SEZONSKI: "Sezonski"
};
export type DecisionState = { token?: string; summary?: string[]; error?: string; saved?: boolean };

export function calendarDay(value: string) {
  const day = new Date(value);
  if (!/^\d{4}-\d\d-\d\d$/.test(value) || !Number.isFinite(+day) || dayKey(day) !== value) {
    throw new CatalogError("Unesite ispravan datum.");
  }
  return day;
}

export function shiftDays(day: Date, days: number) {
  return new Date(day.getTime() + days * 86400000);
}

// Renew through the same day next month/year. End-of-month stays end-of-month.
export function extendEnd(end: Date, months: number) {
  const y = end.getUTCFullYear(), m = end.getUTCMonth() + months;
  const last = new Date(Date.UTC(y, m + 1, 0));
  return shiftDays(end, 1).getUTCDate() === 1 || last.getUTCDate() < end.getUTCDate()
    ? last : new Date(Date.UTC(y, m, end.getUTCDate()));
}

export function initialEnd(start: Date, months: number) {
  const y = start.getUTCFullYear(), m = start.getUTCMonth() + months;
  return new Date(Date.UTC(y, m, Math.min(start.getUTCDate() - 1, new Date(Date.UTC(y, m + 1, 0)).getUTCDate())));
}

export function rangeText(start: Date, end: Date | null) {
  return shortDate(start) + " – " + (end ? shortDate(end) : "Trajno");
}
