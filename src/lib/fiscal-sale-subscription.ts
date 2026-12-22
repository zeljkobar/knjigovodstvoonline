import { moduleDenied } from "./module-access";
import "server-only";
import type { Prisma } from "@prisma/client";
import { fiscalLicenseState, type FiscalOperation } from "./fiscal-license-access";
import { accountingChecksEnabled, accountingPeriod } from "./accounting-restriction";
import { podgoricaBusinessDate } from "./subscription-policy";

type Db = Prisma.TransactionClient;
type Scope = { agencijaId: string; firmaId: string };
export const deferredAccounting = "SUBSCRIPTION_DEFERRED";

// Rollout for existing tenants follows the reconciliation in step 12.
export const fiscalChecksEnabled = () => accountingChecksEnabled() || process.env.SUBSCRIPTION_FISCAL_ENFORCEMENT === "true";

// Called only for first issuance. Recovery, corrections and shift closure retain
// the original document's permissions, environment and idempotency checks.
export async function canStartSale(db: Db, ctx: Scope, operation: FiscalOperation) {
  if (!fiscalChecksEnabled()) return true;
  return await fiscalLicenseState(db, {
    agencija_id: ctx.agencijaId, firma_id: ctx.firmaId
  }, operation, podgoricaBusinessDate()) === "ACTIVE";
}

export async function saleRegisters<T extends { id: string }>(db: Db, ctx: Scope, registers: T[]) {
  if (!fiscalChecksEnabled()) return registers;
  const available = await Promise.all(registers.map(r => canStartSale(db, ctx, { modul: "pos", kasaId: r.id })));
  return registers.filter((_, i) => available[i]);
}

export async function draftAllowed(db: Db, ctx: Scope, mode: string) {
  if (!accountingChecksEnabled()) return true;
  return mode === "SUMMA" ? canStartSale(db, ctx, { modul: "fiskalizacija" }) : !await accountingPaused(db, ctx.agencijaId) &&
    !await moduleDenied(db, ctx.agencijaId, ctx.firmaId, ["ROBNO"]);
}

export async function salesCatalogAvailable(db: Db, ctx: Scope) {
  if (!accountingChecksEnabled() || await canStartSale(db, ctx, { modul: "fiskalizacija" })) return true;
  const registers = await db.posRegister.findMany({
    where: { agencija_id: ctx.agencijaId, firma_id: ctx.firmaId, aktivan: true, is_deleted: false }, select: { id: true }
  });
  return (await saleRegisters(db, ctx, registers)).length > 0;
}

export async function accountingPaused(db: Db, agency: string, company?: string) {
  if (!fiscalChecksEnabled()) return false;
  return (await accountingPeriod(db, agency)).state !== "ACTIVE" ||
    !!(company && await moduleDenied(db, agency, company, ["IZLAZNI_RACUNI", "NALOZI"]));
}

export async function needsAccounting(db: Db, agency: string, mode: "CONFIGURED" | "FISCAL_ONLY") {
  if (!fiscalChecksEnabled()) return mode === "CONFIGURED";
  const tenant = await db.agencija.findUniqueOrThrow({
    where: { id: agency }, select: { is_fiscal_direct_container: true }
  });
  return !tenant.is_fiscal_direct_container;
}

export async function saleAccountingState(db: Db, scope: Scope | string, required: boolean, pazar = false) {
  if (!required) return "NOT_REQUIRED";
  const paused = typeof scope === "string" ? await accountingPaused(db, scope)
    : await accountingPaused(db, scope.agencijaId, scope.firmaId);
  if (paused) return deferredAccounting;
  return pazar ? "WAITING_PAZAR" : "ACCOUNTING_PENDING";
}

// Re-read the year inside the write transaction. The advisory lock used by each
// posting service protects against another request finishing the same document.
export async function recoveryBlock(db: Db, ctx: Scope & { poslovnaGodinaId: string },
  invoice: { id: string; fiscal_error_code: string | null; datum_racuna: Date; datum_prometa: Date; nalog_id: string | null; kif_entry_id: string | null }) {
  if (invoice.fiscal_error_code === "LOCAL_RECONCILIATION_REQUIRED") return "lokalno_uskladjivanje";
  if (invoice.nalog_id || invoice.kif_entry_id) return "povezan";
  const scope = { agencija_id: ctx.agencijaId, firma_id: ctx.firmaId, poslovna_godina_id: ctx.poslovnaGodinaId };
  const year = await db.poslovnaGodina.findFirst({
    where: { id: ctx.poslovnaGodinaId, firma_id: ctx.firmaId, firma: { agencija_id: ctx.agencijaId } },
    select: { zakljucena: true }
  });
  if (!year || year.zakljucena) return "godina";
  if (await db.pdvPeriod.findFirst({ where: {
    ...scope, mjesec: { in: [invoice.datum_racuna, invoice.datum_prometa].map(d => d.getUTCMonth()+1) }, status: "LOCKED"
  }, select: { id: true } })) return "pdv_period";
  if (await db.nalog.findFirst({
    where: { ...scope, izvorni_dokument_id: invoice.id, is_deleted: false }, select: { id: true }
  })) return "povezan";
  if (await db.kifEntry.findFirst({
    where: { ...scope, source_type: "OUTGOING_INVOICE", source_id: invoice.id, is_deleted: false }, select: { id: true }
  })) return "povezan";
  if (await accountingPaused(db, ctx.agencijaId, ctx.firmaId)) return "pretplata";
  return null;
}
