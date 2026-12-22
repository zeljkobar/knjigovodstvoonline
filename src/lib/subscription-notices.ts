import "server-only";
import { cache } from "react";
import type { Prisma } from "@prisma/client";
import { accountingReason } from "./accounting-restriction";
import { contractLimits, countedFirms, countedUsers } from "./agency-capacity";
import { kinds, shiftDays } from "./agency-subscription-policy";
import { automationQuota, automations, contractServices } from "./automation-policy";
import { SYSTEM_EMAIL_FROM_ADDRESS } from "./email";
import { fiscalChecksEnabled, salesCatalogAvailable } from "./fiscal-sale-subscription";
import { accountingChecksEnabled, moduleAccess } from "./module-access";
import { moduleCodes, permissionModule, resolveModules, type ModuleCode } from "./module-policy";
import { shortDate } from "./subscription-catalog";
import { continues, expiryNotice, licenseNotice, statusLabel, termDescription, type Notice } from "./subscription-notice-policy";
import { periodFields, periodState, podgoricaBusinessDate, relevantPeriod } from "./subscription-policy";

type Db = Prisma.TransactionClient;
type Viewer = { id: string; rola: string; agencija_id: string | null };
export const renewalEmail = process.env.SUBSCRIPTION_SUPPORT_EMAIL?.trim() || SYSTEM_EMAIL_FROM_ADDRESS;

async function agreement(db: Db, agencija_id: string, day: Date, admin: boolean, company: string | null) {
  return relevantPeriod(day, (period, orderBy) => db.agencijaPretplata.findFirst({
    where: { agencija_id, ...period }, orderBy,
    select: { ...periodFields, paket_id: true, paket: true, max_firmi: true, max_korisnika: true,
      stavke: {
        where: { agencija_id, status: { not: "PONISTENA" }, OR: [
          { firma_id: null }, admin ? { firma: { agencija_id, ...countedFirms(day) } } : { firma_id: company }
        ] },
        orderBy: [{ pocinje_at: "desc" }, { id: "asc" }],
        select: { ...periodFields, usluga: true, ukljucena: true, kvota: true, firma_id: true,
          prati_pretplatu: true, firma: { select: { naziv: true } } }
      }
    }
  }));
}

type Contract = NonNullable<Awaited<ReturnType<typeof agreement>>>;
const automationModule: Record<string, string> = {
  SEP_NOCNI: "IZLAZNI_RACUNI", AUTO_IZVODI: "IZVODI", AUTO_DOKUMENTACIJA: "DOKUMENTACIJA", ONEDRIVE: "DOKUMENTACIJA"
};

function addOnNotices(items: Contract["stavke"], day: Date, visible?: Set<string>) {
  const notices: Notice[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const code = item.usluga;
    const key = code + "/" + item.firma_id;
    if (item.pocinje_at > day || seen.has(key)) continue;
    seen.add(key);
    if (!item.ukljucena || item.prati_pretplatu || !contractServices[code]) continue;
    const service = code.replace(/^DODATNO_/, "");
    if (visible && !visible.has(automationModule[service] ?? service)) continue;
    const label = contractServices[code] + (item.firma && !visible ? " · " + item.firma.naziv : "");
    const state = periodState(item, day, "ACCOUNTING");
    if (state === "READ_ONLY") {
      notices.push({ title: label, urgent: true, text: "Administrator je ograničio ovaj dodatak. Za nastavak korišćenja zatražite uklanjanje ograničenja." });
    } else if (state === "EXPIRED" && item.istice_at) {
      notices.push({ title: label, urgent: true, text: "Dodatak je istekao " + shortDate(item.istice_at) +
        " Ostala prava iz paketa ostaju na snazi. Za obnovu se obratite administratoru." });
    } else if (state === "ACTIVE" && item.istice_at && item.istice_at <= shiftDays(day, 15) && !items.some(next => next.usluga === code && item.firma_id === next.firma_id &&
        next.ukljucena && continues(item, next, "ACCOUNTING"))) {
      const notice = expiryNotice(label, item.istice_at, day, "Za nastavak korišćenja produžite dodatak.");
      if (notice) notices.push(notice);
    }
  }
  return notices;
}

