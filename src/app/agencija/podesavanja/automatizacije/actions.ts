"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccountingWrite } from "@/lib/accounting-write";
import { requireRole } from "@/lib/auth";
import { AutomationDenied, setAutomation } from "@/lib/automation-access";
import { isAutomation } from "@/lib/automation-policy";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";

const path = "/agencija/podesavanja/automatizacije";

export async function assignAutomation(form: FormData) {
  await requireAccountingWrite();
  const user = await requireRole("admin_agencije");
  const { firmaId } = await readWorkContext();
  const code = String(form.get("usluga"));
  const enabled = form.get("izbor");
  const agency = user.agencija_id;
  if (!agency || !firmaId || firmaId !== form.get("firma_id") || !isAutomation(code) ||
      !["da","ne"].includes(String(enabled))) redirect(path + "?poruka=kontekst");
  try {
    await prisma.$transaction(tx => setAutomation(tx, agency, firmaId, user.id, code, enabled === "da"));
  } catch (error) {
    if (!(error instanceof AutomationDenied)) throw error;
    redirect(path + "?poruka=kvota&usluga=" + code);
  }
  revalidatePath(path);
  redirect(path + "?poruka=sacuvano");
}
