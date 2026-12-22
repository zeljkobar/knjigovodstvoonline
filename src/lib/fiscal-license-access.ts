import "server-only";
import type { Prisma } from "@prisma/client";
import { mapDirectPortalReadiness } from "./direct-portal-policy";
import { periodFields, periodState, relevantPeriod } from "./subscription-policy";

export type FiscalOperation =
  | { modul: "fiskalizacija" }
  | { modul: "pos"; kasaId: string };

// Caller verifies the signed-in user, company and permissions before this lookup.
export async function fiscalLicenseState(
  db: Prisma.TransactionClient,
  scope: { agencija_id: string; firma_id: string },
  operation: FiscalOperation,
  day: Date
) {
  if (operation.modul === "pos") {
    if (!operation.kasaId) return "INVALID_REGISTER";
    const register = await db.posRegister.findFirst({
      where: { ...scope, id: operation.kasaId, is_deleted: false },
      select: { aktivan: true, fiscal_business_unit_id: true }
    });
    if (!register) return "INVALID_REGISTER";
    const license = await relevantPeriod(day, (period, orderBy) => db.posLicenca.findFirst({
      where: { ...scope, pos_register_id: operation.kasaId, ...period },
      orderBy, select: { ...periodFields, fiscal_business_unit_id: true }
    }));
    const state = periodState(license, day, "POS");
    if (state !== "ACTIVE") return state;
    if (!register.aktivan || register.fiscal_business_unit_id !== license?.fiscal_business_unit_id ||
        !await db.posPodesavanje.findFirst({ where: { ...scope, aktivan: true }, select: { id: true } })) {
      return "REGISTER_UNAVAILABLE";
    }
  } else {
    const license = await relevantPeriod(day, (period, orderBy) => db.firmaOfficeLicenca.findFirst({
      where: { ...scope, ...period }, orderBy, select: periodFields
    }));
    const state = periodState(license, day, "OFFICE");
    if (state !== "ACTIVE") return state;
  }
  const link = await db.fiscalCompanyLink.findFirst({
    where: scope,
    select: {
      fiscal_api_company_id: true, fiscal_environment: true,
      onboarding_status: true, is_suspended: true
    }
  });
  return mapDirectPortalReadiness(link).blocksChanges ? "FISCAL_NOT_READY" : "ACTIVE";
}
