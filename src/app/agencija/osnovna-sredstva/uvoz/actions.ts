"use server";
import { Prisma } from "@prisma/client";
import { requireAccountingWrite } from "@/lib/accounting-write";
import { requireAnyRole } from "@/lib/auth";
import { requirePermissionForUser } from "@/lib/permissions";
import { readWorkContext } from "@/lib/work-context";
import { prisma } from "@/lib/prisma";
import { importAssetOpening } from "@/lib/fixed-assets-opening";
import { fixedAssetContextMatches } from "@/lib/fixed-assets";
import { revalidatePath } from "next/cache";
export async function openingAssets(f: FormData) {
  await requireAccountingWrite("OSNOVNA_SREDSTVA");
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]),
    ctx = await readWorkContext();
  if (!user.agencija_id || !ctx.firmaId || !ctx.poslovnaGodinaId || !fixedAssetContextMatches(f, ctx))
    return { error: "Provjerite radni kontekst." };
  for (const akcija of ["view", "create", "post"] as const)
    await requirePermissionForUser(user, { firmaId: ctx.firmaId, modul: "osnovna_sredstva", akcija });
  await requirePermissionForUser(user, { firmaId: ctx.firmaId, modul: "nalozi", akcija: "view" });
  const scope = { agencija_id: user.agencija_id, firma_id: ctx.firmaId, poslovna_godina_id: ctx.poslovnaGodinaId };
  const file = f.get("excel");
  if (!file || typeof file === "string" || file.size > 900000) return { error: "Priložite Excel do 900 kB." };
  const confirm = f.has("revizija") ? String(f.get("revizija")) : undefined;
  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    const result = await prisma.$transaction((tx) => importAssetOpening(tx, scope, user.id, bytes, confirm), {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      timeout: 120000,
    });
    if (confirm) revalidatePath("/agencija/osnovna-sredstva", "layout");
    return { ...result, done: !!confirm };
  } catch (e) {
    return {
      error:
        e instanceof Error && !e.name.startsWith("Prisma")
          ? e.message
          : "Uvoz nije sačuvan. Provjerite datoteku i postojeće kartice.",
    };
  }
}
