import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { planIdFor } from "./chart-period";
import { decimalToScaled } from "./inventory-calculation";
import { activeScheme } from "./posting-schemes";
import { money, settlementPeriod, type Kind, type StockOrigin } from "./stock-settlement";

export type StockScope = { agencija_id: string; firma_id: string; poslovna_godina_id: string };
type Db = Prisma.TransactionClient;
export class StockError extends Error {}

export async function stockYear(db: Db, scope: StockScope) {
  const year = await db.poslovnaGodina.findFirst({
    where: {
      id: scope.poslovna_godina_id,
      firma_id: scope.firma_id,
      firma: { agencija_id: scope.agencija_id, aktivan: true, is_deleted: false },
    },
    select: {
      godina: true,
      zakljucena: true,
      periodicno_razduzenje: true,
      datum_od: true,
      datum_do: true,
      firma: { select: { naziv: true, pdv_obveznik: true, dozvoli_negativan_lager:true } },
    },
  });
  if (!year) throw new StockError("Izaberite firmu i poslovnu godinu.");
  return year;
}

export async function checkStockDate(db: Db, scope: StockScope, date: Date) {
  if (
    await db.pdvPeriod.findFirst({
      where: { ...scope, datum_od: { lte: date }, datum_do: { gte: date }, status: "LOCKED" },
    })
  )
    throw new StockError("PDV period na datum naloga je zaključan.");
  if (
    await db.nalog.findFirst({
      where: { ...scope, is_deleted: false, source_type: "FINAL_ACCOUNT", status: "POSTED" },
    })
  )
    throw new StockError("Već su proknjižena zaključna knjiženja.");
}

export async function stockPreview(db: Db, scope: StockScope, kind: Kind, start: number, end: number) {
  const year = await stockYear(db, scope);
  const period = settlementPeriod(year.godina, start, end);
  if (!period || period.from < year.datum_od || period.to > year.datum_do)
    throw new StockError("Provjerite mjesece obračuna u izabranoj poslovnoj godini.");
  if (!year.periodicno_razduzenje || year.zakljucena)
    throw new StockError("Izaberite otvorenu godinu sa periodičnim razduženjem.");
  const { from, to } = period;
  await checkStockDate(db, scope, to);
  const live = { ...scope, is_deleted: false };
  if (await db.nalog.findFirst({ where: { ...live, source_type: kind, datum: { gte: from } } }))
    throw new StockError("Postoji obračun iste vrste u ovom ili kasnijem periodu. Provjerite spisak naloga.");
  const plan = await planIdFor(db, to);
  if ((await planIdFor(db, year.datum_od)) !== plan)
    throw new StockError("Usaglasite salda iz različitih kontnih planova prije obračuna.");
  const scheme = await activeScheme(db, scope.firma_id, plan);
  const account = (key: string, fallback: string) =>
    scheme ? scheme.get("OUTGOING_INVOICE.INVOICE_" + key) : fallback;
  const retail = kind === "STOCK_RETAIL";
  const accounts = {
    goods: retail ? account("RETAIL", "1340") : account("INVENTORY", "1320"),
    margin: account("MARGIN", "1349"),
    vat: account("INCLUDED_VAT", "1344"),
    cost: account("COGS", "5010"),
  };
  const codes = retail ? [accounts.goods, accounts.margin, accounts.vat] : [accounts.goods];
  if (
    !accounts.cost.startsWith("5") ||
    codes.some((code) => !code.startsWith("13")) ||
    new Set(codes).size !== codes.length ||
    account("RETAIL", "1340") === account("INVENTORY", "1320")
  )
    throw new StockError("Provjerite konta robe i nabavne vrijednosti u šemi izlaznih faktura.");
  const ledger = { ...live, status: "POSTED", datum: { lte: to } };
  const firm = { firma_id: scope.firma_id, plan_id: plan };
  // Exclude a second cost release even if an operator posted the first one manually.
  if (
    await db.nalog.findFirst({
      where: {
        ...live,
        status: { in: ["DRAFT", "POSTED"] },
        datum: { gte: from, lte: to },
        AND: [
          { stavke: { some: { firma_konto: { ...firm, sifra: accounts.goods }, potrazuje: { gt: 0 } } } },
          { stavke: { some: { firma_konto: { ...firm, sifra: accounts.cost }, duguje: { gt: 0 } } } },
        ],
      },
      select: { id: true },
    })
  )
    throw new StockError("U periodu već postoji nalog sa razduženjem robe na izabranim kontima.");
  const stock = await db.stavkaNaloga.findMany({
    where: { nalog: ledger, firma_konto: { ...firm, sifra: { in: codes } } },
    select: { duguje: true, potrazuje: true, firma_konto: { select: { sifra: true } } },
  });
  const balance = (code: string) =>
    stock.reduce(
      (sum, row) =>
        row.firma_konto.sifra !== code
          ? sum
          : sum + decimalToScaled(row.duguje, 2) - decimalToScaled(row.potrazuje, 2),
      BigInt(0),
    );
  const salesLines = retail
    ? await db.stavkaNaloga.findMany({
        where: {
          nalog: {
            ...ledger,
            datum: { gte: from, lte: to },
            source_type: { not: "OPENING_BALANCE" },
            vrsta_naloga: { sifra: { not: "OPENING_BALANCE" } },
          },
          firma_konto: { ...firm, sifra: "2419" },
          duguje: { not: 0 },
        },
        select: { duguje: true, kif_entry_id: true, nalog_id: true },
      })
    : [];
  const linked = new Map<string, bigint>();
  let total = BigInt(0);
  for (const row of salesLines) {
    const amount = decimalToScaled(row.duguje, 2);
    total += amount;
    if (row.kif_entry_id) {
      const key = row.nalog_id + row.kif_entry_id;
      linked.set(key, (linked.get(key) ?? BigInt(0)) + amount);
    }
  }
  const tapes = linked.size
    ? await db.kifEntry.findMany({
        where: {
          ...live,
          entry_kind: "PAZAR",
          id: { in: salesLines.flatMap((row) => (row.kif_entry_id ? [row.kif_entry_id] : [])) },
        },
        select: { id: true, journal_id: true, total_output_vat: true, total_gross: true },
      })
    : [];
  const complete =
    salesLines.every((row) => row.kif_entry_id) &&
    tapes.length === linked.size &&
    tapes.every((t) => linked.get(t.journal_id + t.id) === decimalToScaled(t.total_gross, 2));
  const tax = tapes.reduce((sum, row) => sum + decimalToScaled(row.total_output_vat, 2), BigInt(0));
  const source: StockOrigin = {
    kind,
    accounts,
    balance: money(balance(accounts.goods)),
    included: money(-balance(accounts.vat)),
    margin: money(-balance(accounts.margin)),
    payer: year.firma.pdv_obveznik,
    sales: money(total),
    tax: !year.firma.pdv_obveznik ? "0.00" : complete ? money(tax) : "",
  };
  const revision = createHash("sha256")
    .update(JSON.stringify([scope, period, source, plan]))
    .digest("hex");
  return { source, revision, from, to };
}
