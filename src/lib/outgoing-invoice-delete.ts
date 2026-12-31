import "server-only";
import { Prisma, type FiscalizationAttempt, type FiskalniIzlazniRacun } from "@prisma/client";
import { prisma } from "./prisma";
import { auditLogInTransaction } from "./audit";
import { fiscalAdminApi, fiscalReviewApi, type FiscalActor } from "./fiscal-admin-api";
import type { FiscalExchangeReview, FiscalInvoiceDetail } from "./fiscal-review-models";

// These failures occur before a remote invoice is accepted. Transport errors,
// timeouts and generic FISCALIZATION_FAILED never prove a rejected request.
const rejectedBeforeCreation = new Set(["VALIDATION_ERROR", "FISCAL_API_HTTP_400", "FISCAL_API_HTTP_422", "COMPANY_NOT_READY", "FISCAL_CONFIGURATION_MISSING", "FISCAL_ENVIRONMENT_CHANGED", "FISCAL_CONFIRMATION_INVALID", "FISCAL_ITEM_NAME_REQUIRED", "BUYER_COUNTRY_INVALID", "BUYER_COUNTRY_REQUIRED", "BUYER_COUNTRY_MISMATCH", "BUYER_ID_REQUIRED", "BUYER_ID_INVALID"]);

type Attempts = Pick<FiscalizationAttempt, "attempt_number" | "started_at" | "finished_at" | "correlation_id" | "error_code" | "fiscal_api_invoice_id">[];

// availableSince is the first Live exchange, not the time indexing was enabled.
// A document may be created just before it during the very same request.
function firstLiveRejection(remote: FiscalInvoiceDetail, row: FiscalExchangeReview, attempts: Attempts, since: string) {
  const [attempt] = attempts;
  const last = remote.lastAttempt;
  return attempts.length === 1 && attempt.attempt_number === 1 && attempt.fiscal_api_invoice_id === remote.id &&
    attempt.error_code === "env:CLIENT" && !!attempt.correlation_id?.trim() && attempt.correlation_id === row.correlationId &&
    row.startedAt === since && row.provenance === "Live" && row.error?.code === "SOAP_FAULT" && row.puHttpStatus === 500 &&
    last?.correlationId === row.correlationId && last.exchangeId === row.exchangeId &&
    last.startedAt === row.startedAt && last.completedAt === row.completedAt &&
    attempt.started_at.getTime() <= Date.parse(remote.createdAt!) &&
    !!attempt.finished_at && attempt.finished_at.getTime() >= Date.parse(row.completedAt ?? "");
}

async function emptyHistory(actor: FiscalActor, id: string) {
  const { data } = await fiscalReviewApi.invoiceExchanges(actor, id, 1);
  if (data.page !== 1 || !Number.isSafeInteger(data.pageSize) || data.pageSize < 1 || data.pageSize > 200 ||
      data.totalCount !== 0 || !Array.isArray(data.items) || data.items.length ||
      typeof data.coverage?.partial !== "boolean" ||
      (data.coverage.availableSince != null && !Number.isFinite(Date.parse(data.coverage.availableSince)))) return null;
  return JSON.stringify(data);
}

function unsubmitted(remote: FiscalInvoiceDetail) {
  return ["ReadyForFiscalization", "Cancelled"].includes(remote.status) && !remote.iic && !remote.jikr &&
    !remote.officialInvoiceNumber && !remote.qrCodeData && !remote.fiscalizedAt && !remote.lastAttempt &&
    !remote.lastPuError && remote.diagnosticsAvailability === "NotRecorded" && Number.isFinite(Date.parse(remote.createdAt ?? ""));
}

