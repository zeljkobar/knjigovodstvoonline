export const irmsCategories = [
  { key: "sve", label: "Sve", href: "/agencija/irms/prijave" },
  { key: "ioppd", label: "IOPPD", href: "/agencija/irms/prijave/ioppd" },
  { key: "pdv", label: "PDV", href: "/agencija/irms/prijave/pdv" },
  { key: "zavrsni-racuni", label: "Završni računi", href: "/agencija/irms/prijave/zavrsni-racuni" },
  { key: "porez-na-dobit", label: "Porez na dobit", href: "/agencija/irms/prijave/porez-na-dobit" },
  { key: "ostalo", label: "Ostalo", href: "/agencija/irms/prijave/ostalo" },
] as const;
export type IrmsCategory = (typeof irmsCategories)[number]["key"];

export function irmsCategoryForType(type: string): IrmsCategory {
  switch (type.trim().toUpperCase()) {
    case "IOPPD": return "ioppd";
    case "PR-PDV2": return "pdv";
    case "FI": return "zavrsni-racuni";
    case "PD": return "porez-na-dobit";
    default: return "ostalo";
  }
}
