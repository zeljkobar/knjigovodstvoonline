import { getPlateContext, MissingPlateContext } from "../_shared";
import { prisma } from "@/lib/prisma";
import { jobPositions } from "@/lib/job-positions";
import { payrollMunicipality, findMunicipalitySurtax } from "@/lib/municipalities";
import { effectiveSeniorityYears } from "@/lib/payroll";
import { qualificationHistory } from "@/lib/payroll-minimum";
import { hasPermission } from "@/lib/permissions";
import type { Rules, Scenario } from "@/lib/payroll-simulation";
import { contributionCodes } from "@/lib/payroll-math";
import Calculator from "./Calculator";

async function loadRules(date: Date): Promise<Rules> {
  const where = { aktivan: true, valid_from: {lte: date}, OR: [{valid_to: null}, {valid_to: {gte: date}}] };
  const [tax, contributions, places] = await Promise.all([
    prisma.platePorezRazred.findMany({where: {...where, sifra:"REGULAR_SALARY"}, orderBy:{bruto_od:"asc"}}),
    prisma.plateDoprinosStopa.findMany({where}),
    prisma.platePrirezStopa.findMany({where, orderBy:{opstina:"asc"}})
  ]);
  return {
    rates: contributions.map(r => ({sifra:r.sifra, stopa:Number(r.stopa)})),
    taxBrackets: tax.map(r => ({bruto_od:r.bruto_od, bruto_do:r.bruto_do, stopa:Number(r.stopa)})),
    places: Object.fromEntries(places.map(r => [r.opstina,Number(r.stopa)]))
  };
}

function ready(model: Rules) {
  const tax = model.taxBrackets;
  return tax[0]?.bruto_od === 0 && tax.at(-1)?.bruto_do === null &&
    tax.every((b,i) => !i || b.bruto_od === tax[i-1].bruto_do) &&
    Object.values(contributionCodes).every(code => model.rates.filter(r => r.sifra === code).length === 1);
}

export default async function SalaryCalculatorPage() {
  const {user, firma, godina, allowed} = await getPlateContext();
  if (!firma || !godina || !user.agencija_id) return <MissingPlateContext title="Kalkulator zarada"/>;
  if (!allowed) return <p>Nemate pravo pregleda plata ove firme.</p>;
  const scope = {agencija_id:user.agencija_id, firma_id:firma.id};
  const from = new Date("2026-12-01"), to = new Date("2027-01-01");
  const [old, next, employees, jobs, types, location, canExport, canUpdate] = await Promise.all([
    loadRules(from), loadRules(to),
    prisma.plateRadnik.findMany({where:{...scope, is_deleted:false, aktivan:true, zaposlen:true},
      orderBy:[{prezime:"asc"},{ime:"asc"}], select:{
        id:true,ime:true,prezime:true,radno_mjesto_id:true,neto_iznos_cent:true,bruto_iznos_cent:true,
        podrazumijevana_vrsta_id:true,koeficijent_slozenosti:true,koristi_minuli_rad:true,
        datum_pocetka:true,minuli_rad_godina:true,procenat_radnog_vremena:true
      }}),
    jobPositions(user.agencija_id), prisma.plateVrstaObracuna.findMany({where:{aktivan:true}}),
    payrollMunicipality(prisma,{...scope,poslovna_jedinica_id:null}),
    hasPermission(user,{firmaId:firma.id,modul:"plate",akcija:"export"}),
    hasPermission(user,{firmaId:firma.id,modul:"plate",akcija:"update"})
  ]);
  if (!ready(old) || !ready(next)) return <p>Provjerite poreske razrede i doprinose za oba perioda u podešavanjima plata.</p>;
  const place = (await findMunicipalitySurtax(location, to))?.opstina ?? "";
  const staff = employees.map(e => {
    const position = jobs.find(j => j.id === e.radno_mjesto_id);
    const job = position?.aktivno ? position : undefined;
    const level = qualificationHistory(job?.kvalifikacije).filter(q => q.from <= "2027-01-01").at(-1)?.level ?? 0;
    const type = types.find(t => t.id === e.podrazumijevana_vrsta_id);
    const mode: Scenario["mode"] = type?.algoritam === "COEFFICIENT_TO_GROSS" ? "coefficient" :
      type?.input_type === "GROSS" || (!type && !e.neto_iznos_cent) ? "gross" : "net";
    const seniority = e.koristi_minuli_rad && !!type?.koristi_minuli_rad;
    const years = seniority ? effectiveSeniorityYears({ manualYears:e.minuli_rad_godina,
      startDate:e.datum_pocetka, referenceDate:new Date("2026-12-31") }) : 0;
    const admin = user.rola === "admin_agencije";
    return {
      employeeUrl: canUpdate && !godina.zakljucena ? `/agencija/plate?edit=${e.id}` : null,
      jobName: job?.naziv,
      jobInactive: !!position && !position.aktivno,
      jobUrl: admin && job ? `/agencija/plate/ugovori/radna-mjesta?edit=${job.id}#nivo-${job.id}` : null,
      companyUrl: admin ? `/agencija/firme/${firma.id}#opstina-firme` : null,
      name:e.prezime+" "+e.ime, place, level, mode, years, seniority, count:1,
      share:Number(e.procenat_radnog_vremena), value:mode==="coefficient" ? String(e.koeficijent_slozenosti ?? "") :
        ((mode==="gross" ? e.bruto_iznos_cent : e.neto_iznos_cent)/100).toFixed(2).replace(".",",")};
  });
  return <Calculator key={firma.id+godina.id} company={firma.naziv} scope={firma.id+godina.id}
    canExport={canExport} models={[old,next]} place={place} staff={staff}/>;
}
