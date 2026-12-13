import "server-only";
import { getPlateContext } from "@/app/agencija/plate/_shared";
import { getIrmsCompany } from "./irms-context";
import { readPayrollIrmsPreview } from "./payroll-irms-preview";
import { comparisonJmb, insuranceCalendarDate } from "./payroll-irms-comparison";
import { prisma } from "./prisma";
import { auditLogInTransaction } from "./audit";
import { workScheduleFromIrmsHours } from "./employment-options";

export type IrmsEmployeeSelection = { jmbg: string; ime: string; prezime: string; procenat: string; opstina?:string; poreskaOpstina?:string; mjestoRada?:string };
export async function importPayrollIrmsEmployees(firmId: string, yearId: string, selections: IrmsEmployeeSelection[]) {
  if (!Array.isArray(selections) || !selections.length || selections.length > 100) throw new Error("IMPORT_SELECTION");
  const seen = new Set<string>();
  for (const item of selections) {
    if (!item || typeof item.jmbg !== "string" || comparisonJmb(item.jmbg) !== item.jmbg || seen.has(item.jmbg) ||
      typeof item.ime !== "string" || !item.ime.trim() || item.ime.length > 100 || typeof item.prezime !== "string" || !item.prezime.trim() || item.prezime.length > 100 ||
      typeof item.procenat !== "string" || !/^(?:\d{1,3})(?:\.\d{1,2})?$/.test(item.procenat) || Number(item.procenat) <= 0 || Number(item.procenat) > 100) throw new Error("IMPORT_SELECTION");
    seen.add(item.jmbg);
    for(const field of [item.opstina,item.poreskaOpstina,item.mjestoRada])if(field!==undefined&&(typeof field!=="string"||field.length>200))throw new Error("IMPORT_SELECTION");
  }
  async function access() {
    const context = await getPlateContext("create");
    if (!context.allowed || !context.firma || !context.godina || context.firma.id !== firmId || context.godina.id !== yearId || context.godina.zakljucena || !context.user.agencija_id) throw new Error("IMPORT_ACCESS");
    const irms = await getIrmsCompany(firmId);
    if (irms.user.id !== context.user.id || irms.agencyId !== context.user.agencija_id || irms.firm.pib !== context.firma.pib) throw new Error("IMPORT_ACCESS");
    return { ...context, agencyId: context.user.agencija_id, irmsScope: irms.scope };
  }
  const before = await access();
  const preview = await readPayrollIrmsPreview(firmId);
  const context = await access();
  if (before.user.id !== context.user.id || before.agencyId !== context.agencyId || before.firma?.pib !== context.firma?.pib || before.irmsScope !== context.irmsScope) throw new Error("IMPORT_ACCESS");
  return prisma.$transaction(async tx => {
    // Same lock order as manual employee saves; serializes imports across business years.
    await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${yearId}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM firme WHERE id=${firmId}::uuid FOR UPDATE`;
    const year = await tx.poslovnaGodina.findFirst({ where: { id: yearId, firma_id: firmId, zakljucena: false } });
    const firm = await tx.firma.findFirst({ where: { id: firmId, agencija_id: context.agencyId, aktivan: true, is_deleted: false, pib: context.firma!.pib } });
    if (!year || !firm) throw new Error("IMPORT_ACCESS");
    // Deleted and inactive records also block duplicates; never restore or change them.
    const existing = await tx.plateRadnik.findMany({ where: { agencija_id: context.agencyId, firma_id: firmId }, select: { jmbg: true } });
    const occupied = new Set(existing.map(w => comparisonJmb(w.jmbg)).filter(Boolean));
    let created = 0, skipped = 0;
    for (const item of selections) {
      if (occupied.has(item.jmbg)) { skipped++; continue; }
      const row = preview.rows.find(r => r.jmbg === item.jmbg);
      const active = row?.insured.filter(r => r.active) ?? [];
      if (!row || row.kind !== "new" || active.length !== 1) throw new Error("IMPORT_STALE");
      const start = insuranceCalendarDate(active[0].startDate);
      const date = start ? new Date(`${start}T00:00:00.000Z`) : null;
      if (date && (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== start)) throw new Error("IMPORT_STALE");
      const employee = await tx.plateRadnik.create({ data: {
        agencija_id: context.agencyId, firma_id: firmId, jmbg: item.jmbg,
        ime: item.ime.trim(), prezime: item.prezime.trim(), datum_pocetka: date,
        opstina: (item.opstina ?? active[0].municipality ?? "").trim() || null,
        poreska_opstina: (item.poreskaOpstina ?? active[0].municipality ?? "").trim() || null,
        mjesto_rada: (item.mjestoRada ?? active[0].municipality ?? "").trim() || null,
        aktivan: true, zaposlen: true,
        vrsta_radnog_vremena: workScheduleFromIrmsHours(active[0].weeklyHours)?.key ?? null,
        procenat_radnog_vremena: workScheduleFromIrmsHours(active[0].weeklyHours)?.percentage ?? item.procenat,
        created_by: context.user.id, updated_by: context.user.id,
      } });
      await auditLogInTransaction(tx, { korisnikId: context.user.id, agencijaId: context.agencyId, firmaId: firmId,
        modul: "plate", akcija: "import_irms_employee", tipEntiteta: "PlateRadnik", entitetId: employee.id,
        novaVrijednost: { izvor: "IRMS", irms_zapis_id: active[0].id, dopuniti_obracunske_podatke: true } });
      occupied.add(item.jmbg); created++;
    }
    return { created, skipped };
  }, { timeout: 20000 });
}
