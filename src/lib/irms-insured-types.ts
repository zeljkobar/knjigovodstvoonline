export type IrmsInsuredRow = {
  id: string; idNumber: string; fullName: string; active: boolean;
  municipality: string; insuranceCode: string; insuranceBasis: string; weeklyHours: string;
  education: string; qualification: string; workplaceEducation: string; workplaceQualification: string;
  startDate: string; endDate: string; termination: string; jprkStatus: string;
};
export const insuredViews = [
  { key: "svi", label: "Svi radnici", href: "/agencija/irms/osiguranici" },
  { key: "aktivni", label: "Aktivni", href: "/agencija/irms/osiguranici/aktivni" },
  { key: "neaktivni", label: "Neaktivni", href: "/agencija/irms/osiguranici/neaktivni" },
] as const;
export type InsuredView = (typeof insuredViews)[number]["key"];
export type InsuredFilters = { name: string; idNumber: string; municipality: string; basis: string };
export function filterIrmsInsured(rows: IrmsInsuredRow[], view: InsuredView, filters: InsuredFilters) {
  const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("sr-Latn").replace(/đ/g, "dj");
  return rows.filter(row => (view === "svi" || row.active === (view === "aktivni"))
    && normalize(row.fullName).includes(normalize(filters.name.trim()))
    && row.idNumber.includes(filters.idNumber.trim())
    && (!filters.municipality || row.municipality === filters.municipality)
    && (!filters.basis || row.insuranceCode + ":" + row.insuranceBasis === filters.basis));
}
