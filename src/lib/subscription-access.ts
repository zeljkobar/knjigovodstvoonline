import "server-only";
import type { Prisma } from "@prisma/client";
import { getCurrentUser, isDirectFiscalTenantUser } from "./auth";
import { hasDirectPortalPermission } from "./direct-portal-policy";
import { fiscalLicenseState, type FiscalOperation } from "./fiscal-license-access";
import { configurablePermissionActions, type PermissionAction } from "./permission-policy";
import { moduleAccess } from "./module-access";
import { unavailable } from "./module-policy";
import { hasRolePermission } from "./permissions";
import { prisma } from "./prisma";
import {
  podgoricaBusinessDate, type SubscriptionService
} from "./subscription-policy";

const accountingModules = [
  "nalozi", "izlazni_racuni", "ulazni_racuni", "pdv", "izvodi", "putni_nalozi",
  "plate", "osnovna_sredstva", "zavrsni_racun", "izvjestaji", "dokumentacija",
  "virmani", "sep", "irms", "robno", "kalkulacije", "korisnici", "portal", "masovne_radnje"
] as const;
type AccountingModule = typeof accountingModules[number];

// Construct on the server from the operation and the affected records. For a move,
// include both the old and new accounting dates (PostgreSQL DATE, UTC midnight).
export type SubscriptionRequest = {
  agencijaId: string;
  firmaId: string;
  akcija: PermissionAction;
  poslovnaGodinaId?: string;
  datumi?: readonly Date[];
} & ({ modul: AccountingModule; portal?: false } | (FiscalOperation & { portal?: boolean }));

function assignmentOn(userId: string, day: Date) {
  return {
    korisnik_id: userId, is_deleted: false,
    AND: [
      { OR: [{ valid_from: null }, { valid_from: { lte: day } }] },
      { OR: [{ valid_to: null }, { valid_to: { gte: day } }] }
    ]
  };
}

async function portalPermission(
  db: Prisma.TransactionClient, userId: string, request: SubscriptionRequest, day: Date
) {
  const grants = await db.korisnikFirma.findMany({
    where: {
      ...assignmentOn(userId, day), fiscal_portal_enabled: true,
      firma: { agencija_id: request.agencijaId, aktivan: true, is_deleted: false }
    },
    take: 2, select: { firma_id: true, fiscal_portal_permissions: true }
  });
  if (grants.length !== 1 || grants[0].firma_id !== request.firmaId) return false;
  const keys = new Set(grants[0].fiscal_portal_permissions);
  return hasDirectPortalPermission(keys, { modul: "fiskalizacija", akcija: "view" }) &&
    hasDirectPortalPermission(keys, request);
}

async function businessRestriction(db: Prisma.TransactionClient, request: SubscriptionRequest, write: boolean) {
  const { agencijaId, firmaId, poslovnaGodinaId, datumi = [], modul } = request;
  const dated = write && !["korisnici", "dokumentacija", "izvjestaji"].includes(modul);
  if (dated && !datumi.length) return "MISSING_DATES";
  if (!poslovnaGodinaId) return datumi.length ? "INVALID_YEAR" : null;
  const year = await db.poslovnaGodina.findFirst({
    where: { id: poslovnaGodinaId, firma_id: firmaId, firma: { agencija_id: agencijaId } },
    select: { datum_od: true, datum_do: true, zakljucena: true }
  });
  if (!year || datumi.some(date => !Number.isFinite(date.getTime()) ||
      date < year.datum_od || date > year.datum_do)) return "INVALID_YEAR";
  if (!write) return null;
  if (year.zakljucena) return "YEAR_LOCKED";
  if (datumi.length && await db.pdvPeriod.findFirst({
    where: {
      agencija_id: agencijaId, firma_id: firmaId, poslovna_godina_id: poslovnaGodinaId,
      mjesec: { in: datumi.map(date => date.getUTCMonth() + 1) }, status: "LOCKED"
    },
    select: { id: true }
  })) return "VAT_LOCKED";
  return null;
}

const validActions = new Set<string>([...configurablePermissionActions, "approve"]);
const validModules = new Set<string>([...accountingModules, "fiskalizacija", "pos"]);

function isRead(action: PermissionAction) {
  return action === "view" || action === "export";
}

async function evaluate(db: Prisma.TransactionClient, request: SubscriptionRequest) {
  const { agencijaId, firmaId, modul, akcija } = request;
  const service: SubscriptionService = modul === "pos" ? "POS" : modul === "fiskalizacija" ? "OFFICE" : "ACCOUNTING";
  const deny = <T extends string>(reason: T) => ({ allowed: false, service, reason } as const);
  const user = await getCurrentUser(db);
  if (!user) return deny("INACTIVE_OR_UNAUTHENTICATED");
  if (!agencijaId || !firmaId || user.rola === "admin" || user.agencija_id !== agencijaId ||
      !validActions.has(akcija) || !validModules.has(modul)) return deny("FORBIDDEN");

  const day = podgoricaBusinessDate();
  if (request.portal) {
    if (service === "ACCOUNTING" || user.rola === "admin_agencije" ||
        !await portalPermission(db, user.id, request, day)) return deny("FORBIDDEN");
  } else if (isDirectFiscalTenantUser(user) || !await hasRolePermission(user, request, db)) {
    return deny("FORBIDDEN");
  }
  const company = await db.firma.findFirst({
    where: {
      id: firmaId, agencija_id: agencijaId, is_deleted: false,
      korisnici: user.rola === "admin_agencije" ? undefined : { some: assignmentOn(user.id, day) }
    },
    select: { aktivan: true }
  });
  if (!company) return deny("FORBIDDEN");
  const write = !isRead(akcija);
  if (write && !company.aktivan) return deny("COMPANY_INACTIVE");

  const accounting = async () => {
    const { state, blocked } = await moduleAccess(db, agencijaId, firmaId, day);
    if (state !== "ACTIVE") return state;
    return unavailable(blocked, modul, akcija) || (user.rola === "klijent" && blocked.includes("PORTAL"))
      ? "MODULE_DISABLED" as const : "ACTIVE" as const;
  };
  const state = request.modul === "pos" || request.modul === "fiskalizacija"
    ? await fiscalLicenseState(db, { agencija_id: agencijaId, firma_id: firmaId }, request, day)
    : await accounting();
  if (state === "INVALID_REGISTER" || (write && state !== "ACTIVE")) return deny(state);
  const locked = await businessRestriction(db, request, write);
  if (locked) return deny(locked);
  // A slow lookup can itself straddle midnight. Require a fresh request in that case.
  if (write && day.getTime() !== podgoricaBusinessDate().getTime()) return deny("BUSINESS_DATE_CHANGED");
  return { allowed: true, service, reason: state } as const;
}

export function checkSubscriptionAccess(request: SubscriptionRequest) {
  return evaluate(prisma, request);
}

export class SubscriptionAccessError extends Error {
  constructor(readonly reason: string) {
    super(reason);
    this.name = "SubscriptionAccessError";
  }
}

// Call inside the transaction immediately before mutation. Never accept a cached decision.
export async function requireSubscriptionWrite(
  tx: Prisma.TransactionClient,
  request: SubscriptionRequest & { akcija: Exclude<PermissionAction, "view" | "export"> }
) {
  if (isRead(request.akcija)) throw new SubscriptionAccessError("WRITE_REQUIRED");
  const decision = await evaluate(tx, request);
  if (!decision.allowed) throw new SubscriptionAccessError(decision.reason);
  return decision;
}
