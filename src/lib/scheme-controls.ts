import "server-only";
import { closingFields } from "./closing-accounts";
import { catalog, definitions, type Definition } from "./scheme-catalog";
import { loadScheme, type Scope, type Db, type Scheme } from "./posting-schemes";
import { journalTypeScope } from "./journal-type-scope";
import type { ModuleCode } from "./module-policy";

const moduleByGroup: Record<string, ModuleCode> = {
  GENERAL: "NALOZI",
  KIF: "IZLAZNI_RACUNI",
  KUF: "ULAZNI_RACUNI",
  IMPORT: "ULAZNI_RACUNI",
  PAZAR: "IZLAZNI_RACUNI",
  VAT: "NALOZI",
  PDV: "PDV",
  TRAVEL: "PUTNI_NALOZI",
  ASSET: "OSNOVNA_SREDSTVA",
  PAY: "PLATE",
  BANK: "IZVODI",
  CLOSE: "ZAVRSNI_RACUN",
};
export const permissionFor = (group: string) => moduleByGroup[group] ?? "ROBNO";

export async function schemeOptions(db: Db, plan_id: number, { agency, firm }: Scope) {
  const select = {
    sifra: true,
    naziv: true,
    aktivan: true,
    analitika_obavezna: true,
    tip_konta: true,
    koristi_radnu_jedinicu: true,
  };
  const [base, ag, local, kinds] = await Promise.all([
    db.konto.findMany({ where: { plan_id }, select }),
    agency && !firm
      ? db.agencijaKonto.findMany({ where: { plan_id, agencija_id: agency, naslijedi_globalno: false }, select })
      : [],
    firm && agency
      ? db.firmaKonto.findMany({
          where: { plan_id, firma_id: firm, firma: { agencija_id: agency } },
          select: { ...select, override_type: true },
        })
      : [],
    db.vrstaNaloga.findMany({
      where: {
        ...(agency ? journalTypeScope(agency, firm ?? null) : { sistemska: true, agencija_id: null, firma_id: null }),
        aktivan: true,
        sifra: { notIn: ["OPENING_BALANCE", "FINAL_ACCOUNT"] },
      },
      select: { sifra: true, naziv: true },
    }),
  ]);
  const accounts = new Map([...base, ...ag, ...local].map((a) => [a.sifra, a]));
  for (const [code, a] of accounts)
    if (
      !a.aktivan ||
      a.tip_konta !== "analiticko" ||
      code.length < 4 ||
      ("override_type" in a && a.override_type === "DEACTIVATED")
    )
      accounts.delete(code);
  return { accounts, kinds: kinds.filter((k) => kinds.filter((t) => t.sifra === k.sifra).length === 1) };
}
type Options = Awaited<ReturnType<typeof schemeOptions>>;
export function problem(def: Definition, value: string, options: Options) {
  if (def.kind === "switch") return ["0", "1"].includes(value) ? "" : "Izaberite status.";
  if (def.kind === "journal")
    return options.kinds.some((k) => k.sifra === value) ? "" : "Nedostupna ili dvosmislena vrsta naloga.";
  if (def.optional && !value) return "";
  const account = options.accounts.get(value);
  if (!account) return "Konto nije dostupno za knjiženje.";
  if (def.group === "CLOSE") {
    const field = closingFields.find(([key]) => def.key === "CLOSE." + key);
    if (!field || !value.startsWith(field[3]) || account.koristi_radnu_jedinicu)
      return "Provjerite grupu konta i izaberite konto bez obavezne radne jedinice.";
  }
  if (def.group === "ASSET") {
    const prefix = /\.(asset|accumulated)$/.test(def.key) ? "0" : def.key.endsWith(".gain") ? "67" :
      def.key.endsWith(".expense") ? "54" : "57";
    if (!value.startsWith(prefix) || account.koristi_radnu_jedinicu)
      return "Izaberite konto koji počinje sa " + prefix + " bez obavezne radne jedinice.";
  }
  if (def.group === "PAY" && !value.startsWith(def.side === "D" ? "5" : "4"))
    return "Trošak mora biti u klasi 5, a obaveza u klasi 4.";
  if (def.group === "PAY" && account.koristi_radnu_jedinicu) return "Izaberite konto bez obavezne radne jedinice.";
  if (def.group === "BANK" && account.koristi_radnu_jedinicu) return "Izaberite konto bez obavezne radne jedinice.";
  if (def.key === "IMPORT.IMPORT_DIRECT_CUSTOMS_ACCOUNT" && account.analitika_obavezna)
    return "Za direktnu obavezu prema carini izaberite konto bez obavezne analitike partnera.";
  if(def.group==="STOCK_COUNT"&&def.key.includes("COUNT_VAT_")&&(!value.startsWith("47")||account.koristi_radnu_jedinicu))return "PDV na manjak zahtijeva konto grupe 47 bez obavezne jedinice.";
  if(def.group==="STOCK_COUNT"&&!/INCOME|EXPENSE|COUNT_VAT_/.test(def.key)&&!value.startsWith("13"))return "Za robu koristite konto grupe 13.";
  if(def.group==="WRITE_OFF" && def.key.includes("_VAT_") && (!value.startsWith("47")||account.koristi_radnu_jedinicu)) return "PDV na otpis zahtijeva konto grupe 47 bez obavezne jedinice.";
  if(def.group==="WRITE_OFF" && !/EXPENSE|_VAT_/.test(def.key) && !value.startsWith("13")) return "Za zalihe koristite konto grupe 13.";
  if(def.group==="WAREHOUSE_TRANSFER"&&!value.startsWith("13"))return "Za prenos robe izaberite konto iz grupe 13.";
  if (def.group === "ADVANCE_INVOICE" && !def.key.startsWith("ADVANCE_INVOICE.vat.") && !account.analitika_obavezna)
    return "Za kupca i primljene avanse izaberite konto sa obaveznom analitikom partnera.";
  if (def.group === "VAT" || def.group === "PDV" || def.key.startsWith("ADVANCE_INVOICE.vat.")) {
    if (account.analitika_obavezna || account.koristi_radnu_jedinicu)
      return "PDV konto ne smije zahtijevati partnera ili jedinicu.";
  }
  if (
    account.analitika_obavezna &&
    [
      "CLOSE",
      "STOCK_COUNT",
      "WRITE_OFF",
      "WAREHOUSE_TRANSFER",
      "PRICE_ADJUSTMENT",
      "BANK",
      "PAY",
      "ASSET",
      "TRAVEL",
    ].includes(def.group)
  )
    return "Konto traži partnera.";
  if (def.group === "TRAVEL") {
    const prefix = def.key === "TRAVEL.obaveza" ? "4" : def.key === "TRAVEL.blagajna" ? "24" : "5";
    if (!value.startsWith(prefix)) return "Za ovu namjenu izaberite konto iz grupe " + prefix + ".";
  }
  if (/SHORTAGE_EXPENSE|RETURN_LOSS|WRITE_OFF_EXPENSE/.test(def.key) && !value.startsWith("5"))
    return "Izaberite rashod.";
  if (/SURPLUS_INCOME|RETURN_GAIN/.test(def.key) && !value.startsWith("6")) return "Izaberite prihod.";
  if (
    (def.group === "OUTGOING_INVOICE" && (def.key.split(".").length === 3 || /INVOICE_(EXPORT|NON_TAXABLE)$/.test(def.key)) && !value.startsWith("6")) ||
    (/^KIF\.(21|15|7|0|EXEMPT|EXPORT|NON_TAXABLE)$/.test(def.key) && !value.startsWith("6"))
  )
    return "Izaberite prihod.";
  return "";
}
const settlementKeys = new Set(["PDV.VAT_PAYABLE", "PDV.VAT_CREDIT"]);
function compatibleVatKeys(left: string, right: string) {
  if (settlementKeys.has(left) && settlementKeys.has(right)) return true;
  // A shortage and write-off at the same rate share one output account.
  const stockKey = (key: string) => key.replace(/^WRITE_OFF\.WRITE_OFF_VAT_/, "STOCK_COUNT.STOCK_COUNT_VAT_");
  return stockKey(left) === stockKey(right);
}
const vatFields = catalog.filter((d) => d.key.startsWith("WRITE_OFF.WRITE_OFF_VAT_") || d.key.startsWith("STOCK_COUNT.STOCK_COUNT_VAT_") || d.key.startsWith("ADVANCE_INVOICE.vat.") || d.group === "VAT" || (d.group === "PDV" && d.kind === "account"));
const closeFields = catalog.filter(d => d.group === "CLOSE");
const bankFields = catalog.filter(d => d.group === "BANK");
const inventoryFields = catalog.filter(d => d.kind === "account" && (
  d.group === "WAREHOUSE_TRANSFER" || d.group === "PRICE_ADJUSTMENT" ||
  (["STOCK_COUNT", "WRITE_OFF"].includes(d.group) && !/INCOME|EXPENSE|_VAT_/.test(d.key))
));
const salaryFields = catalog.filter((d) => d.group === "PAY" && d.kind === "account");
const pairedFields = [...vatFields, ...salaryFields, ...inventoryFields, ...bankFields, ...closeFields];
const countWarehouse = new Set(["STOCK_COUNT.STOCK_COUNT_SHORTAGE_INVENTORY", "STOCK_COUNT.STOCK_COUNT_SURPLUS_INVENTORY"]);
function invalidPair(key: string, get: (key: string) => string) {
  const code = get(key);
  if (key.startsWith("CLOSE.")) {
    if (code && closingFields.some(([name]) => "CLOSE." + name !== key && get("CLOSE." + name) === code))
      return "Svaka namjena završnog računa zahtijeva posebno konto.";
  } else if (key.startsWith("BANK.")) {
    if (code && bankFields.some(d => d.key !== key && d.key.endsWith(".kind") === key.endsWith(".kind") && get(d.key) === code))
      return "Izaberite zasebna konta i različite vrste naloga za banke.";
  } else if (inventoryFields.some(d => d.key === key)) {
    const group = definitions.get(key)?.group;
    if (code && inventoryFields.some(d => d.group === group && d.key !== key &&
      !(countWarehouse.has(key) && countWarehouse.has(d.key)) && get(d.key) === code))
      return "Za VP, MP, RUC i ukalkulisani PDV izaberite različita konta.";
  } else if (key.startsWith("PAY.")) {
    if (key.endsWith(".D")) {
      if (!code && get(key.slice(0, -1) + "enabled") === "1") return "Aktivna komponenta traži konto troška.";
    } else if (code && salaryFields.some(d => d.side === "P" && d.key !== key && get(d.key) === code &&
        (key.startsWith("PAY.liability.") || d.key.startsWith("PAY.liability.")))) {
      return "Odvojite obaveze za neto, zbirni račun, prirez, sindikat i komoru.";
    }
  } else if (code && vatFields.some((other) => !compatibleVatKeys(key, other.key) && get(other.key) === code))
    return "Isto konto za više PDV namjena.";
  return "";
}
export function schemeIssues(s: Scheme, options: Options) {
  const result = new Map<string, string>();
  for (const d of catalog) {
    const reason = problem(d, s.get(d.key), options);
    if (reason) result.set(d.key, reason);
  }
  for (const d of pairedFields) {
    const reason = invalidPair(d.key, s.get);
    if (reason) result.set(d.key, reason);
  }
  return result;
}

