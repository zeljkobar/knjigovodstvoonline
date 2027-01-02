import { comparativeTotals } from "./chart-comparison";
import { decimalToScaled } from "./inventory-calculation";
import { ledgerTotals } from "./ledger-totals";
import { prisma } from "./prisma";

export const financialReportTypes = {
  incomeStatement: "BILANS_USPJEHA",
  balanceSheet: "BILANS_STANJA",
  statisticalAnnex: "STATISTICKI_ANEKS"
} as const;

type ReportPosition = {
  id: string;
  rbr: number;
  uslov: string | null;
  bold: boolean;
  grupa: number;
  pozicija: string;
  aop: string | null;
  nivo: number;
  prikazi: boolean;
  formula: string | null;
  konto: string | null;
  preskoci_konta: string | null;
  rucni_unos: boolean;
  znak: number;
};

type TrialBalanceLine = {
  accountCode: string;
  debit: number;
  credit: number;
};

export type ReportCorrectionColumn =
  | "tekuca_godina"
  | "prethodna_godina"
  | "prethodna_godina_kraj"
  | "prethodna_godina_pocetak";

export type ReportManualCorrection = {
  value: number;
  automaticValue: number;
  napomena: string | null;
};

type ReportCorrectionMap = Map<string, ReportManualCorrection>;

export type IncomeStatementRow = ReportPosition & {
  tekucaGodina: number;
  prethodnaGodina: number;
  manualCorrections: Partial<Record<ReportCorrectionColumn, ReportManualCorrection>>;
};

export type BalanceSheetRow = ReportPosition & {
  tekucaGodina: number;
  prethodnaGodinaKraj: number;
  prethodnaGodinaPocetak: number;
  manualCorrections: Partial<Record<ReportCorrectionColumn, ReportManualCorrection>>;
};

export type StatisticalAnnexRow = ReportPosition & {
  tekucaGodina: number;
  prethodnaGodina: number;
  manualCorrections: Partial<Record<ReportCorrectionColumn, ReportManualCorrection>>;
};

export type IncomeStatementResult = {
  rows: IncomeStatementRow[];
  pending?: string[];
  templateSource: "agency" | "system";
};

export type BalanceSheetResult = {
  rows: BalanceSheetRow[];
  pending?: string[];
  templateSource: "agency" | "system";
};

export type StatisticalAnnexResult = {
  rows: StatisticalAnnexRow[];
  pending?: string[];
  templateSource: "agency" | "system";
};

