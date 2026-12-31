"use server";

import { requireAccountingWrite } from "@/lib/accounting-write";

import * as service from "@/lib/bank-statement-service";

export async function importBankStatement(formData: FormData) {
  await requireAccountingWrite("IZVODI");
  return service.importBankStatement(formData);
}

export async function updateBankStatementLines(formData: FormData) {
  await requireAccountingWrite("IZVODI");
  return service.updateBankStatementLines(formData);
}

export async function reapplyBankStatementRules(formData: FormData) {
  await requireAccountingWrite("IZVODI");
  return service.reapplyBankStatementRules(formData);
}

export async function reapplyPendingBankRules(companyId: string, yearId: string) {
  await requireAccountingWrite("IZVODI");
  return service.reapplyPendingBankRules(companyId, yearId);
}

export async function deleteBankStatement(formData: FormData) {
  await requireAccountingWrite("IZVODI");
  return service.deleteBankStatement(formData);
}

export async function saveAutomaticSettlements(formData: FormData) {
  await requireAccountingWrite("IZVODI");
  return service.saveAutomaticSettlements(formData);
}

export async function saveBankStatementAccountSettings(formData: FormData) {
  await requireAccountingWrite("IZVODI");
  return service.saveBankStatementAccountSettings(formData);
}

export async function createBankPostingRule(formData: FormData) {
  await requireAccountingWrite("IZVODI");
  return service.createBankPostingRule(formData);
}

export async function deleteBankPostingRule(formData: FormData) {
  await requireAccountingWrite("IZVODI");
  return service.deleteBankPostingRule(formData);
}

export async function postSelectedBankStatements(formData: FormData) {
  await requireAccountingWrite("IZVODI", "NALOZI");
  await service.postSelectedBankStatements(formData);
}

export async function postReadyBankStatements() {
  await requireAccountingWrite("IZVODI", "NALOZI");
  await service.postReadyBankStatements();
}

export async function importBankStatementMailMessage(input: Parameters<typeof service.importBankStatementMailMessage>[0]) {
  await requireAccountingWrite("IZVODI");
  return service.importBankStatementMailMessage(input);
}

export async function reopenPostedBankStatement(formData: FormData) {
  await requireAccountingWrite("IZVODI", "NALOZI");
  return service.reopenPostedBankStatement(formData);
}

export async function previewBankPostingRule(form: FormData) {
  return service.previewBankPostingRule(form);
}
