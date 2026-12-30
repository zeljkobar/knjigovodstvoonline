import { FiscalAdminApiError } from "./fiscal-admin-api";

// ISO 3166-1 alpha-2/alpha-3 pairs. Source: lukes/ISO-3166-Countries-with-Regional-Codes.
// No network lookup is made when building an invoice.
const pairs = `AF=AFG AX=ALA AL=ALB DZ=DZA AS=ASM AD=AND AO=AGO AI=AIA AQ=ATA AG=ATG AR=ARG AM=ARM AW=ABW AU=AUS AT=AUT AZ=AZE BS=BHS BH=BHR BD=BGD BB=BRB BY=BLR BE=BEL BZ=BLZ BJ=BEN BM=BMU BT=BTN BO=BOL BQ=BES BA=BIH BW=BWA BV=BVT BR=BRA IO=IOT BN=BRN BG=BGR BF=BFA BI=BDI CV=CPV KH=KHM CM=CMR CA=CAN KY=CYM CF=CAF TD=TCD CL=CHL CN=CHN CX=CXR CC=CCK CO=COL KM=COM CG=COG CD=COD CK=COK CR=CRI CI=CIV HR=HRV CU=CUB CW=CUW CY=CYP CZ=CZE DK=DNK DJ=DJI DM=DMA DO=DOM EC=ECU EG=EGY SV=SLV GQ=GNQ ER=ERI EE=EST SZ=SWZ ET=ETH FK=FLK FO=FRO FJ=FJI FI=FIN FR=FRA GF=GUF PF=PYF TF=ATF GA=GAB GM=GMB GE=GEO DE=DEU GH=GHA GI=GIB GR=GRC GL=GRL GD=GRD GP=GLP GU=GUM GT=GTM GG=GGY GN=GIN GW=GNB GY=GUY HT=HTI HM=HMD VA=VAT HN=HND HK=HKG HU=HUN IS=ISL IN=IND ID=IDN IR=IRN IQ=IRQ IE=IRL IM=IMN IL=ISR IT=ITA JM=JAM JP=JPN JE=JEY JO=JOR KZ=KAZ KE=KEN KI=KIR KP=PRK KR=KOR KW=KWT KG=KGZ LA=LAO LV=LVA LB=LBN LS=LSO LR=LBR LY=LBY LI=LIE LT=LTU LU=LUX MO=MAC MG=MDG MW=MWI MY=MYS MV=MDV ML=MLI MT=MLT MH=MHL MQ=MTQ MR=MRT MU=MUS YT=MYT MX=MEX FM=FSM MD=MDA MC=MCO MN=MNG ME=MNE MS=MSR MA=MAR MZ=MOZ MM=MMR NA=NAM NR=NRU NP=NPL NL=NLD NC=NCL NZ=NZL NI=NIC NE=NER NG=NGA NU=NIU NF=NFK MK=MKD MP=MNP NO=NOR OM=OMN PK=PAK PW=PLW PS=PSE PA=PAN PG=PNG PY=PRY PE=PER PH=PHL PN=PCN PL=POL PT=PRT PR=PRI QA=QAT RE=REU RO=ROU RU=RUS RW=RWA BL=BLM SH=SHN KN=KNA LC=LCA MF=MAF PM=SPM VC=VCT WS=WSM SM=SMR ST=STP SA=SAU SN=SEN RS=SRB SC=SYC SL=SLE SG=SGP SX=SXM SK=SVK SI=SVN SB=SLB SO=SOM ZA=ZAF GS=SGS SS=SSD ES=ESP LK=LKA SD=SDN SR=SUR SJ=SJM SE=SWE CH=CHE SY=SYR TW=TWN TJ=TJK TZ=TZA TH=THA TL=TLS TG=TGO TK=TKL TO=TON TT=TTO TN=TUN TR=TUR TM=TKM TC=TCA TV=TUV UG=UGA UA=UKR AE=ARE GB=GBR US=USA UM=UMI UY=URY UZ=UZB VU=VUT VE=VEN VN=VNM VG=VGB VI=VIR WF=WLF EH=ESH YE=YEM ZM=ZMB ZW=ZWE`;
const countries = new Map(pairs.split(" ").map(pair => pair.split("=") as [string, string]));
// PU v5 CountryCodeSType has this additional value beyond ISO's 249 entries.
countries.set("XK", "RKS");
const alpha3 = new Set(countries.values());
const names = new Map<string, string>();
const cleanName = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
for (const locale of ["en", "sr-Latn"]) {
  const display = new Intl.DisplayNames([locale], { type: "region" });
  for (const [two, three] of countries) names.set(cleanName(display.of(two) ?? ""), three);
}
names.set("crna gora", "MNE");
names.set("slovacka", "SVK");

type Partner = {
  naziv: string; pib?: string | null; pdv_broj?: string | null;
  foreign_tax_number?: string | null; is_foreign?: boolean | null;
  country_code?: string | null; country_name?: string | null; drzava?: string | null;
  adresa?: string | null; grad?: string | null;
};
export type FiscalBuyerPayload = {
  identificationType: "Tin" | "Vat" | "Tax"; identificationNumber: string;
  name: string; address: string | null; town: string | null; country: string;
  taxIdentificationCode: string | null;
};
const text = (value?: string | null) => value?.trim() ?? "";
function fail(code: string, message: string): never { throw new FiscalAdminApiError(code, message); }

