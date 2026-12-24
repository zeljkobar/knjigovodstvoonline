import type { Prisma, Rola } from "@prisma/client";
import { lockActiveIdentity } from "./access-lock";
import { createHash, randomBytes } from "crypto";
import { createPublicAppUrl } from "@/lib/app-url";

export function createInvitationToken() {
  const token = randomBytes(32).toString("base64url");

  return {
    token,
    tokenHash: hashInvitationToken(token)
  };
}

export function hashInvitationToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function createInvitationUrl(token: string) {
  const url = createPublicAppUrl("/postavi-lozinku");
  url.searchParams.set("token", token);

  return url.toString();
}

export async function replaceInvitation(
  tx: Prisma.TransactionClient,
  user: { id: string; agencija_id: string | null; email: string | null; rola: Rola },
  tokenHash: string
) {
  if (!user.email || !user.agencija_id || user.rola === "admin") return false;
  if (!await lockActiveIdentity(tx, user.id, user.agencija_id)) return false;
  const sameRecipient = await tx.korisnik.findFirst({
    where: { id: user.id, email: user.email, rola: user.rola },
    select: { id: true }
  });
  if (!sameRecipient) return false;
  const now = new Date();
  await tx.pozivnica.updateMany({
    where: { korisnik_id: user.id, iskorisceno_at: null, expires_at: { gt: now } },
    data: { expires_at: now }
  });
  await tx.pozivnica.create({
    data: {
      korisnik_id: user.id, token_hash: tokenHash, created_at: now,
      expires_at: new Date(now.getTime() + 7 * 86400000)
    }
  });
  return true;
}
