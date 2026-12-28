"use server";
import { getPlateContext } from "../_shared";
import { hasPermission } from "@/lib/permissions";
import { auditLog } from "@/lib/audit";

export async function authorizeSimulationExport(scope: string) {
  const { user, firma, godina, allowed } = await getPlateContext("export");
  if (!allowed || !firma || !godina || scope !== firma.id + godina.id ||
      !await hasPermission(user, { firmaId:firma.id, modul:"plate", akcija:"view" })) return false;
  await auditLog({korisnikId:user.id, agencijaId:user.agencija_id, firmaId:firma.id, modul:"plate",
    akcija:"export_payroll_simulation", tipEntiteta:"Firma", entitetId:firma.id});
  return true;
}
