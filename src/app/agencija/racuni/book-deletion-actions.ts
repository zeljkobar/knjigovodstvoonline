"use server";

import { revalidatePath } from "next/cache";
import { requireAccountingWrite } from "@/lib/accounting-write";
import { requireAnyRole } from "@/lib/auth";
import { uuidPattern } from "@/lib/dokumentacija";
import { BookDeletionError, processBookDeletion, type BookDeletionPreview } from "@/lib/invoice-book-deletion";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";

type Kind = "KIF" | "KUF";
type Response = { preview: BookDeletionPreview } | { error: string };

async function run(kind: Kind, bookId: string, confirmation?: { revision: string; reason: string }): Promise<Response> {
  if ((kind !== "KIF" && kind !== "KUF") || typeof bookId !== "string" || !uuidPattern.test(bookId)) {
    return { error: "Neispravna oznaka knjige." };
  }
  await requireAccountingWrite(kind === "KIF" ? "IZLAZNI_RACUNI" : "ULAZNI_RACUNI");
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const { firmaId, poslovnaGodinaId } = await readWorkContext();
  if (!user.agencija_id || !firmaId || !poslovnaGodinaId) return { error: "Izaberite firmu i poslovnu godinu." };
  const scope = { agencija_id: user.agencija_id, firma_id: firmaId, poslovna_godina_id: poslovnaGodinaId };
  try {
    const preview = await prisma.$transaction(
      tx => processBookDeletion(tx, { kind, bookId, user, scope }, confirmation),
      // On confirmation, read the latest committed rows after waiting for the write locks.
      { isolationLevel: confirmation ? "ReadCommitted" : "RepeatableRead", timeout: 30000 }
    );
    return { preview };
  } catch (error) {
    if (error instanceof BookDeletionError) return { error: error.message };
    if ((error as { code?: string }).code === "P2034") return { error: "Podaci su upravo izmijenjeni. Ponovo otvorite potvrdu." };
    if (error instanceof Error && error.message.includes("PDV period je zaključan")) return { error: "PDV period je zaključan." };
    return { error: "Knjiga nije obrisana. Osvježite pregled i provjerite povezane dokumente." };
  }
}

export async function previewBookDeletion(kind: Kind, bookId: string) {
  return run(kind, bookId);
}

export async function deleteInvoiceBook(kind: Kind, bookId: string, form: FormData) {
  const revision = form.get("revision");
  const reason = form.get("reason");
  if (form.get("confirmed") !== "yes" || typeof revision !== "string" || !revision ||
      typeof reason !== "string" || !reason.trim() || reason.length > 1000) {
    return { error: "Potvrdite brisanje i unesite razlog do 1000 znakova." };
  }
  const result = await run(kind, bookId, { revision, reason });
  if ("error" in result) return result;
  for (const moduleName of ["racuni", "nalozi", "pdv", "izvjestaji", "izvodi"]) {
    revalidatePath(`/agencija/${moduleName}`, "layout");
  }
  if (result.preview.fiscalCount) {
    revalidatePath("/agencija");
    revalidatePath("/agencija/robno/izlazne-fakture", "layout");
    revalidatePath("/portal/fakture", "layout");
  }
  return { success: true };
}