function splitAccountList(value: string | null) {
  if (!value) {
    return [];
  }

  return value
    .split(/[,;\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseAccountRule(value: string) {
  const match = value.match(/^(.+?)([DP])$/i);

  if (!match) {
    return {
      prefix: value,
      saldo: null as "D" | "P" | null
    };
  }

  return {
    prefix: match[1].trim(),
    saldo: match[2].toUpperCase() as "D" | "P"
  };
}

type AccountRule = ReturnType<typeof parseAccountRule>;

function accountRuleMatches(line: TrialBalanceLine, rule: AccountRule) {

  if (!line.accountCode.startsWith(rule.prefix)) {
    return false;
  }

  if (!rule.saldo) {
    return true;
  }

  const net = line.debit - line.credit;

  return rule.saldo === "D" ? net > 0 : net < 0;
}

function accountMatches(line: TrialBalanceLine, prefixes: AccountRule[], skippedPrefixes: AccountRule[]) {
  return (
    prefixes.some((prefix) => accountRuleMatches(line, prefix)) &&
    !skippedPrefixes.some((prefix) => accountRuleMatches(line, prefix))
  );
}

function valueForAccounts(position: ReportPosition, lines: TrialBalanceLine[]) {
  const prefixes = splitAccountList(position.konto).map(parseAccountRule);

  if (prefixes.length === 0) {
    return 0;
  }

  const skippedPrefixes = splitAccountList(position.preskoci_konta).map(parseAccountRule);

  return lines.reduce((sum, line) => {
    if (!accountMatches(line, prefixes, skippedPrefixes)) {
      return sum;
    }

    return sum + (line.debit - line.credit) * position.znak;
  }, 0);
}

function evaluateFormula(tokens: string[], valuesByAop: Map<string, number>) {
  let sign = 1;
  let total = 0;

  for (const token of tokens) {
    if (token === "+") {
      sign = 1;
      continue;
    }

    if (token === "-") {
      sign = -1;
      continue;
    }

    total += sign * (valuesByAop.get(token) ?? 0);
    sign = 1;
  }

  return total;
}

async function getEffectiveTemplateForType(
  agencijaId: string,
  _firmaId: string | undefined,
  tipSifra: string
) {
  const agencyTemplate = await prisma.finansijskiIzvjestajSablon.findFirst({
    where: { agencija_id: agencijaId, firma_id: null, tip_sifra: tipSifra, sistemski: false },
    include: { pozicije: { orderBy: { rbr: "asc" } } }
  });
  if (agencyTemplate) return { source: "agency" as const, template: agencyTemplate };

  const systemTemplate = await prisma.finansijskiIzvjestajSablon.findFirstOrThrow({
    where: {
      tip_sifra: tipSifra,
      sistemski: true,
      agencija_id: null,
      firma_id: null
    },
    include: {
      pozicije: {
        orderBy: {
          rbr: "asc"
        }
      }
    }
  });

  return {
    source: "system" as const,
    template: systemTemplate
  };
}

async function getEffectiveTemplate(agencijaId: string, firmaId?: string) {
  return getEffectiveTemplateForType(agencijaId, firmaId, financialReportTypes.incomeStatement);
}

// Account rules operate on integer cents. Convert once at the report boundary.
function financialLines(rows: Awaited<ReturnType<typeof ledgerTotals>>, mode: "all" | "opening" | "turnover" = "all") {
  return rows.map(row => ({
    accountCode: row.sifra,
    debit: (mode === "opening" ? 0 : row.duguje) + (mode === "turnover" ? 0 : row.pocetnoDuguje),
    credit: (mode === "opening" ? 0 : row.potrazuje) + (mode === "turnover" ? 0 : row.pocetnoPotrazuje)
  }));
}

function correctionKey(aop: string, column: ReportCorrectionColumn) {
  return `${aop}:${column}`;
}

async function loadFinancialReportCorrections({
  agencijaId,
  firmaId,
  poslovnaGodinaId,
  tipSifra
}: {
  agencijaId: string;
  firmaId: string;
  poslovnaGodinaId: string;
  tipSifra: string;
}) {
  const corrections = await prisma.finansijskiIzvjestajKorekcija.findMany({
    where: {
      agencija_id: agencijaId,
      firma_id: firmaId,
      poslovna_godina_id: poslovnaGodinaId,
      tip_sifra: tipSifra
    },
    select: {
      aop: true,
      kolona: true,
      vrijednost: true,
      napomena: true
    }
  });

  return new Map(
    corrections.map((correction) => [
      correctionKey(correction.aop, correction.kolona as ReportCorrectionColumn),
      {
        value: Number(correction.vrijednost),
        automaticValue: 0,
        napomena: correction.napomena
      }
    ])
  );
}

function correctionsForColumn(
  corrections: ReportCorrectionMap,
  column: ReportCorrectionColumn,
  automaticValuesByAop?: Map<string, number>
) {
  const columnCorrections = new Map<string, number>();

  for (const [key, correction] of corrections) {
    const [aop, correctionColumn] = key.split(":");

    if (!aop || correctionColumn !== column) {
      continue;
    }

    columnCorrections.set(aop, correction.value);

    if (automaticValuesByAop) {
      correction.automaticValue = automaticValuesByAop.get(aop) ?? 0;
    }
  }

  return columnCorrections;
}

function valuesByAop(positions: ReportPosition[], values: number[]) {
  const result = new Map<string, number>();

  positions.forEach((position, index) => {
    if (position.aop) {
      result.set(position.aop, values[index] ?? 0);
    }
  });

  return result;
}

function rowCorrections(
  position: ReportPosition,
  corrections: ReportCorrectionMap,
  columns: ReportCorrectionColumn[]
) {
  const result: Partial<Record<ReportCorrectionColumn, ReportManualCorrection>> = {};

  if (!position.aop) {
    return result;
  }

  for (const column of columns) {
    const correction = corrections.get(correctionKey(position.aop, column));

    if (correction) {
      result[column] = correction;
    }
  }

  return result;
}

function calculateRows(
  positions: ReportPosition[],
  lines: TrialBalanceLine[],
  corrections: Map<string, number> = new Map()
) {
  const valuesByAop = new Map<string, number>();
  const values = positions.map((position) => valueForAccounts(position, lines));

  positions.forEach((position, index) => {
    if (!position.aop || position.formula || !corrections.has(position.aop)) {
      return;
    }

    values[index] = Number(decimalToScaled(corrections.get(position.aop)!, 2));
  });

  positions.forEach((position, index) => {
    if (position.aop) {
      valuesByAop.set(position.aop, values[index] ?? 0);
    }
  });

  const formulas = positions.flatMap((position, index) =>
    position.formula ? [{ position, index, tokens: position.formula.match(/A?\d+[a-z]?|[+-]/gi) ?? [] }] : []
  );
  for (let pass = 0; pass < 10; pass += 1) {
    formulas.forEach(({position, index, tokens}) => {
      values[index] = evaluateFormula(tokens, valuesByAop);

      if (position.aop) {
        valuesByAop.set(position.aop, values[index] ?? 0);
      }
    });
  }

  return values.map(cents => cents / 100);
}

function calculateColumn(positions: ReportPosition[], lines: TrialBalanceLine[],
  corrections: ReportCorrectionMap, column: ReportCorrectionColumn) {
  const automatic = calculateRows(positions, lines);
  if (!corrections.size) return automatic;
  const overrides = correctionsForColumn(corrections, column, valuesByAop(positions, automatic));
  return overrides.size ? calculateRows(positions, lines, overrides) : automatic;
}

export async function calculateIncomeStatement({
  agencijaId,
  firmaId,
  poslovnaGodinaId
}: {
  agencijaId: string;
  firmaId: string;
  poslovnaGodinaId: string;
}): Promise<IncomeStatementResult> {
  const [{ source, template }, currentYear] = await Promise.all([
    getEffectiveTemplate(agencijaId, firmaId),
    prisma.poslovnaGodina.findFirst({
      where: {
        id: poslovnaGodinaId,
        firma_id: firmaId
      },
      select: {
        godina: true
      }
    })
  ]);

  const previousYear = currentYear
    ? await prisma.poslovnaGodina.findFirst({
        where: {
          firma_id: firmaId,
          godina: currentYear.godina - 1
        },
        select: {
          id: true
        }
      })
    : null;

  const scope = { agency: agencijaId, company: firmaId, excludeFinal: true };
  const [current, comparative, corrections] = await Promise.all([
    ledgerTotals({ ...scope, year: poslovnaGodinaId }),
    previousYear ? comparativeTotals(prisma,{ ...scope, year: previousYear.id },poslovnaGodinaId) : {pending:[],totals:[]},
    loadFinancialReportCorrections({
      agencijaId,
      firmaId,
      poslovnaGodinaId,
      tipSifra: financialReportTypes.incomeStatement
    })
  ]);
  const previous = comparative.totals;
  const currentLines = financialLines(current, "turnover");
  const previousLines = financialLines(previous, "turnover");
  const positions = template.pozicije;
  const currentValues = calculateColumn(positions, currentLines, corrections, "tekuca_godina");
  const previousValues = calculateColumn(positions, previousLines, corrections, "prethodna_godina");

  return {
    pending: comparative.pending,
    rows: positions.map((position, index) => ({
      ...position,
      tekucaGodina: currentValues[index] ?? 0,
      prethodnaGodina: previousValues[index] ?? 0,
      manualCorrections: rowCorrections(position, corrections, [
        "tekuca_godina",
        "prethodna_godina"
      ])
    })),
    templateSource: source
  };
}

export async function getIncomeStatementSettings(agencijaId: string, firmaId?: string) {
  return getEffectiveTemplate(agencijaId, firmaId);
}

export async function calculateBalanceSheet({
  agencijaId,
  firmaId,
  poslovnaGodinaId
}: {
  agencijaId: string;
  firmaId: string;
  poslovnaGodinaId: string;
}): Promise<BalanceSheetResult> {
  const [{ source, template }, currentYear] = await Promise.all([
    getEffectiveTemplateForType(agencijaId, firmaId, financialReportTypes.balanceSheet),
    prisma.poslovnaGodina.findFirst({
      where: {
        id: poslovnaGodinaId,
        firma_id: firmaId
      },
      select: {
        godina: true
      }
    })
  ]);

  const previousYear = currentYear
    ? await prisma.poslovnaGodina.findFirst({
        where: {
          firma_id: firmaId,
          godina: currentYear.godina - 1
        },
        select: {
          id: true
        }
      })
    : null;

  const scope = { agency: agencijaId, company: firmaId, excludeFinal: false };
  const [current, comparative, corrections] = await Promise.all([
    ledgerTotals({ ...scope, year: poslovnaGodinaId }),
    previousYear ? comparativeTotals(prisma,{ ...scope, year: previousYear.id },poslovnaGodinaId) : {pending:[],totals:[]},
    loadFinancialReportCorrections({
      agencijaId,
      firmaId,
      poslovnaGodinaId,
      tipSifra: financialReportTypes.balanceSheet
    })
  ]);
  const previous = comparative.totals;
  const currentLines = financialLines(current);
  const previousEndLines = financialLines(previous);
  const previousOpeningLines = financialLines(previous, "opening");
  const positions = template.pozicije;
  const currentValues = calculateColumn(positions, currentLines, corrections, "tekuca_godina");
  const previousEndValues = calculateColumn(positions, previousEndLines, corrections, "prethodna_godina_kraj");
  const previousOpeningValues = calculateColumn(positions, previousOpeningLines, corrections, "prethodna_godina_pocetak");

  return {
    pending: comparative.pending,
    rows: positions.map((position, index) => ({
      ...position,
      tekucaGodina: currentValues[index] ?? 0,
      prethodnaGodinaKraj: previousEndValues[index] ?? 0,
      prethodnaGodinaPocetak: previousOpeningValues[index] ?? 0,
      manualCorrections: rowCorrections(position, corrections, [
        "tekuca_godina",
        "prethodna_godina_kraj",
        "prethodna_godina_pocetak"
      ])
    })),
    templateSource: source
  };
}

export async function getBalanceSheetSettings(agencijaId: string, firmaId?: string) {
  return getEffectiveTemplateForType(agencijaId, firmaId, financialReportTypes.balanceSheet);
}

export async function calculateStatisticalAnnex({
  agencijaId,
  firmaId,
  poslovnaGodinaId
}: {
  agencijaId: string;
  firmaId: string;
  poslovnaGodinaId: string;
}): Promise<StatisticalAnnexResult> {
  const [{ source, template }, currentYear] = await Promise.all([
    getEffectiveTemplateForType(agencijaId, firmaId, financialReportTypes.statisticalAnnex),
    prisma.poslovnaGodina.findFirst({
      where: {
        id: poslovnaGodinaId,
        firma_id: firmaId
      },
      select: {
        godina: true
      }
    })
  ]);

  const previousYear = currentYear
    ? await prisma.poslovnaGodina.findFirst({
        where: {
          firma_id: firmaId,
          godina: currentYear.godina - 1
        },
        select: {
          id: true
        }
      })
    : null;

  const scope = { agency: agencijaId, company: firmaId, excludeFinal: true };
  const [current, comparative, corrections] = await Promise.all([
    ledgerTotals({ ...scope, year: poslovnaGodinaId }),
    previousYear ? comparativeTotals(prisma,{ ...scope, year: previousYear.id },poslovnaGodinaId) : {pending:[],totals:[]},
    loadFinancialReportCorrections({
      agencijaId,
      firmaId,
      poslovnaGodinaId,
      tipSifra: financialReportTypes.statisticalAnnex
    })
  ]);
  const previous = comparative.totals;
  const currentLines = financialLines(current, "all");
  const previousLines = financialLines(previous, "all");
  const positions = template.pozicije;
  const currentValues = calculateColumn(positions, currentLines, corrections, "tekuca_godina");
  const previousValues = calculateColumn(positions, previousLines, corrections, "prethodna_godina");

  return {
    pending: comparative.pending,
    rows: positions.map((position, index) => ({
      ...position,
      tekucaGodina: currentValues[index] ?? 0,
      prethodnaGodina: previousValues[index] ?? 0,
      manualCorrections: rowCorrections(position, corrections, [
        "tekuca_godina",
        "prethodna_godina"
      ])
    })),
    templateSource: source
  };
}

export async function getStatisticalAnnexSettings(agencijaId: string, firmaId?: string) {
  return getEffectiveTemplateForType(agencijaId, firmaId, financialReportTypes.statisticalAnnex);
}
