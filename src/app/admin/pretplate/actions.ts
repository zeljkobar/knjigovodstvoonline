"use server";
import { checkAdminCode } from "@/lib/admin-confirmation";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole, getCurrentUser } from "@/lib/auth";
import { rawPrisma } from "@/lib/prisma";
import { CatalogError } from "@/lib/subscription-catalog";
import {
  initializeCatalog, restoreCatalogValue, saveCatalogPackage, setCatalogAvailability
} from "@/lib/subscription-catalog-service";

export async function updateCatalog(_state: string, form: FormData) {
  const user = await requireRole("admin");
  const error = await checkAdminCode(user.id, form, "updateCatalog");
  if (error) return error;
  const operation = form.get("operation");
  let result: string;
  try {
    result = await rawPrisma.$transaction(async tx => {
      const actor = await getCurrentUser(tx);
      if (!actor || actor.id !== user.id || actor.rola !== "admin") throw new CatalogError("Pristup je odbijen.");
      switch (operation) {
        case "initialize":
          await initializeCatalog(tx, actor.id);
          return "pocetni";
        case "save":
          await saveCatalogPackage(tx, actor.id, form);
          return "sacuvano";
        case "availability":
          await setCatalogAvailability(tx, actor.id, form);
          return "ponuda";
        case "restore":
          await restoreCatalogValue(tx, actor.id, form);
          return "vraceno";
        default:
          throw new CatalogError("Nepoznata radnja.");
      }
    }, { isolationLevel: "Serializable", timeout: 15000 });
  } catch (error) {
    if (error instanceof CatalogError) return error.message;
    const code = error && typeof error === "object" && "code" in error ? error.code : null;
    if (code === "P2002") return "Već postoji paket sa tom šifrom i datumom.";
    if (code === "P2034" || code === "P2025") return "Podaci su izmijenjeni. Osvježite stranicu.";
    return "Promjena nije sačuvana. Provjerite podatke i pokušajte ponovo.";
  }
  revalidatePath("/admin/pretplate");
  redirect("/admin/pretplate?poruka=" + result + (result === "vraceno" ? "&tab=agencije" : ""));
}
