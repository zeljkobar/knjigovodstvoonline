import { protectAccountingWrites } from "./accounting-restriction";
import { PrismaClient } from "@prisma/client";
import { partnerAgencyContext } from "./agency-partner-context";
import { cache } from "react";
import { readSession } from "./session";
import { agencyPartnerClient } from "./agency-partner-client";

const globalForPrisma = globalThis as unknown as {
  rawPrisma?: PrismaClient;
};

// Raw client is for platform administration and explicit canonical identity reads.
export const rawPrisma = globalForPrisma.rawPrisma ?? new PrismaClient({
  log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"]
});
if (process.env.NODE_ENV !== "production") globalForPrisma.rawPrisma = rawPrisma;

const requestActor = cache(async () => {
  let session;
  try { session = await readSession(rawPrisma); } catch { return null; }
  if (!session) return null;
  if (session.rola === "admin") return { platform: true as const };
  const user = await rawPrisma.korisnik.findFirst({
    where: { id: session.korisnikId, rola: session.rola, agencija_id: session.agencijaId, aktivan: true, is_deleted: false,
      agencija: { aktivan: true, is_deleted: false } },
    select: { agencija_id: true }
  });
  return user?.agencija_id ? { agency: user.agencija_id } : null;
});

async function actor() {
  const agency = partnerAgencyContext();
  return agency ? { agency } : requestActor();
}

const scoped = (fiscal = false) => agencyPartnerClient(
  protectAccountingWrites(rawPrisma, actor, fiscal), async () => (await actor())?.agency ?? null
);

export const prisma = scoped();
export const canonicalPrisma = protectAccountingWrites(rawPrisma, actor);
// For the dedicated sale, return and shift services after their own permission checks.
export const fiscalPrisma = scoped(true);

export function prismaForAgency(agencijaId: string) {
  const client = protectAccountingWrites(rawPrisma, async () => ({ agency: agencijaId }));
  return agencyPartnerClient(client, async () => agencijaId);
}
