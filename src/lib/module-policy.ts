import { periodState } from "./subscription-policy";
import { serviceGroups } from "./subscription-catalog";

const core = serviceGroups["Moduli i podrška"];
export const moduleNames = { ...core, ROBNO: "Robno poslovanje" };
export type ModuleCode = Exclude<keyof typeof moduleNames, "PODRSKA">;
export const moduleCodes = (Object.keys(moduleNames) as ModuleCode[]).filter(code => String(code) !== "PODRSKA");

export const workerModules = [
  "fiskalna_dostava", "izvjestaji_dostava", "fiskalni_kontakti", "dokumentacija", "putni_nalozi",
  "pos", "fiskalizacija", "nalozi", "robno", "kalkulacije", "izlazni_racuni", "ulazni_racuni",
  "izvodi", "virmani", "plate", "osnovna_sredstva", "pdv", "zavrsni_racun", "izvjestaji"
];

export function permissionModule(modul: string): ModuleCode | undefined {
  const code = (modul === "kalkulacije" ? "ROBNO" : modul.toUpperCase()) as ModuleCode;
  return moduleCodes.includes(code) ? code : undefined;
}

export function dependencies(code: ModuleCode, action?: string): ModuleCode[] {
  if (code === "PDV") return ["IZLAZNI_RACUNI", "ULAZNI_RACUNI", ...(action === "post" ? ["NALOZI" as const] : [])];
  if (action === "post" && ["IZLAZNI_RACUNI", "ULAZNI_RACUNI", "IZVODI", "PLATE", "OSNOVNA_SREDSTVA",
    "ROBNO", "PUTNI_NALOZI", "ZAVRSNI_RACUN"].includes(code)) return ["NALOZI"];
  return [];
}

export function unavailable(blocked: readonly ModuleCode[], modul: string, action?: string) {
  const code = permissionModule(modul);
  return code && [code, ...dependencies(code, action)].find(key => blocked.includes(key));
}

type Grant = Parameters<typeof periodState>[0] & { usluga: string; firma_id: string | null; ukljucena: boolean };

// Use only the snapshot saved at agreement time. A dated company exception
// takes precedence over the agency item while it lasts, including an exclusion.
export function resolveModules(items: readonly Grant[], company: string | null, day: Date) {
  const blocked: ModuleCode[] = [];
  for (const code of moduleCodes) {
    const rows = items.filter(i => i.usluga === code && i.status !== "PONISTENA");
    const active = rows.filter(i => i.pocinje_at <= day && (!i.istice_at || i.istice_at >= day))
      .sort((a,b) => +b.pocinje_at - +a.pocinje_at);
    const grant = active.find(i => i.firma_id === company) ?? active.find(i => !i.firma_id);
    // Older contracts without item rows include the common accounting core only.
    if (grant ? !grant.ukljucena || periodState(grant, day, "ACCOUNTING") !== "ACTIVE"
      : rows.some(i => !i.firma_id) || code === "ROBNO" || code === "MASOVNE_RADNJE") blocked.push(code);
  }
  return blocked;
}

const sections: Record<string, ModuleCode> = {
  nalozi: "NALOZI", izvodi: "IZVODI", blagajna: "PUTNI_NALOZI", pdv: "PDV", robno: "ROBNO",
  plate: "PLATE", "osnovna-sredstva": "OSNOVNA_SREDSTVA", "zavrsni-racun": "ZAVRSNI_RACUN",
  izvjestaji: "IZVJESTAJI", dokumentacija: "DOKUMENTACIJA", virmani: "VIRMANI", irms: "IRMS", sep: "SEP"
};
// Ordinary invoices use the inventory menu, but drafting belongs to accounting.
export function isAgencyInvoicePath(path: string) {
  return /^\/agencija\/robno\/(nova-izlazna-faktura|izlazne-fakture(?:\/[^/]+)?)\/?$/.test(path);
}

export function pathModule(path: string): ModuleCode | undefined {
  const [, area, section, child] = path.split("/");
  if (area === "klijent" && !section) return "PORTAL";
  if (isAgencyInvoicePath(path)) return;
  if (section === "plate" && child === "kopiranje") return;
  if (section === "plate" && child === "irms-poredjenje") return "IRMS";
  if (section === "podesavanja" && child === "pdv-stope") return "PDV";
  if (["podesavanja", "firme"].includes(section) && ["kontni-plan", "podrazumijevana-konta", "vrste-naloga"].includes(child)) return "NALOZI";
  if (section === "podesavanja" && child === "magacini") return "ROBNO";
  if (section === "podesavanja" && child === "sep") return "SEP";
  if (section === "racuni") {
    if (child === "sep") return "SEP";
    if (child === "irms") return "IRMS";
    if (child?.includes("kif")) return "IZLAZNI_RACUNI";
    if (child?.includes("kuf")) return "ULAZNI_RACUNI";
  }
  return sections[section];
}

export function pathRestriction(path: string, blocked: readonly ModuleCode[]) {
  if (path.startsWith("/klijent") && blocked.includes("PORTAL")) return "PORTAL";
  if (path.startsWith("/agencija/plate/irms-poredjenje") && blocked.includes("PLATE")) return "PLATE";
  if (path.startsWith("/agencija/racuni") && blocked.includes("IZLAZNI_RACUNI") && blocked.includes("ULAZNI_RACUNI"))
    return "IZLAZNI_RACUNI";
  const code = pathModule(path);
  return code && unavailable(blocked, code);
}