async function contractNotice(db: Db, agencija_id: string, contract: Contract, day: Date, admin: boolean) {
  const trial = contract.vrsta === "PROBNA";
  const notice = expiryNotice(trial ? "Probni rad" : "Knjigovodstvo", contract.istice_at, day,
    accountingChecksEnabled() && contract.istice_at && contract.istice_at <= shiftDays(day, 3) ? "Nakon isteka ostaje samo pregled. Za nastavak rada produžite pretplatu." :
      "Za produženje se obratite administratoru.", trial && admin);
  if (!notice) return null;
  const next = await db.agencijaPretplata.findFirst({
    where: { agencija_id, status: { not: "PONISTENA" }, pocinje_at: shiftDays(contract.istice_at!, 1) },
    select: { ...periodFields, paket_id: true }
  });
  return next?.paket_id && continues(contract, next, "ACCOUNTING") ? null : notice;
}

// Request-local cache shares the administrator's summary between layout and page.
export const agencySummary = cache(async (db: Db, agencija_id: string, date = +podgoricaBusinessDate()) => {
  const day = new Date(date);
  const firm = { agencija_id, ...countedFirms(day) };
  const [contract, firms, users, seats] = await Promise.all([
    agreement(db, agencija_id, day, true, null),
    db.firma.count({ where: firm }),
    db.korisnik.count({ where: { agencija_id, ...countedUsers } }),
    db.firmaAutomatizacija.findMany({ where: { agencija_id, ukljucena: true, firma: firm },
      orderBy: [{ ukljuceno_at: "asc" }, { firma_id: "asc" }], select: { firma_id: true, usluga: true } })
  ]);
  const current = contract?.paket_id ? contract : null;
  const state = periodState(current, day, "ACCOUNTING");
  const notices: Notice[] = [];
  const active = state === "ACTIVE";
  const reason = accountingReason(state, current);
  if (active && current) {
    const notice = await contractNotice(db, agencija_id, current, day, true);
    if (notice) notices.push(notice);
    notices.push(...addOnNotices(current.stavke, day));
  } else if (reason && current && !accountingChecksEnabled()) {
    notices.push({ title: "Knjigovodstvo", text: reason + " Provjere pretplate još nijesu uključene." });
  }
  const reference = state === "EXPIRED" ? current!.istice_at! : state === "NOT_STARTED" ? current!.pocinje_at : day;
  const limits = current ? contractLimits(current, reference) : null;
  const usage = [
    { label: "Aktivne firme", used: firms, limit: limits?.firms, href: "/agencija/firme" },
    { label: "Administratori i radnici", used: users, limit: limits?.users, href: "/agencija/korisnici" }
  ];
  for (const { label, used, limit } of usage) {
    if (active && limit != null && used >= limit) notices.push({
      title: label + " · " + used + " / " + limit,
      text: "Dostignut je limit. Pregledajte aktivna mjesta ili zatražite povećanje limita."
    });
  }
  const quotas = current ? automations.map(code => {
    const q = automationQuota(code, current.stavke, seats, reference);
    const label = contractServices[code];
    const waiting = q.selected.size - q.used.size;
    if (active && (waiting || (q.limit !== null && q.limit > 0 && q.sharedUsed >= q.limit))) notices.push({
      title: label, text: (waiting ? "Broj dodjela bez mjesta je " + waiting + "." : "Sva zajednička mjesta su zauzeta.") +
        " Provjerite dodjele ili zatražite dodatna mjesta."
    });
    return { label, used: q.used.size, total: q.total, dedicated: q.dedicated.length, waiting,
      free: q.limit === null ? null : q.limit - q.sharedUsed };
  }) : [];
  return { notices, reason, details: { usage, quotas, status: statusLabel(state), active,
    name: current?.paket, kind: current?.vrsta && kinds[current.vrsta],
    start: current && shortDate(current.pocinje_at), end: current?.istice_at && shortDate(current.istice_at),
    remaining: current && termDescription(current, day), enforced: accountingChecksEnabled() } };
});

export type NoticeState = { reason: string | null; blocked: ModuleCode[]; notices: Notice[];
  contact: string; details?: Awaited<ReturnType<typeof agencySummary>>["details"] };

