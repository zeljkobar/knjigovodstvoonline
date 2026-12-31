import { cache } from "react";
import { assignmentOn } from "./company-access";
import { moduleDenied } from "./module-access";
import { permissionModule, type ModuleCode } from "./module-policy";
import type { Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import { prisma } from "./prisma";
import { getCurrentUser, isDirectFiscalTenantUser } from "./auth";
import type { PermissionAction } from "./permission-policy";

export type { PermissionAction } from "./permission-policy";

export type PermissionCheck = {
  firmaId?: string | null;
  modul: string;
  akcija: PermissionAction;
  // The dedicated sales paths enforce the independent OFFICE / POS licence.
  sale?: boolean;
};

export async function hasAnyPermission(
  user: Awaited<ReturnType<typeof getCurrentUser>>,
  checks: PermissionCheck[]
) {
  const results = await Promise.all(checks.map((check) => hasPermission(user, check)));

  return results.some(Boolean);
}

export async function hasAllPermissions(
  user: Awaited<ReturnType<typeof getCurrentUser>>,
  checks: PermissionCheck[]
) {
  const results = await Promise.all(checks.map((check) => hasPermission(user, check)));

  return results.every(Boolean);
}

export async function hasAnyPermissionSet(
  user: Awaited<ReturnType<typeof getCurrentUser>>,
  sets: PermissionCheck[][]
) {
  const results = await Promise.all(
    sets.map((checks) => hasAllPermissions(user, checks))
  );

  return results.some(Boolean);
}

export async function requireAgencyUser() {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/?greska=sesija");
  }

  if (isDirectFiscalTenantUser(user)) {
    redirect("/portal");
  }

  if (!user.agencija_id || !["admin_agencije", "korisnik_agencije", "klijent"].includes(user.rola)) {
    redirect("/");
  }

  return user;
}

export async function hasPermission(
  user: Awaited<ReturnType<typeof getCurrentUser>>,
  check: PermissionCheck,
  db?: Prisma.TransactionClient
) {
  if (!await hasRolePermission(user, check, db)) return false;
  if (!user?.agencija_id || user.rola === "admin" || check.akcija === "view" || check.akcija === "export") return true;
  const code = permissionModule(check.modul);
  if (!code || (code === "ROBNO" && check.sale)) return true;
  const codes: ModuleCode[] = user.rola === "klijent" ? ["PORTAL", code] : [code];
  return !await moduleDenied(db ?? prisma, user.agencija_id, check.firmaId ?? null, codes, check.akcija);
}

async function companyAccess(db: Prisma.TransactionClient, agency: string, company: string, assignee: string | null) {
  const firma = { id: company, agencija_id: agency, aktivan: true, is_deleted: false };
  if (assignee === null) {
    return Boolean(await db.firma.findFirst({ where: firma, select: { id: true } }));
  }
  return Boolean(await db.korisnikFirma.findFirst({
    where: { ...assignmentOn(assignee), firma_id: company, firma },
    select: { id: true }
  }));
}

// Request-scoped only. A supplied transaction must see its own current data.
const renderAccess = cache(companyAccess);
export const companyGrants = cache(async (agency: string, user: string, company: string) =>
  prisma.korisnikPravo.findMany({
    where: { agencija_id: agency, korisnik_id: user, firma_id: company, dozvoljeno: true },
    select: { modul: true, akcija: true }
  })
);

export async function hasRolePermission(
  user: Awaited<ReturnType<typeof getCurrentUser>>,
  { firmaId, modul, akcija }: PermissionCheck,
  db?: Prisma.TransactionClient
) {
  if (!user) {
    return false;
  }

  if (user.rola === "admin") {
    return true;
  }

  if (!user.agencija_id) {
    return false;
  }

  if (user.rola === "klijent" && modul !== "pos" && akcija !== "view" && !(modul === "dokumentacija" && akcija === "create")) {
    return false;
  }

  const admin = user.rola === "admin_agencije";
  if (firmaId) {
    const access = db === undefined ? renderAccess : companyAccess;
    if (!await access(db ?? prisma, user.agencija_id, firmaId, admin ? null : user.id)) return false;
    if (!admin && db === undefined) {
      const grants = await companyGrants(user.agencija_id, user.id, firmaId);
      return grants.some(grant => grant.modul === modul && grant.akcija === akcija);
    }
  }
  if (admin) return true;

  const eksplicitnoPravo = await (db ?? prisma).korisnikPravo.findFirst({
    where: {
      agencija_id: user.agencija_id,
      korisnik_id: user.id,
      firma_id: firmaId ?? null,
      modul,
      akcija
    },
    select: {
      dozvoljeno: true
    }
  });

  if (eksplicitnoPravo) {
    return eksplicitnoPravo.dozvoljeno;
  }

  return false;
}

export async function requirePermission(check: PermissionCheck) {
  const user = await getCurrentUser();

  if (isDirectFiscalTenantUser(user)) {
    redirect("/portal");
  }

  const allowed = await hasPermission(user, check);

  if (!allowed) {
    redirect("/?greska=prava");
  }

  return user;
}

export async function requirePermissionForUser(
  user: Awaited<ReturnType<typeof getCurrentUser>>,
  check: PermissionCheck,
  fallback = "/?greska=prava"
) {
  if (!(await hasPermission(user, check))) {
    redirect(fallback);
  }

  return user;
}