// A valid parent edit can make a previously valid override ambiguous. Check
// only the codes affected by the change and never expose a tenant's values.
export async function invalidInheritedCombination(db: Db, s: Scheme, scope: Scope, group: string) {
  if (scope.firm) return false;
  const checkVat = vatFields.some(d => d.group === group);
  const fields = pairedFields.filter(d => group === "ALL" || d.group === group || (checkVat && vatFields.includes(d)));
  if (!fields.length) return false;
  const keys = fields.flatMap((d) => (d.group === "PAY" && d.side === "D" ? [d.key, d.key.slice(0, -1) + "enabled"] : [d.key]));
  const rows = await db.semaKnjizenja.findMany({
    where: {
      plan_id: s.plan,
      agencija_id: scope.agency ?? { not: null },
      ...(scope.agency ? { firma_id: { not: null } } : {}),
      kljuc: { in: keys },
    },
    select: { agencija_id: true, firma_id: true, kljuc: true, vrijednost: true },
  });
  const sets = new Map<string, Map<string, string>>();
  for (const r of rows) {
    const id = r.agencija_id + "/" + (r.firma_id ?? "");
    const set = sets.get(id) ?? new Map<string, string>();
    set.set(r.kljuc, r.vrijednost === "-" ? "" : r.vrijednost);
    sets.set(id, set);
  }
  for (const [id, own] of sets) {
    const parent = sets.get(id.split("/")[0] + "/");
    const get = (k: string) => own.get(k) ?? parent?.get(k) ?? s.get(k);
    if (fields.some((d) => invalidPair(d.key, get))) return true;
  }
  return false;
}

