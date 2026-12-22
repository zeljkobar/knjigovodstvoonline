import type { PretplataPaket, PretplataPaketStavka } from "@prisma/client";

export type CatalogPackage = PretplataPaket & { stavke: PretplataPaketStavka[] };
export const standardCodes = ["START", "PRO", "PREMIUM"] as const;
type StandardCode = typeof standardCodes[number];

export const serviceGroups = {
  "Moduli i podrška": {
    NALOZI: "Nalozi i glavna knjiga", IZLAZNI_RACUNI: "KIF", ULAZNI_RACUNI: "KUF",
    PDV: "PDV", IZVODI: "Bankovni izvodi", PUTNI_NALOZI: "Putni nalozi", PLATE: "Plate",
    OSNOVNA_SREDSTVA: "Osnovna sredstva", ZAVRSNI_RACUN: "Završni račun",
    IZVJESTAJI: "Izvještaji", DOKUMENTACIJA: "Dokumentacija", VIRMANI: "Virmani",
    SEP: "Ručni SEP", IRMS: "Ručni IRMS", PORTAL: "Klijentski portal",
    MASOVNE_RADNJE: "Masovne radnje", PODRSKA: "Prioritetna podrška"
  },
  "Automatizacije i robno po firmi": {
    SEP_NOCNI: "Noćni SEP za KIF", AUTO_IZVODI: "Prijem i knjiženje izvoda",
    AUTO_DOKUMENTACIJA: "Prijem dokumentacije", ONEDRIVE: "OneDrive arhiviranje",
    ROBNO: "Robno poslovanje"
  },
  "Doplate i ograničenje cijene": {
    DODATNA_FIRMA: "Dodatna aktivna firma", DODATNI_KORISNIK: "Dodatni korisnik",
    KOMPLET: "Maksimum za četiri automatizacije po firmi"
  }
};

export const serviceNames: Record<string, string> = Object.assign({}, ...Object.values(serviceGroups));
export const priceOnly = new Set(Object.keys(serviceGroups["Doplate i ograničenje cijene"]));
export const dayKey = (date: Date) => date.toISOString().slice(0, 10);
export const shortDate = (date: Date) => dayKey(date).split("-").reverse().join(".") + ".";
export const euros = (value: { toFixed: (n: number) => string }) => value.toFixed(2).replace(".", ",") + " €";

export class CatalogError extends Error {}

export function moneyInput(raw: string) {
  const match = /^(\d{1,12})(?:[.,](\d{1,2}))?$/.exec(raw.trim());
  if (!match) throw new CatalogError("Unesite nenegativan iznos sa najviše dvije decimale.");
  const cents = Number(match[1] + (match[2] ?? "").padEnd(2, "0"));
  return Math.trunc(cents / 100) + "." + String(cents % 100).padStart(2, "0");
}

export function limitInput(raw: string) {
  if (!raw) return null;
  if (!/^\d+$/.test(raw) || Number(raw) > 2147483647) {
    throw new CatalogError("Limit mora biti nenegativan cijeli broj ili prazno polje.");
  }
  return Number(raw);
}

export function standardPackage(sifra: StandardCode) {
  const [monthly, annual, max_firmi, max_korisnika, sep, firm] = {
    START: ["29", "290", 10, 2, 0, "3"],
    PRO: ["69", "690", 40, 5, 15, "2"],
    PREMIUM: ["149", "1490", 100, 15, 100, "1.50"]
  }[sifra] as [string, string, number, number, number, string];
  const rates: Record<string, string> = {
    SEP_NOCNI: "2", AUTO_IZVODI: "3", AUTO_DOKUMENTACIJA: "1", ONEDRIVE: "1",
    KOMPLET: "5", ROBNO: "5", DODATNA_FIRMA: firm, DODATNI_KORISNIK: "5"
  };
  const excluded = new Set(["ROBNO", ...priceOnly]);
  if (sifra === "START") ["AUTO_IZVODI", "AUTO_DOKUMENTACIJA", "ONEDRIVE", "MASOVNE_RADNJE"].forEach(key => excluded.add(key));
  if (sifra !== "PREMIUM") excluded.add("PODRSKA");
  const stavke = Object.keys(serviceNames).map(usluga => ({
    usluga, ukljucena: !excluded.has(usluga),
    kvota: excluded.has(usluga) ? 0 : usluga === "SEP_NOCNI" ? sep : null,
    mjesecna_cijena: moneyInput(rates[usluga] ?? "0"), godisnja_cijena: null as string | null,
    cijene_sa_pdv: false
  }));
  return {
    sifra, naziv: sifra as string, mjesecna_cijena: moneyInput(monthly), godisnja_cijena: moneyInput(annual),
    max_firmi, max_korisnika, cijene_sa_pdv: false, napomena: null, stavke
  };
}

export function readCatalogForm(form: FormData) {
  function field(key: string) {
    const value = form.get(key);
    if (typeof value !== "string") throw new CatalogError("Nedostaju podaci. Ponovo otvorite obrazac.");
    return value.trim();
  }
  const naziv = field("naziv");
  const napomena = field("napomena") || null;
  if (!naziv || naziv.length > 100 || (napomena?.length ?? 0) > 1000) throw new CatalogError("Provjerite naziv i napomenu.");
  const date = field("primjena_od");
  const primjena_od = new Date(date);
  if (!Number.isFinite(primjena_od.getTime()) || dayKey(primjena_od) !== date) throw new CatalogError("Provjerite datum primjene.");
  const prices = (prefix: string) => ({
    mjesecna_cijena: moneyInput(field(prefix + "mj")),
    cijene_sa_pdv: form.has(prefix + "pdv")
  });
  const stavke = Object.keys(serviceNames).map(usluga => {
    const prefix = usluga + "_";
    const ukljucena = !priceOnly.has(usluga) && form.has(prefix + "ukljucena");
    const annual = field(prefix + "god");
    return {
      usluga, ukljucena, kvota: ukljucena ? limitInput(field(prefix + "kvota")) : 0,
      ...prices(prefix), godisnja_cijena: annual ? moneyInput(annual) : null
    };
  });
  return {
    naziv, napomena, primjena_od, ...prices(""), godisnja_cijena: moneyInput(field("god")),
    max_firmi: limitInput(field("max_firmi")), max_korisnika: limitInput(field("max_korisnika")), stavke
  };
}

// Resolve the version before checking aktivan. A withdrawal must never revive an older price.
export function offersOn<T extends Pick<PretplataPaket, "sifra" | "primjena_od">>(rows: T[], day: Date) {
  const current = new Map<string, T>();
  for (const row of rows) {
    const previous = current.get(row.sifra);
    if (row.primjena_od <= day && (!previous || row.primjena_od > previous.primjena_od)) current.set(row.sifra, row);
  }
  return current;
}
