import type { Prisma } from "@prisma/client";
import { calculatePdvPostingAmounts } from "./pdv";
import type { loadPdvBooks } from "./pdv-service";
import { decimalToScaled } from "./inventory-calculation";

type Scope = { agencija_id: string; firma_id: string; poslovna_godina_id: string };
type Rule = { polje_sifra: string; konto_id: string | null; konto: { sifra: string } | null };
type Row = { sifra: string; rucna_vrijednost: Prisma.Decimal | null; sistemska_vrijednost: Prisma.Decimal };

export const settlementField = (key: string) => key === "VAT_PAYABLE" || key === "VAT_CREDIT";
export const optionalField = (key: string) => ["FOREIGN_INPUT", "FOREIGN_OUTPUT", "PAUSAL_VAT"].includes(key);

// A supplier advance is already part of domestic KUF. Use the exact journal link
// to choose the closing account, never add the ledger balance to the return.
export async function closingAmounts(
  db: Prisma.TransactionClient, scope: Scope, books: Awaited<ReturnType<typeof loadPdvBooks>>,
  rules: readonly Rule[], rows: readonly Row[],
) {
  const accounts = new Map<string, number>();
  for (const rule of rules) {
    if (rule.konto_id && rule.polje_sifra.startsWith("PAID_ADVANCE_"))
      accounts.set(rule.konto_id, Number(rule.polje_sifra.slice("PAID_ADVANCE_".length)));
  }
  const paid = new Map<string, Set<number>>();
  if (accounts.size && books.kufBooks.length) {
    const entries = new Map(books.kufBooks.flatMap(b => b.entries.map(e => [e.id, e.journal_id] as const)));
    const lines = await db.stavkaNaloga.findMany({
      where: {
        konto_id: { in: [...accounts.keys()] }, kuf_entry_id: { not: null },
        nalog: { ...scope, status: "POSTED", is_deleted: false, source_type: { not: "PDV_RETURN" },
          datum: { gte: books.dateFrom, lte: books.dateTo } },
      },
      select: { kuf_entry_id: true, nalog_id: true, konto_id: true },
    });
    for (const line of lines) {
      const id = line.kuf_entry_id;
      if (!id || entries.get(id) !== line.nalog_id) continue;
      const rates = paid.get(id) ?? new Set<number>();
      rates.add(accounts.get(line.konto_id)!);
      paid.set(id, rates);
    }
  }
  const amounts = calculatePdvPostingAmounts(books.kifBooks, books.kufBooks, rules, paid);
  const value = (code: string) => {
    const row = rows.find(r => r.sifra === code);
    return row ? Number(decimalToScaled(row.rucna_vrijednost ?? row.sistemska_vrijednost, 2)) / 100 : 0;
  };
  // Manual return fields have to reconcile to posted accounts as well.
  if (value("21")) {
    amounts.set("FOREIGN_OUTPUT", value("21"));
    amounts.set("FOREIGN_INPUT", value("21"));
  }
  if (value("22")) amounts.set("PAUSAL_VAT", value("22"));
  amounts.set("VAT_PAYABLE", value("28"));
  amounts.set("VAT_CREDIT", value("29"));
  return amounts;
}
