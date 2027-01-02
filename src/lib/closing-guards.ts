import "server-only";
import type { Prisma } from "@prisma/client";

export type ClosingScope = { agencyId: string; companyId: string; yearId: string };
export const autoClosing = "ZR_AUTO";

export async function hasNextOpening(tx: Prisma.TransactionClient, scope: ClosingScope, year: number) {
  return Boolean(await tx.nalog.findFirst({
    where: {
      firma_id: scope.companyId, firma: { agencija_id: scope.agencyId },
      poslovna_godina: { godina: year + 1 }, is_deleted: false,
      vrsta_naloga: { sifra: "OPENING_BALANCE" },
    }, select: { id: true },
  }));
}

export async function checkClosingPeriod(tx: Prisma.TransactionClient, companyId: string, date: Date) {
  const periods = await tx.$queryRaw<{status: string}[]>`SELECT status FROM pdv_periodi
    WHERE firma_id=${companyId}::uuid AND datum_od<=${date.toISOString().slice(0,10)}::date AND datum_do>=${date.toISOString().slice(0,10)}::date FOR UPDATE`;
  if (periods.some(p => p.status === "LOCKED")) throw Error("pdv_period_zakljucan");
}

export async function unclosedResultAccounts(
  db: Prisma.TransactionClient, agency: string, firm: string, sourceId: string, enabled = true,
) {
  // Match ZR grouping. Optional partner references on invoices must not
  // prevent closing, but mandatory partner and business unit balances must.
  return db.$queryRaw<{ accountCode: string }[]>`
    SELECT DISTINCT k.sifra AS "accountCode"
    FROM stavke_naloga s JOIN nalozi n ON n.id=s.nalog_id
    JOIN firme f ON f.id=n.firma_id AND f.agencija_id=${agency}::uuid
    JOIN firma_konta k ON k.id=s.konto_id AND k.firma_id=n.firma_id
    WHERE n.firma_id=${firm}::uuid AND n.poslovna_godina_id=${sourceId}::uuid
      AND (n.agencija_id=f.agencija_id OR n.agencija_id IS NULL)
      AND n.status='POSTED' AND NOT n.is_deleted AND k.sifra ~ ${enabled ? '^[567]' : '^[56]'}
    GROUP BY k.id, k.sifra, CASE WHEN k.analitika_obavezna THEN s.komitent_id END,
      CASE WHEN k.koristi_radnu_jedinicu THEN s.poslovna_jedinica_id END
    HAVING SUM(s.duguje - s.potrazuje) <> 0 ORDER BY k.sifra`;
}
