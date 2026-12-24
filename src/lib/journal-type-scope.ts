import type { Prisma } from "@prisma/client";

// Company IDs must come from the caller's authorized company selection.
export function journalTypeScope(agencyId: string | null, company: string | string[] | null): Prisma.VrstaNalogaWhereInput {
  if (!agencyId) return { OR: [] };
  const ids = Array.isArray(company) ? company : company ? [company] : [];
  return { OR: [
    { sistemska: true, agencija_id: null, firma_id: null },
    { sistemska: false, agencija_id: agencyId, firma_id: null },
    { sistemska: false, agencija_id: null, firma_id: { in: ids } }
  ] };
}
