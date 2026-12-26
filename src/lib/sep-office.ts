import "server-only";
import type { SepAutomatikaPodesavanje } from "@prisma/client";
import { prisma } from "./prisma";
import { auditLogInTransaction } from "./audit";
import type { InvoiceExecution } from "./invoice-execution";
import type { SepAutomationInvoice } from "./sep-automation-policy";

// Only a confirmed fiscal-only OFFICE invoice can use the monthly KIF journal.
// A normal WAITING_KIF invoice has its own journal and stays on the existing import path.
export async function transferSepOffice(
  config: SepAutomatikaPodesavanje, execution: InvoiceExecution, bookId: string,
  sourceId: string, invoice: SepAutomationInvoice, authorize: () => Promise<void>
) {
  const { agencyId: agencija_id, companyId: firma_id, yearId: poslovna_godina_id, userId } = execution;
  const company = { agencija_id, firma_id };
  const scope = { ...company, poslovna_godina_id };
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM firme WHERE id=${firma_id}::uuid AND agencija_id=${agencija_id}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${poslovna_godina_id}::uuid AND firma_id=${firma_id}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM kif_books WHERE id=${bookId}::uuid AND firma_id=${firma_id}::uuid FOR UPDATE`;
    const matches = await tx.$queryRaw<{id:string}[]>`SELECT id FROM fiskalni_izlazni_racuni
      WHERE firma_id=${firma_id}::uuid AND agencija_id=${agencija_id}::uuid AND upper(trim(iic))=${invoice.iic} FOR UPDATE`;
    if (matches.length !== 1 || matches[0].id !== sourceId) return "Provjerite jedinstvenost izvornog računa.";
    const x = await tx.fiskalniIzlazniRacun.findFirst({
      where: { id: sourceId, ...scope, is_deleted: false, sales_channel: "OFFICE", document_type: "INVOICE",
        vrsta_racuna: "NORMAL", fiskalizacija_rezim: "SUMMA", fiscal_status: "Fiscalized", fiscal_environment: "Production",
        status: "FINALIZED", kif_status: "NOT_REQUIRED", nalog_id: null, kif_entry_id: null, pos_kif_membership: null,
        original_invoice_id: null, avansni_racun_id: null, iznos_avansa: 0, corrective_invoices: { none: { is_deleted: false } },
        valuta: "EUR", kurs: 1, vat_transaction_type: "DOMESTIC", kupac: { aktivan: true, OR: [
          { scope: "GLOBAL" }, { scope: "AGENCY", agencija_id }, { scope: "COMPANY", ...company }
        ] } },
      include: { poreske_stavke: true, kupac: { select: { pib: true } } }
    });
    if (!x || !x.jikr || !x.fiscal_api_invoice_id || x.fiscal_error_code || !x.poreske_stavke.length)
      return "Izvorni OFFICE račun ne ispunjava uslove za automatski prenos. Provjerite fiskalizaciju, vrstu i postojeće veze.";
    const book = await tx.kifBook.findFirst({ where: { ...scope, id: bookId, is_deleted: false, status: "OPEN",
      racun_vrsta_id: config.racun_vrsta_id, racun_vrsta: { ...company, aktivna: true, dokument_tip: "KIF" } } });
    const year = await tx.poslovnaGodina.findFirst({ where: { id: poslovna_godina_id, firma_id, zakljucena: false,
      datum_od: { lte: x.datum_racuna }, datum_do: { gte: x.datum_racuna } } });
    if (!book || !year || x.datum_racuna.getUTCMonth()+1 !== book.mjesec ||
        x.datum_prometa.getTime() !== x.datum_racuna.getTime()) return "Provjerite godinu, mjesec i datum prometa OFFICE računa.";
    const periods = await tx.$queryRaw<{status:string}[]>`SELECT status FROM pdv_periodi WHERE firma_id=${firma_id}::uuid
      AND datum_od<=${x.datum_racuna}::date AND datum_do>=${x.datum_racuna}::date FOR UPDATE`;
    if (periods.some(p => p.status === "LOCKED")) return "PDV period je zaključan.";
    const expected = invoice.number;
    const cents = (v: typeof x.ukupno_sa_pdv) => v.times(100).toNumber();
    if (expected !== x.official_invoice_number || expected !== x.broj_racuna ||
        cents(x.ukupno_sa_pdv) !== invoice.cents ||
        cents(x.ukupno_sa_pdv) <= 0 || !invoice.metadata.buyerTin || x.kupac.pib !== invoice.metadata.buyerTin ||
        x.datum_racuna.toISOString().slice(0,10) !== invoice.day)
      return "Broj, datum, PIB kupca ili iznos OFFICE računa ne odgovara SEP-u.";
    const conflicts = await tx.$queryRaw<{hit:number}[]>`SELECT 1 AS hit FROM kif_entries
      WHERE firma_id=${firma_id}::uuid AND agencija_id=${agencija_id}::uuid AND
        (upper(trim(fiscal_iic))=${invoice.iic} OR source_id=${x.id}::uuid OR
         (invoice_date=${x.datum_racuna}::date AND (customer_invoice_number IN (${expected},${x.interni_broj}) OR
           (kupac_id=${x.kupac_id}::uuid AND total_gross=${x.ukupno_sa_pdv} AND fiscal_iic IS NULL))))
      UNION ALL SELECT 1 FROM nalozi n LEFT JOIN stavke_naloga l ON l.nalog_id=n.id
      WHERE n.firma_id=${firma_id}::uuid AND n.agencija_id=${agencija_id}::uuid AND
        (n.izvorni_dokument_id=${x.id}::uuid OR (l.datum_dokumenta=${x.datum_racuna}::date AND
          l.broj_dokumenta IN (${expected},${x.interni_broj}))) LIMIT 1`;
    if (conflicts.length) return "Postoji moguća veza sa KIF-om ili nalogom. Provjerite izvorni dokument.";
    const rates = await tx.pdvStopa.findMany({ where: { agencija_id, aktivna: true } });
    const lines = [];
    let base = 0, vat = 0;
    for (const tax of x.poreske_stavke) {
      const candidates = rates.filter(r => r.procenat.equals(tax.vat_rate_percent));
      const rate = candidates.find(r => r.sifra === tax.vat_rate_code) ?? (candidates.length === 1 ? candidates[0] : null);
      if (!rate || cents(tax.tax_base) + cents(tax.output_vat_amount) !== cents(tax.total_with_vat))
        return "Provjerite stopu i iznose PDV-a na izvornom računu.";
      base += cents(tax.tax_base);
      vat += cents(tax.output_vat_amount);
      lines.push({ vat_rate_id: rate.id, vat_rate_code: rate.sifra, vat_rate_name: rate.naziv,
        vat_rate_percent: rate.procenat, tax_base: tax.tax_base, output_vat_amount: tax.output_vat_amount,
        total_with_vat: tax.total_with_vat, created_by: userId });
    }
    if (base !== cents(x.ukupno_osnovica) || vat !== cents(x.ukupno_izlazni_pdv) || base + vat !== cents(x.ukupno_sa_pdv))
      return "Zbir poreskih stavki ne odgovara ukupnom iznosu.";
    await authorize();
    const active = await tx.sepAutomatikaPodesavanje.count({ where: { ...company, id: config.id, revizija: config.revizija, aktivna: true, office_bez_naloga: true } });
    if (!active) return "Prenos OFFICE računa nije uključen za ovu firmu.";
    const last = await tx.kifEntry.aggregate({ where: scope, _max: { redni_broj: true } });
    const number = (last._max.redni_broj ?? 0) + 1;
    const entry = await tx.kifEntry.create({ data: { ...scope, kif_book_id: book.id, kupac_id: x.kupac_id,
      poslovna_jedinica_id: x.poslovna_jedinica_id, redni_broj: number, internal_kif_number: `KIF-${year.godina}-${String(number).padStart(4, "0")}`,
      customer_invoice_number: expected, invoice_date: x.datum_racuna, due_date: x.datum_valute, vat_transaction_type: x.vat_transaction_type,
      total_base: x.ukupno_osnovica, total_output_vat: x.ukupno_izlazni_pdv, total_gross: x.ukupno_sa_pdv,
      fiscal_iic: invoice.iic, fiscal_source_url: invoice.link, sep_automation: true, posting_mode: "KIF_RULES",
      source_type: "OUTGOING_INVOICE", source_id: x.id, created_by: userId, updated_by: userId, tax_lines: { createMany: { data: lines } }
    } });
    await tx.fiskalniIzlazniRacun.update({ where: { id: x.id, ...scope, AND: [{ kif_entry_id: null, nalog_id: null }] },
      data: { kif_entry_id: entry.id, kif_status: "IMPORTED", updated_by: userId } });
    await auditLogInTransaction(tx, { korisnikId: userId, agencijaId: agencija_id, firmaId: firma_id, modul: "izlazni_racuni",
      akcija: "sep_office_import", tipEntiteta: "FiskalniIzlazniRacun", entitetId: x.id,
      staraVrijednost: { kif_status: x.kif_status }, novaVrijednost: { kif_status: "IMPORTED", entryId: entry.id, bookId } });
    return null;
  });
}
