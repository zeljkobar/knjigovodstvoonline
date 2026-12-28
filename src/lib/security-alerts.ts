import "server-only";
import type { Prisma } from "@prisma/client";
import { cookies } from "next/headers";
import { accessDigest } from "./access-digest";
import { localSecurityEnvironment, platformOwnerId } from "./platform-owner";

const headings = new Map([
  ["auth.new_login", "Prijava iz novog preglednika ili sa druge IP adrese"],
  ["auth.login_failed", "Više neuspješnih pokušaja prijave"],
  ["auth.2fa_failed", "Više neuspješnih pokušaja prijave"],
  ["auth.2fa_recovery", "Iskorišćen je rezervni kod"],
  ["auth.password_changed", "Promijenjena je administratorska lozinka"],
  ["admin.backup.backup_accepted", "Prihvaćen je zahtjev za backup"],
  ["admin.deploy.deploy_accepted", "Prihvaćen je zahtjev za deploy"],
  ["admin.api.key_created", "Kreiran je API ključ"],
  ["admin.api.key_rotated", "Zamijenjen je API ključ"]
]);

export function alertHeading(modul: string | null, akcija: string) {
  return headings.get(modul + "." + akcija);
}

export function alertOwner() {
  if (process.env.NODE_ENV === "production" || localSecurityEnvironment()) return platformOwnerId();
}

export function alertRecipient() {
  if (!alertOwner() || process.env.ADMIN_SECURITY_EMAIL_MODE !== "smtp") return null;
  if (process.env.NODE_ENV === "production" && process.env.PORTAL_BACKGROUND_DISABLED === "true") return null;
  const port = Number(process.env.SMTP_PORT);
  if (!process.env.SMTP_HOST?.trim() || !process.env.SMTP_USER?.trim() || !process.env.SMTP_PASS ||
      !Number.isInteger(port) || port < 1 || port > 65535) return null;
  const email = process.env.ADMIN_SECURITY_EMAIL?.trim();
  if (!email || email.length > 254 || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)) return null;
  return { email, hash: accessDigest("alert-recipient", email) };
}

// A recognition marker only. It grants no access and is never used to skip 2FA.
export async function loginMarker(id: string, ip: string | null, browser: string) {
  if (alertOwner() !== id) return null;
  const jar = await cookies();
  const name = "sso_alert_browser";
  const digest = accessDigest("alert-browser", JSON.stringify([id, ip, browser]));
  return {
    changed: jar.get(name)?.value !== digest,
    publish: () => jar.set(name, digest, {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 90 * 86400
    })
  };
}

const failures = ["login_failed", "2fa_failed"];
export async function queueOwnerAlert(
  tx: Prisma.TransactionClient, auditId: string, id: string, modul: string, akcija: string
) {
  if (!id || !alertHeading(modul, akcija) || alertOwner() !== id) return;
  const recipient = alertRecipient();
  if (failures.includes(akcija)) {
    // Both password failures and TOTP checks serialize on the same user row.
    const since = new Date(Date.now() - 15 * 60_000);
    const scope = { korisnik_id: id, agencija_id: null, firma_id: null, modul: "auth" };
    const prior = await tx.adminObavjestenje.findFirst({
      where: { primalac_hash: recipient?.hash ?? null, created_at: { gte: since }, audit: { ...scope, akcija: { in: failures } } },
      select: { audit_id: true }
    });
    if (prior) return;
    const recent = await tx.auditLog.findMany({
      where: { ...scope, created_at: { gte: since }, akcija: { in: [...failures, "login"] } },
      orderBy: { created_at: "desc" }, take: 3, select: { akcija: true }
    });
    if (recent.length < 3 || recent.some(event => event.akcija === "login")) return;
  }
  await tx.adminObavjestenje.create({ data: {
    audit_id: auditId, status: recipient ? "CEKA" : "PREGLED", primalac_hash: recipient?.hash
  } });
}
