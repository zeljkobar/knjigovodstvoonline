import type { VrstaPretplate } from "@prisma/client";
import { podgoricaBusinessDate } from "./direct-portal-policy";

export { podgoricaBusinessDate };

export type SubscriptionService = "ACCOUNTING" | "OFFICE" | "POS";

export const periodFields = {
  vrsta: true, pocinje_at: true, istice_at: true, status: true, samo_pregled: true
} as const;

type Period = {
  vrsta: VrstaPretplate | null;
  pocinje_at: Date;
  istice_at: Date | null;
  status: string;
  samo_pregled: boolean;
};

// A future renewal must not hide today's terms or a gap after an expired contract.
export async function relevantPeriod<T>(
  day: Date,
  find: (where: { status: { not: string }; pocinje_at: { lte: Date } | { gt: Date } },
         orderBy: { pocinje_at: "asc" | "desc" }) => Promise<T | null>
) {
  const status = { not: "PONISTENA" };
  return await find({ status, pocinje_at: { lte: day } }, { pocinje_at: "desc" })
    ?? find({ status, pocinje_at: { gt: day } }, { pocinje_at: "asc" });
}

// day and the two PostgreSQL DATE fields represent calendar dates at UTC midnight.
export function periodState(period: Period | null, day: Date, service: SubscriptionService) {
  if (!period?.vrsta || period.status === "PONISTENA") return "UNCONFIGURED";
  if (period.vrsta === "PROBNA" && service !== "ACCOUNTING") return "INVALID_TERMS";
  if ((period.vrsta === "GRATIS_TRAJNO") !== (period.istice_at === null) ||
      (period.istice_at && period.istice_at < period.pocinje_at)) return "INVALID_TERMS";
  if (day < period.pocinje_at) return "NOT_STARTED";
  if (period.istice_at && day > period.istice_at) return "EXPIRED";
  if (period.samo_pregled || ["PAUZIRANA", "BLOKIRANA", "DEAKTIVIRANA"].includes(period.status)) {
    return "READ_ONLY";
  }
  // Expiration labels can lag behind a renewal. Dates determine actual validity.
  if (!["AKTIVNA", "ISTICE_USKORO", "ISTEKLA"].includes(period.status)) return "INVALID_TERMS";
  return "ACTIVE";
}
