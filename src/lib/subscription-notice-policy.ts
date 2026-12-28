import { shortDate } from "./subscription-catalog";
import { periodState, type SubscriptionService } from "./subscription-policy";

export type Notice = { title: string; text: string; urgent?: boolean; stopsSale?: boolean; channel?: "POS" | "OFFICE" };
type Term = NonNullable<Parameters<typeof periodState>[0]>;

export const daysLeft = (end: Date, day: Date) => (end.getTime() - day.getTime()) / 86400000;
export function remaining(end: Date, day: Date) {
  const n = daysLeft(end, day);
  if (n < 0) return "Isteklo";
  return n === 0 ? "Danas je posljednji dan" : n === 1 ? "Još 1 dan" : "Još " + n + " dana";
}

// The next approved term can start the day after this one, with no interruption.
export function continues(term: Term, next: Term | undefined, channel: SubscriptionService) {
  return !!term.istice_at && !!next && daysLeft(next.pocinje_at, term.istice_at) === 1 &&
    periodState(next, next.pocinje_at, channel) === "ACTIVE";
}

export function expiryNotice(label: string, end: Date | null, day: Date, after: string, trial = false): Notice | null {
  if (!end) return null;
  const n = daysLeft(end, day);
  if (n < 0 || n > 15) return null;
  const title = label + " · " + remaining(end, day);
  const detail = trial && n > 3 && n <= 7 ? " Za nastavak izaberite paket sa administratorom platforme." : " " + after;
  return { title, text: "Važi do " + shortDate(end) + detail, urgent: n <= 3 };
}

export function licenseNotice(label: string, channel: "POS" | "OFFICE", terms: Term[], day: Date, enforce: boolean): Notice | null {
  const current = terms.find(t => t.pocinje_at <= day);
  if (!current) return null;
  const state = periodState(current, day, channel);
  if (state === "ACTIVE") {
    if (terms.some(t => continues(current, t, channel))) return null;
    return expiryNotice(label, current.istice_at, day, "Za nastavak izdavanja računa produžite licencu.");
  }
  if (state !== "EXPIRED" && state !== "READ_ONLY") return null;
  const title = label + (state === "EXPIRED" ? " · Licenca je istekla " + shortDate(current.istice_at!) : " · Ručno ograničenje");
  const text = enforce ? "Nova prodaja je zaustavljena za ovu uslugu. Možete pregledati i štampati račune, dovršiti započeto slanje, izvršiti povrat ili korigovati raniji račun." +
    (channel === "POS" ? " Otvorenu smjenu možete zatvoriti." : "") : "Provjerite uslove licence prije nastavka rada.";
  return { title, text, urgent: true, stopsSale: enforce };
}

export function statusLabel(state: ReturnType<typeof periodState>) {
  return { ACTIVE: "Aktivna", EXPIRED: "Istekla", READ_ONLY: "Samo pregled", NOT_STARTED: "Zakazana",
    INVALID_TERMS: "Provjerite uslove", UNCONFIGURED: "Bez potvrđenog paketa" }[state];
}

export function termDescription(term: Term, day: Date) {
  if (term.pocinje_at > day) return "Početak " + shortDate(term.pocinje_at);
  if (term.vrsta === "GRATIS_TRAJNO") return "Trajno";
  return term.istice_at ? remaining(term.istice_at, day) : "—";
}
