import "server-only";
import type { Prisma } from "@prisma/client";
import { countedFirms } from "./agency-capacity";
import { accountingChecksEnabled, AccountingReadOnly } from "./accounting-restriction";
import { auditLogInTransaction } from "./audit";
import { automationQuota, automations, type Automation } from "./automation-policy";
import { parseMailRules } from "./company-mail-rules";
import { resolveModules, moduleNames, type ModuleCode } from "./module-policy";
import { periodFields, periodState, podgoricaBusinessDate, relevantPeriod } from "./subscription-policy";

type Db = Prisma.TransactionClient;
type Source = "bank" | "documents";
const required: Record<Automation, ModuleCode[]> = {
  SEP_NOCNI: ["IZLAZNI_RACUNI", "NALOZI"], AUTO_IZVODI: ["IZVODI", "NALOZI"],
  AUTO_DOKUMENTACIJA: ["DOKUMENTACIJA"], ONEDRIVE: []
};

export async function automationOverview(db: Db, agencija_id: string, day = podgoricaBusinessDate()) {
  const firm = { agencija_id, ...countedFirms(day) };
  const [contract, seats] = await Promise.all([
    relevantPeriod(day, (period, orderBy) => db.agencijaPretplata.findFirst({
      where: { agencija_id, ...period }, orderBy,
      select: { ...periodFields, id: true, paket_id: true, stavke: {
        where: { agencija_id, status: { not: "PONISTENA" }, pocinje_at: { lte: day },
          AND: [{ OR: [{ istice_at: null }, { istice_at: { gte: day } }] },
            { OR: [{ firma_id: null }, { firma: firm }] }] },
        select: { ...periodFields, firma_id: true, ukljucena: true, kvota: true, usluga: true }
      } }
    })),
    db.firmaAutomatizacija.findMany({
      where: { agencija_id, ukljucena: true, firma: firm },
      orderBy: [{ ukljuceno_at: "asc" }, { firma_id: "asc" }], select: { firma_id: true, usluga: true }
    })
  ]);
  const active = !!contract?.paket_id && periodState(contract, day, "ACCOUNTING") === "ACTIVE";
  const items = active ? contract!.stavke : [];
  const quotas = automations.map(code => ({ code, ...automationQuota(code, items, seats, day) }));
  function reason(code: Automation, company: string, source?: Source) {
    if (!active) return "Knjigovodstvena pretplata nije aktivna.";
    const blocked = resolveModules(items, company, day);
    const modules = source ? [source === "bank" ? "IZVODI" as const : "DOKUMENTACIJA" as const] : required[code];
    const missing = modules.find(m => blocked.includes(m));
    if (missing) return "Nedostaje modul " + moduleNames[missing] + ".";
    return quotas.find(q => q.code === code)!.reason(company);
  }
  return { active, contractId: contract?.id, quotas, reason };
}

export class AutomationDenied extends AccountingReadOnly {
  constructor(readonly reason: string) { super(reason); }
}

// Always take the agency lock before counting, also when activating a company
// through its existing configuration page. A rejected save rolls back both.
export async function lockAutomation(db: Db, agency: string) {
  const rows = await db.$queryRaw<{ id: string }[]>`SELECT id FROM agencije WHERE id=${agency}::uuid
    AND aktivan AND NOT is_deleted AND NOT is_fiscal_direct_container FOR UPDATE`;
  if (!rows.length) throw new AutomationDenied("Agencija nije dostupna.");
}

export async function setAutomation(db: Db, agency: string, company: string, actor: string,
  code: Automation, enabled: boolean) {
  await lockAutomation(db, agency);
  const day = podgoricaBusinessDate();
  const firma = await db.firma.findFirst({ where: { id: company, agencija_id: agency, ...countedFirms(day) }, select: { id: true } });
  if (!firma || !await db.korisnik.count({ where: { id: actor, agencija_id: agency, rola: "admin_agencije",
    aktivan: true, is_deleted: false } })) throw new AutomationDenied("Firma ili administrator nijesu dostupni.");
  const where = { firma_id_usluga: { firma_id: company, usluga: code } };
  const previous = await db.firmaAutomatizacija.findUnique({ where });
  if (enabled) {
    const reason = (await automationOverview(db, agency, day)).reason(code, company);
    if (reason) throw new AutomationDenied(reason);
  }
  if (!!previous?.ukljucena === enabled) return;
  const data = { ukljucena: enabled, ...(enabled ? { ukljuceno_at: new Date() } : {}) };
  await db.firmaAutomatizacija.upsert({ where, create: { ...where.firma_id_usluga, agencija_id: agency, ...data }, update: data });
  await auditLogInTransaction(db, { agencijaId: agency, firmaId: company, korisnikId: actor,
    modul: "automatizacije", akcija: enabled ? "AUTO_ASSIGN" : "AUTO_RELEASE", tipEntiteta: "Firma", entitetId: company,
    staraVrijednost: { usluga: code, ukljucena: !!previous?.ukljucena }, novaVrijednost: { usluga: code, ukljucena: enabled } });
}

