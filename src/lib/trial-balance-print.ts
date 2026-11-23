import type { Prisma } from "@prisma/client";
import { htmlEscape as e } from "./fiscal-pdf";
import { parseScaledInteger } from "./inventory-calculation";

function parseMoneyToCents(value: string): number {
  const cents = parseScaledInteger(value, 2);
  if (cents === null || !Number.isSafeInteger(Number(cents))) throw Error("BRUTO_IZNOS");
  return Number(cents);
}
import { requireAnyRole } from "@/lib/auth";
import { hasAnyPermissionSet } from "@/lib/permissions";
import { standardJournalTypes } from "@/lib/journals";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";

export type TrialBalanceFilters = {
    datum_do?: string;
    datum_od?: string;
    klasa?: string;
    konto?: string;
    nivo?: string;
    samo_zbir?: string;
    jedinica?: string;
};

function money(value: number) {
  if (!Number.isSafeInteger(value)) throw Error("BRUTO_IZNOS");
  return (value / 100).toLocaleString("sr-Latn", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function parseDateFilter(value?: string) {
  if (!value) {
    return null;
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw Error("BRUTO_DATUM");
  return date;
}

function parseBusinessUnitFilter(value?: string) {
  if (value === "NONE") return value;
  return value && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
    ? value
    : "ALL";
}

function parseAggregationLevel(value?: string) {
  if (!value) {
    return null;
  }

  const level = Number(value);

  return [1, 2, 3, 4].includes(level) ? level : null;
}

function displayDate(value?: string) {
  if (!value) {
    return null;
  }

  return new Date(`${value}T00:00:00.000Z`).toLocaleDateString("sr-Latn-ME");
}

const openingBalanceType = standardJournalTypes[0][0];

export async function loadTrialBalancePrint(params: TrialBalanceFilters = {}) {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const workContext = await readWorkContext();
  const selectedAccount = params?.konto ?? "";
  const selectedClass = params?.klasa ?? "";
  const aggregationLevel = parseAggregationLevel(params?.nivo);
  const summaryOnly = params?.samo_zbir === "1" && aggregationLevel !== null;
  const dateFrom = parseDateFilter(params?.datum_od);
  const dateTo = parseDateFilter(params?.datum_do);
  if (dateFrom && dateTo && dateFrom > dateTo) throw Error("BRUTO_DATUM");
  const selectedBusinessUnit = parseBusinessUnitFilter(params?.jedinica);

  if (!user.agencija_id || !workContext.firmaId || !workContext.poslovnaGodinaId) {
    throw Error("BRUTO_KONTEKST");
  }

  const printAllowed = await hasAnyPermissionSet(user, [
    [
      { firmaId: workContext.firmaId, modul: "nalozi", akcija: "view" },
      { firmaId: workContext.firmaId, modul: "nalozi", akcija: "export" }
    ],
    [
      { firmaId: workContext.firmaId, modul: "izvjestaji", akcija: "view" },
      { firmaId: workContext.firmaId, modul: "izvjestaji", akcija: "export" }
    ],
    [
      { firmaId: workContext.firmaId, modul: "zavrsni_racun", akcija: "view" },
      { firmaId: workContext.firmaId, modul: "zavrsni_racun", akcija: "export" }
    ]
  ]);

  if (!printAllowed) {
    throw Error("BRUTO_PRAVA");
  }

  const [firma, godina, accounts, stavke] = await Promise.all([
    prisma.firma.findFirst({
      where: {
        id: workContext.firmaId,
        agencija_id: user.agencija_id,
        is_deleted: false,
        ...(user.rola === "admin_agencije"
          ? {}
          : {
              korisnici: {
                some: {
                  korisnik_id: user.id,
                  is_deleted: false
                }
              }
            })
      },
      select: {
        naziv: true,
        pib: true
      }
    }),
    prisma.poslovnaGodina.findFirst({
      where: {
        id: workContext.poslovnaGodinaId,
        firma_id: workContext.firmaId
      },
      select: {
        godina: true
      }
    }),
    prisma.firmaKonto.findMany({
      where: {
        firma_id: workContext.firmaId,
        aktivan: true
      },
      orderBy: {
        sifra: "asc"
      },
      select: {
        id: true,
        sifra: true,
        naziv: true
      }
    }),
    prisma.stavkaNaloga.findMany({
      where: {
        ...(selectedBusinessUnit !== "ALL"
          ? { poslovna_jedinica_id: selectedBusinessUnit === "NONE" ? null : selectedBusinessUnit }
          : {}),
        nalog: {
          firma_id: workContext.firmaId,
          poslovna_godina_id: workContext.poslovnaGodinaId,
          status: "POSTED",
          is_deleted: false,
          ...(dateFrom || dateTo
            ? {
                datum: {
                  ...(dateFrom ? { gte: dateFrom } : {}),
                  ...(dateTo ? { lte: dateTo } : {})
                }
              }
            : {})
        },
        ...(selectedAccount && selectedAccount !== "ALL"
          ? {
              konto_id: selectedAccount
            }
          : {}),
        ...(selectedClass && selectedClass !== "ALL"
          ? {
              firma_konto: {
                sifra: {
                  startsWith: selectedClass
                }
              }
            }
          : {})
      } satisfies Prisma.StavkaNalogaWhereInput,
      select: {
        duguje: true,
        potrazuje: true,
        nalog: {
          select: {
            vrsta_naloga: {
              select: {
                sifra: true
              }
            }
          }
        },
        firma_konto: {
          select: {
            sifra: true,
            naziv: true
          }
        }
      }
    })
  ]);

  if (!firma || !godina) {
    throw Error("BRUTO_KONTEKST");
  }

  const accountNamesByCode = new Map(accounts.map((account) => [account.sifra, account.naziv]));
  const detailedRows = Array.from(
    stavke
      .reduce((map, stavka) => {
        const key = stavka.firma_konto.sifra;
        const isOpeningBalance = stavka.nalog.vrsta_naloga.sifra === openingBalanceType;
        const existing = map.get(key) ?? {
          naziv: stavka.firma_konto.naziv,
          sifra: key,
          pocetnoDuguje: 0,
          pocetnoPotrazuje: 0,
          duguje: 0,
          potrazuje: 0
        };

        if (isOpeningBalance) {
          existing.pocetnoDuguje += parseMoneyToCents(stavka.duguje.toString());
          existing.pocetnoPotrazuje += parseMoneyToCents(stavka.potrazuje.toString());
        } else {
          existing.duguje += parseMoneyToCents(stavka.duguje.toString());
          existing.potrazuje += parseMoneyToCents(stavka.potrazuje.toString());
        }

        map.set(key, existing);

        return map;
      }, new Map<string, { sifra: string; naziv: string; pocetnoDuguje: number; pocetnoPotrazuje: number; duguje: number; potrazuje: number }>())
      .values()
  ).sort((a, b) => a.sifra.localeCompare(b.sifra));
  const summaryRows =
    aggregationLevel === null
      ? []
      : Array.from(
          detailedRows
            .reduce((map, row) => {
              const key = row.sifra.slice(0, aggregationLevel);
              const existing = map.get(key) ?? {
                naziv:
                  accountNamesByCode.get(key) ??
                  (aggregationLevel === 1 ? `Zbir klase ${key}` : `Zbir konta ${key}`),
                sifra: key,
                pocetnoDuguje: 0,
                pocetnoPotrazuje: 0,
                duguje: 0,
                potrazuje: 0
              };

              existing.pocetnoDuguje += row.pocetnoDuguje;
              existing.pocetnoPotrazuje += row.pocetnoPotrazuje;
              existing.duguje += row.duguje;
              existing.potrazuje += row.potrazuje;
              map.set(key, existing);

              return map;
            }, new Map<string, { sifra: string; naziv: string; pocetnoDuguje: number; pocetnoPotrazuje: number; duguje: number; potrazuje: number }>())
            .values()
        ).sort((a, b) => a.sifra.localeCompare(b.sifra));
  const displayRows = summaryOnly
    ? summaryRows.map((row) => ({
        ...row,
        kind: "summary" as const
      }))
    : aggregationLevel === null
      ? detailedRows.map((row) => ({
          ...row,
          kind: "detail" as const
        }))
      : detailedRows.flatMap((row, index, allRows) => {
          const currentPrefix = row.sifra.slice(0, aggregationLevel);
          const nextPrefix = allRows[index + 1]?.sifra.slice(0, aggregationLevel);
          const subtotal = summaryRows.find((summary) => summary.sifra === currentPrefix);
          const detailRow = {
            ...row,
            kind: "detail" as const
          };

          if (currentPrefix !== nextPrefix && subtotal) {
            return [
              detailRow,
              {
                ...subtotal,
                kind: "summary" as const
              }
            ];
          }

          return [detailRow];
        });

  const totalOpeningDebit = detailedRows.reduce((sum, row) => sum + row.pocetnoDuguje, 0);
  const totalOpeningCredit = detailedRows.reduce((sum, row) => sum + row.pocetnoPotrazuje, 0);
  const totalDebit = detailedRows.reduce((sum, row) => sum + row.duguje, 0);
  const totalCredit = detailedRows.reduce((sum, row) => sum + row.potrazuje, 0);
  const totalBalance = totalOpeningDebit + totalDebit - totalOpeningCredit - totalCredit;
  const reportMode = summaryOnly
    ? "Samo zbir"
    : aggregationLevel === null
      ? "Bruto bilans bez zbirova"
      : `Detaljno sa zbirom po ${aggregationLevel}`;
  const dateRange = [displayDate(params?.datum_od), displayDate(params?.datum_do)]
    .filter(Boolean)
    .join(" - ");

  const cells = (values: number[]) => values.map(value => `<td>${money(value)}</td>`).join("");
  const html = `<section class="balance-print-document">
    <header class="balance-print-header"><div><h1>Bruto bilans</h1><p>${e(firma.naziv)}${firma.pib ? ` · PIB ${e(firma.pib)}` : ""} · ${godina.godina}</p></div><div><span>${e(reportMode)}</span><strong>${e(dateRange || "Cijela godina")}</strong></div></header>
    <table class="trial-balance-print-table"><colgroup><col style="width:8%"><col style="width:26%"><col span="6" style="width:11%"></colgroup>
    <thead><tr>${["Konto","Naziv","Početno duguje","Početno potražuje","Duguje","Potražuje","Saldo duguje","Saldo potražuje"].map(label=>`<th>${label}</th>`).join("")}</tr></thead><tbody>
    ${displayRows.map(row=>{const saldo=row.pocetnoDuguje+row.duguje-row.pocetnoPotrazuje-row.potrazuje;return `<tr class="${row.kind === "summary" ? "balance-summary-row" : ""}"><td>${e(row.sifra)}</td><td>${e(row.naziv)}</td>${cells([row.pocetnoDuguje,row.pocetnoPotrazuje,row.duguje,row.potrazuje,Math.max(saldo,0),Math.max(-saldo,0)])}</tr>`;}).join("") || '<tr><td colspan="8">Nema proknjiženih stavki za izabrane uslove.</td></tr>'}
    </tbody><tfoot><tr class="balance-total-row"><td colspan="2">Ukupno</td>${cells([totalOpeningDebit,totalOpeningCredit,totalDebit,totalCredit,Math.max(totalBalance,0),Math.max(-totalBalance,0)])}</tr></tfoot></table></section>`;
  return { html, user, workContext, firma, godina, params };
}

// The browser print view and downloadable PDF intentionally share this stylesheet.
export const trialBalancePrintCss = `
@page { size: A4 landscape; margin: 14mm 12mm 18mm; }
* { box-sizing: border-box; }
body { font-family: Arial, Helvetica, sans-serif; margin: 0; }
.balance-print-document {
  width: min(297mm, 100%);
  min-height: 210mm;
  margin: 0 auto;
  border-radius: 4px;
  background: #ffffff;
  color: #111827;
  padding: 16mm;
  box-shadow: var(--shadow);
}

.balance-print-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24px;
  border-bottom: 2px solid #d7e3ef;
  margin-bottom: 18px;
  padding-bottom: 12px;
}

.balance-print-header h1 {
  color: #111827;
  font-size: 26px;
  margin: 0 0 6px;
}

.balance-print-header p,
.balance-print-header span {
  color: #4b5563;
  margin: 0;
}

.balance-print-header strong {
  display: block;
  color: #111827;
  margin-top: 6px;
  text-align: right;
}

.balance-print-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 11px;
}

.balance-print-table th,
.balance-print-table td {
  border-bottom: 1px solid #d7e3ef;
  color: #111827;
  padding: 7px 6px;
  text-align: right;
}

.balance-print-table th {
  color: #526276;
  font-size: 10px;
  text-transform: uppercase;
}

.balance-print-table th:first-child,
.balance-print-table td:first-child,
.balance-print-table th:nth-child(2),
.balance-print-table td:nth-child(2) {
  text-align: left;
}

.balance-print-table .balance-summary-row td {
  background: #d9edff;
  font-weight: 800;
}

.balance-print-table .balance-total-row td {
  border-bottom: 0;
  background: #0f4c95;
  color: #ffffff;
  font-weight: 900;
}

.trial-balance-print-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  color: #111827;
  font-size: 10px;
  line-height: 1.2;
}

.trial-balance-print-table thead {
  display: table-header-group;
}

.trial-balance-print-table tfoot {
  display: table-footer-group;
}

.trial-balance-print-table tr {
  break-inside: avoid;
  page-break-inside: avoid;
}

.trial-balance-print-table th,
.trial-balance-print-table td {
  border-bottom: 1px solid #d7e3ef;
  color: #111827;
  padding: 6px 5px;
  text-align: right;
  vertical-align: middle;
}

.trial-balance-print-table th {
  color: #526276;
  font-size: 9px;
  font-weight: 800;
  overflow-wrap: normal;
  text-transform: uppercase;
  white-space: normal;
  word-break: normal;
}

.trial-balance-print-table th:first-child,
.trial-balance-print-table td:first-child,
.trial-balance-print-table th:nth-child(2),
.trial-balance-print-table td:nth-child(2) {
  text-align: left;
}

.trial-balance-print-table td:first-child,
.trial-balance-print-table td:nth-child(n + 3) {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.trial-balance-print-table td:nth-child(2) {
  overflow-wrap: break-word;
  word-break: normal;
}

.trial-balance-col-code {
  width: 8%;
}

.trial-balance-col-name {
  width: 26%;
}

.trial-balance-col-amount {
  width: 11%;
}

.trial-balance-print-table .balance-summary-row td {
  background: #d9edff;
  font-weight: 800;
}

.trial-balance-print-table .balance-total-row td {
  border-bottom: 0;
  background: #0f4c95;
  color: #ffffff;
  font-weight: 900;
}


.trial-balance-print-table tfoot td:not(:first-child) { text-align:right; white-space:nowrap; }
@media print {
  .balance-print-document { width:100%; min-height:0; margin:0; padding:0; border-radius:0; box-shadow:none; }
  .trial-balance-print-table { font-size:8.5px; }
  .trial-balance-print-table th { font-size:8px; }
  .trial-balance-print-table th, .trial-balance-print-table td { padding:4px 3px; }
}
`;
export function trialBalancePdfHtml(html: string) {
  return `<!doctype html><html lang="sr-Latn"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Bruto bilans</title><style>${trialBalancePrintCss}</style></head><body>${html}</body></html>`;
}
