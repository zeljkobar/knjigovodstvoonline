import "server-only";
import type { PlateRadnik, PlateSifraPrimanja, PlateVrstaObracuna, Prisma, RadnoMjesto } from "@prisma/client";
import { getWorkSchedule, strictEmploymentDate } from "./employment-options";
import { jobPositions } from "./job-positions";
import { qualificationHistory } from "./payroll-minimum";

export type EmployeeErrors = Record<string, string>;
type PayType = Pick<PlateVrstaObracuna,"koristi_koeficijent" | "input_type" | "algoritam">;
type Income = Pick<PlateSifraPrimanja,"sifra" | "kategorija">;

// Read money as whole cents and reject malformed amounts before writing an Int column.
function cents(value: string) {
  if (!value) return 0;
  const raw = /^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(value) ? value.replace(/\./g, "") : value;
  if (!/^\d+([,.]\d{1,2})?$/.test(raw)) return null;
  const [whole, fraction = ""] = raw.split(/[,.]/);
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return result <= 2147483647 ? result : null;
}

export async function employeeContractFields(form: FormData, agencyId: string, tx: Prisma.TransactionClient,
  previous: PlateRadnik | null, income: Income | null, pay: PayType | null) {
  const text = (key:string) => String(form.get(key) ?? "").trim();
  const job = (await jobPositions(agencyId,tx)).find(j => j.id === text("radno_mjesto_id"));
  const active = !previous || (form.get("aktivan") === "on" && form.get("zaposlen") === "on");
  return validateEmployee(text, key => cents(text(key)), active, previous, income, pay, job);
}

type Job = Pick<RadnoMjesto, "id" | "naziv" | "aktivno" | "kvalifikacije">;
type MoneyField = "neto_iznos" | "bruto_iznos" | "fiksni_dio";

// Use the same checks on saved records (including IRMS imports) without querying per row.
export function savedEmployeeIssues(employee: PlateRadnik, income: Income | null, pay: PayType | null, job?: Job) {
  function amount(key: MoneyField) {
    const value = employee[`${key}_cent`];
    return value >= 0 ? value : null;
  }
  function text(key: keyof PlateRadnik) {
    if (key === "vrsta_radnog_vremena" && !getWorkSchedule(employee.vrsta_radnog_vremena ?? "")) return "LEGACY";
    const value = employee[key];
    return value instanceof Date ? value.toISOString().slice(0,10) : String(value ?? "").trim();
  }
  const { errors, jobId } = validateEmployee(text, amount, employee.aktivan && employee.zaposlen, employee, income, pay, job);
  return { errors, jobId };
}

