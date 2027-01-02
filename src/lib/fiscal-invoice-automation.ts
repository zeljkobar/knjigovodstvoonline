import { tapeBookType } from "@/lib/kif-pazar";
import "server-only";
import type { FiskalniIzlazniRacun, FiskalniIzlazniRacunPorez, Prisma } from "@prisma/client";
import { auditLogInTransaction } from "./audit";
import { fiscalTaxLines, insertFiscalKifEntry, officeConflict } from "./office-kif";
import { isOrdinaryInvoice } from "./outgoing-invoice";
import { hasPermission } from "./permissions";
import { postJournalInTransaction } from "./post-journal";

type Db = Prisma.TransactionClient;
type Actor = NonNullable<Parameters<typeof hasPermission>[0]>;
type Plan = { post: boolean; typeId: string | null; year: number; month: number };

export class PostingError extends Error {}

// Called under company, year and invoice locks, before creating our own journal.
export async function prepareFiscalAutomation(tx: Db, invoice: FiskalniIzlazniRacun, user: Actor): Promise<Plan | null> {
  if (invoice.sales_channel !== "OFFICE" || invoice.document_type !== "INVOICE" ||
      !isOrdinaryInvoice(invoice) || invoice.original_invoice_id || !invoice.iznos_avansa.isZero() ||
      invoice.fiskalizacija_rezim !== "SUMMA" || invoice.fiscal_status !== "Fiscalized" ||
      invoice.fiscal_environment !== "Production") return null;

  const { firma_id, agencija_id, poslovna_godina_id, datum_racuna, datum_prometa } = invoice;
  const company = { firma_id, agencija_id };
  const config = await tx.firma.findFirstOrThrow({ where: { id: firma_id, agencija_id },
    select: { fiskalno_auto_knjizenje: true, fiskalni_kif_vrsta_id: true } });
  if (!config.fiskalno_auto_knjizenje && !config.fiskalni_kif_vrsta_id) return null;
  // In particular, never auto-post deferred or recovered client portal documents.
  if (!invoice.created_by || !await tx.korisnik.findFirst({ where: {
    id: invoice.created_by, agencija_id, rola: { in: ["admin_agencije", "korisnik_agencije"] },
    agencija: { is_fiscal_direct_container: false }
  }, select: { id: true } })) return null;

  const permitted = (modul: string, akcija: "post" | "create") =>
    hasPermission(user, { firmaId: firma_id, modul, akcija }, tx);
  if (user.agencija_id !== agencija_id || !["admin_agencije", "korisnik_agencije"].includes(user.rola) ||
      !await permitted("nalozi", "create") || (config.fiskalno_auto_knjizenje && !await permitted("nalozi", "post")) ||
      (config.fiskalni_kif_vrsta_id && !await permitted("izlazni_racuni", "create"))) throw new PostingError("auto_prava");

  const iic = invoice.iic?.trim().toUpperCase();
  if (!iic || !invoice.jikr?.trim() || !invoice.fiscal_api_invoice_id || invoice.fiscal_error_code ||
      !invoice.broj_racuna.trim() || invoice.broj_racuna !== invoice.official_invoice_number ||
      invoice.ukupno_sa_pdv.lte(0)) throw new PostingError("lokalno_uskladjivanje");
  if (await officeConflict(tx, invoice, iic) || await tx.fiskalniIzlazniRacun.findFirst({
    where: { ...company, original_invoice_id: invoice.id, is_deleted: false }, select: { id: true }
  })) throw new PostingError("auto_duplikat");
  if (!await tx.komitent.findFirst({ where: { id: invoice.kupac_id, aktivan: true, OR: [
    { scope: "GLOBAL" }, { scope: "AGENCY", agencija_id }, { scope: "COMPANY", ...company }
  ] }, select: { id: true } })) throw new PostingError("partner_obavezan");

  const year = await tx.poslovnaGodina.findFirst({ where: { id: poslovna_godina_id, firma_id, zakljucena: false,
    firma: { agencija_id, is_deleted: false, aktivan: true } } });
  const month = datum_racuna.getUTCMonth() + 1;
  const end = new Date(Date.UTC(datum_racuna.getUTCFullYear(), month, 0));
  if (!year || year.godina !== datum_racuna.getUTCFullYear() || datum_racuna < year.datum_od ||
      datum_racuna > year.datum_do || (config.fiskalni_kif_vrsta_id && end > year.datum_do)) throw new PostingError("godina");
  const periods = await tx.$queryRaw<{ status: string }[]>`SELECT status FROM pdv_periodi WHERE firma_id=${firma_id}::uuid
    AND (${datum_racuna}::date BETWEEN datum_od AND datum_do OR ${datum_prometa}::date BETWEEN datum_od AND datum_do
      OR ${config.fiskalni_kif_vrsta_id ? end : datum_racuna}::date BETWEEN datum_od AND datum_do) FOR UPDATE`;
  if (periods.some(p => p.status === "LOCKED")) throw new PostingError("pdv_period");
  return { post: config.fiskalno_auto_knjizenje, typeId: config.fiskalni_kif_vrsta_id, year: year.godina, month };
}

