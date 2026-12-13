import { getWorkSchedule } from "./employment-options";

type ContractEmployee = {
  jmbg: string | null; adresa: string | null; opstina: string | null;
  mjesto_rada: string | null; datum_pocetka: Date | null; tip_ugovora: string | null;
  ugovoreni_istek: Date | null; vrsta_radnog_vremena: string | null; neto_iznos_cent: number;
};
export function contractMissingFields(
  employee: ContractEmployee,
  firm: { pib: string | null; adresa: string | null },
  director: string | null | undefined,
  job: { aktivno: boolean } | null | undefined,
) {
  const worker: string[] = [], company: string[] = [];
  const blank = (value: string | null | undefined) => !value?.trim();
  if (blank(employee.jmbg)) worker.push("JMBG");
  if (blank(employee.adresa)) worker.push("Adresa zaposlenog");
  if (blank(employee.opstina)) worker.push("Opština zaposlenog");
  if (!job?.aktivno) worker.push("Radno mjesto — izaberite aktivno radno mjesto iz šifarnika");
  if (blank(employee.mjesto_rada)) worker.push("Mjesto rada");
  if (!employee.datum_pocetka) worker.push("Datum početka rada");
  if (blank(employee.tip_ugovora)) worker.push("Trajanje ugovora (određeno / neodređeno)");
  if (employee.tip_ugovora === "ODREDJENO") {
    if (!employee.ugovoreni_istek) worker.push("Datum isteka ugovora na određeno");
    else if (employee.datum_pocetka && employee.ugovoreni_istek < employee.datum_pocetka) worker.push("Datum isteka — mora biti na dan početka rada ili kasnije");
  }
  if (employee.neto_iznos_cent <= 0) worker.push("Neto zarada — mora biti veća od 0");
  if (!getWorkSchedule(employee.vrsta_radnog_vremena ?? "")) worker.push("Radno vrijeme — izaberite dnevni/nedjeljni raspored (sam procenat nije dovoljan)");
  if (blank(firm.pib)) company.push("PIB firme");
  if (blank(firm.adresa)) company.push("Adresa firme");
  if (blank(director)) company.push("Aktivni izvršni direktor — ime i prezime");
  return { worker, company };
}