export function fiscalBuyerCountry(value: string): string {
  const code = value.trim().toUpperCase();
  const normalized = code === "UK" ? "GB" : code === "EL" ? "GR" : code;
  const result = countries.get(normalized) ?? (alpha3.has(normalized) ? normalized : names.get(cleanName(value)));
  return result ?? fail("BUYER_COUNTRY_INVALID", "Kupac: unesite ispravnu ISO šifru ili naziv države; za inostranog kupca država se ne podrazumijeva kao MNE.");
}

// Recognize legacy VAT values stored in PIB/foreign_tax_number, not every foreign tax ID.
// This is syntax recognition, not a VIES/registry check or confirmation of VAT registration.
const vatPatterns: Record<string, RegExp> = {
  AT: /^U\d{8}$/, BE: /^\d{10}$/, BG: /^\d{9,10}$/, HR: /^\d{11}$/, CY: /^\d{8}[A-Z]$/,
  CZ: /^\d{8,10}$/, DK: /^\d{8}$/, EE: /^\d{9}$/, FI: /^\d{8}$/, FR: /^[A-Z0-9]{2}\d{9}$/,
  DE: /^\d{9}$/, EL: /^\d{9}$/, HU: /^\d{8}$/, IE: /^(\d{7}[A-Z]{1,2}|\d[A-Z]\d{5}[A-Z])$/,
  IT: /^\d{11}$/, LV: /^\d{11}$/, LT: /^(\d{9}|\d{12})$/, LU: /^\d{8}$/, MT: /^\d{8}$/,
  NL: /^\d{9}B\d{2}$/, PL: /^\d{10}$/, PT: /^\d{9}$/, RO: /^\d{2,10}$/, SK: /^\d{10}$/,
  SI: /^\d{8}$/, ES: /^[A-Z0-9]\d{7}[A-Z0-9]$/, SE: /^\d{12}$/,
  GB: /^(\d{9}|\d{12}|GD\d{3}|HA\d{3})$/, XI: /^(\d{9}|\d{12})$/
};
function legacyVat(value: string) {
  const number = value.toUpperCase();
  const prefix = number.slice(0, 2);
  if (!vatPatterns[prefix]?.test(number.slice(2))) return null;
  return { number, country: fiscalBuyerCountry(prefix === "XI" ? "GB" : prefix) };
}

export function fiscalBuyer(partner: Partner | null | undefined): FiscalBuyerPayload | null {
  if (!partner) return null;
  const pib = text(partner.pib), vat = text(partner.pdv_broj), tax = text(partner.foreign_tax_number);
  const recognized = legacyVat(vat) ?? legacyVat(tax) ?? legacyVat(pib);
  const explicitCountry = text(partner.country_code) || text(partner.country_name);
  let country: string;
  if (explicitCountry) country = fiscalBuyerCountry(explicitCountry);
  else if (text(partner.drzava) && fiscalBuyerCountry(partner.drzava!) !== "MNE") country = fiscalBuyerCountry(partner.drzava!);
  else if (recognized) country = recognized.country;
  else if (partner.is_foreign) return fail("BUYER_COUNTRY_REQUIRED", "Kupac: dopunite državu inostranog kupca prije fiskalizacije.");
  else country = "MNE";
  if (recognized && country !== recognized.country)
    return fail("BUYER_COUNTRY_MISMATCH", "Kupac: država i prefiks PDV broja se ne slažu. Provjerite podatke partnera.");
  if (partner.is_foreign && country === "MNE")
    return fail("BUYER_COUNTRY_MISMATCH", "Kupac je označen kao inostrani, a država je MNE. Provjerite podatke partnera.");
  if (!pib && !vat && !tax) {
    if (country !== "MNE") return fail("BUYER_ID_REQUIRED", "Kupac: nedostaje inostrani poreski ili PDV broj.");
    return null; // Preserve anonymous domestic POS receipts.
  }
  const identificationType = country === "MNE" ? "Tin" : vat || recognized ? "Vat" : "Tax";
  const identificationNumber = country === "MNE" ? pib : vat ? vat.toUpperCase() : recognized?.number ?? (tax || pib);
  if (!identificationNumber || identificationNumber.length > 20 || /\s/.test(identificationNumber) ||
      (identificationType === "Tin" && !/^(\d{8}|\d{13})$/.test(identificationNumber)))
    return fail("BUYER_ID_INVALID", "Kupac: provjerite format identifikacionog broja (domaći PIB/JMBG 8/13 cifara; strani broj najviše 20 znakova, bez razmaka).");
  return { identificationType, identificationNumber, name: partner.naziv, address: partner.adresa ?? null,
    town: partner.grad ?? null, country, taxIdentificationCode: text(partner.pdv_broj) || null };
}

export function ensureFiscalBuyerSnapshot(remote: { status: string; buyer?: { identificationType?: string; identificationNumber?: string; country?: string | null } | null }, expected: FiscalBuyerPayload | null, retry = false) {
  if (!["ReadyForFiscalization", "FiscalizationFailed"].includes(remote.status) && !(retry && remote.status === "FiscalizationPending")) return;
  const actual = remote.buyer;
  if ((actual == null && expected == null) || (actual && expected &&
      actual.identificationType?.toLowerCase() === expected.identificationType.toLowerCase() &&
      actual.identificationNumber === expected.identificationNumber && actual.country === expected.country)) return;
  fail("FISCAL_BUYER_SNAPSHOT_MISMATCH", "Sačuvani Fiscal API nacrt ima drugačije podatke kupca. Slanje je zaustavljeno. Prvo provjerite sve pokušaje i riješite stari nacrt podržanim postupkom; izmjena partnera ga ne prepravlja.");
}
