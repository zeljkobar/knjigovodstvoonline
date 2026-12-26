import "server-only";
import type { SepAutomatikaPodesavanje } from "@prisma/client";
import { prisma } from "./prisma";
import { sendSepWarning } from "./email";
import { auditLogInTransaction } from "./audit";
import { hasPermission } from "./permissions";

// Called under the SEP queue lock. SMTP retries are independent of invoice processing.
export async function sendPendingSepWarnings(config: SepAutomatikaPodesavanje, now: Date) {
  const { agencija_id, firma_id } = config;
  const pending = await prisma.sepAutomatikaObrada.findMany({
    where: { agencija_id, firma_id, status: "REVIEW", obavjestenje: "READY", mail_nakon: { lte: now } },
    include: { firma: { select: { naziv: true } } }
  });
  for (const job of pending) {
    const certificate = await prisma.agencijaSepSertifikat.findFirst({
      where: { agencija_id, id: config.sertifikat_id, is_deleted: false,
        korisnik: { agencija_id, aktivan: true, is_deleted: false, rola: "admin_agencije" } },
      include: { korisnik: { include: { agencija: true, firme: { select: { firma_id: true } } } } }
    });
    const user = certificate?.korisnik;
    const email = user?.email?.trim();
    const attempt = job.mail_pokusaji + 1;
    const where = { id: job.id, agencija_id, firma_id, status: "REVIEW", obavjestenje: "READY", pokusaji: job.pokusaji };
    let status = "NO_EMAIL";
    if (user && email && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) &&
        await hasPermission(user, { firmaId: firma_id, modul: "sep", akcija: "export" }) &&
        await prisma.sepAutomatikaPodesavanje.count({ where: { agencija_id, firma_id, aktivna: true, revizija: config.revizija } })) {
      if (!await prisma.sepAutomatikaObrada.count({ where })) continue;
      try {
        await sendSepWarning(email, job.id, job.dan.toISOString().slice(0,10), job.firma.naziv);
        status = "SENT";
      } catch { status = attempt < 3 ? "READY" : "FAILED"; }
    }
    await prisma.$transaction(async tx => {
      const changed = await tx.sepAutomatikaObrada.updateMany({ where,
        data: { obavjestenje: status, mail_pokusaji: attempt, mail_nakon: status === "READY" ? new Date(now.getTime() + 15*60000) : null } });
      if (changed.count) await auditLogInTransaction(tx, { korisnikId: user?.id, agencijaId: agencija_id, firmaId: firma_id,
        modul: "sep", akcija: "SEP_EMAIL", tipEntiteta: "SepAutomatikaObrada", entitetId: job.id,
        novaVrijednost: { status, pokusaj: attempt }, upisiAktivnost: false });
    });
  }
}