export async function automationConfiguration(db: Db, agencija_id: string, id: string) {
  const company = await db.firma.findFirst({ where: { id, agencija_id, ...countedFirms(podgoricaBusinessDate()),
    agencija: { aktivan: true, is_deleted: false, is_fiscal_direct_container: false } },
    select: {
      pib: true, sepAutomatika: { select: { agencija_id: true, aktivna: true,
        sertifikat: { select: { agencija_id: true, is_deleted: true, korisnik: { select: { agencija_id: true, rola: true, aktivan: true, is_deleted: true } } } },
        racun_vrsta: { select: { firma_id: true, agencija_id: true, aktivna: true, dokument_tip: true } }
      } },
      mailPodesavanje: { select: { agencija_id: true, aktivno: true, is_deleted: true, folder: true,
        ukljuci_inbox: true, pravila: true, prijem_dokumenata: true, dokumenti_od: true,
        mail_nalog: { select: { aktivan: true, agencija_id: true, is_deleted: true, automatska_obrada: true } } } },
      dokumentaFolder: { select: { agencija_id: true, drive_id: true } },
      agencija: { select: { dokumentaOneDrive: { select: { drive_id: true } } } },
      arhive_izvoda: { where: { agencija_id }, select: { drive_id: true } }
    } });
  if (!company) return null;
  const sep = company.sepAutomatika, owner = sep?.sertifikat.korisnik, type = sep?.racun_vrsta;
  const mail = company.mailPodesavanje, account = mail?.mail_nalog;
  const linked = mail?.agencija_id === agencija_id && mail.aktivno && !mail.is_deleted &&
    account?.agencija_id === agencija_id && account.aktivan && !account.is_deleted;
  let rules = 0;
  if (mail) {
    try { rules = parseMailRules(mail.pravila).length; }
    catch { rules = -1; }
  }
  const drive = company.agencija.dokumentaOneDrive?.drive_id;
  const documents = !!drive && company.dokumentaFolder?.agencija_id === agencija_id && company.dokumentaFolder.drive_id === drive;
  const bank = !!drive && company.arhive_izvoda.some(folder => folder.drive_id === drive);
  return {
    SEP_NOCNI: !!(sep?.aktivna && sep.agencija_id === agencija_id && /^\d{8}$/.test(company.pib ?? "") &&
      !sep.sertifikat.is_deleted && sep.sertifikat.agencija_id === agencija_id && owner?.agencija_id === agencija_id &&
      owner.aktivan && !owner.is_deleted && owner.rola === "admin_agencije" && type?.agencija_id === agencija_id &&
      type.firma_id === id && type.aktivna && type.dokument_tip === "KIF"),
    AUTO_IZVODI: !!(linked && rules >= 0 && account.automatska_obrada && (mail.folder || (mail.ukljuci_inbox && rules > 0))),
    AUTO_DOKUMENTACIJA: !!(linked && rules >= 0 && mail.folder && mail.prijem_dokumenata && mail.dokumenti_od && documents),
    ONEDRIVE: documents || bank, documents, bank
  };
}

export async function automationReason(db: Db, agency: string, company: string, code: Automation, source?: Source) {
  const config = await automationConfiguration(db, agency, company);
  if (!config) return "Firma ili agencija nije aktivna za obradu.";
  const overview = await automationOverview(db, agency);
  const denied = overview.reason(code, company, source);
  if (denied) return denied;
  if (!overview.quotas.find(q => q.code === code)!.used.has(company)) return "Firma nije odabrana za automatizaciju.";
  if (!config[source ?? code]) return "Operativna podešavanja nijesu aktivna ili potpuna.";
  return null;
}

// Background skips must not mark a day completed. Suppress repeated timer
// messages for the same firm, service and reason during the same business day.
export async function automationAllowed(db: Db, agency: string, company: string, code: Automation, source?: Source) {
  if (!accountingChecksEnabled()) return true;
  const reason = await automationReason(db, agency, company, code, source);
  if (!reason) return true;
  const scope = { agencija_id: agency, firma_id: company, modul: "automatizacije", akcija: "AUTO_SKIP_" + code };
  const note = [podgoricaBusinessDate().toISOString().slice(0, 10), source, reason].filter(Boolean).join(" · ");
  if (await db.firma.count({ where: { agencija_id: agency, id: company } }) &&
      !await db.auditLog.findFirst({ where: { ...scope, napomena: note }, select: { id: true } })) {
    await db.auditLog.create({ data: { ...scope, tip_entiteta: "Firma", entitet_id: company, napomena: note } });
  }
  return false;
}

export async function requireAutomation(db: Db, agency: string, company: string, code: Automation, source?: Source) {
  if (!await automationAllowed(db, agency, company, code, source))
    throw new AutomationDenied("Automatizacija više nije dostupna za ovu firmu.");
}
