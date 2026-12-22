import { automationAllowed, requireAutomation, AutomationDenied } from "./automation-access";
import { withPartnerAgency } from "./agency-partner-context";
import { sepAutomationScheduledAt } from "./sep-automation-policy";
import "server-only";
import { prisma } from "@/lib/prisma";
import { getCompanyMailConfigs } from "@/lib/company-mail-settings";
import { completedMailKeys } from "@/lib/mail-import-completion";
import { listCompanyInbox } from "@/lib/imap-mail";
import { importBankStatementMailMessage, postSelectedBankStatements } from "@/lib/bank-statement-service";
import { bankAutomationDay } from "@/lib/bank-automation-clock";

export async function runDailyBankAutomation(now = new Date()) {
  const { day, due } = bankAutomationDay(now);
  if (!due || process.env.BANK_AUTOMATION_ENABLED !== "true") return;
  const agencies = await prisma.agencija.findMany({ where: {
    aktivan: true, is_deleted: false, mailNalozi: { some: { aktivan: true, is_deleted: false, automatska_obrada: true } }
  }, select: { id: true } });
  for (const { id: agencyId } of agencies) {
    const user = await prisma.korisnik.findFirst({ where: { agencija_id: agencyId, rola: "admin_agencije", aktivan: true, is_deleted: false, agencija: { aktivan: true, is_deleted: false } }, orderBy: { id: "asc" } });
    if (!user) continue;
    const configs = await getCompanyMailConfigs(agencyId, true);
    for (const config of configs) {
      if (!await automationAllowed(prisma, agencyId, config.firmaId, "AUTO_IZVODI")) continue;
      // SEP runs at 04:00 and bank import at 10:00. A slow/recovering invoice
      // queue must finish first; do not mark the deferred bank day completed.
      if (process.env.SEP_AUTOMATION_ENABLED !== "false") {
        const sep = await prisma.sepAutomatikaPodesavanje.findFirst({where:{firma_id:config.firmaId,agencija_id:agencyId,aktivna:true}});
        if (sep && sep.updated_at <= sepAutomationScheduledAt(day) && await automationAllowed(prisma, agencyId, config.firmaId, "SEP_NOCNI")) {
          const today = await prisma.sepAutomatikaObrada.findFirst({where:{firma_id:config.firmaId,agencija_id:agencyId,dan:new Date(`${day}T00:00:00Z`)}});
          const pending = await prisma.sepAutomatikaObrada.count({where:{firma_id:config.firmaId,agencija_id:agencyId,dan:{lte:new Date(`${day}T00:00:00Z`)},status:{in:["PENDING","RUNNING"]}}});
          if (!today || pending) continue;
        }
      }
      if (!config.folder && !(config.includeInbox && config.rules.length)) continue;
      // A transaction-scoped advisory lock coordinates multiple Node/PM2 processes.
      // Business operations commit independently, so a crash retries only unfinished work.
      await withPartnerAgency(agencyId, () => prisma.$transaction(async lock => {
        const key = `bank-auto:${agencyId}:${config.firmaId}`;
        const [lease] = await lock.$queryRaw<{ acquired: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtextextended(${key}, 0)) AS acquired`;
        if (!lease.acquired) return;
        const prior = await prisma.auditLog.findFirst({ where: { agencija_id: agencyId, firma_id: config.firmaId, akcija: "AUTO_BANK_RUN", nova_vrijednost: { path: ["day"], equals: day } } });
        if (prior) return;
        const deadline = Date.now() + 20 * 60 * 1000;
        let imported = 0, posted = 0, review = 0;
        const errors: string[] = [];
        try {
          const date = new Date(`${day}T00:00:00Z`);
          const year = await prisma.poslovnaGodina.findFirst({ where: { firma_id: config.firmaId, datum_od: { lte: date }, datum_do: { gte: date }, zakljucena: false } });
          if (!year) throw new Error("Nema otvorene poslovne godine za današnji datum.");
          const scope = { agencija_id: agencyId, firma_id: config.firmaId, poslovna_godina_id: year.id };
          const execution = { userId: user.id, agencyId, companyId: config.firmaId, yearId: year.id, configVersion: config.version };
          const completed = await completedMailKeys(scope);
          await requireAutomation(prisma, agencyId, config.firmaId, "AUTO_IZVODI");
          const { references } = await listCompanyInbox(config, 1, completed);
          for (const ref of references) {
            if (Date.now() > deadline) throw new Error("Dostignuto ograničenje trajanja obrade.");
            const results = await importBankStatementMailMessage({ ...ref, firmaId: config.firmaId, yearId: year.id }, execution);
            imported += results.filter(r => r.status === "IMPORTED").length;
            review += results.filter(r => ["ERROR", "REVIEW"].includes(r.status)).length;
          }
          // Only email-origin statements; do not pick up unrelated manual drafts.
          const ready = await prisma.bankStatement.findMany({ where: { ...scope, status: "READY", journal_id: null, is_deleted: false, mail_obrade: { some: { ...scope, status: { in: ["IMPORTED", "DUPLICATE"] } } } }, orderBy: [{ statement_date: "asc" }, { statement_number: "asc" }], select: { id: true, statement_number: true } });
          for (const statement of ready) {
            if (Date.now() > deadline) throw new Error("Dostignuto ograničenje trajanja obrade.");
            try {
              const form = new FormData(); form.append("statement_id", statement.id);
              posted += (await postSelectedBankStatements(form, execution))?.length ?? 0;
            } catch (error) {
              if (error instanceof AutomationDenied) throw error;
              errors.push(`Izvod ${statement.statement_number}: ${error instanceof Error && !error.message.includes("prisma") ? error.message.slice(0, 200) : "Knjiženje nije uspjelo."}`);
            }
          }
        } catch (error) {
          if (error instanceof AutomationDenied) return;
          errors.push("Obrada firme nije završena. Provjerite otvorenu godinu, mail podešavanja i vezu sa serverom.");
        }
        if (!await automationAllowed(prisma, agencyId, config.firmaId, "AUTO_IZVODI")) return;
        await prisma.auditLog.create({ data: { korisnik_id: user.id, agencija_id: agencyId, firma_id: config.firmaId, modul: "agencija.izvodi", akcija: "AUTO_BANK_RUN", tip_entiteta: "Firma", entitet_id: config.firmaId, nova_vrijednost: { day, imported, posted, review, errors, status: errors.length || review ? "REVIEW" : "DONE" }, napomena: "Dnevna obrada u 10:00 Europe/Podgorica" } });
      }, { timeout: 30 * 60 * 1000, maxWait: 10000 })).catch(() => { console.error("Automatska obrada izvoda: obrada firme je prekinuta; slijedi ponovni pokušaj."); });
    }
  }
}

export function startBankAutomation() {
  const state = globalThis as typeof globalThis & { bankAutomationTimer?: ReturnType<typeof setInterval>; bankAutomationBusy?: boolean };
  if (state.bankAutomationTimer) return;
  const tick = async () => {
    if (state.bankAutomationBusy) return;
    state.bankAutomationBusy = true;
    try { await runDailyBankAutomation(); } catch { console.error("Automatska obrada izvoda trenutno nije dostupna."); }
    finally { state.bankAutomationBusy = false; }
  };
  state.bankAutomationTimer = setInterval(() => { void tick(); }, 60000);
  state.bankAutomationTimer.unref();
  void tick();
}
