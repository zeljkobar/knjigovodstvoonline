import { auditLogInTransaction } from "./audit";
import "server-only";
import { decimalToScaled } from "./inventory-calculation";
import { normalizeFiscalInvoiceNumber } from "./invoice-number";
import { kifPaymentFields, refreshInvoicePayments } from "./settlements";
import type { FiskalniIzlazniRacun, FiskalniIzlazniRacunPorez, PdvStopa, Prisma } from "@prisma/client";

type Company = { agencija_id: string; firma_id: string };

// Both import and return to the queue require a regular, transferable OFFICE invoice.
export function officeKifEligibility(company: Company): Prisma.FiskalniIzlazniRacunWhereInput {
  return {
    ...company, agencija: { is_fiscal_direct_container: false },
    is_deleted: false, sales_channel: "OFFICE", document_type: "INVOICE", vrsta_racuna: "NORMAL",
    fiskalizacija_rezim: "SUMMA", fiscal_status: "Fiscalized", fiscal_environment: "Production",
    pos_kif_membership: null,
    original_invoice_id: null, avansni_racun_id: null, iznos_avansa: 0,
    corrective_invoices: { none: { is_deleted: false } },
    fiscal_error_code: null, iic: { not: null }, jikr: { not: null },
    fiscal_api_invoice_id: { not: null }, official_invoice_number: { not: null },
    poreske_stavke: { some: {} }, ukupno_sa_pdv: { gt: 0 },
    kupac: { aktivan: true, OR: [
      { scope: "GLOBAL" }, { scope: "AGENCY", agencija_id: company.agencija_id }, { scope: "COMPANY", ...company }
    ] }
  };
}

// Only an accounting agency can claim a portal invoice. Old invoices were finalized
// without a KIF queue state. Leave them untouched until a transfer actually succeeds.
export function officeWithoutJournal(company: Company): Prisma.FiskalniIzlazniRacunWhereInput {
  return {
    ...officeKifEligibility(company),
    OR: [
      { status: "WAITING_KIF", kif_status: "WAITING_KIF" },
      { status: "FINALIZED", kif_status: { in: ["NOT_REQUIRED", "ACCOUNTING_PENDING"] } }
    ],
    nalog_id: null, kif_entry_id: null,
  };
}

export function pendingKifInvoices(scope: Company & { poslovna_godina_id: string }): Prisma.FiskalniIzlazniRacunWhereInput {
  return {
    ...scope, is_deleted: false, kif_entry_id: null, pos_kif_membership: null,
    OR: [
      {
        status: "WAITING_KIF", kif_status: "WAITING_KIF", nalog_id: { not: null },
        OR: [
          { fiskalizacija_rezim: "SUMMA", fiscal_status: "Fiscalized" },
          { fiskalizacija_rezim: "EXTERNAL_OR_NONE", fiscal_status: "NOT_REQUIRED" }
        ]
      },
      officeWithoutJournal({ agencija_id: scope.agencija_id, firma_id: scope.firma_id })
    ]
  };
}

// Look up only the invoices already visible on the portal page.
export async function portalKifLabels(db: Prisma.TransactionClient, scope: Company & { poslovna_godina_id: string },
  invoices: Array<{ id: string; status: string; kif_status: string; kif_entry_id: string | null }>) {
  const labels = new Map<string, string>();
  const candidates = [];
  for (const row of invoices) {
    if (row.kif_entry_id && row.kif_status === "IMPORTED") labels.set(row.id, "Prenesena u KIF");
    else if (row.status === "WAITING_KIF" || row.status === "FINALIZED") candidates.push(row.id);
  }
  if (candidates.length) {
    const waiting = await db.fiskalniIzlazniRacun.findMany({
      where: { ...pendingKifInvoices(scope), id: { in: candidates } }, select: { id: true }
    });
    for (const row of waiting) labels.set(row.id, "Čeka KIF");
  }
  return labels;
}

