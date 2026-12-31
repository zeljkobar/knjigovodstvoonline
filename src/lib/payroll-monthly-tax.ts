import { normalizeMunicipality, savedMunicipality } from './municipalities';
import type { Prisma } from "@prisma/client";
import type { PayrollLineResult, PayrollTaxHistory } from "./payroll";

type HistoryLine = {
  id: string; radnik_id: string; bruto_cent: number; oporezivi_bruto_cent: number;
  porez_cent: number; prirez_cent: number; detalji: Prisma.JsonValue;
};

// Build once per calculation. Keep the original line order inside each employee.
export function byPayrollWorker<T extends { radnik_id: string }>(lines: T[]) {
  const grouped = new Map<string, T[]>();
  for (const line of lines) {
    const group = grouped.get(line.radnik_id);
    if (group) group.push(line);
    else grouped.set(line.radnik_id, [line]);
  }
  return grouped;
}

export function progressivePayrollLine(line: HistoryLine) {
  const details = line.detalji as Record<string, unknown> | null;
  // Older snapshots predate the explicit marker. Rule-based linear income is separate.
  return details?.monthlyProgressiveTax === true ||
    (details?.monthlyProgressiveTax === undefined && details?.basisRule === null &&
      (line.oporezivi_bruto_cent > 0 || line.porez_cent > 0));
}

export function payrollHistoryKey(lines: HistoryLine[], workerId: string) {
  return JSON.stringify(lines.filter(line => line.radnik_id === workerId)
    .sort((a, b) => a.id.localeCompare(b.id))
    .map(line => [line.id, line.oporezivi_bruto_cent, line.porez_cent, line.prirez_cent, savedMunicipality(line.detalji), progressivePayrollLine(line)]));
}

export function payrollTaxHistory(lines: HistoryLine[], workerId: string, municipality?: string | null): PayrollTaxHistory {
  const relevant = lines.filter(line => line.radnik_id === workerId && progressivePayrollLine(line));
  const history: PayrollTaxHistory = relevant.reduce((sum,line) => ({
    baseCents: sum.baseCents + line.oporezivi_bruto_cent,
    taxCents: sum.taxCents + line.porez_cent,
    surtaxCents: sum.surtaxCents + line.prirez_cent
  }), {baseCents: 0, taxCents: 0, surtaxCents: 0});
  if (municipality) {
    const local = relevant.filter(line => {
      const place = savedMunicipality(line.detalji);
      return !place || normalizeMunicipality(place) === normalizeMunicipality(municipality);
    });
    history.localTaxCents = local.reduce((sum, line) => sum + line.porez_cent, 0);
    history.surtaxCents = local.reduce((sum, line) => sum + line.prirez_cent, 0);
  }
  return history;
}

export function appendPayrollTax(history: PayrollTaxHistory, line: PayrollLineResult) {
  if (line.details.monthlyProgressiveTax) {
    history.baseCents += line.taxableGrossCents;
    if (history.localTaxCents !== undefined) history.localTaxCents += line.personalIncomeTaxCents;
    history.taxCents += line.personalIncomeTaxCents;
    history.surtaxCents += line.surtaxCents;
  }
}

export function postedMonthlyPayrollLines(tx: Prisma.TransactionClient, calculation: {
  id: string; agencija_id: string; firma_id: string; godina: number; mjesec: number;
}) {
  return tx.plateObracunStavka.findMany({where: {
    agencija_id: calculation.agencija_id, firma_id: calculation.firma_id,
    obracun: {id: {not: calculation.id}, agencija_id: calculation.agencija_id,
      firma_id: calculation.firma_id, godina: calculation.godina, mjesec: calculation.mjesec,
      is_deleted: false, status: {in: ["POSTED", "LOCKED"]},
      nalog: {is_deleted: false, status: "POSTED"}}
  }, select: {
    id: true, radnik_id: true, bruto_cent: true, oporezivi_bruto_cent: true,
    porez_cent: true, prirez_cent: true, detalji: true,
    sifra_primanja: true, neto_cent: true, neto_za_isplatu_cent: true
  }});
}
