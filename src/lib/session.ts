import { isPlatformOwner } from "./platform-owner";
import { accessDigest } from "./access-digest";
import { randomBytes } from "node:crypto";
import type { Prisma, Rola } from "@prisma/client";
import { cookies } from "next/headers";

export type SessionUser = {
  korisnikId: string;
  rola: Rola;
};

const COOKIE_NAME = "sso_session";
const MAX_AGE_SECONDS = 60 * 60 * 8;

export async function currentDigest() {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? accessDigest("session", token) : null;
}

// Return the cookie writer so the caller publishes the token only after commit.
export async function createSession(user: SessionUser, tx: Prisma.TransactionClient, opis = "Preglednik") {
  if (user.rola === "admin" && !isPlatformOwner(user.korisnikId, null)) throw Error("Nevažeći administrator.");
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  await tx.korisnickaSesija.deleteMany({ where: { expires_at: { lte: now } } });
  await tx.korisnickaSesija.create({
    data: {
      korisnik_id: user.korisnikId, opis,
      token_hash: accessDigest("session", token),
      expires_at: new Date(now.getTime() + MAX_AGE_SECONDS * 1000)
    }
  });
  return async () => {
    (await cookies()).set(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: MAX_AGE_SECONDS,
      path: "/"
    });
  };
}

export async function readSession(db: Prisma.TransactionClient) {
  const digest = await currentDigest();
  if (!digest) return null;

  const user = await db.korisnik.findFirst({
    where: {
      sesije: { some: { token_hash: digest, expires_at: { gt: new Date() } } },
      aktivan: true,
      is_deleted: false,
      OR: [
        { rola: "admin", agencija_id: null, drugiFaktor: { agencija_id: null, aktivirano_at: { not: null } } },
        { rola: { not: "admin" }, agencija: { aktivan: true, is_deleted: false } }
      ]
    },
    select: { id: true, rola: true, agencija_id: true }
  });
  if (user?.rola === "admin" && !isPlatformOwner(user.id, user.agencija_id)) return null;
  return user && { korisnikId: user.id, rola: user.rola, agencijaId: user.agencija_id };
}

export async function destroySession(db: Prisma.TransactionClient) {
  const digest = await currentDigest();
  if (digest) await db.korisnickaSesija.deleteMany({ where: { token_hash: digest } });
  (await cookies()).delete(COOKIE_NAME);
}
