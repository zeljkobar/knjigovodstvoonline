"use server";
import { requireAccountingWrite } from "@/lib/accounting-write";
import { saveChartRow } from "@/lib/chart-management";

export async function saveAgencyAccount(form: FormData) {
  await requireAccountingWrite("NALOZI");
  return saveChartRow("agency", form);
}

export async function saveCompanyAccount(form: FormData) {
  await requireAccountingWrite("NALOZI");
  return saveChartRow("company", form);
}