export async function officeConflict(tx: Prisma.TransactionClient, x: FiskalniIzlazniRacun, iic: string) {
  const { firma_id, agencija_id, broj_racuna: expected } = x;
  const shortNumber = normalizeFiscalInvoiceNumber(expected);
  const conflicts = await tx.$queryRaw<{hit:number}[]>`SELECT 1 AS hit FROM kif_entries
    WHERE firma_id=${firma_id}::uuid AND agencija_id=${agencija_id}::uuid AND NOT is_deleted AND
      (upper(trim(fiscal_iic))=${iic} OR source_id=${x.id}::uuid OR
       (invoice_date=${x.datum_racuna}::date AND (customer_invoice_number IN (${expected},${x.interni_broj}) OR
         (kupac_id=${x.kupac_id}::uuid AND (customer_invoice_number=${shortNumber} OR (total_gross=${x.ukupno_sa_pdv} AND nullif(trim(fiscal_iic),'') IS NULL))))))
    UNION ALL SELECT 1 FROM nalozi n LEFT JOIN stavke_naloga l ON l.nalog_id=n.id
    WHERE n.firma_id=${firma_id}::uuid AND n.agencija_id=${agencija_id}::uuid AND NOT n.is_deleted AND
      (n.izvorni_dokument_id=${x.id}::uuid OR (l.datum_dokumenta=${x.datum_racuna}::date AND
        (l.broj_dokumenta IN (${expected},${x.interni_broj}) OR (l.broj_dokumenta=${shortNumber} AND l.komitent_id=${x.kupac_id}::uuid))))
    UNION ALL SELECT 1 FROM fiskalni_izlazni_racuni
    WHERE firma_id=${firma_id}::uuid AND agencija_id=${agencija_id}::uuid
      AND id<>${x.id}::uuid AND upper(trim(iic))=${iic} LIMIT 1`;
  return conflicts.length > 0;
}

export function fiscalTaxLines(x: FiskalniIzlazniRacun & { poreske_stavke: FiskalniIzlazniRacunPorez[] },
  rates: PdvStopa[], userId: string) {
  const lines = [];
  const cents = (value: Prisma.Decimal) => decimalToScaled(value.toString(), 2);
  let base = cents(x.ukupno_osnovica), vat = cents(x.ukupno_izlazni_pdv);
  for (const tax of x.poreske_stavke) {
    const candidates = rates.filter(r => r.procenat.equals(tax.vat_rate_percent));
    const rate = candidates.find(r => r.sifra === tax.vat_rate_code) ?? (candidates.length === 1 ? candidates[0] : null);
    if (!rate || cents(tax.tax_base) + cents(tax.output_vat_amount) !== cents(tax.total_with_vat)) return null;
    base -= cents(tax.tax_base);
    vat -= cents(tax.output_vat_amount);
    lines.push({ vat_rate_id: rate.id, vat_rate_code: rate.sifra, vat_rate_name: rate.naziv,
      vat_rate_percent: rate.procenat, tax_base: tax.tax_base, output_vat_amount: tax.output_vat_amount,
      total_with_vat: tax.total_with_vat, created_by: userId });
  }
  return lines.length && base === BigInt(0) && vat === BigInt(0) &&
    cents(x.ukupno_osnovica) + cents(x.ukupno_izlazni_pdv) === cents(x.ukupno_sa_pdv) ? lines : null;
}

