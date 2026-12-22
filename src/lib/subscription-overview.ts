import "server-only";
import type { Prisma, AgencijaPretplata } from "@prisma/client";
import { contractServices } from "./automation-policy";
import { mapDirectPortalReadiness } from "./direct-portal-policy";
import { periodFields, periodState } from "./subscription-policy";
import { shiftDays } from "./agency-subscription-policy";

type Db = Prisma.TransactionClient;
const party = { id: true, naziv: true, pib: true, aktivan: true } as const;
const agency = { ...party, is_fiscal_direct_container: true } as const;
const terms = {
  ...periodFields, id: true, updated_at: true, period: true, redovna_cijena: true,
  ugovorena_cijena: true, iznos_za_naplatu: true, cijene_sa_pdv: true, napomena: true
} as const;
const license = {
  ...terms, platilac: true, platilac_agencija: { select: party },
  firma: { select: { ...party, agencija: { select: agency },
    fiscalCompanyLink: { select: { agencija_id: true, fiscal_api_company_id: true, fiscal_environment: true,
      onboarding_status: true, is_suspended: true } },
    posPodesavanje: { select: { agencija_id: true, aktivan: true } }
  } }
} as const;
const register = { id: true, agencija_id: true, naziv: true, sifra: true, aktivan: true,
  fiscal_business_unit_id: true, fiscal_business_unit_name: true, fiscal_device_code: true } as const;
type Party = { id: string; naziv: string; pib: string | null; aktivan: boolean };
type Period = Pick<AgencijaPretplata, keyof typeof terms>;
type Channel = "ACCOUNTING" | "OFFICE" | "POS" | "ITEM";
export type OverviewRow = {
  channel: Channel; service: string; label: string; packageName?: string;
  agency: Party & { is_fiscal_direct_container: boolean }; firm?: Party;
  payer: Party | null; payerKind: "FIRMA" | "AGENCIJA";
  register?: Prisma.PosRegisterGetPayload<{select: typeof register}>;
  record: Period; contract?: Period; state: ReturnType<typeof periodState>;
  manual: boolean; block?: string; quantity?: number | null;
};

export const states = {
  ACTIVE: "Aktivna", EXPIRED: "Istekla", READ_ONLY: "Samo pregled", NOT_STARTED: "Zakazana",
  INVALID_TERMS: "Neispravni uslovi", UNCONFIGURED: "Nepotvrđena"
};
export const filterKeys = ["q","agencija","firma","platilac","usluga","paket","vrsta","stanje","rok","strana"] as const;
export type Filters = Partial<Record<typeof filterKeys[number], string>>;
export function filterParams(input: Record<string, unknown>): Filters {
  return Object.fromEntries(filterKeys.flatMap(key => {
    const value = input[key];
    return typeof value === "string" && value.trim() ? [[key, value.trim().slice(0, 150)]] : [];
  }));
}

const manual = (p: Period) => p.samo_pregled || ["PAUZIRANA","BLOKIRANA","DEAKTIVIRANA"].includes(p.status);

