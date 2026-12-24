import "server-only";
import type { PrismaClient } from "@prisma/client";
import { rawPrisma } from "./prisma";
import { alertRecipient, localAlertOwner } from "./security-alerts";
import { alertFields, alertMessage } from "./security-alert-message";
import { sendSecurityAlert } from "./email";

const maxAttempts = 6;
const retryMinutes = [1, 5, 15, 60, 180];
const state = globalThis as typeof globalThis & {
  ownerEmailTimer?: ReturnType<typeof setInterval>;
  ownerEmailBusy?: boolean;
  ownerEmailAuthBlocked?: boolean;
};

export function ownerEmailPaused() { return !!state.ownerEmailAuthBlocked; }

// Claim one committed event. A crashed worker releases its lease after two minutes.
export async function deliverOwnerAlert(db: PrismaClient, send = sendSecurityAlert) {
  const recipient = alertRecipient();
  const id = localAlertOwner();
  if (!recipient || !id || state.ownerEmailAuthBlocked) return false;
  const now = new Date();
  const due = {
    status: { in: ["CEKA", "SLANJE"] }, primalac_hash: recipient.hash, naredni_pokusaj: { lte: now },
    audit: { korisnik_id: id, agencija_id: null, firma_id: null,
      korisnik: { rola: "admin" as const, aktivan: true, is_deleted: false, agencija_id: null } }
  };
  const row = await db.adminObavjestenje.findFirst({
    where: due, orderBy: { created_at: "asc" }, include: { audit: { select: alertFields } }
  });
  if (!row) return false;
  const message = alertMessage(row.audit);
  if (!message) throw Error("Nepoznata vrsta obavještenja.");
  const claimed = await db.adminObavjestenje.updateMany({
    where: { ...due, audit_id: row.audit_id, pokusaji: row.pokusaji },
    data: { status: "SLANJE", pokusaji: { increment: 1 }, naredni_pokusaj: new Date(Date.now() + 120_000) }
  });
  if (!claimed.count) return false;
  const where = { audit_id: row.audit_id, status: "SLANJE", pokusaji: row.pokusaji + 1 };
  try {
    await send(recipient.email, message, row.audit_id);
  } catch (error) {
    // Never log SMTP responses, recipient addresses, credentials or message content.
    const auth = (error as { code?: string })?.code === "EAUTH";
    if (auth) {
      state.ownerEmailAuthBlocked = true;
      console.error("Bezbjednosna obavještenja čekaju ispravnu SMTP prijavu i restart servera.");
    }
    await db.adminObavjestenje.updateMany({ where, data: {
      status: !auth && where.pokusaji >= maxAttempts ? "GRESKA" : "CEKA",
      naredni_pokusaj: auth ? now : new Date(Date.now() + (retryMinutes[row.pokusaji] ?? 180) * 60_000)
    } });
    return false;
  }
  await db.adminObavjestenje.updateMany({ where, data: { status: "POSLATO", poslato_at: new Date() } });
  return true;
}

export function startOwnerAlerts() {
  if (state.ownerEmailTimer || !alertRecipient()) return;
  const tick = async () => {
    if (state.ownerEmailBusy || state.ownerEmailAuthBlocked) return;
    state.ownerEmailBusy = true;
    try {
      for (let i = 0; i < 5; i++) if (!await deliverOwnerAlert(rawPrisma)) break;
    } catch {
      console.error("Provjera reda bezbjednosnih obavještenja nije uspjela.");
    } finally { state.ownerEmailBusy = false; }
  };
  state.ownerEmailTimer = setInterval(() => { void tick(); }, 10000);
  state.ownerEmailTimer.unref();
  void tick();
}
