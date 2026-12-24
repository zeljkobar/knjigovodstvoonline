import { isPlatformOwner } from "./platform-owner";
import type { Prisma } from "@prisma/client";

// Always lock the agency before the user. Recheck after expensive password hashing.
export async function lockActiveIdentity(tx: Prisma.TransactionClient, id: string, agency: string | null) {
  if (agency === null && !isPlatformOwner(id, agency)) return false;
  if (agency) {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM agencije WHERE id = ${agency}::uuid AND aktivan AND NOT is_deleted FOR SHARE`;
    if (!rows.length) return false;
  }
  const users = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM korisnici WHERE id = ${id}::uuid AND aktivan AND NOT is_deleted
      AND agencija_id IS NOT DISTINCT FROM ${agency}::uuid
      AND ((rola = 'admin') = (agencija_id IS NULL)) FOR UPDATE`;
  return users.length === 1;
}
