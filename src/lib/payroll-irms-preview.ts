import "server-only";
import { getPlateContext } from "@/app/agencija/plate/_shared";
import { getIrmsCompany } from "./irms-context";
import { readIrmsInsured } from "./irms-insured";
import { prisma } from "./prisma";
import { comparePayrollIrms } from "./payroll-irms-comparison";

export async function readPayrollIrmsPreview(expectedFirm: string) {
  const plate = await getPlateContext("view");
  if (!plate.allowed || !plate.firma || !plate.godina || plate.firma.id !== expectedFirm || !plate.user.agencija_id) throw new Error("PAYROLL_IRMS_ACCESS");
  const irms = await getIrmsCompany(expectedFirm);
  if (irms.agencyId !== plate.user.agencija_id || irms.user.id !== plate.user.id || irms.firm.pib !== plate.firma.pib) throw new Error("PAYROLL_IRMS_ACCESS");
  // Explicitly read-only preview: no audit/database writes or durable employee link.
  const remote = await readIrmsInsured(expectedFirm, { audit: false });
  const fresh = await getPlateContext("view"), freshIrms = await getIrmsCompany(expectedFirm);
  if (!fresh.allowed || fresh.firma?.id !== expectedFirm || fresh.godina?.id !== plate.godina.id || fresh.user.id !== plate.user.id ||
    fresh.user.agencija_id !== plate.user.agencija_id || fresh.firma?.pib !== plate.firma.pib || freshIrms.scope !== irms.scope || freshIrms.firm.pib !== irms.firm.pib) throw new Error("PAYROLL_IRMS_ACCESS_CHANGED");
  const workers = await prisma.plateRadnik.findMany({ where: { agencija_id: irms.agencyId, firma_id: expectedFirm, is_deleted: false }, take: 10001,
    select: { id:true,ime:true,prezime:true,jmbg:true,aktivan:true,zaposlen:true,datum_pocetka:true,datum_prestanka:true }, orderBy: [{prezime:"asc"},{ime:"asc"}] });
  if (workers.length > 10000) throw new Error("PAYROLL_IRMS_LIMIT");
  return { rows: comparePayrollIrms(workers.map(w=>({id:w.id,ime:w.ime,prezime:w.prezime,jmbg:w.jmbg,aktivan:w.aktivan,zaposlen:w.zaposlen,start:w.datum_pocetka?.toISOString().slice(0,10)??"",end:w.datum_prestanka?.toISOString().slice(0,10)??""})),remote.rows),
    fetchedAt:remote.fetchedAt,localCount:workers.length,remoteCount:remote.total };
}
