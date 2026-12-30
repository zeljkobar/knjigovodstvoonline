type FiscalDraft = {
  fiscal_api_invoice_id: string | null;
  fiscal_status: string;
  fiscal_error_code: string | null;
  last_fiscal_attempt_at: Date | null;
};

export function fiscalRetryState(invoice: FiscalDraft, exchange?: string) {
  const pending = invoice.fiscal_status === "FiscalizationPending";
  const busy = pending && !invoice.fiscal_error_code && !!invoice.last_fiscal_attempt_at &&
    Date.now() - invoice.last_fiscal_attempt_at.getTime() < 120_000;
  const uncertain = pending || (invoice.fiscal_status === "FiscalizationFailed" &&
    ["INTERNAL_SERVER_ERROR", "FISCAL_API_UNAVAILABLE", "FISCALIZATION_OUTCOME_UNKNOWN",
      "FISCAL_RESULT_INCOMPLETE", "FISCALIZATION_FAILED"].includes(invoice.fiscal_error_code ?? ""));
  const review = !!invoice.fiscal_api_invoice_id && uncertain && !busy;
  const retryId = review && invoice.fiscal_error_code === "FISCAL_RETRY_READY" &&
    typeof exchange === "string" && /^[0-9a-f-]{36}$/i.test(exchange) ? exchange : null;
  const label = busy ? "Fiskalizacija u toku" : retryId ? "Čeka potvrdu ponavljanja" :
    review ? "Ishod nije potvrđen" : null;
  return { busy, review, retryId, label };
}
