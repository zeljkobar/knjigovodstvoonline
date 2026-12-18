import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { auditLogInTransaction } from "./audit";
import { fiscalReviewApi, type FiscalActor } from "./fiscal-admin-api";
import type { FiscalInvoiceDetail } from "./fiscal-review-models";

// These failures occur before a remote invoice is accepted. Transport errors,
// timeouts and generic FISCALIZATION_FAILED never prove a rejected request.
const rejectedBeforeCreation = new Set(["VALIDATION_ERROR", "FISCAL_API_HTTP_400", "FISCAL_API_HTTP_422", "COMPANY_NOT_READY", "FISCAL_CONFIGURATION_MISSING", "FISCAL_ENVIRONMENT_CHANGED", "FISCAL_CONFIRMATION_INVALID", "FISCAL_ITEM_NAME_REQUIRED", "BUYER_COUNTRY_INVALID", "BUYER_COUNTRY_REQUIRED", "BUYER_COUNTRY_MISMATCH", "BUYER_ID_REQUIRED", "BUYER_ID_INVALID"]);

function rejectedInvoice(remote: FiscalInvoiceDetail, invoiceId: string, companyId: string) {
  return remote.id === invoiceId && remote.companyId === companyId && remote.status === "FiscalizationFailed" &&
    !remote.jikr && !remote.fiscalizedAt && ["Test", "Production"].includes(remote.environment) &&
    remote.diagnosticsAvailability === "Indexed" && remote.lastAttempt?.outcome === "Rejected" &&
    !!remote.lastAttempt.exchangeId && Number.isFinite(Date.parse(remote.lastAttempt.completedAt ?? ""));
}

// Read every page without outcome/date filters: an earlier accepted response must not disappear
// behind a later rejection. This uses the separate read key; unavailable/partial proof fails closed.
async function rejectedHistory(remote: FiscalInvoiceDetail, actor: FiscalActor) {
  const entries: Array<{ id: string; state: string }> = [];
  const ids = new Set<string>();
  let total: number | undefined;
  let pageSize: number | undefined;
  let coverageSignature: string | undefined;
  const createdAt = Date.parse(remote.createdAt ?? "");
  if (!Number.isFinite(createdAt)) return null;
  for (let page = 1; page <= 20; page++) {
    const { data } = await fiscalReviewApi.invoiceExchanges(actor, remote.id, page);
    if (data.page !== page || !Number.isSafeInteger(data.pageSize) || data.pageSize < 1 || data.pageSize > 200 ||
        !Number.isSafeInteger(data.totalCount) || data.totalCount < 1 || data.totalCount > 500 ||
        !Array.isArray(data.items) || data.items.length === 0 || data.items.length > data.pageSize ||
        (total !== undefined && total !== data.totalCount) || (pageSize !== undefined && pageSize !== data.pageSize) ||
        !data.coverage || typeof data.coverage.partial !== "boolean") return null;
    total = data.totalCount; pageSize = data.pageSize;
    const coverage = JSON.stringify(data.coverage);
    if (coverageSignature !== undefined && coverageSignature !== coverage) return null;
    coverageSignature = coverage;
    // P1 marks operational history globally partial. Only documents created after the
    // known live-indexing boundary with exclusively Live evidence can use that history.
    if (data.coverage.partial) {
      const since = Date.parse(data.coverage.availableSince ?? "");
      if (!Number.isFinite(since) || createdAt < since) return null;
    }
    for (const row of data.items) {
      const started = Date.parse(row.startedAt), completed = Date.parse(row.completedAt ?? "");
      if (!row.exchangeId || ids.has(row.exchangeId) || row.invoiceId !== remote.id || row.companyId !== remote.companyId ||
          row.environment !== remote.environment || row.operation !== "RegisterInvoice" || row.outcome !== "Rejected" ||
          row.evidenceState !== "Complete" || row.localCompletion !== "Completed" ||
          !["Live", "Backfill"].includes(row.provenance) || (data.coverage.partial && row.provenance !== "Live") ||
          !Number.isFinite(started) || started < createdAt || !Number.isFinite(completed) || completed < started ||
          !Number.isInteger(row.puHttpStatus) || row.puHttpStatus! < 100 || row.puHttpStatus! > 599) return null;
      ids.add(row.exchangeId);
      entries.push({ id: row.exchangeId, state: JSON.stringify(row) });
    }
    if (entries.length > total) return null;
    if (entries.length === total) {
      if (!ids.has(remote.lastAttempt!.exchangeId!)) return null;
      entries.sort((a, b) => a.id.localeCompare(b.id));
      return { ids: entries.map(x => x.id), signature: JSON.stringify([coverageSignature, entries]) };
    }
    if (data.items.length !== pageSize) return null;
  }
  return null;
}

