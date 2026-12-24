"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { lockActiveIdentity } from "@/lib/access-lock";
import { auditLogInTransaction } from "@/lib/audit";
import { hashInvitationToken } from "@/lib/invitations";
import { rawPrisma as prisma } from "@/lib/prisma";
import { accessRequestMetadata } from "@/lib/rate-limit";

const invalid = "/postavi-lozinku?greska=nevalidan";

export async function setInitialPassword(formData: FormData) {
  const token = formData.get("token");
  const password = formData.get("lozinka");
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    redirect("/postavi-lozinku?greska=token");
  }
  if (typeof password !== "string" || password.length < 8) {
    redirect(`/postavi-lozinku?token=${token}&greska=kratka`);
  }
  if (bcrypt.truncates(password)) redirect(`/postavi-lozinku?token=${token}&greska=duga`);
  if (password !== formData.get("potvrda_lozinke")) {
    redirect(`/postavi-lozinku?token=${token}&greska=nepoklapanje`);
  }

  const tokenHash = hashInvitationToken(token);
  const invite = await prisma.pozivnica.findFirst({
    where: {
      token_hash: tokenHash, iskorisceno_at: null, expires_at: { gt: new Date() },
      korisnik: { aktivan: true, is_deleted: false, rola: { not: "admin" },
        agencija: { aktivan: true, is_deleted: false } }
    },
    select: { id: true, korisnik_id: true, korisnik: { select: { agencija_id: true } } }
  });
  if (!invite) redirect(invalid);

  const hash = await bcrypt.hash(password, 12);
  const metadata = await accessRequestMetadata();
  const userId = invite.korisnik_id;
  const agencyId = invite.korisnik.agencija_id;
  const saved = await prisma.$transaction(async tx => {
    if (!await lockActiveIdentity(tx, userId, agencyId)) return false;
    // Legacy accounts may have several outstanding links. Only the newest can win.
    const latest = await tx.pozivnica.findFirst({
      where: { korisnik_id: userId },
      orderBy: [{ created_at: "desc" }, { id: "desc" }],
      select: { id: true }
    });
    if (latest?.id !== invite.id) return false;
    const now = new Date();
    const claimed = await tx.pozivnica.updateMany({
      where: { id: invite.id, korisnik_id: userId, token_hash: tokenHash,
        iskorisceno_at: null, expires_at: { gt: now } },
      data: { iskorisceno_at: now }
    });
    if (claimed.count !== 1) return false;
    await tx.korisnik.update({
      where: { id: userId, agencija_id: agencyId, aktivan: true, is_deleted: false, rola: { not: "admin" } },
      data: { lozinka_hash: hash },
      select: { id: true }
    });
    await auditLogInTransaction(tx, {
      korisnikId: userId, agencijaId: agencyId, modul: "auth", akcija: "set_initial_password",
      tipEntiteta: "Korisnik", entitetId: userId, upisiAktivnost: false
    }, metadata);
    return true;
  });
  redirect(saved ? "/?greska=lozinka_postavljena" : invalid);
}