async function verifyUnsubmitted(before: FiscalInvoiceDetail, actor: FiscalActor, attempts: Attempts,
  cancel: boolean, preview: boolean) {
  // A 500 on its own is never evidence. Require terminal pre-send validation and
  // the API's own locked transition to Cancelled, even with an empty history.
  const ordered = [...attempts].sort((a, b) => a.attempt_number - b.attempt_number);
  if (!unsubmitted(before) || ordered.at(-1)?.error_code !== "VALIDATION_ERROR" ||
      ordered.some((a, i) => a.attempt_number !== i + 1 || !a.correlation_id?.trim() ||
        a.fiscal_api_invoice_id !== before.id || !["VALIDATION_ERROR", "INTERNAL_SERVER_ERROR"].includes(a.error_code ?? ""))) return null;
  const first = await emptyHistory(actor, before.id);
  if (!first || first !== await emptyHistory(actor, before.id)) return null;
  const { data: current } = await fiscalReviewApi.invoice(actor, before.id);
  if (JSON.stringify(current) !== JSON.stringify(before)) return null;
  if (before.status === "Cancelled") return "Cancelled";
  if (!cancel || preview) return "ReadyForFiscalization";
  const { data } = await fiscalAdminApi.cancelUnsubmitted(actor, before.id);
  if (data.id !== before.id || data.companyId !== before.companyId || data.status !== "Cancelled" ||
      data.iic || data.jikr || data.qrCodeData || data.fiscalizedAt || data.officialInvoiceNumber) return null;
  const { data: after } = await fiscalReviewApi.invoice(actor, before.id);
  if (!unsubmitted(after) || after.status !== "Cancelled" || after.id !== before.id ||
      after.companyId !== before.companyId || after.environment !== before.environment || after.createdAt !== before.createdAt ||
      first !== await emptyHistory(actor, before.id)) return null;
  return "Cancelled";
}

function rejectedInvoice(remote: FiscalInvoiceDetail, invoiceId: string, companyId: string) {
  return remote.id === invoiceId && remote.companyId === companyId && remote.status === "FiscalizationFailed" &&
    !remote.jikr && !remote.fiscalizedAt && !remote.qrCodeData && ["Test", "Production"].includes(remote.environment) &&
    remote.diagnosticsAvailability === "Indexed" && remote.lastAttempt?.outcome === "Rejected" &&
    !!remote.lastAttempt.exchangeId && Number.isFinite(Date.parse(remote.lastAttempt.completedAt ?? ""));
}