async function confirmRejectedHistory(invoiceId: string, companyId: string, actor: FiscalActor) {
  const { data: before } = await fiscalReviewApi.invoice(actor, invoiceId);
  if (!rejectedInvoice(before, invoiceId, companyId)) return null;
  const first = await rejectedHistory(before, actor);
  if (!first) return null;
  const second = await rejectedHistory(before, actor);
  if (!second || first.signature !== second.signature) return null;
  const { data: after } = await fiscalReviewApi.invoice(actor, invoiceId);
  if (!rejectedInvoice(after, invoiceId, companyId) || before.createdAt !== after.createdAt ||
      before.environment !== after.environment || before.iic !== after.iic ||
      JSON.stringify(before.lastAttempt) !== JSON.stringify(after.lastAttempt)) return null;
  return first.ids;
}

export async function deleteOutgoingInvoiceDraftDocument(scope: {
  agencijaId: string; firmaId: string; yearId: string; userId: string;
}, id: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${`outgoing-invoice:${id}`}))`);
    await tx.$executeRaw(Prisma.sql`SELECT id FROM poslovne_godine WHERE id=${scope.yearId}::uuid AND firma_id=${scope.firmaId}::uuid FOR UPDATE`);
    const invoice = await tx.fiskalniIzlazniRacun.findFirst({
      where: { id, agencija_id: scope.agencijaId, firma_id: scope.firmaId, poslovna_godina_id: scope.yearId, sales_channel: "OFFICE", document_type: "INVOICE", is_deleted: false },
      include: { poslovna_godina: true, firma: { select: { fiscalCompanyLink: true } }, fiskalni_pokusaji: true, _count: { select: { fiskalni_pokusaji: true, placanja: true, corrective_invoices: true, racuni_iz_avansa: true } }, pos_kif_membership: true }
    });
    if (!invoice) return "nije_nacrt";
    if (invoice.poslovna_godina.zakljucena) return "zakljucana";
    const failed = invoice.fiscal_status === "FiscalizationFailed";
    if (invoice.status !== "DRAFT" || !["DRAFT", "NOT_REQUIRED", "FiscalizationFailed"].includes(invoice.fiscal_status)
      || invoice.nalog_id || invoice.kif_entry_id || invoice.posted_at
      || invoice.iic || invoice.jikr || invoice.fiscalized_at
      || invoice.original_invoice_id || invoice.pos_kif_membership || invoice.avansni_racun_id
      || invoice._count.racuni_iz_avansa || invoice._count.placanja || invoice._count.corrective_invoices) return "brisanje_nedozvoljeno";
    if (!failed && (invoice.issued_at || invoice.fiscal_api_invoice_id || invoice.last_fiscal_attempt_at || invoice._count.fiskalni_pokusaji)) return "brisanje_nedozvoljeno";
    const period = await tx.pdvPeriod.findFirst({ where: { firma_id: scope.firmaId, poslovna_godina_id: scope.yearId, mjesec: invoice.datum_racuna.getUTCMonth() + 1 }, select: { status: true } });
    if (period?.status === "LOCKED") return "pdv_period";
    const movement = await tx.prometZaliha.findFirst({ where: { firma_id: scope.firmaId, dokument_id: id }, select: { id: true } });
    if (movement) return "brisanje_nedozvoljeno";
    let remoteStatus: string | null = null;
    let verifiedExchanges: string[] = [];
    if (failed) {
      const attempts = invoice.fiskalni_pokusaji;
      if (!attempts.length || attempts.some(attempt => attempt.status !== "FAILED" || !attempt.finished_at)) return "fiskalni_status_nepotvrdjen";
      if (invoice.fiscal_api_invoice_id) {
        const companyId = invoice.firma.fiscalCompanyLink?.fiscal_api_company_id;
        if (!companyId || attempts.some(attempt => attempt.fiscal_api_invoice_id && attempt.fiscal_api_invoice_id !== invoice.fiscal_api_invoice_id)) return "fiskalni_status_nepotvrdjen";
        try {
          const verified = await confirmRejectedHistory(invoice.fiscal_api_invoice_id, companyId,
            { id: scope.userId, name: "Brisanje neuspjelog nacrta" });
          if (!verified) return "fiskalni_status_nepotvrdjen";
          verifiedExchanges = verified;
          remoteStatus = "FiscalizationFailed";
        } catch { return "fiskalni_status_nepotvrdjen"; }
      } else if (attempts.some(attempt => attempt.fiscal_api_invoice_id || !rejectedBeforeCreation.has(attempt.error_code ?? ""))) return "fiskalni_status_nepotvrdjen";
    }
    await tx.fiskalniIzlazniRacun.update({ where: { id }, data: { is_deleted: true, deleted_at: new Date(), deleted_by: scope.userId, updated_by: scope.userId } });
    await auditLogInTransaction(tx, { korisnikId: scope.userId, agencijaId: scope.agencijaId, firmaId: scope.firmaId, modul: "robno", akcija: "delete", tipEntiteta: "FiskalniIzlazniRacun", entitetId: id, staraVrijednost: { status: invoice.status, interni_broj: invoice.interni_broj, fiscal_status: invoice.fiscal_status, fiscal_api_invoice_id: invoice.fiscal_api_invoice_id, broj_pokusaja: invoice._count.fiskalni_pokusaji, is_deleted: false }, novaVrijednost: { is_deleted: true, provjereni_udaljeni_status: remoteStatus, provjerene_razmjene: verifiedExchanges } });
    return "obrisana";
  }, { timeout: 45000 });
}
