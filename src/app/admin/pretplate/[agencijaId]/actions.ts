"use server";
import { checkAdminCode } from "@/lib/admin-confirmation";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUser, requireRole } from "@/lib/auth";
import { rawPrisma } from "@/lib/prisma";
import { fiscalLicenseDecision } from "@/lib/fiscal-license-admin";
import { agencyDecision } from "@/lib/agency-subscription";
import type { DecisionState } from "@/lib/agency-subscription-policy";
import { filterParams } from "@/lib/subscription-overview";
import { CatalogError } from "@/lib/subscription-catalog";

export async function changeSubscription(state: DecisionState, form: FormData): Promise<DecisionState> {
  const admin = await requireRole("admin");
  if (form.get("intent") === "confirm") {
    const error = await checkAdminCode(admin.id, form, "changeSubscription");
    if (error) return { error };
  }
  const agency = String(form.get("agency"));
  try {
    const result = await rawPrisma.$transaction(async tx => {
      const actor = await getCurrentUser(tx);
      if (!actor || actor.id !== admin.id || actor.rola !== "admin") throw new CatalogError("Nemate pravo na izmjenu.");
      const confirm = form.get("intent") === "confirm" ? state.token : undefined;
      if (form.get("operation") === "license") return fiscalLicenseDecision(tx, actor.id, agency, form, confirm);
      return agencyDecision(tx, actor.id, agency, form, confirm);
    }, { isolationLevel: "Serializable", timeout: 15000 });
    if (!result.saved) return result;
  } catch (error) {
    if (error instanceof CatalogError) return { error: error.message };
    return { error: "Promjena nije sačuvana. Osvježite prikaz i provjerite da li se periodi preklapaju." };
  }
  revalidatePath("/admin/pretplate", "layout");
  if (form.has("overview")) {
    const previous = Object.fromEntries(new URLSearchParams(String(form.get("overview"))));
    const query = new URLSearchParams(filterParams(previous));
    query.set("sacuvano", "1");
    redirect("/admin/pretplate?" + query);
  }
  if (form.get("operation") === "license") redirect("/admin/pretplate/licence?firma=" + encodeURIComponent(String(form.get("firm"))) + "&sacuvano=1");
  const anchor = form.get("operation") === "seats" ? "#automatizacije" : "";
  redirect("/admin/pretplate/" + agency + "?sacuvano=1" + anchor);
}
