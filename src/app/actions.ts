"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { lockActiveIdentity } from "@/lib/access-lock";
import { auditLogInTransaction } from "@/lib/audit";
import { resolveAuthenticatedHome } from "@/lib/auth";
import { rawPrisma as prisma } from "@/lib/prisma";
import { accessRequestMetadata, releaseSuccessfulLogin, reserveLogin } from "@/lib/rate-limit";
import { createSession, destroySession, readSession } from "@/lib/session";
import { browserName, clearFactorCookie, factorAudit, factorCookie, factorRole, startChallenge } from "@/lib/two-factor";
import { clearWorkContext } from "@/lib/work-context";

export async function login(formData: FormData) {
  const name = formData.get("korisnicko_ime");
  const password = formData.get("lozinka");
  if (typeof name !== "string" || !name.trim() || typeof password !== "string" || !password) {
    redirect("/?greska=prazno");
  }
  const username = name.trim();
  const metadata = await accessRequestMetadata();
  const attempts = await reserveLogin(prisma, username, metadata.ipAddress);
  if (!attempts) redirect("/?greska=previse_pokusaja");

  const user = await prisma.korisnik.findUnique({
    where: { korisnicko_ime: username },
    select: {
      id: true, lozinka_hash: true, rola: true, aktivan: true, agencija_id: true, is_deleted: true,
      agencija: { select: { aktivan: true, is_deleted: true } }
    }
  });

  // Keep the cost of a missing username comparable to a wrong password.
  if (!user) await bcrypt.hash(password, 12);
  const audit = {
    korisnikId: user?.id, agencijaId: user?.agencija_id,
    modul: "auth", tipEntiteta: "Korisnik", entitetId: user?.id, upisiAktivnost: false
  };
  if (!user || !(await bcrypt.compare(password, user.lozinka_hash))) {
    const failed = { ...audit, akcija: "login_failed" };
    if (user?.rola === "admin") {
      await prisma.$transaction(async tx => {
        await lockActiveIdentity(tx, user.id, user.agencija_id);
        await auditLogInTransaction(tx, failed, metadata);
      });
    } else {
      await auditLogInTransaction(prisma, failed, metadata);
    }
    redirect("/?greska=prijava");
  }

  if (!user.aktivan || user.is_deleted) redirect("/nalog-deaktiviran?razlog=korisnik");
  if (user.rola !== "admin" && (!user.agencija?.aktivan || user.agencija.is_deleted)) {
    redirect("/nalog-deaktiviran?razlog=agencija");
  }

  const result = await prisma.$transaction(async tx => {
    if (!await lockActiveIdentity(tx, user.id, user.agencija_id)) return null;
    const current = await tx.korisnik.findFirst({
      where: { id: user.id, rola: user.rola, korisnicko_ime: username, lozinka_hash: user.lozinka_hash },
      select: { drugiFaktor: { select: { aktivirano_at: true, agencija_id: true } } }
    });
    if (!current || (user.rola === "admin" && !current.drugiFaktor?.aktivirano_at)) return null;
    await releaseSuccessfulLogin(tx, attempts);
    // A configured factor remains mandatory even if the pilot flag is removed.
    if (current.drugiFaktor?.aktivirano_at) {
      if (user.rola !== factorRole(user.agencija_id) || current.drugiFaktor.agencija_id !== user.agencija_id) return null;
      const token = user.rola === "admin" ? null : await factorCookie("trusted");
      const trusted = token && await tx.pouzdaniUredjaj.findFirst({
        where: { korisnik_id: user.id, token_hash: token, expires_at: { gt: new Date() } },
        select: { id: true }
      });
      if (!trusted) return { pending: true, publish: await startChallenge(tx, user, metadata) };
      await factorAudit(tx, user, "2fa_trusted_login", metadata);
    }
    await tx.korisnik.update({
      where: { id: user.id }, data: { zadnja_prijava_at: new Date() }, select: { id: true }
    });
    await auditLogInTransaction(tx, { ...audit, akcija: "login" }, metadata);
    return { pending: false, publish: await createSession({ korisnikId: user.id, rola: user.rola }, tx, browserName(metadata.userAgent)) };
  });
  if (!result) redirect("/?greska=prijava");
  if (result.pending) {
    await destroySession(prisma);
    await clearWorkContext();
    await result.publish();
    redirect("/potvrda-prijave");
  }
  await result.publish();
  redirect(await resolveAuthenticatedHome(user.id));
}

export async function logout() {
  const session = await readSession(prisma);
  await clearFactorCookie("challenge");
  await destroySession(prisma);
  await clearWorkContext();
  if (session) {
    await auditLogInTransaction(prisma, {
      korisnikId: session.korisnikId, agencijaId: session.agencijaId,
      modul: "auth", akcija: "logout", tipEntiteta: "Korisnik",
      entitetId: session.korisnikId, upisiAktivnost: false
    }, await accessRequestMetadata());
  }
  redirect("/");
}