function validateEmployee(text: (key: keyof PlateRadnik) => string, amount: (key: MoneyField) => number | null,
  active: boolean, previous: PlateRadnik | null,
  income: Income | null, pay: PayType | null, job?: Job) {
  const errors: EmployeeErrors = {};
  const regular = active && (!income || income.kategorija === "REDOVAN_RAD");
  if (!text("ime")) errors.ime = "Unesite ime zaposlenog.";
  if (!text("prezime")) errors.prezime = "Unesite prezime zaposlenog.";
  if ((active || text("jmbg")) && !/^\d{13}$/.test(text("jmbg")))
    errors.jmbg = "Unesite JMBG od 13 cifara za obračun i IOPPD.";
  if (regular && !text("opstina")) errors.opstina = "Unesite opštinu prebivališta.";
  if (regular && !text("adresa")) errors.adresa = "Unesite adresu zaposlenog.";
  if (regular && !text("mjesto_rada")) errors.mjesto_rada = "Unesite mjesto obavljanja rada.";

  const start = strictEmploymentDate(text("datum_pocetka"));
  const end = strictEmploymentDate(text("ugovoreni_istek"));
  const termination = strictEmploymentDate(text("datum_prestanka"));
  const type = text("tip_ugovora");
  if ((regular || text("datum_pocetka")) && !start) errors.datum_pocetka = "Unesite ispravan datum zaposlenja.";
  if ((regular || type) && !["ODREDJENO","NEODREDJENO"].includes(type))
    errors.tip_ugovora = "Izaberite trajanje ugovora.";
  if (type === "ODREDJENO") {
    if (!start) errors.datum_pocetka = "Unesite datum početka ugovora.";
    if (!end) errors.ugovoreni_istek = "Unesite datum isteka ugovora na određeno.";
    else if (start && end < start) errors.ugovoreni_istek = "Datum isteka ne može biti prije zaposlenja.";
  }
  if (type !== "ODREDJENO" && text("ugovoreni_istek")) errors.tip_ugovora = "Datum isteka se unosi samo za ugovor na određeno.";
  if (text("datum_prestanka") && (!termination || (start && termination < start)))
    errors.datum_prestanka = "Datum prestanka ne može biti prije zaposlenja.";

  const key = text("vrsta_radnog_vremena");
  const schedule = getWorkSchedule(key);
  const legacy = key === "LEGACY" && previous && !getWorkSchedule(previous.vrsta_radnog_vremena ?? "") &&
    Number(previous.procenat_radnog_vremena) > 0 && Number(previous.procenat_radnog_vremena) <= 100;
  if (!schedule && !legacy) errors.vrsta_radnog_vremena = "Izaberite radno vrijeme.";
  const monthly = text("mjesecni_sati");
  if (monthly && (!/^\d+$/.test(monthly) || Number(monthly) < 1 || Number(monthly) > 744))
    errors.mjesecni_sati = "Unesite od 1 do 744 sati ili ostavite prazno za automatski obračun.";

  const jobId = text("radno_mjesto_id");
  if ((regular || jobId) && (!job || (!job.aktivno && (regular || previous?.radno_mjesto_id !== jobId)))) {
    errors.radno_mjesto_id = "Izaberite aktivno radno mjesto iz šifarnika.";
  } else if (regular && job) {
    // The first month in which the new minimum can apply to this employee.
    const month = start && start.getUTCFullYear() >= 2027 ? start.toISOString().slice(0,7) + "-01" : "2027-01-01";
    if (!qualificationHistory(job.kvalifikacije).some(q => q.from <= month)) {
      const date = month.split("-").reverse().join(".");
      errors.radno_mjesto_id = `Nedostaje nivo kvalifikacije koji važi na dan ${date}.`;
    }
  }

  if (!income) errors.podrazumijevana_sifra_id = "Izaberite aktivnu šifru primanja dostupnu ovoj firmi.";
  if (!pay) errors.podrazumijevana_vrsta_id = "Izaberite aktivnu vrstu obračuna.";
  const net = amount("neto_iznos"), gross = amount("bruto_iznos"), fixed = amount("fiksni_dio");
  if (net === null) errors.neto_iznos = "Unesite ispravan neto iznos sa najviše dvije decimale.";
  if (gross === null) errors.bruto_iznos = "Unesite ispravan bruto iznos sa najviše dvije decimale.";
  if (fixed === null) errors.fiksni_dio = "Unesite ispravnu vrijednost koeficijenta sa najviše dvije decimale.";
  const coefficient = text("koeficijent_slozenosti");
  if (coefficient && !/^\d{1,3}([,.]\d{1,6})?$/.test(coefficient))
    errors.koeficijent_slozenosti = "Unesite koeficijent do 999,999999 sa najviše šest decimala.";
  if (active && pay && income) {
    if (pay.koristi_koeficijent) {
      if (!(Number(coefficient.replace(",", ".")) > 0)) errors.koeficijent_slozenosti = "Unesite koeficijent složenosti veći od nule.";
      if (fixed === 0 && !(pay.algoritam === "COEFFICIENT_TO_GROSS" && income.sifra === "001"))
        errors.fiksni_dio = "Unesite vrijednost koeficijenta veću od nule.";
    } else if (pay.input_type !== "GROSS") {
      if (net === 0) errors.neto_iznos = "Za izabranu vrstu obračuna unesite neto iznos veći od nule.";
    } else if (gross === 0) errors.bruto_iznos = "Za izabranu vrstu obračuna unesite bruto iznos veći od nule.";
  }
  const years = text("minuli_rad_godina");
  if (years && (!/^\d+$/.test(years) || Number(years) > 80)) errors.minuli_rad_godina = "Unesite od 0 do 80 punih godina staža.";
  const seniority = text("koeficijent_minuli_rad");
  if (seniority && !/^\d{1,4}([,.]\d{1,4})?$/.test(seniority))
    errors.koeficijent_minuli_rad = "Unesite nenegativan koeficijent sa najviše četiri decimale.";

  if (Object.keys(errors).length || net === null || gross === null || fixed === null) {
    return { errors, jobId: regular && job?.aktivno && errors.radno_mjesto_id ? job.id : undefined, data: null };
  }
  return { errors, data: {
    neto_iznos_cent:net, bruto_iznos_cent:gross, fiksni_dio_cent:fixed,
    radno_mjesto_id:jobId || null, radno_mjesto:job?.naziv ?? previous?.radno_mjesto ?? null,
    adresa:text("adresa") || null, mjesto_rada:text("mjesto_rada") || null, tip_ugovora:type || null, ugovoreni_istek:end,
    vrsta_radnog_vremena:legacy ? previous.vrsta_radnog_vremena : key,
    procenat_radnog_vremena:schedule?.percentage ?? previous!.procenat_radnog_vremena,
    mjesecni_sati:monthly ? Number(monthly) : null
  }};
}
