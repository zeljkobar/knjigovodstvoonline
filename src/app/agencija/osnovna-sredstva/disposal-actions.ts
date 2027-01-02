"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccountingWrite } from "@/lib/accounting-write";
import { requireAnyRole } from "@/lib/auth";
import { requirePermissionForUser } from "@/lib/permissions";
import { readWorkContext } from "@/lib/work-context";
import { prisma } from "@/lib/prisma";
import { fixedAssetContextMatches, parseFixedAssetDate, parseFixedAssetMoney } from "@/lib/fixed-assets";
import { reviewDisposal, saveDisposal, undoDisposal, type Selection } from "@/lib/fixed-assets-disposal";
import { postInvoiceBookInContext } from "@/lib/invoice-book-posting";

const text = (f: FormData, key: string) => String(f.get(key) ?? "").trim();
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const options = { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 60000 };
async function context(f: FormData, reversal = false) {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const work = await readWorkContext();
  if (!user.agencija_id || !work.firmaId || !work.poslovnaGodinaId || !fixedAssetContextMatches(f, work))
    throw Error("Promijenjena firma ili godina.");
  const firmaId = work.firmaId;
  await requirePermissionForUser(user, { firmaId, modul: "osnovna_sredstva", akcija: "post" });
  await requirePermissionForUser(user, { firmaId, modul: "osnovna_sredstva", akcija: reversal ? "update" : "view" });
  await requirePermissionForUser(user, { firmaId, modul: "nalozi", akcija: "post" });
  const invoice = text(f, "racun");
  const scope = { agencija_id: user.agencija_id, firma_id: firmaId, poslovna_godina_id: work.poslovnaGodinaId };
  const sale = reversal
    ? (
        await prisma.osIsknjizenje.findFirstOrThrow({
          where: { ...scope, id: text(f, "dokument") },
          select: { kif_entry_id: true },
        })
      ).kif_entry_id
    : invoice;
  await requireAccountingWrite("OSNOVNA_SREDSTVA", "NALOZI", ...(sale ? ["IZLAZNI_RACUNI" as const] : []));
  if (sale) await requirePermissionForUser(user, { firmaId, modul: "izlazni_racuni", akcija: "view" });
  return { scope, user };
}
function selection(f: FormData): Selection {
  const date = parseFixedAssetDate(f.get("datum")),
    invoiceId = text(f, "racun") || null;
  const ids = f.getAll("sredstvo").map(String),
    prices = f.getAll("cijena");
  if (
    !date ||
    (invoiceId && !uuid.test(invoiceId)) ||
    !ids.includes(text(f, "kartica")) ||
    ids.some((i) => !uuid.test(i)) ||
    (invoiceId && prices.length !== ids.length)
  )
    throw Error("Provjerite datum, izabrana sredstva i cijene.");
  const cards = ids.map((id, i) => ({ id, price: invoiceId ? (parseFixedAssetMoney(prices[i]) ?? -1) : 0 }));
  const revenue: Record<string, number> = {};
  for (const [k, v] of f) if (/^prihod_\d+$/.test(k) && v) revenue[k.slice(7)] = parseFixedAssetMoney(v) ?? -1;
  return { date, invoiceId, cards, revenue, committee: text(f, "komisija"), reason: text(f, "razlog") };
}
function message(e: unknown) {
  if (e instanceof Prisma.PrismaClientKnownRequestError || e instanceof Prisma.PrismaClientValidationError)
    return "Podaci su izmijenjeni ili je veza već evidentirana. Osvježite pregled.";
  return e instanceof Error ? e.message : "Isknjiženje nije uspjelo.";
}
export async function previewDisposal(f: FormData) {
  const { scope } = await context(f);
  try {
    const s = selection(f);
    const { revision, record } = await prisma.$transaction((tx) => reviewDisposal(tx, scope, s), options);
    return { revision, record };
  } catch (e) {
    return { error: message(e) };
  }
}
export async function confirmDisposal(f: FormData) {
  const { user, scope } = await context(f);
  const base = "/agencija/osnovna-sredstva/" + encodeURIComponent(text(f, "kartica")) + "/prodaja";
  let id = "";
  try {
    const s = selection(f),
      revision = text(f, "revizija");
    const upload = f.get("ugovor");
    let file: Uint8Array<ArrayBuffer> | null = null;
    if (upload && typeof upload !== "string" && upload.size) {
      if (upload.size > 900000) throw Error("PDF ugovora može imati najviše 900 kB.");
      file = new Uint8Array(await upload.arrayBuffer());
      if (Buffer.from(file.subarray(0, 5)).toString() !== "%PDF-") throw Error("Priložite ugovor kao PDF.");
    }
    const invoice = s.invoiceId
      ? await prisma.kifEntry.findFirstOrThrow({
          where: { ...scope, id: s.invoiceId, is_deleted: false },
          select: { journal_id: true, kif_book_id: true },
        })
      : null;
    if (invoice && !invoice.journal_id && invoice.kif_book_id) {
      const result = await postInvoiceBookInContext(
        {
          documentType: "KIF",
          bookId: invoice.kif_book_id,
          entryIds: [s.invoiceId!],
          finalize: true,
          assetSale: async (tx, journalId, entryId, lines) => {
            if (entryId !== s.invoiceId) throw Error("Pogrešan račun.");
            const saved = await saveDisposal(tx, scope, user.id, s, revision, file, { journalId, lines });
            id = saved.id;
            return saved.directLines;
          },
        },
        { agencyId: scope.agencija_id, userId: user.id, companyId: scope.firma_id, yearId: scope.poslovna_godina_id },
      );
      if (!result.ok || !id)
        throw Error(
          !result.ok && result.reason === "knjizenje_rucni_nacrt"
            ? "Prvo završite postojeći nacrt KIF naloga."
            : "KIF nije proknjižen. Provjerite prava, period i šemu.",
        );
    } else id = (await prisma.$transaction((tx) => saveDisposal(tx, scope, user.id, s, revision, file), options)).id;
  } catch (e) {
    redirect(base + "?greska=" + encodeURIComponent(message(e)));
  }
  revalidatePath("/agencija", "layout");
  redirect(base + "?zapisnik=" + id);
}
export async function cancelDisposal(f: FormData) {
  const { scope, user } = await context(f, true);
  const path = "/agencija/osnovna-sredstva/" + encodeURIComponent(text(f, "kartica")) + "/prodaja";
  try {
    await prisma.$transaction(
      (tx) => undoDisposal(tx, scope, user.id, text(f, "dokument"), text(f, "razlog")),
      options,
    );
  } catch (e) {
    redirect(path + "?greska=" + encodeURIComponent(message(e)));
  }
  revalidatePath("/agencija", "layout");
  redirect(path + "?ponisteno=1");
}