// Both manual import and immediate transfer must retain the invoice's original journal.
export async function insertFiscalKifEntry(tx: Prisma.TransactionClient, invoice: FiskalniIzlazniRacun,
  taxLines: NonNullable<ReturnType<typeof fiscalTaxLines>>, iic: string | null, bookId: string,
  year: number, redniBroj: number, userId: string) {
  const { agencija_id, firma_id, poslovna_godina_id } = invoice;
  const scope = { agencija_id, firma_id, poslovna_godina_id };
  const entry = await tx.kifEntry.create({ data: {
    kif_book_id: bookId, ...scope, kupac_id: invoice.kupac_id, poslovna_jedinica_id: invoice.poslovna_jedinica_id, redni_broj: redniBroj,
    internal_kif_number: `KIF-${year}-${String(redniBroj).padStart(4, "0")}`,
    customer_invoice_number: invoice.broj_racuna, invoice_date: invoice.datum_racuna,
    fiscal_iic: iic, fiscal_source_url: invoice.qr_code_data,
    due_date: invoice.datum_valute, vat_transaction_type: invoice.vat_transaction_type,
    is_export: invoice.vat_transaction_type === "EXPORT", currency: invoice.valuta,
    exchange_rate: invoice.kurs, total_base: invoice.ukupno_osnovica,
    total_output_vat: invoice.ukupno_izlazni_pdv, total_gross: invoice.ukupno_sa_pdv,
    posting_status: invoice.nalog_id ? "POSTED" : "UNPOSTED",
    posting_mode: invoice.nalog_id ? "SOURCE_DOCUMENT" : "KIF_RULES",
    source_type: "OUTGOING_INVOICE", source_id: invoice.id, journal_id: invoice.nalog_id,
    note: `Preuzeto iz fiskalnog računa ${invoice.broj_racuna}`,
    created_by: userId, updated_by: userId, tax_lines: { createMany: { data: taxLines } }
  }, select: kifPaymentFields });
  // An invoice's own journal and its settlements survive KIF deletion.
  // Rebind any statement allocations by the original journal, never by number alone.
  const restoredAllocations: string[] = [];
  if (invoice.nalog_id) {
    const prior = await tx.kifEntry.findMany({
      where: { ...scope, is_deleted: true, posting_mode: "SOURCE_DOCUMENT", source_type: "OUTGOING_INVOICE",
        source_id: null, journal_id: invoice.nalog_id, kupac_id: invoice.kupac_id, customer_invoice_number: invoice.broj_racuna },
      select: { id: true, bankStatementAllocations: { select: { id: true } } }
    });
    for (const old of prior) {
      const ids = old.bankStatementAllocations.map(a => a.id);
      const moved = await tx.bankStatementLineAllocation.updateMany({
        where: { ...scope, id: { in: ids }, kif_entry_id: old.id, document_type: "KIF", kuf_entry_id: null },
        data: { kif_entry_id: entry.id, updated_by: userId }
      });
      if (moved.count !== ids.length) throw Error("Raspodjele uplate su izmijenjene. Ponovite preuzimanje fakture.");
      restoredAllocations.push(...ids);
      await tx.kifEntry.update({ where: { ...scope, id: old.id, is_deleted: true, journal_id: invoice.nalog_id },
        data: { journal_id: null, updated_by: userId } });
    }
    await refreshInvoicePayments(tx, [entry], userId);
  }
  await tx.fiskalniIzlazniRacun.update({ where: { ...scope, id: invoice.id, AND: [{ kif_entry_id: null, nalog_id: invoice.nalog_id }] },
    data: { status: "POSTED", kif_status: "IMPORTED", kif_entry_id: entry.id, updated_by: userId } });
  const item = { invoiceId: invoice.id, invoiceNumber: invoice.broj_racuna, kifEntryId: entry.id };
  await auditLogInTransaction(tx, {
    korisnikId: userId, agencijaId: scope.agencija_id, firmaId: scope.firma_id, modul: "agencija.racuni.kif",
    akcija: "import_fiscal_invoice", tipEntiteta: "FiskalniIzlazniRacun", entitetId: invoice.id,
    staraVrijednost: { status: invoice.status, kif_status: invoice.kif_status },
    novaVrijednost: { ...item, kif_status: "IMPORTED", bookId,
      journalId: invoice.nalog_id, restoredAllocations, postingMode: invoice.nalog_id ? "SOURCE_DOCUMENT" : "KIF_RULES" }
  });
  return entry.id;
}
