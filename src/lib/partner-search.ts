import { Prisma, type Komitent } from "@prisma/client";
import { prisma } from "@/lib/prisma";

type Match = Pick<Komitent, "id" | "naziv" | "pib" | "scope" | "is_foreign" | "country_code" | "country_name"> & {
  overridden: boolean;
  default_kuf_konto_sifra: string | null;
  default_kuf_pdv_stopa_sifra: string | null;
};

type SearchScope = { agencyId: string; companyId: string; portal: boolean };

export async function searchPartners(params: URLSearchParams, { agencyId, companyId, portal }: SearchScope) {
  const query = params.get("q")?.trim() ?? "";
  const exactPib = params.get("exactPib") === "1";
  const exact = query.match(/^=(.+)$/)?.[1]?.trim();
  const prefix = query.match(/^\^(.+)$/)?.[1]?.trim();
  const phrase = query.match(/^"(.+)"$/)?.[1]?.trim();
  const text = exact || prefix || phrase || query;
  const digits = text.replace(/\D/g, "");
  const pib = digits.length === 7 ? "0" + digits : digits;
  if (text.length < 2 && pib.length < 7) return [];

  const namePattern = exact || (prefix ? prefix + "%" : "%" + text + "%");
  const pibPattern = "%" + (pib || text) + "%";
  const visible = Prisma.sql`k.aktivan AND (
    k.scope = 'GLOBAL' OR (k.scope = 'COMPANY' AND k.firma_id = ${companyId}::uuid)
    ${portal ? Prisma.empty : Prisma.sql`OR (k.scope = 'AGENCY' AND k.agencija_id = ${agencyId}::uuid)`}
  )`;
  // Separate the two disjoint sets so PostgreSQL can use both trigram indexes.
  // An override replaces even nullable fields. Ordering uses the original name,
  // as in the Prisma list, and defaults belong only to the selected company.
  const rows = await prisma.$queryRaw<Match[]>`
    SELECT hits.*, f.default_kuf_konto_sifra, f.default_kuf_pdv_stopa_sifra
    FROM (
      SELECT k.id, k.scope, k.naziv AS original_name, false AS overridden,
             k.naziv, k.pib, k.is_foreign, k.country_code, k.country_name
      FROM komitenti k
      WHERE ${visible}
        AND ${exactPib ? Prisma.sql`k.pib = ${pib}` : Prisma.sql`(k.naziv ILIKE ${namePattern} OR k.pib LIKE ${pibPattern})`}
        AND NOT EXISTS (
          SELECT 1 FROM agencija_komitent_izmjene e
          WHERE e.agencija_id = ${agencyId}::uuid AND e.komitent_id = k.id
        )
      UNION ALL
      SELECT k.id, k.scope, k.naziv, true,
             e.naziv, e.pib, e.is_foreign, e.country_code, e.country_name
      FROM agencija_komitent_izmjene e JOIN komitenti k ON k.id = e.komitent_id
      WHERE ${visible} AND e.agencija_id = ${agencyId}::uuid
        AND ${exactPib ? Prisma.sql`e.pib = ${pib}` : Prisma.sql`(e.naziv ILIKE ${namePattern} OR e.pib LIKE ${pibPattern})`}
      ORDER BY scope, original_name
      LIMIT ${exactPib ? 5 : 20}
    ) hits
    LEFT JOIN firma_komitent f ON f.komitent_id = hits.id AND f.firma_id = ${companyId}::uuid AND f.aktivan
    ORDER BY hits.scope, hits.original_name
  `;

  return rows.map(row => ({
    id: row.id,
    naziv: row.naziv,
    pib: row.pib,
    scope: row.scope === "GLOBAL" && row.overridden ? "AGENCY" : row.scope,
    isForeign: row.is_foreign,
    countryCode: row.country_code,
    countryName: row.country_name,
    label: row.naziv + (row.pib ? " (" + row.pib + ")" : ""),
    defaultKufAccountCode: row.default_kuf_konto_sifra ?? null,
    defaultKufVatRateCode: row.default_kuf_pdv_stopa_sifra ?? null
  }));
}