// Import only portable codes from a company in the current agency. Never copy IDs,
// private partners, documents, year-specific calculations or learned bank rules.
export async function importCandidates(db: Db, plan: number, agency: string, firm: string, group: string) {
  const source = await loadScheme(db, plan, { agency, firm });
  const candidates = new Map<string, string>();
  function put(key: string, value?: string | null) {
    const def = definitions.get(key);
    if (value && def?.group === group && def.kind === "account") candidates.set(key, value);
  }
  const where = { firma_id: firm };
  const defaults = await db.firmaPodrazumijevanoKonto.findMany({ where: { ...where, komitent_id: null } });
  for (const r of defaults) {
    if (r.pdv_stopa_sifra !== "GENERAL") continue;
    const section = r.namjena.startsWith("IMPORT_") ? "IMPORT" : r.podvrsta === "PAZAR" ? "PAZAR" : r.dokument_tip;
    put(section + "." + r.namjena, r.sifra_konta);
  }
  const types = await db.racunVrsta.findMany({
    where: { ...where, agencija_id: agency, aktivna: true, dokument_tip: group },
    include: { kontiranjePravila: { where: { aktivno: true } } },
  });
  for (const t of types) {
    const prefix = group === "KIF" ? "KIF" : "KUF." + t.sifra;
    if (group === "KIF" && t.sifra !== "KIF") continue;
    for (const r of t.kontiranjePravila) {
      if (r.polje_sifra === "UKUPAN_IZNOS") put(prefix + ".total", r.sifra_konta);
      if (r.polje_sifra === "UKUPAN_IZNOS_INO") put(prefix + ".foreign", r.sifra_konta);
    }
  }
  if (group === "TRAVEL") {
    const data = await db.putniPodesavanje.findUnique({ where: { firma_id: firm } });
    const rules = (data?.podaci as { knjizenje?: Record<string, string> } | null)?.knjizenje;
    for (const key of ["dnevnice", "kilometraza", "ostalo", "obaveza"]) put("TRAVEL." + key, rules?.[key]);
  }
  if (group === "ASSET") {
    const categories = await db.osKategorija.findMany({
      where: { ...where, agencija_id: agency, aktivna: true, is_deleted: false },
      include: {
        konto_sredstva: true,
        konto_ispravke: true,
        konto_troska: true,
        konto_neotpisane_vrijednosti: true,
      },
    });
    for (const row of categories) {
      const prefix = "ASSET." + row.sifra + ".";
      put(prefix + "asset", row.konto_sredstva?.sifra);
      put(prefix + "accumulated", row.konto_ispravke?.sifra);
      put(prefix + "expense", row.konto_troska?.sifra);
      put(prefix + "disposal", row.konto_neotpisane_vrijednosti?.sifra);
    }
  }
  if (group === "PAY") {
    const categories = await db.plateKontiranjePodesavanje.findMany({
      where: { ...where, agencija_id: agency },
      orderBy: { poslovna_godina: { godina: "desc" } },
      include: { pravila: { include: { duguje_konto: true, potrazuje_konto: true } } },
    });
    const seen = new Set<string>();
    for (const row of categories) {
      if (seen.has(row.kategorija)) continue;
      seen.add(row.kategorija);
      for (const r of row.pravila) {
        const prefix = "PAY." + row.kategorija + "." + r.komponenta + ".";
        put(prefix + "D", r.duguje_konto?.sifra);
        put(prefix + "P", r.potrazuje_konto?.sifra);
      }
    }
  }
  if (group === "VAT" || group === "PDV") {
    const data = await db.pdvPodesavanja.findFirst({
      where: { ...where, agencija_id: agency },
      orderBy: { poslovna_godina: { godina: "desc" } },
      include: { pravila: { where: { aktivno: true }, include: { konto: true } } },
    });
    const rates = await db.pdvStopa.findMany({ where: { agencija_id: agency } });
    for (const r of data?.pravila ?? []) {
      const rate = Number(rates.find((rate) => rate.sifra === r.pdv_stopa_sifra)?.procenat);
      const key =
        r.polje_sifra === "IMPORT_VAT"
          ? "VAT.import.21"
          : r.pdv_stopa_sifra
            ? "VAT." + (r.polje_sifra.startsWith("OUTPUT") ? "out." : "in.") + rate
            : "PDV." + r.polje_sifra;
      put(key, r.konto?.sifra);
    }
  }
  for (const r of source.rows)
    if (r.firma_id === firm && definitions.get(r.kljuc)?.group === group) candidates.set(r.kljuc, r.vrijednost);
  return candidates;
}
