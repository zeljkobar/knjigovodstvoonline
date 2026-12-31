import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { jobPositions } from "./job-positions";
import { checkPayrollMinimum, minimumInput, type MinimumResult } from "./payroll-minimum";
import { byPayrollWorker, postedMonthlyPayrollLines } from "./payroll-monthly-tax";

export async function payrollMinimumControls(calculation: {
  id: string; agencija_id: string; firma_id: string; godina: number; mjesec: number; kategorija: string; fond_sati: number; status?: string;
}, db: Prisma.TransactionClient = prisma, lock = false) {
  if (calculation.godina < 2027 || calculation.kategorija !== "REDOVAN_RAD") return [];
  if (lock) {
    await db.$queryRaw`SELECT id FROM agencije WHERE id=${calculation.agencija_id}::uuid FOR SHARE`;
    await db.$queryRaw`SELECT id FROM radna_mjesta WHERE agencija_id IS NULL OR agencija_id=${calculation.agencija_id}::uuid FOR SHARE`;
    await db.$queryRaw`SELECT id FROM plate_radnici WHERE agencija_id=${calculation.agencija_id}::uuid AND firma_id=${calculation.firma_id}::uuid FOR SHARE`;
  }
  const scope = { agencija_id: calculation.agencija_id, firma_id: calculation.firma_id };
  if (!lock && ["POSTED","LOCKED"].includes(calculation.status ?? "")) {
    const saved = await db.plateObracunRadnik.findMany({where:{...scope,obracun_id:calculation.id}});
    return saved.filter(worker=>worker.minimalac_kontrola).map(worker=>{
      const snapshot = worker.snapshot as Record<string,unknown>;
      return {input:worker.minimalac_podaci,version:worker.updated_at.toISOString(),workerId:worker.id,employeeId:worker.radnik_id,
        name:`${snapshot.prezime ?? ""} ${snapshot.ime ?? ""}`.trim(),result:worker.minimalac_kontrola as unknown as MinimumResult};
    });
  }
  const [workers, employees, jobs, lines, history] = await Promise.all([
    db.plateObracunRadnik.findMany({ where: { ...scope, obracun_id: calculation.id } }),
    db.plateRadnik.findMany({ where: { ...scope, is_deleted: false } }),
    jobPositions(calculation.agencija_id,db),
    db.plateObracunStavka.findMany({ where: { ...scope, obracun_id: calculation.id } }),
    postedMonthlyPayrollLines(db,calculation)
  ]);
  const employeesById = new Map(employees.map(employee => [employee.id, employee]));
  const jobsById = new Map(jobs.filter(job => job.aktivno).map(job => [job.id, job]));
  const workerLines = byPayrollWorker([...lines, ...history]);
  return workers.map(worker=>{
    const employee = employeesById.get(worker.radnik_id);
    const job = employee?.radno_mjesto_id ? jobsById.get(employee.radno_mjesto_id) : undefined;
    const result = checkPayrollMinimum({ year: calculation.godina, month: calculation.mjesec,
      category: calculation.kategorija, fund: calculation.fond_sati, qualifications: job?.kvalifikacije,
      input: minimumInput(worker.minimalac_podaci),
      employee: employee ? {...employee,procenat_radnog_vremena:Number(employee.procenat_radnog_vremena)} :
        {datum_pocetka:null,datum_prestanka:null,mjesecni_sati:null,procenat_radnog_vremena:100},
      lines: workerLines.get(worker.radnik_id) ?? [] });
    if (!employee) { result.issues.push("Radnik nije dostupan u firmi."); result.status="MISSING"; }
    return { input: worker.minimalac_podaci, version: worker.updated_at.toISOString(), workerId: worker.id, employeeId: worker.radnik_id, name: employee ? `${employee.prezime} ${employee.ime}` : "Radnik", result };
  });
}
