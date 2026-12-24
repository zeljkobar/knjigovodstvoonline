import type { Prisma, PrismaClient } from "@prisma/client";
import { headers } from "next/headers";
import { isIP } from "node:net";
import { accessDigest } from "./access-digest";

// The ingress must overwrite X-Real-IP or append the client address to X-Forwarded-For.
export async function accessRequestMetadata() {
  const request = await headers();
  const address = request.get("x-real-ip")?.trim() || request.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return { ipAddress: address && isIP(address) ? address : null, userAgent: request.get("user-agent") };
}

type Attempt = { kljuc: string; expires_at: Date };

// Reserve before bcrypt so parallel requests share the same limit across workers.
async function reserve(tx: Prisma.TransactionClient, key: string, limit: number) {
  const rows = await tx.$queryRaw<Attempt[]>`
    INSERT INTO pokusaji_prijave (kljuc, broj, expires_at)
    VALUES (${key}, 1, timezone('UTC', clock_timestamp()) + interval '15 minutes')
    ON CONFLICT (kljuc) DO UPDATE SET broj = pokusaji_prijave.broj + 1
    WHERE pokusaji_prijave.broj < ${limit}
    RETURNING kljuc, expires_at`;
  return rows[0];
}

export async function reserveLogin(db: PrismaClient, username: string, ip: string | null) {
  const account = accessDigest("account", username);
  const network = accessDigest("ip", ip ?? "unknown");
  return db.$transaction(async tx => {
    await tx.$executeRaw`DELETE FROM pokusaji_prijave WHERE expires_at <= timezone('UTC', clock_timestamp())`;
    const address = await reserve(tx, network, 30);
    if (!address) return null;
    const user = await reserve(tx, account, 5);
    return user ? { address, user } : null;
  });
}

export async function releaseSuccessfulLogin(tx: Prisma.TransactionClient, attempts: { address: Attempt; user: Attempt }) {
  await tx.pokusajiPrijave.updateMany({
    where: attempts.address, data: { broj: { decrement: 1 } }
  });
  await tx.pokusajiPrijave.deleteMany({ where: attempts.user });
}

// Shared across challenges, including a fresh password login after failed codes.
export async function reserveFactor(tx: Prisma.TransactionClient, id: string) {
  const kljuc = accessDigest("factor", id);
  await tx.pokusajiPrijave.deleteMany({ where: { kljuc, expires_at: { lte: new Date() } } });
  return reserve(tx, kljuc, 5);
}
