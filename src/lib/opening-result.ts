import "server-only";
import type { Prisma } from "@prisma/client";
import { permittedTarget, transferMap, type ChartMap } from "./chart-mapping";
import { planIdFor, postingAccount } from "./chart-period";
import { closingAccounts, closingEnabled } from "./closing-accounts";
import { autoClosing, unclosedResultAccounts } from "./closing-guards";
import { journalStatuses } from "./journals";
import {
  accountClassFilter, buildOpeningBalanceLines, type OpeningBalanceLine,
} from "./opening-balance";
import { activeScheme } from "./posting-schemes";

type Codes = Pick<ReturnType<typeof closingAccounts>, "profit" | "loss" | "retained" | "pastLoss">;
type Route = { current: string; prior: string };

// The closing year determines the source codes. Only the next year's scheme
// determines where the amount is carried, including a change of chart.
export function resultRoutes(from: Codes, to: Codes) {
  return new Map<string, Route>([
    [from.profit, { current: to.profit, prior: to.retained }],
    [from.loss, { current: to.loss, prior: to.pastLoss }],
  ]);
}

export function resultMappingCode(map: ChartMap, source: string, route: Route) {
  // A chart rule may require the intermediate current-year account.
  return [route.prior, route.current].find(code => permittedTarget(map, source, code));
}

export function combineResultLines(lines: OpeningBalanceLine[], priorCodes: Set<string>) {
  const grouped = new Map<string, OpeningBalanceLine>();
  const output: OpeningBalanceLine[] = [];
  for (const line of lines) {
    if (!priorCodes.has(line.accountCode)) {
      output.push(line);
      continue;
    }
    const key = line.accountId + "/" + (line.partnerId ?? "-");
    const prev = grouped.get(key);
    const balance = (prev?.debitCents ?? 0) - (prev?.creditCents ?? 0) + line.debitCents - line.creditCents;
    if (!Number.isSafeInteger(balance) || Math.abs(balance) >= 100_000_000_000_000)
      throw Error("rezultat_konto");
    if (balance === 0) grouped.delete(key);
    else grouped.set(key, { ...line, debitCents: Math.max(balance, 0), creditCents: Math.max(-balance, 0) });
  }
  return [...output, ...grouped.values()].sort((a,b) => a.accountCode.localeCompare(b.accountCode, "sr-Latn"));
}

export async function openingSource(
  db: Prisma.TransactionClient, agency: string, firm: string,
  source: { id: string; datum_do: Date }, targetDate: Date,
  materialize: boolean,
) {
  const targetPlan = await planIdFor(db, targetDate);
  const targetScheme = await activeScheme(db, firm, targetPlan);
  const enabled = closingEnabled(targetPlan, targetScheme);
  const to = closingAccounts(targetScheme);
  const from = closingAccounts(enabled ? await activeScheme(db, firm, source.datum_do) : null);
  const priorCodes = new Set(enabled ? [to.retained, to.pastLoss] : []);
  const posted = {
    firma: { agencija_id: agency }, OR: [{ agencija_id: agency }, { agencija_id: null }],
    firma_id: firm, poslovna_godina_id: source.id, status: journalStatuses.posted, is_deleted: false,
  };
  // Changing the scheme after posting must not reclassify an unrelated
  // equity balance. Use the actual result account recorded by automatic ZR.
  const resultRows = enabled ? await db.stavkaNaloga.findMany({
    where: {
      nalog: { ...posted, source_type: "FINAL_ACCOUNT", source_sync_status: autoClosing },
      firma_konto: { firma_id: firm }, OR: accountClassFilter(["34", "35"]),
    },
    select: { firma_konto: { select: { sifra: true } } }, take: 2,
  }) : [];
  const booked = resultRows[0]?.firma_konto.sifra;
  const result = booked?.startsWith("34") ? "profit" : "loss";
  const changed = booked && booked !== from[result];
  const routes = enabled ? resultRoutes(booked ? { ...from, [result]: booked } : from, to) : new Map<string, Route>();
  const unclosed = await unclosedResultAccounts(db, agency, firm, source.id, enabled);
  const balances = await db.stavkaNaloga.findMany({
    where: {
      nalog: posted,
      firma_konto: { firma_id: firm },
      OR: accountClassFilter(["0","1","2","3","4"]),
    },
    select: {
      duguje: true, potrazuje: true, komitent_id: true, komitent: { select: { naziv: true } },
      firma_konto: { select: { id: true, analitika_obavezna: true, plan_id: true, sifra: true, naziv: true } },
    },
  });
  const original = buildOpeningBalanceLines(balances);
  const mapping = balances.some(line => line.firma_konto.plan_id !== targetPlan)
    ? await transferMap(db, agency, firm, targetPlan, balances, original)
    : null;
  const accounts = new Map<string, NonNullable<Awaited<ReturnType<typeof postingAccount>>>>();
  const transfers: { source: string; target: string; debitCents: number; creditCents: number }[] = [];
  let invalid = enabled && (resultRows.length > 1 || routes.size !== 2 ||
    new Set([to.profit, to.loss, ...priorCodes]).size !== 4);
  if (changed && (booked === from.retained || booked === from.pastLoss ||
      original.some(line => line.accountCode === from[result]))) invalid = true;
  for (const line of original) {
    const route = routes.get(line.accountCode);
    if (!route) continue;
    const { prior } = route;
    const account = accounts.get(prior) ?? await postingAccount(db, firm, prior, targetPlan, materialize);
    if (!account || account.analitika_obavezna || account.koristi_radnu_jedinicu) {
      invalid = true;
      continue;
    }
    accounts.set(prior, account);
    transfers.push({ source: line.accountCode, target: prior, debitCents: line.debitCents, creditCents: line.creditCents });
  }
  if (mapping) {
    for (const { line, map } of mapping.rows) {
      const route = routes.get(line.accountCode);
      if (route && !resultMappingCode(map, line.accountCode, route)) invalid = true;
    }
  }
  // Interactive chart allocations are confirmed by the user. Their final
  // grouping happens after allocation; keep original amounts for this preview.
  const lines = mapping || !enabled || invalid ? original : combineResultLines(original.map(line => {
    const route = routes.get(line.accountCode);
    if (!route) return line;
    const account = accounts.get(route.prior)!;
    return { ...line, accountId: account.id, accountCode: route.prior, accountName: account.naziv };
  }), priorCodes);
  return { enabled, targetPlan, unclosed, lines, mapping, routes, transfers, priorCodes, invalid, to };
}
