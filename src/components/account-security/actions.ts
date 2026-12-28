"use server";

import bcrypt from "bcryptjs";
import { generateSecret, generateURI } from "otplib";
import QRCode from "qrcode";
import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { lockActiveIdentity } from "@/lib/access-lock";
import { checkAdminCode } from "@/lib/admin-confirmation";
import { requireAnyRole } from "@/lib/auth";
import { rawPrisma as db } from "@/lib/prisma";
import { accessRequestMetadata, reserveFactor } from "@/lib/rate-limit";
import { createSession, currentDigest, readSession } from "@/lib/session";
import {
  browserName, clearFactorCookie, factorAudit, canManageSecurity, securityPath, newRecoveryCodes, sealSecret, useFactor, validStep
} from "@/lib/two-factor";

export type SecurityResult = {
  error?: string;
  message?: string;
  qr?: string;
  codes?: string[];
};

export async function manageSecurity(form: FormData): Promise<SecurityResult> {
  const admin = await requireAnyRole(["admin", "admin_agencije"]);
  const id = admin.id;
  if (!canManageSecurity(admin)) notFound();
  const agency = admin.agencija_id;
  const session = await currentDigest();
  if (!session) notFound();
  const metadata = await accessRequestMetadata();
  const action = String(form.get("radnja"));
  const code = String(form.get("kod") ?? "").trim().slice(0, 64);
  const password = String(form.get("lozinka") ?? "");
  const where = { korisnik_id: id };
  const stale = { error: "Zahtjev više ne važi. Osvježi stranicu i pokušaj ponovo." };

  const allowed = agency
    ? ["begin", "confirm", "cancel", "disable", "regenerate", "revoke", "signout", "revokeAll"]
    : ["password", "regenerate", "signout", "revokeAll"];
  if (!allowed.includes(action)) return stale;
  if (admin.rola === "admin" && (action === "signout" || action === "revokeAll")) {
    const error = await checkAdminCode(id, form, "security." + action);
    if (error) return { error };
  }

  type Outcome = SecurityResult & { publish?: () => Promise<void> };
  const { publish, ...result } = await db.$transaction(async (tx): Promise<Outcome> => {
    if (!await lockActiveIdentity(tx, id, agency)) return stale;
    const current = await readSession(tx);
    if (current?.korisnikId !== id || current.rola !== admin.rola || current.agencijaId !== agency) return stale;
    const audit = (event: string) => factorAudit(tx, admin, event, metadata);
    const factor = await tx.drugiFaktor.findUnique({ where });
    if (factor && factor.agencija_id !== agency) return stale;
    const others = { ...where, token_hash: { not: session } };
    const rotate = async () => {
      await tx.korisnickaSesija.deleteMany({ where });
      return createSession({ korisnikId: id, rola: admin.rola }, tx, browserName(metadata.userAgent));
    };

    if (action === "revoke" || action === "signout") {
      const target = String(form.get("id"));
      if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(target)) return stale;
      const removed = action === "revoke"
        ? await tx.pouzdaniUredjaj.deleteMany({ where: { ...where, id: target } })
        : await tx.korisnickaSesija.deleteMany({ where: { ...others, id: target } });
      if (!removed.count) return stale;
      await audit(action === "revoke" ? "2fa_device_revoked" : "session_revoked");
      return { message: action === "revoke" ? "Povjerenje je opozvano." : "Sesija je odjavljena." };
    }
    if (action === "revokeAll") {
      await tx.korisnickaSesija.deleteMany({ where: others });
      await tx.pouzdaniUredjaj.deleteMany({ where });
      await tx.provjeraPrijave.deleteMany({ where });
      await audit("2fa_revoke_all");
      return { message: "Ostale sesije su odjavljene i svi zapamćeni uređaji uklonjeni." };
    }
    if (action === "cancel") {
      await tx.drugiFaktor.deleteMany({ where: { ...where, aktivirano_at: null, priprema_sesija: session } });
      return { message: "Aktivacija je otkazana." };
    }
    const next = String(form.get("nova") ?? "");
    if (action === "password" && (next !== form.get("potvrda") || next === password ||
        [...next.trim()].length < 16 || Buffer.byteLength(next) > 72)) {
      return { error: "Unesi novu, različitu lozinku od najmanje 16 znakova i najviše 72 bajta. Oba unosa moraju biti ista." };
    }
    if ((action === "begin" || action === "confirm") && factor?.aktivirano_at) return stale;
    if (action === "confirm" && (!factor || factor.priprema_sesija !== session ||
        !factor.priprema_istice_at || factor.priprema_istice_at <= new Date())) {
      return { error: "Priprema je istekla. Započni aktivaciju ponovo." };
    }
    const attempt = await reserveFactor(tx, id);
    if (!attempt) return { error: "Previše pokušaja. Pokušaj ponovo za 15 minuta." };
    const clear = () => tx.pokusajiPrijave.deleteMany({ where: attempt });
    const denied = async () => {
      await audit("2fa_settings_failed");
      return { error: "Provjera nije uspjela. Provjeri unesene podatke i koristi novi kod." };
    };
    if (action !== "confirm") {
      const user = await tx.korisnik.findUniqueOrThrow({ where: { id, agencija_id: agency, rola: admin.rola }, select: { lozinka_hash: true } });
      if (!password || !await bcrypt.compare(password, user.lozinka_hash)) return denied();
    }
    if (action === "begin") {
      const secret = generateSecret();
      const data = {
        tajna_sifrovana: sealSecret(id, secret), priprema_sesija: session,
        priprema_istice_at: new Date(Date.now() + 10 * 60_000)
      };
      await tx.drugiFaktor.upsert({ where, create: { ...where, agencija_id: agency, ...data }, update: data });
      const uri = generateURI({ issuer: "Summa Summarum (lokalno)", label: admin.korisnicko_ime, secret });
      const qr = await QRCode.toDataURL(uri, { scale: 8, margin: 4 });
      await clear();
      await audit("2fa_setup_started");
      return { qr };
    }
    if (!factor) return stale;
    if (action === "confirm") {
      const step = validStep(factor, code);
      if (step === null) return denied();
      const { codes, hashes } = newRecoveryCodes(id);
      await tx.drugiFaktor.update({ where, data: {
        aktivirano_at: new Date(), zadnji_korak: step, rezervni_kodovi: hashes,
        priprema_sesija: null, priprema_istice_at: null
      } });
      await clear();
      await audit("2fa_enabled");
      return { publish: await rotate(), codes, message: "Dvofaktorska prijava je uključena." };
    }
    if (!factor.aktivirano_at) return stale;
    const method = await useFactor(tx, factor, code);
    if (!method) return denied();
    if (method === "recovery" && !agency) await audit("2fa_recovery");
    await clear();
    await tx.provjeraPrijave.deleteMany({ where });
    await tx.pouzdaniUredjaj.deleteMany({ where });
    if (action === "password") {
      await tx.korisnik.update({
        where: { id, rola: "admin", agencija_id: null },
        data: { lozinka_hash: await bcrypt.hash(next, 12) }, select: { id: true }
      });
      await audit("password_changed");
      return { publish: await rotate(), message: "Lozinka je promijenjena. Ostale sesije su odjavljene." };
    }
    if (action === "disable") {
      await tx.drugiFaktor.delete({ where });
      await audit("2fa_disabled");
      return { publish: await rotate(), message: "Dvofaktorska prijava je isključena. Možeš povezati novi telefon." };
    }
    const { codes, hashes } = newRecoveryCodes(id);
    await tx.drugiFaktor.update({ where, data: { rezervni_kodovi: hashes } });
    await audit("2fa_codes_replaced");
    return { publish: await rotate(), codes, message: "Stari rezervni kodovi više ne važe." };
  });
  if (publish) await publish();
  if (!result.error && !result.qr) {
    if (["disable", "regenerate", "revokeAll"].includes(action)) await clearFactorCookie("trusted");
    revalidatePath(securityPath(agency));
  }
  return result;
}
