import { Prisma } from "@prisma/client";
import { invoiceBookPostingLabel } from "./invoice-posting-status";

export type BookQuery = { q?: string; strana?: string; po_strani?: string };
export function bookFilter(query?: BookQuery) {
  const size = query?.po_strani === "25" ? 25 : query?.po_strani === "100" ? 100 : 50;
  const q = typeof query?.q === "string" ? query.q.trim() : "";
  const requested = Number(query?.strana);
  return { q, size, requested: Number.isSafeInteger(requested) && requested > 0 ? requested : 1 };
}

export function bookWindow(filter: ReturnType<typeof bookFilter>, matched: number) {
  const pages = Math.max(1, Math.ceil(matched / filter.size));
  const page = Math.min(filter.requested, pages);
  return { ...filter, matched, pages, page, skip: (page - 1) * filter.size, take: filter.size };
}

export function bookSearch(q: string) {
  // Prisma contains uses LIKE. A literal invoice identifier can contain a wildcard.
  const text = { contains: q.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
  const partner = { OR: [{ naziv: text }, { pib: text }] };
  return {
    kif: q ? { OR: [{ internal_kif_number: text }, { customer_invoice_number: text }, { kupac: partner },
      { pazar_report_number: text }, { pazar_cash_register: text }, { revenue_account: { sifra: text } },
      { fiskalni_izlazni_racun: { jikr: text } }] } : {},
    kuf: q ? { OR: [{ internal_kuf_number: text }, { supplier_invoice_number: text }, { dobavljac: partner },
      { note: text }, { expense_account: { sifra: text } }, { fiscal_fic: text }, { fiscal_iic: text }] } : {}
  };
}

type Scope = { agencija_id: string; firma_id: string; poslovna_godina_id: string };

// Keep the whole-book statistics independent from pagination and text search.
// A group has a single journal status, so the all/partial/draft label is unchanged.
export async function bookSummary(tx: Prisma.TransactionClient, scope: Scope, id: string, type: "KIF" | "KUF") {
  const summaries = await bookSummaries(tx, scope, [id], type);
  return summaries.get(id)!;
}

export async function bookSummaries(tx: Prisma.TransactionClient, scope: Scope, ids: string[], type: "KIF" | "KUF") {
  const common = { _count: { _all: true }, _max: { redni_broj: true } } as const;
  const where = { ...scope, is_deleted: false };
  const groups = type === "KIF"
    ? await tx.kifEntry.groupBy({
        ...common, by: ["kif_book_id", "journal_id", "posting_status", "posting_mode", "source_type"],
        where: { ...where, kif_book_id: { in: ids } },
        _sum: { total_base: true, total_output_vat: true, total_gross: true }
      })
    : await tx.kufEntry.groupBy({
        ...common, by: ["kuf_book_id", "journal_id", "posting_status", "posting_mode"],
        where: { ...where, kuf_book_id: { in: ids } },
        _sum: { total_base: true, total_input_vat: true, total_gross: true }
      });
  const journalIds = [...new Set(groups.flatMap(g => g.journal_id ? [g.journal_id] : []))];
  const journals = journalIds.length ? await tx.nalog.findMany({
    where: { ...scope, id: { in: journalIds }, is_deleted: false }, select: { id: true, status: true }
  }) : [];
  const journalStatusesById = new Map(journals.map(j => [j.id, j.status]));
  type Group = typeof groups[number];
  const grouped = new Map<string, Group[]>(ids.map(id => [id, []]));
  for (const group of groups) {
    const bookId = "kif_book_id" in group ? group.kif_book_id : group.kuf_book_id;
    if (bookId) grouped.get(bookId)?.push(group);
  }
  return new Map(ids.map(id => {
    const rows = grouped.get(id)!;
    const postingLabel = rows.length ? invoiceBookPostingLabel(rows, journalStatusesById) : "Prazno";
    const hasFiscalInvoice = rows.some(row => "source_type" in row && row.source_type === "OUTGOING_INVOICE");
    const canRemoveEntries = rows.every(row => !row.journal_id && row.posting_status === "UNPOSTED" &&
      !("source_type" in row && row.source_type === "OUTGOING_INVOICE"));
    let count = 0, unpostedCount = 0, latest = -1;
    let journalId: string | null = null;
    const totals = { base: new Prisma.Decimal(0), vat: new Prisma.Decimal(0), gross: new Prisma.Decimal(0) };
    for (const group of rows) {
      const sum = group._sum;
      totals.base = totals.base.plus(sum.total_base ?? 0);
      totals.vat = totals.vat.plus(("total_output_vat" in sum ? sum.total_output_vat : sum.total_input_vat) ?? 0);
      totals.gross = totals.gross.plus(sum.total_gross ?? 0);
      count += group._count._all;
      if (group.posting_mode !== type + "_RULES") continue;
      if (group.posting_status === "UNPOSTED" && !group.journal_id) unpostedCount += group._count._all;
      if (group.journal_id && group._max.redni_broj !== null && group._max.redni_broj > latest) {
        latest = group._max.redni_broj;
        journalId = group.journal_id;
      }
    }
    return [id, { count, unpostedCount, journalId, journalStatusesById, postingLabel, totals, canRemoveEntries, hasFiscalInvoice }] as const;
  }));
}