// Read every page without outcome/date filters: an earlier accepted response must not disappear
// behind a later rejection. This uses the separate read key; unavailable/partial proof fails closed.
async function rejectedHistory(remote: FiscalInvoiceDetail, actor: FiscalActor, attempts: Attempts) {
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
    if (data.coverage.partial) {
      const since = data.coverage.availableSince;
      if (!since || !Number.isFinite(Date.parse(since))) return null;
      if (createdAt < Date.parse(since) && (total !== 1 || data.items.length !== 1 ||
          !firstLiveRejection(remote, data.items[0], attempts, since))) return null;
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

async function confirmRejectedHistory(before: FiscalInvoiceDetail, actor: FiscalActor, attempts: Attempts) {
  const { id: invoiceId, companyId } = before;
  if (!rejectedInvoice(before, invoiceId, companyId)) return null;
  const first = await rejectedHistory(before, actor, attempts);
  if (!first) return null;
  const second = await rejectedHistory(before, actor, attempts);
  if (!second || first.signature !== second.signature) return null;
  const { data: after } = await fiscalReviewApi.invoice(actor, invoiceId);
  if (!rejectedInvoice(after, invoiceId, companyId) || before.createdAt !== after.createdAt ||
      before.environment !== after.environment || before.iic !== after.iic ||
      JSON.stringify(before.lastAttempt) !== JSON.stringify(after.lastAttempt)) return null;
  return first.ids;
}

type DraftScope = { agencijaId: string; firmaId: string; yearId: string; userId: string };
type DraftOptions = {
  portal?: { expectedUpdatedAt: string };
  cancelUnsubmitted?: boolean;
  preview?: boolean;
  operatorCheck?: { exchangeId: string; iic: string } | "unsubmitted";
};

function hasAccountingOrFiscalLinks(invoice: FiskalniIzlazniRacun) {
  return invoice.nalog_id || invoice.kif_entry_id || invoice.posted_at ||
    invoice.iic || invoice.jikr || invoice.fiscalized_at || invoice.qr_code_data ||
    invoice.official_invoice_number || invoice.original_invoice_id || invoice.avansni_racun_id;
}

// A portal user can only discard their own untouched OFFICE draft.
// Remote cancellation and review of failed submissions remain agency-only.
export function isOwnPortalDraft(invoice: FiskalniIzlazniRacun & {
  fiskalni_pokusaji: unknown[];
  _count: { racuni_iz_avansa: number };
  pos_kif_membership: { id: string } | null;
}, userId: string) {
  return invoice.created_by === userId && !invoice.is_deleted &&
    invoice.sales_channel === "OFFICE" && invoice.document_type === "INVOICE" &&
    invoice.fiskalizacija_rezim === "SUMMA" && invoice.status === "DRAFT" &&
    invoice.fiscal_status === "DRAFT" && invoice.kif_status === "DRAFT" &&
    !invoice.issued_at && !invoice.fiscal_api_invoice_id && !invoice.last_fiscal_attempt_at &&
    !invoice.fiskalni_pokusaji.length && !invoice.fiscal_error_code && !invoice.correlation_id &&
    !invoice.fiscal_context_snapshot && !hasAccountingOrFiscalLinks(invoice) &&
    !invoice.pos_kif_membership && !invoice._count.racuni_iz_avansa && invoice.iznos_avansa.isZero();
}

export async function deleteOutgoingInvoiceDraftDocument(scope: DraftScope, id: string, cancelUnsubmitted = false) {
  const result = await prisma.$transaction(tx => removeDraftInTransaction(tx, scope, id, { cancelUnsubmitted }), { timeout: 45000 });
  return typeof result === "string" ? result : "fiskalni_status_nepotvrdjen";
}

export async function removeDraftInTransaction(tx: Prisma.TransactionClient, scope: DraftScope, id: string, options: DraftOptions) {
    await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${`outgoing-invoice:${id}`}))`);
    await tx.$executeRaw(Prisma.sql`SELECT id FROM poslovne_godine WHERE id=${scope.yearId}::uuid AND firma_id=${scope.firmaId}::uuid FOR UPDATE`);
    await tx.$executeRaw(Prisma.sql`SELECT id FROM fiskalni_izlazni_racuni WHERE id=${id}::uuid AND firma_id=${scope.firmaId}::uuid AND agencija_id=${scope.agencijaId}::uuid FOR UPDATE`);
    const invoice = await tx.fiskalniIzlazniRacun.findFirst({
      where: { id, agencija_id: scope.agencijaId, firma_id: scope.firmaId, poslovna_godina_id: scope.yearId, sales_channel: "OFFICE", document_type: "INVOICE", is_deleted: false },
      include: { poslovna_godina: true, firma: { select: { fiscalCompanyLink: true } }, fiskalni_pokusaji: true, _count: { select: { fiskalni_pokusaji: true, placanja: true, corrective_invoices: true, racuni_iz_avansa: true } }, pos_kif_membership: true }
    });
    if (!invoice) return "nije_nacrt";
    if (invoice.poslovna_godina.zakljucena) return "zakljucana";
    if (options.portal) {
      if (!isOwnPortalDraft(invoice, scope.userId)) return "brisanje_nedozvoljeno";
      if (invoice.updated_at.toISOString() !== options.portal.expectedUpdatedAt) return "izmijenjena";
    }
    const failed = invoice.fiscal_status === "FiscalizationFailed";
    if (options.operatorCheck && (!failed || !invoice.fiscal_api_invoice_id || invoice.fiscal_environment !== "Production")) return "fiskalni_status_nepotvrdjen";
    if (invoice.status !== "DRAFT" || !["DRAFT", "NOT_REQUIRED", "FiscalizationFailed"].includes(invoice.fiscal_status)
      || hasAccountingOrFiscalLinks(invoice) || invoice.pos_kif_membership
      || invoice._count.racuni_iz_avansa || invoice._count.placanja || invoice._count.corrective_invoices) return "brisanje_nedozvoljeno";
    if (!failed && (invoice.issued_at || invoice.fiscal_api_invoice_id || invoice.last_fiscal_attempt_at || invoice._count.fiskalni_pokusaji)) return "brisanje_nedozvoljeno";
    const month = invoice.datum_racuna.getUTCMonth() + 1;
    const period = await tx.pdvPeriod.findFirst({
      where: {
        firma_id: scope.firmaId, poslovna_godina_id: scope.yearId,
        mjesec: options.portal ? { in: [month, invoice.datum_prometa.getUTCMonth() + 1] } : month,
        status: "LOCKED"
      },
      select: { status: true }
    });
    if (period?.status === "LOCKED") return "pdv_period";
    const movement = await tx.prometZaliha.findFirst({ where: { firma_id: scope.firmaId, dokument_id: id }, select: { id: true } });
    if (movement) return "brisanje_nedozvoljeno";
    let remoteStatus: string | null = null;
    let verifiedExchanges: string[] = [];
    if (failed) {
      const attempts = invoice.fiskalni_pokusaji;
      if (!attempts.length || invoice._count.fiskalni_pokusaji !== attempts.length || attempts.some(attempt => attempt.status !== "FAILED" || !attempt.finished_at)) return "fiskalni_status_nepotvrdjen";
      if (invoice.fiscal_api_invoice_id) {
        const companyId = invoice.firma.fiscalCompanyLink?.fiscal_api_company_id;
        if (!companyId || attempts.some(attempt => attempt.fiscal_api_invoice_id !== invoice.fiscal_api_invoice_id && (attempt.fiscal_api_invoice_id || !rejectedBeforeCreation.has(attempt.error_code ?? "")))) return "fiskalni_status_nepotvrdjen";
        try {
          const actor = { id: scope.userId, name: options.operatorCheck ? "Operator draft cleanup" : "Brisanje neuspjelog nacrta" };
          const { data: remote } = await fiscalReviewApi.invoice(actor, invoice.fiscal_api_invoice_id);
          if (remote.id !== invoice.fiscal_api_invoice_id || remote.companyId !== companyId ||
              !["Test", "Production"].includes(remote.environment) || invoice.fiscal_environment !== remote.environment)
            return "fiskalni_status_nepotvrdjen";
          const pin = options.operatorCheck;
          if (remote.status === "FiscalizationFailed") {
            const verified = await confirmRejectedHistory(remote, actor, attempts);
            if (!verified || pin === "unsubmitted" || (pin && (verified.length !== 1 ||
                verified[0] !== pin.exchangeId || remote.iic !== pin.iic))) return "fiskalni_status_nepotvrdjen";
            verifiedExchanges = verified;
            remoteStatus = remote.status;
          } else {
            if (pin && pin !== "unsubmitted") return "fiskalni_status_nepotvrdjen";
            remoteStatus = await verifyUnsubmitted(remote, actor, attempts, !!options.cancelUnsubmitted, !!options.preview);
            if (!remoteStatus) return "fiskalni_status_nepotvrdjen";
            if (remoteStatus === "ReadyForFiscalization" && !options.preview) return "potvrdi_otkazivanje";
          }
        } catch { return "fiskalni_status_nepotvrdjen"; }
      } else if (attempts.some(attempt => attempt.fiscal_api_invoice_id || !rejectedBeforeCreation.has(attempt.error_code ?? ""))) return "fiskalni_status_nepotvrdjen";
    }
    if (options.preview) return { status: remoteStatus, exchanges: verifiedExchanges };
    await tx.fiskalniIzlazniRacun.update({ where: { id, is_deleted: false }, data: { is_deleted: true, deleted_at: new Date(), deleted_by: scope.userId, updated_by: scope.userId } });
    await auditLogInTransaction(tx, {
      korisnikId: scope.userId, agencijaId: scope.agencijaId, firmaId: scope.firmaId,
      napomena: options.portal ? "Brisanje sopstvenog nacrta na fiskalnom portalu"
        : options.operatorCheck ? "SSH operator: provjera nacrta po odobrenju administratora" : undefined,
      modul: "robno", akcija: "delete", tipEntiteta: "FiskalniIzlazniRacun", entitetId: id,
      staraVrijednost: {
        status: invoice.status, interni_broj: invoice.interni_broj, fiscal_status: invoice.fiscal_status,
        fiscal_api_invoice_id: invoice.fiscal_api_invoice_id, broj_pokusaja: invoice._count.fiskalni_pokusaji, is_deleted: false
      },
      novaVrijednost: { is_deleted: true, provjereni_udaljeni_status: remoteStatus, provjerene_razmjene: verifiedExchanges }
    });
    return "obrisana";
}
