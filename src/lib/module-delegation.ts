import "server-only";
import type { Prisma } from "@prisma/client";
import { accountingChecksEnabled, moduleAccess } from "./module-access";
import { canStartSale, saleRegisters } from "./fiscal-sale-subscription";
import { unavailable, workerModules } from "./module-policy";
import { clientPermissionGroups, clientPermissionsForGroups } from "./client-permission-policy";
import { configurablePermissionActions, permissionKey } from "./permission-policy";

export async function delegation(db: Prisma.TransactionClient, agency: string, company: string, client: boolean) {
  const enabled = accountingChecksEnabled();
  const access = enabled ? await moduleAccess(db, agency, company) : null;
  const blocked = access?.blocked ?? [];
  const invoiceRights = new Set<string>();
  const groups = clientPermissionGroups.filter(group => !blocked.includes("PORTAL") &&
    group.modules.every(module => !unavailable(blocked, module)));
  const disabled: string[] = [];
  if (enabled && !client) {
    const scope = { agencijaId: agency, firmaId: company };
    const registers = await db.posRegister.findMany({
      where: { agencija_id: agency, firma_id: company, aktivan: true, is_deleted: false }, select: { id: true }
    });
    const pos = (await saleRegisters(db, scope, registers)).length > 0;
    const office = await canStartSale(db, scope, { modul: "fiskalizacija" });
    // Only invoice actions opt into the sale path. Other inventory writes still check ROBNO.
    if (blocked.includes("ROBNO") && (access?.state === "ACTIVE" || office)) {
      for (const action of ["view", "create", "update", "export"]) invoiceRights.add(action);
      if (office || (!blocked.includes("NALOZI") && !blocked.includes("IZLAZNI_RACUNI"))) invoiceRights.add("post");
    }
    if (!pos) disabled.push("pos");
    if (!office) disabled.push("fiskalizacija");
    if (!pos && !office) disabled.push("fiskalna_dostava", "fiskalni_kontakti");
  }
  const editable = client ? clientPermissionsForGroups(groups.map(g => g.id))
    : workerModules.flatMap(modul => configurablePermissionActions
      .filter(action => !disabled.includes(modul) &&
        (!unavailable(blocked, modul, action) || (modul === "robno" && invoiceRights.has(action))))
      .map(akcija => ({ modul, akcija })));
  const keys = editable.map(p => permissionKey(p.modul, p.akcija));
  // Two client groups share izvjestaji:view. Saving an enabled group must
  // not remove a prerequisite of a temporarily disabled group.
  const reserved = client ? clientPermissionsForGroups(clientPermissionGroups
    .filter(group => !groups.includes(group)).map(group => group.id)) : [];
  return { groups, editable, reserved, keys, version: enabled ? keys.join("|") : "" };
}