async function fiscalNotices(db: Db, agencija_id: string, firma_id: string, office: boolean, pos: boolean, day: Date) {
  const scope = { agencija_id, firma_id };
  const where = { ...scope, status: { not: "PONISTENA" } };
  const [licenses, registers] = await Promise.all([
    office ? db.firmaOfficeLicenca.findMany({ where, orderBy: { pocinje_at: "desc" }, select: periodFields }) : [],
    pos ? db.posLicenca.findMany({ where: { ...where, kasa: { ...scope, aktivan: true, is_deleted: false } },
      orderBy: [{ pos_register_id: "asc" }, { pocinje_at: "desc" }],
      select: { ...periodFields, pos_register_id: true, kasa: { select: { sifra: true, naziv: true } } } }) : []
  ]);
  const enforce = fiscalChecksEnabled();
  const notices: Notice[] = [];
  const message = licenseNotice("OFFICE fiskalizacija", "OFFICE", licenses, day, enforce);
  if (message) notices.push(message);
  const groups = new Map<string, typeof registers>();
  for (const term of registers) {
    const list = groups.get(term.pos_register_id) ?? [];
    list.push(term);
    groups.set(term.pos_register_id, list);
  }
  for (const terms of groups.values()) {
    const { sifra, naziv } = terms[0].kasa;
    const notice = licenseNotice("POS · " + sifra + " · " + naziv, "POS", terms, day, enforce);
    if (notice) notices.push(notice);
  }
  return notices;
}

export async function portalSnapshot(db: Db, agency: string, company: string, keys: ReadonlySet<string>, posEnabled: boolean,
  day = podgoricaBusinessDate()): Promise<NoticeState> {
  const notices = await fiscalNotices(db, agency, company, keys.has("fiskalizacija:create") || keys.has("fiskalizacija:post"),
    posEnabled && (keys.has("pos:create") || keys.has("pos:manage")), day);
  if (!notices.some(n => n.stopsSale) &&
      !await salesCatalogAvailable(db, { agencijaId: agency, firmaId: company })) {
    notices.push({ title: "Prodaja", text: "Nema aktivne licence spremne za novu prodaju. Pregled i štampa ranijih računa ostaju dostupni.", urgent: true });
  }
  return { notices, blocked: [], reason: null, contact: renewalEmail };
}

export async function accountingSnapshot(db: Db, user: Viewer, company: string | null,
  date = +podgoricaBusinessDate()): Promise<NoticeState> {
  const agency = user.agencija_id!;
  const day = new Date(date);
  const enforce = accountingChecksEnabled();
  const result: NoticeState = { blocked: [], reason: null, contact: renewalEmail, notices: [] };
  if (user.rola === "admin_agencije") {
    const [summary, access, fiscal] = await Promise.all([
      agencySummary(db, agency, date),
      enforce && moduleAccess(db, agency, company, day),
      company ? fiscalNotices(db, agency, company, true, true, day) : []
    ]);
    result.details = summary.details;
    result.notices = [...summary.notices, ...fiscal];
    if (access) {
      result.reason = summary.reason;
      result.blocked = access.blocked;
    }
    return result;
  }
  const [contract, permissions] = await Promise.all([
    agreement(db, agency, day, false, company),
    company ? db.korisnikPravo.findMany({ where: { agencija_id: agency, korisnik_id: user.id, firma_id: company,
      dozvoljeno: true, akcija: "view" }, select: { modul: true } }) : []
  ]);
  const state = contract?.paket_id ? periodState(contract, day, "ACCOUNTING") : "UNCONFIGURED";
  if (enforce) {
    result.reason = accountingReason(state, contract);
    result.blocked = state === "ACTIVE" ? resolveModules(contract!.stavke, company, day) : moduleCodes;
  }
  const modules = new Set(permissions.map(p => String(p.modul)));
  if (contract && state === "ACTIVE" && company) {
    if (user.rola !== "klijent") {
      const notice = await contractNotice(db, agency, contract, day, false);
      if (notice) result.notices.push(notice);
    }
    const visible = new Set([...modules].map(m => permissionModule(m) ?? m.toUpperCase()));
    if (user.rola === "klijent") visible.add("PORTAL");
    result.notices.push(...addOnNotices(contract.stavke, day, visible));
  }
  if (company) result.notices.push(...await fiscalNotices(db, agency, company, modules.has("fiskalizacija"), modules.has("pos"), day));
  return result;
}
