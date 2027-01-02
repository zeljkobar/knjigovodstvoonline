import "server-only";
import { Prisma } from "@prisma/client";
import { standardJournalTypes } from "./journals";
import { prisma } from "./prisma";

type Scope = {
  agency: string;
  company: string;
  year: string;
  dateFrom?: Date | null;
  dateTo?: Date | null;
  account?: string;
};

function postedLines({ agency, company, year, dateFrom, dateTo, account }: Scope) {
  // Some historical journals have no agency on the header. Always verify the company owner.
  return Prisma.sql`
    FROM stavke_naloga s
    JOIN nalozi n ON n.id = s.nalog_id
    JOIN firme f ON f.id = n.firma_id AND f.agencija_id = ${agency}::uuid
    JOIN firma_konta k ON k.id = s.konto_id AND k.firma_id = f.id
    WHERE n.firma_id = ${company}::uuid AND n.poslovna_godina_id = ${year}::uuid
      AND (n.agencija_id = f.agencija_id OR n.agencija_id IS NULL)
      AND n.status = 'POSTED' AND NOT n.is_deleted
      ${dateFrom ? Prisma.sql`AND n.datum >= ${dateFrom}` : Prisma.empty}
      ${dateTo ? Prisma.sql`AND n.datum <= ${dateTo}` : Prisma.empty}
      ${account && account !== "ALL" ? Prisma.sql`AND k.id = ${account}::uuid` : Prisma.empty}`;
}

function cents(value: bigint) {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount)) throw Error("BRUTO_IZNOS");
  return amount;
}

type AccountTotal = {
  plan_id?: number; closing?: boolean;
  sifra: string; naziv: string;
  pocetno_duguje: bigint; pocetno_potrazuje: bigint; duguje: bigint; potrazuje: bigint;
};

export async function ledgerTotals(scope: Scope & {
  unit?: string;
  prefix?: string;
  excludeFinal?: boolean;
  splitPlans?: boolean;
}, db: Prisma.TransactionClient = prisma) {
  const { unit, prefix } = scope;
  const [opening, closing] = [standardJournalTypes[0][0], standardJournalTypes[8][0]];
  const totals = await db.$queryRaw<AccountTotal[]>`
    SELECT sifra, naziv, ${scope.splitPlans ? Prisma.sql`plan_id, closing,` : Prisma.empty}
      (sum(CASE WHEN initial THEN duguje ELSE 0 END) * 100)::bigint AS pocetno_duguje,
      (sum(CASE WHEN initial THEN potrazuje ELSE 0 END) * 100)::bigint AS pocetno_potrazuje,
      (sum(CASE WHEN initial THEN 0 ELSE duguje END) * 100)::bigint AS duguje,
      (sum(CASE WHEN initial THEN 0 ELSE potrazuje END) * 100)::bigint AS potrazuje
    FROM (
      SELECT k.sifra, k.naziv, k.plan_id, s.duguje, s.potrazuje, n.vrsta_naloga_id
      ${postedLines(scope)}
      ${unit === "NONE" ? Prisma.sql`AND s.poslovna_jedinica_id IS NULL` :
        unit && unit !== "ALL" ? Prisma.sql`AND s.poslovna_jedinica_id = ${unit}::uuid` : Prisma.empty}
      ${prefix && prefix !== "ALL" ? Prisma.sql`AND k.sifra LIKE ${prefix + "%"}` : Prisma.empty}
    ) lines
    JOIN (SELECT id, sifra = ${opening} AS initial ${scope.splitPlans ? Prisma.sql`, sifra = ${closing} AS closing` : Prisma.empty} FROM vrste_naloga
      ${scope.excludeFinal ? Prisma.sql`WHERE sifra <> ${closing}` : Prisma.empty}
    ) types ON types.id = lines.vrsta_naloga_id
    GROUP BY sifra, naziv ${scope.splitPlans ? Prisma.sql`, plan_id, closing` : Prisma.empty}`;
  return totals.map(row => ({
    ...(scope.splitPlans ? { plan_id: row.plan_id, closing: row.closing } : {}),
    sifra: row.sifra, naziv: row.naziv,
    pocetnoDuguje: cents(row.pocetno_duguje), pocetnoPotrazuje: cents(row.pocetno_potrazuje),
    duguje: cents(row.duguje), potrazuje: cents(row.potrazuje)
  })).sort((a, b) => a.sifra.localeCompare(b.sifra));
}

type PartnerTotal = {
  account_id: string; sifra: string; account_name: string;
  partner_id: string; naziv: string; pib: string | null; foreign_tax_number: string | null;
  debit: bigint; credit: bigint;
};

export async function partnerTotals(scope: Scope & { codes?: string[]; search?: string }) {
  if (scope.codes?.length === 0) return [];
  const pattern = "%" + (scope.search ?? "") + "%";
  const groups = await prisma.$queryRaw<PartnerTotal[]>`
    SELECT g.*, p.naziv, p.pib, p.foreign_tax_number FROM (
      SELECT k.id AS account_id, k.sifra, k.naziv AS account_name, s.komitent_id AS partner_id,
        (sum(s.duguje) * 100)::bigint AS debit, (sum(s.potrazuje) * 100)::bigint AS credit
      ${postedLines(scope)}
      AND n.agencija_id = f.agencija_id AND s.komitent_id IS NOT NULL
      AND ${scope.codes ? Prisma.sql`k.sifra IN (${Prisma.join(scope.codes)})` : Prisma.sql`k.analitika_obavezna`}
      GROUP BY k.id, s.komitent_id
      HAVING sum(s.duguje) <> sum(s.potrazuje)
    ) g JOIN komitenti p ON p.id = g.partner_id
    WHERE ((p.scope = 'GLOBAL' AND p.agencija_id IS NULL) OR (p.agencija_id = ${scope.agency}::uuid AND
      (p.scope = 'AGENCY' OR (p.scope = 'COMPANY' AND p.firma_id = ${scope.company}::uuid))))
    ${scope.search ? Prisma.sql`AND (p.naziv ILIKE ${pattern} OR p.pib ILIKE ${pattern} OR p.foreign_tax_number ILIKE ${pattern})` : Prisma.empty}`;
  return groups.map(row => ({
    accountId: row.account_id, accountName: row.account_name, accountCode: row.sifra,
    partnerId: row.partner_id, partnerName: row.naziv, pib: row.pib, foreignTaxNumber: row.foreign_tax_number,
    debit: cents(row.debit), credit: cents(row.credit)
  }));
}
