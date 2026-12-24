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
  db: Prisma.TransactionClient = prisma
) {
  if (!await hasRolePermission(user, check, db)) return false;
  if (!user?.agencija_id || user.rola === "admin" || check.akcija === "view" || check.akcija === "export") return true;
  const code = permissionModule(check.modul);
  if (!code || (code === "ROBNO" && check.sale)) return true;
  const codes: ModuleCode[] = user.rola === "klijent" ? ["PORTAL", code] : [code];
  return !await moduleDenied(db, user.agencija_id, check.firmaId ?? null, codes, check.akcija);
}

export async function hasRolePermission(
  user: Awaited<ReturnType<typeof getCurrentUser>>,
  { firmaId, modul, akcija }: PermissionCheck,
  db: Prisma.TransactionClient = prisma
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

  if (user.rola === "admin_agencije") {
    if (!firmaId) {
      return true;
    }

    const firma = await db.firma.findFirst({
      where: {
        id: firmaId,
        agencija_id: user.agencija_id,
        aktivan: true,
        is_deleted: false
      },
      select: {
        id: true
      }
    });

    return Boolean(firma);
  }

  if (user.rola === "klijent" && modul !== "pos" && akcija !== "view" && !(modul === "dokumentacija" && akcija === "create")) {
    return false;
  }

  if (firmaId) {
    const firmaPristup = await db.korisnikFirma.findFirst({
      where: {
        ...assignmentOn(user.id),
        firma_id: firmaId,
        firma: {
          agencija_id: user.agencija_id,
          aktivan: true,
          is_deleted: false
        }
      },
      select: {
        id: true
      }
    });

    if (!firmaPristup) {
      return false;
    }
  }

  const eksplicitnoPravo = await db.korisnikPravo.findFirst({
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