// Choose the latest started period before applying search, expiry or payer filters.
// Keep scheduled periods visible, even when there is a gap before renewal.
function periods<T extends { pocinje_at: Date }>(items: T[], day: Date, key: (row: T) => string) {
  const seen = new Set<string>();
  return items.filter(row => {
    if (row.pocinje_at > day) return true;
    const id = key(row);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

export async function overviewRows(db: Db, day: Date) {
  const valid = { status: { not: "PONISTENA" } };
  const orderBy = [{ pocinje_at: "desc" }, { id: "desc" }] as const;
  const fiscal = { ...valid, firma: { is_deleted: false, agencija: { is_deleted: false } } };
  const [contracts, offices, registers] = await Promise.all([
    db.agencijaPretplata.findMany({
      where: { ...valid, agencija: { is_deleted: false, is_fiscal_direct_container: false } },
      orderBy: [...orderBy], select: { ...terms, paket: true, paket_id: true, agencija: { select: agency },
        stavke: { where: { ...valid, prati_pretplatu: false }, orderBy: [...orderBy],
          select: { ...terms, usluga: true, ukljucena: true, kvota: true,
            firma: { select: { ...party, agencija_id: true, is_deleted: true } } } } }
    }),
    db.firmaOfficeLicenca.findMany({ where: fiscal, orderBy: [...orderBy], select: license }),
    db.posLicenca.findMany({ where: { ...fiscal, kasa: { is_deleted: false } }, orderBy: [...orderBy],
      select: { ...license, fiscal_business_unit_id: true, kasa: { select: register } } })
  ]);
  const rows: OverviewRow[] = [];
  for (const c of periods(contracts, day, r => r.agencija.id)) {
    const state = c.paket_id ? periodState(c, day, "ACCOUNTING") : "UNCONFIGURED";
    const common = { agency: c.agencija, payer: c.agencija, payerKind: "AGENCIJA" as const, packageName: c.paket,
      contract: c, block: !c.agencija.aktivan ? "Agencija deaktivirana" : undefined };
    rows.push({ ...common, channel: "ACCOUNTING", service: "ACCOUNTING", label: "Knjigovodstvo",
      record: c, state, manual: manual(c) });
    for (const item of periods(c.stavke, day, i => i.usluga + "/" + i.firma?.id)) {
      const f = item.firma;
      if (!item.ukljucena || (f && (f.agencija_id !== c.agencija.id || f.is_deleted))) continue;
      rows.push({ ...common, channel: "ITEM", service: item.usluga, label: contractServices[item.usluga] ?? item.usluga,
        firm: f ?? undefined, record: item, quantity: item.kvota, state: periodState(item, day, "ACCOUNTING"),
        manual: manual(item), block: common.block ?? (f && !f.aktivan ? "Firma neaktivna" :
          state === "READ_ONLY" ? "Samo pregled zbog paketa" :
          state === "EXPIRED" ? "Paket je istekao" : state !== "ACTIVE" ? "Paket nije aktivan" : undefined) });
    }
  }
  const licenses: (typeof offices[number] | typeof registers[number])[] = [
    ...periods(offices, day, r => r.firma.id), ...periods(registers, day, r => r.kasa.id)
  ];
  for (const l of licenses) {
    const f = l.firma, a = f.agencija;
    const pos = "kasa" in l ? l.kasa : undefined;
    if (pos && pos.agencija_id !== a.id) continue;
    const service = pos ? "POS" : "OFFICE";
    const link = f.fiscalCompanyLink;
    const ready = mapDirectPortalReadiness(link?.agencija_id === a.id ? link : null);
    const unavailable = "kasa" in l && (!l.kasa.aktivan || l.kasa.fiscal_business_unit_id !== l.fiscal_business_unit_id ||
      !f.posPodesavanje?.aktivan || f.posPodesavanje.agencija_id !== a.id);
    rows.push({ channel: service, service, label: service, agency: a, firm: f, register: pos, record: l,
      payerKind: l.platilac, payer: l.platilac === "FIRMA" ? f : l.platilac_agencija,
      state: periodState(l, day, service), manual: manual(l),
      block: !a.aktivan ? "Agencija deaktivirana" : !f.aktivan ? "Firma neaktivna" :
        unavailable ? "Kasa nije spremna" : ready.blocksChanges ? ready.label : undefined });
  }
  return rows.sort((a,b) => (a.record.istice_at?.getTime() ?? Infinity) - (b.record.istice_at?.getTime() ?? Infinity) ||
    (a.firm ?? a.agency).naziv.localeCompare((b.firm ?? b.agency).naziv, "sr-Latn") || a.record.id.localeCompare(b.record.id));
}

export function overviewResult(rows: OverviewRow[], filters: Filters, day: Date) {
  const { q, agencija, firma, platilac, usluga, paket, vrsta, stanje, rok } = filters;
  const needle = q?.toLocaleLowerCase("sr-Latn");
  const base = rows.filter(r => (!agencija || r.agency.id === agencija) && (!firma || r.firm?.id === firma)
    && (!platilac || platilac === r.payerKind || platilac === r.payer?.id)
    && (!usluga || r.service === usluga || (usluga === "ITEM" && r.channel === "ITEM"))
    && (!paket || r.packageName === paket)
    && (!needle || [r.agency, r.firm, r.payer].some(p => p &&
      (p.naziv.toLocaleLowerCase("sr-Latn").includes(needle) || p.pib?.includes(needle)))));
  const gratis = (r: OverviewRow) => !!r.record.vrsta?.startsWith("GRATIS_");
  const soon = (days: number) => {
    const last = shiftDays(day, days);
    return (r: OverviewRow) => !!r.record.istice_at && r.record.istice_at >= day && r.record.istice_at <= last;
  };
  const deadline = rok && ["7","15","30"].includes(rok) ? soon(Number(rok)) : undefined;
  const result = base.filter(r => (!vrsta || (vrsta === "GRATIS" ? gratis(r) : vrsta === r.record.vrsta))
    && (!stanje || (stanje === "MANUAL" ? r.manual : stanje === "BLOCKED" ? !!r.block : stanje === r.state))
    && (!deadline || deadline(r)));
  const pages = Math.max(1, Math.ceil(result.length / 25));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(filters.strana) || 1)));
  return { count: result.length, page, pages, rows: result.slice(25 * (page-1), 25 * page),
    active: base.filter(r => r.state === "ACTIVE").length, expired: base.filter(r => r.state === "EXPIRED").length,
    gratis: base.filter(gratis).length, soon: base.filter(soon(30)).length, manual: base.filter(r => r.manual).length };
}

export function subscriptionHistory(db: Db, row: OverviewRow) {
  const types = { ACCOUNTING: "AgencijaPretplata", ITEM: "AgencijaPretplataStavka", OFFICE: "FirmaOfficeLicenca", POS: "PosLicenca" };
  return db.auditLog.findMany({
    where: { modul: "admin.pretplate", agencija_id: row.agency.id, firma_id: row.firm?.id ?? null,
      tip_entiteta: types[row.channel], ...(row.register ? { nova_vrijednost: { path: ["pos_register_id"], equals: row.register.id } }
        : row.channel === "ITEM" ? { nova_vrijednost: { path: ["usluga"], equals: row.service } } : {}) },
    orderBy: [{ created_at: "desc" }, { id: "desc" }], take: 20,
    select: { id: true, created_at: true, korisnik: { select: { korisnicko_ime: true } },
      stara_vrijednost: true, nova_vrijednost: true }
  });
}