export async function completeFiscalAutomation(tx: Db, plan: Plan, user: Actor,
  invoice: FiskalniIzlazniRacun & { poreske_stavke: FiskalniIzlazniRacunPorez[] }) {
  const { firma_id, agencija_id, poslovna_godina_id, nalog_id } = invoice;
  const scope = { firma_id, agencija_id, poslovna_godina_id };
  if (!nalog_id) throw new PostingError("nalog_greska");
  if (plan.post) {
    const reason = await postJournalInTransaction(tx, user, { ...scope, id: nalog_id, is_deleted: false,
      izvorni_dokument_id: invoice.id, source_type: "OUTGOING_INVOICE" }, poslovna_godina_id);
    if (reason) throw new PostingError(reason);
  }
  if (!plan.typeId) return null;
  const { year, month, typeId } = plan;
  const type = await tx.racunVrsta.findFirst({ where: {
    id: typeId, agencija_id, firma_id, dokument_tip: "KIF", aktivna: true, NOT: [tapeBookType]
  }, select: { id: true } });
  if (!type) throw new PostingError("auto_vrsta");
  const books = await tx.kifBook.findMany({ where: { ...scope, racun_vrsta_id: typeId, mjesec: month,
    is_deleted: false }, take: 2 });
  if (books.length > 1) throw new PostingError("auto_vise_knjiga");
  let book = books[0];
  if (book) {
    const open = await tx.$queryRaw<{id: string}[]>`SELECT id FROM kif_books WHERE id=${book.id}::uuid
      AND firma_id=${firma_id}::uuid AND agencija_id=${agencija_id}::uuid AND poslovna_godina_id=${poslovna_godina_id}::uuid
      AND status='OPEN' AND NOT is_deleted FOR UPDATE`;
    if (!open.length) throw new PostingError("auto_zatvorena");
  }
  if (!book) {
    const last = await tx.kifBook.aggregate({ where: scope, _max: { redni_broj: true } });
    const number = (last._max.redni_broj ?? 0) + 1;
    book = await tx.kifBook.create({ data: { ...scope, racun_vrsta_id: typeId, mjesec: month,
      redni_broj: number, internal_kif_number: `KIF-${year}-${String(number).padStart(4, "0")}`,
      kif_date: new Date(Date.UTC(year, month, 0)), created_by: user.id, updated_by: user.id } });
    await auditLogInTransaction(tx, { korisnikId: user.id, agencijaId: agencija_id, firmaId: firma_id,
      modul: "agencija.racuni.kif", akcija: "AUTO_CREATE_KIF", tipEntiteta: "KifBook", entitetId: book.id,
      novaVrijednost: { mjesec: month, godina: year, racun_vrsta_id: typeId } });
  }
  const rates = await tx.pdvStopa.findMany({ where: { agencija_id, aktivna: true } });
  const taxes = fiscalTaxLines(invoice, rates, user.id);
  if (!taxes) throw new PostingError("auto_pdv");
  const last = await tx.kifEntry.aggregate({ where: scope, _max: { redni_broj: true } });
  return insertFiscalKifEntry(tx, invoice, taxes, invoice.iic!.trim().toUpperCase(), book.id, year,
    (last._max.redni_broj ?? 0) + 1, user.id);
}
