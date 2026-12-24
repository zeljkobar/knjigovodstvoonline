"use server";

import { redirect } from "next/navigation";
import { rawPrisma as db } from "@/lib/prisma";
import { lockActiveIdentity } from "@/lib/access-lock";
import { accessRequestMetadata, reserveFactor } from "@/lib/rate-limit";
import { loginMarker } from "@/lib/security-alerts";
import { createSession } from "@/lib/session";
import { browserName, clearFactorCookie, factorAudit, factorCookie, factorRole, securityPath, trustBrowser, useFactor } from "@/lib/two-factor";

export async function confirmLogin(form: FormData) {
  const token_hash = await factorCookie("challenge");
  if (!token_hash) redirect("/?greska=provjera");
  const metadata = await accessRequestMetadata();
  const code = String(form.get("kod") ?? "").trim().slice(0, 64);
  const result = await db.$transaction(async tx => {
    const challenge = await tx.provjeraPrijave.findUnique({
      where: { token_hash },
      select: { korisnik_id: true, faktor: { select: { agencija_id: true } } }
    });
    if (!challenge) return null;
    const id = challenge.korisnik_id;
    const agency = challenge.faktor.agencija_id;
    const user = { id, rola: factorRole(agency), agencija_id: agency };
    if (!await lockActiveIdentity(tx, id, agency)) return null;
    const valid = await tx.provjeraPrijave.findFirst({
      where: { token_hash, korisnik_id: id, expires_at: { gt: new Date() },
        faktor: { agencija_id: agency, aktivirano_at: { not: null }, korisnik: user } },
      include: { faktor: true }
    });
    if (!valid) return null;
    const attempt = await reserveFactor(tx, id);
    if (!attempt) {
      await tx.provjeraPrijave.delete({ where: { token_hash } });
      await factorAudit(tx, user, "2fa_limited", metadata);
      return "limited";
    }
    const method = await useFactor(tx, valid.faktor, code);
    if (!method) {
      await factorAudit(tx, user, "2fa_failed", metadata);
      return "retry";
    }
    await tx.pokusajiPrijave.deleteMany({ where: attempt });
    await tx.provjeraPrijave.deleteMany({ where: { korisnik_id: id } });
    const recovery = method === "recovery";
    if (recovery) {
      await tx.pouzdaniUredjaj.deleteMany({ where: { korisnik_id: id } });
      await tx.korisnickaSesija.deleteMany({ where: { korisnik_id: id } });
    }
    const trust = agency && !recovery && form.get("povjerenje") === "da" ? await trustBrowser(tx, user, metadata) : null;
    await tx.korisnik.update({ where: user, data: { zadnja_prijava_at: new Date() }, select: { id: true } });
    await factorAudit(tx, user, recovery ? "2fa_recovery" : "2fa_verified", metadata);
    const marker = agency ? null : await loginMarker(id, metadata.ipAddress, browserName(metadata.userAgent));
    if (marker?.changed && !recovery) await factorAudit(tx, user, "new_login", metadata);
    await factorAudit(tx, user, "login", metadata);
    const publish = await createSession({ korisnikId: id, rola: user.rola }, tx, browserName(metadata.userAgent));
    return { publish, trust, recovery, agency, marker };
  });
  if (result === "retry") redirect("/potvrda-prijave?greska=kod");
  await clearFactorCookie("challenge");
  if (result === "limited") redirect("/?greska=previse_pokusaja");
  if (!result) redirect("/?greska=provjera");
  await result.publish();
  result.marker?.publish();
  if (result.trust) await result.trust();
  if (result.recovery) await clearFactorCookie("trusted");
  if (result.recovery) redirect(securityPath(result.agency) + "?oporavak=1");
  redirect(result.agency ? "/agencija" : "/admin");
}

export async function cancelLogin() {
  const token_hash = await factorCookie("challenge");
  if (token_hash) await db.provjeraPrijave.deleteMany({ where: { token_hash } });
  await clearFactorCookie("challenge");
  redirect("/");
}
