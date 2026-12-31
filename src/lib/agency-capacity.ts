import "server-only";
import { cache } from "react";
import type { Prisma } from "@prisma/client";
import { accountingChecksEnabled } from "./accounting-restriction";
import { checkSubscriptionLimit } from "./subscription-limits";
import { periodFields, periodState, podgoricaBusinessDate, relevantPeriod } from "./subscription-policy";

type Db = Prisma.TransactionClient;
type Resource = "firms" | "users";

// The last day of bookkeeping is inclusive. Newly founded clients need no
// contract, business year or movements to occupy their first place.
export function countedFirms(day: Date): Prisma.FirmaWhereInput {
  return {
    aktivan: true, is_deleted: false, is_platform_demo: false, status_firme: "ACTIVE",
    OR: [
      { ugovor: null },
      { ugovor: { is: { OR: [{ datum_prestanka: null }, { datum_prestanka: { gte: day } }] } } }
    ]
  };
}

// Direct fiscal tenants use a worker role for their portal accounts. A worker
// with regular agency assignments still counts even if also a fiscal operator.
const fiscalTypes = ["FISCAL_OPERATOR", "FISCAL_CLIENT"];
export const countedUsers: Prisma.KorisnikWhereInput = {
  aktivan: true, is_deleted: false,
  OR: [
    { rola: "admin_agencije" },
    { rola: "korisnik_agencije", OR: [
      { firme: { none: { is_deleted: false, access_type: { in: fiscalTypes } } } },
      { firme: { some: { is_deleted: false, OR: [{ access_type: null }, { access_type: { notIn: fiscalTypes } }] } } }
    ] }
  ]
};

// For the dashboard and its subscription banner only. Limit checks use fresh counts.
export const agencyUsageCounts = cache(async (db: Db, agency: string, day: number) =>
  Promise.all([used(db, agency, "firms", new Date(day)), used(db, agency, "users", new Date(day))])
);

function used(db: Db, agencija_id: string, resource: Resource, day: Date) {
  return resource === "firms"
    ? db.firma.count({ where: { agencija_id, ...countedFirms(day) } })
    : db.korisnik.count({ where: { agencija_id, ...countedUsers } });
}

export async function agencyLimits(db: Db, agencija_id: string, day = podgoricaBusinessDate()) {
  const contract = await relevantPeriod(day, (period, orderBy) => db.agencijaPretplata.findFirst({
    where: { agencija_id, ...period }, orderBy,
    select: { ...periodFields, paket_id: true, max_firmi: true, max_korisnika: true,
      stavke: {
        where: { agencija_id, usluga: { in: ["DODATNA_FIRMA", "DODATNI_KORISNIK"] },
          ukljucena: true, status: { not: "PONISTENA" }, pocinje_at: { lte: day },
          OR: [{ firma_id: null }, { firma: { agencija_id, ...countedFirms(day) } }] },
        select: { ...periodFields, usluga: true, kvota: true, ukljucena: true }
      }
    }
  }));
  if (!contract?.paket_id || periodState(contract, day, "ACCOUNTING") !== "ACTIVE") return null;
  return contractLimits(contract, day);
}

export function contractLimits(contract: {
  max_firmi: number | null; max_korisnika: number | null;
  stavke: (NonNullable<Parameters<typeof periodState>[0]> & { usluga: string; kvota: number | null; ukljucena: boolean })[];
}, day: Date) {
  function total(base: number | null, service: string) {
    for (const item of contract.stavke) {
      if (!item.ukljucena || item.usluga !== service || periodState(item, day, "ACCOUNTING") !== "ACTIVE") continue;
      if (base === null || item.kvota === null) return null;
      base += item.kvota;
    }
    return base;
  }
  return {
    firms: total(contract.max_firmi, "DODATNA_FIRMA"),
    users: total(contract.max_korisnika, "DODATNI_KORISNIK")
  };
}

export async function capacityUsage(db: Db, agency: string, resource: Resource) {
  const day = podgoricaBusinessDate();
  const [limits, count] = await Promise.all([agencyLimits(db, agency, day), used(db, agency, resource, day)]);
  return { count, limit: limits?.[resource] };
}

export class CapacityError extends Error {
  constructor(readonly resource: Resource, readonly agency: string, readonly inactive: boolean) {
    super(inactive ? "Nema aktivne pretplate." : "Dostignut je ugovoreni limit.");
  }

  get adminPath() {
    return "/admin/pretplate/" + this.agency + "?limit=" + (this.inactive ? "inactive" : this.resource);
  }
}

// Use inside a READ COMMITTED transaction. Take the agency lock before counting,
// then evaluate the actual change (including role/contract changes) before commit.
// An exception must escape the transaction, rolling back invitations and transfers too.
export async function withCapacity<T>(tx: Db, agency: string, resource: Resource, write: () => Promise<T>) {
  if (!accountingChecksEnabled()) return write();
  const [owner] = await tx.$queryRaw<{ is_fiscal_direct_container: boolean }[]>`
    SELECT is_fiscal_direct_container FROM agencije WHERE id = ${agency}::uuid AND NOT is_deleted FOR UPDATE
  `;
  if (!owner) throw new CapacityError(resource, agency, true);
  if (owner.is_fiscal_direct_container) return write();
  const day = podgoricaBusinessDate();
  const before = await used(tx, agency, resource, day);
  const result = await write();
  const after = await used(tx, agency, resource, day);
  if (after > before) {
    const limits = await agencyLimits(tx, agency, day);
    if (!limits || checkSubscriptionLimit({ ukljucena: true, kvota: limits[resource] }, before, after - before) === "LIMIT_REACHED") {
      throw new CapacityError(resource, agency, !limits);
    }
  }
  return result;
}
