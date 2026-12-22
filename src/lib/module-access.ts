import "server-only";
import type { Prisma } from "@prisma/client";
import { moduleCodes, resolveModules, unavailable, type ModuleCode } from "./module-policy";
import { periodFields, periodState, podgoricaBusinessDate, relevantPeriod } from "./subscription-policy";

export const accountingChecksEnabled = () => process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT === "true";

type Db = Prisma.TransactionClient;
async function agreementFor(db: Db, agencija_id: string, companies: string[], day: Date) {
  const agreement = await relevantPeriod(day, (where, orderBy) => db.agencijaPretplata.findFirst({
    where: { agencija_id, ...where }, orderBy,
    select: { ...periodFields, paket_id: true, stavke: {
      where: { agencija_id, status: { not: "PONISTENA" }, usluga: { in: moduleCodes },
        OR: [{ firma_id: null }, { firma_id: { in: companies } }] },
      select: { ...periodFields, firma_id: true, usluga: true, ukljucena: true }
    } }
  }));
  const state = agreement?.paket_id ? periodState(agreement, day, "ACCOUNTING") : "UNCONFIGURED";
  return { state, items: agreement?.stavke ?? [] };
}

export async function moduleAccess(db: Db, agency: string, company: string | null, day = podgoricaBusinessDate()) {
  const { state, items } = await agreementFor(db, agency, company ? [company] : [], day);
  return { state, blocked: state === "ACTIVE" ? resolveModules(items, company, day) : moduleCodes };
}

export async function payrollCopyAccess(db: Db, agency: string, companies: string[]) {
  if (!accountingChecksEnabled()) return () => ({ allowed: true, singleOnly: false });
  const day = podgoricaBusinessDate();
  const { state, items } = await agreementFor(db, agency, companies, day);
  return (company: string) => {
    const blocked = state === "ACTIVE" ? resolveModules(items, company, day) : moduleCodes;
    return { allowed: !blocked.includes("PLATE"), singleOnly: blocked.includes("MASOVNE_RADNJE") };
  };
}

export async function moduleDenied(db: Db, agency: string, company: string | null, codes: ModuleCode[], action?: string) {
  if (!accountingChecksEnabled() || !codes.length) return;
  const { blocked } = await moduleAccess(db, agency, company);
  for (const code of codes) {
    const reason = unavailable(blocked, code, action);
    if (reason) return reason;
  }
}
