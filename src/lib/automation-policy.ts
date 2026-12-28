import type { AgencijaPretplataStavka } from "@prisma/client";
import { serviceNames } from "./subscription-catalog";
import { periodState } from "./subscription-policy";

export const automations = ["SEP_NOCNI", "AUTO_IZVODI", "AUTO_DOKUMENTACIJA", "ONEDRIVE"] as const;
export const quotaFull = "Popunjena je kvota automatizacije.";
export const quotaMissing = "Nema važećih mjesta za ovu automatizaciju.";
export type Automation = typeof automations[number];
export const extraService = (code: Automation) => "DODATNO_" + code;
export const extraNames: Record<string, string> = Object.fromEntries(automations.map(code =>
  [extraService(code), "Dodatna mjesta · " + serviceNames[code]]));
export const contractServices = { ...serviceNames, ...extraNames };
export const isAutomation = (code: string): code is Automation => automations.some(key => key === code);

type Grant = Pick<AgencijaPretplataStavka, "usluga" | "firma_id" | "ukljucena" | "kvota" |
  "pocinje_at" | "istice_at" | "samo_pregled" | "status" | "vrsta">;
type Seat = { firma_id: string; usluga: string };
type Limit = number | null;
const add = (base: Limit, extra: Limit) => base === null || extra === null ? null : base + extra;

// Rows are scoped to the current agreement and seats are ordered by activation.
// A reduction pauses the newest excess assignments without deleting settings.
export function automationQuota(code: Automation, items: readonly Grant[], seats: readonly Seat[], day: Date) {
  const current = items.filter(i => i.status !== "PONISTENA" && i.pocinje_at <= day && (!i.istice_at || i.istice_at >= day));
  const enabled = (row: Grant) => row.ukljucena && periodState(row, day, "ACCOUNTING") === "ACTIVE";
  const base = current.find(i => i.usluga === code && !i.firma_id);
  const extension = current.find(i => i.usluga === extraService(code) && !i.firma_id);
  const included = base && enabled(base) ? base.kvota : 0;
  const extra = extension && enabled(extension) ? extension.kvota : 0;
  const limit = add(included, extra);
  const specific = new Map<string, boolean>();
  for (const row of current) {
    if (row.usluga === code && row.firma_id) specific.set(row.firma_id, enabled(row) && row.kvota !== 0);
  }
  const selected = new Set(seats.filter(s => s.usluga === code).map(s => s.firma_id));
  const shared = [...selected].filter(id => !specific.has(id));
  const used = new Set(limit === null ? shared : shared.slice(0, limit));
  const dedicated = [...specific].filter(([,allowed]) => allowed).map(([id]) => id);
  const sharedUsed = used.size;
  for (const id of dedicated) if (selected.has(id)) used.add(id);
  function reason(id: string) {
    if (used.has(id) || specific.get(id)) return null;
    if (specific.has(id)) return "Usluga je isključena za firmu.";
    if (limit === 0) return quotaMissing;
    return limit !== null && shared.length >= limit ? quotaFull : null;
  }
  return { included, extra, limit, dedicated, total: add(limit, dedicated.length),
    sharedUsed, sharedSelected: shared.length, selected, used, reason };
}
