export async function register() {
  // SEP can run on its own while unrelated workers remain disabled.
  const isolated = process.env.PORTAL_BACKGROUND_DISABLED === "true";
  const allowSep = !isolated || process.env.SEP_IN_PORTAL === "true";
  if (allowSep && process.env.NEXT_RUNTIME === "nodejs" && (process.env.NODE_ENV === "production" || process.env.SEP_AUTOMATION_ENABLED === "true") && process.env.SEP_AUTOMATION_ENABLED !== "false" && process.env.NEXT_PHASE !== "phase-production-build") {
    const { startSepAutomation } = await import("./lib/sep-automation");
    startSepAutomation();
  }
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build" &&
      (process.env.NODE_ENV === "development" || (process.env.NODE_ENV === "production" && !isolated)) &&
      process.env.ADMIN_SECURITY_EMAIL_MODE === "smtp") {
    const { startOwnerAlerts } = await import("./lib/security-alert-worker");
    startOwnerAlerts();
  }
  if (isolated) return;
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "production" && process.env.BANK_AUTOMATION_ENABLED === "true" && process.env.NEXT_PHASE !== "phase-production-build") {
    const { startBankAutomation } = await import("./lib/bank-automation");
    startBankAutomation();
  }
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    const {startFiscalDeliveryWorker}=await import("./lib/fiscal-delivery-worker");
    startFiscalDeliveryWorker();
    const { startMailDocumentReception } = await import("./lib/mail-document-reception");
    startMailDocumentReception();
    const { startDocumentationMaintenance } = await import("./lib/dokumentacija-arhiva");
    startDocumentationMaintenance();
    const { startBankStatementArchive } = await import("./lib/bank-statement-archive");
    startBankStatementArchive();
  }
}
