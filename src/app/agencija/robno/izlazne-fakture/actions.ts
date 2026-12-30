"use server";

import { journalTypeScope } from "@/lib/journal-type-scope";
import { currentRestriction, requireAccountingWrite } from "@/lib/accounting-write";
import { recoveryBlock, deferredAccounting } from "@/lib/fiscal-sale-subscription";
import { finishAdvanceAccounting } from "@/lib/advance-invoice-accounting";
import { AdvanceWorkflowError } from "@/lib/advance-invoice";
import { hasPermission, requirePermissionForUser } from "@/lib/permissions";
import { effectiveDefaultAccounts } from "@/lib/posting-template";


import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { accountOverrideTypes } from "@/lib/account-plan";
import { auditLogInTransaction } from "@/lib/audit";
import { AccountingReadOnly } from "@/lib/accounting-restriction";
import { prepareFiscalAutomation, completeFiscalAutomation, PostingError } from "@/lib/fiscal-invoice-automation";
import { inventoryModule } from "@/lib/inventory";
import { decimalToScaled, scaledToDecimal } from "@/lib/inventory-calculation";
import {
  formatJournalCode,
  journalStatuses,
  standardJournalTypes
} from "@/lib/journals";
import {
  isAccountingInvoice,
  isOrdinaryInvoice,
  outgoingInvoiceFiscalModes,
  buildOutgoingInvoicePostingLines,
  outgoingInvoicePostingScope,
  outgoingInvoiceStatuses
} from "@/lib/outgoing-invoice";
import {
  createOutgoingInvoiceDraft,
  fiscalizeOutgoingInvoiceDocument,
  OutgoingInvoiceServiceError,
  saveOutgoingInvoiceDraft as saveOutgoingInvoiceDraftService,
  updateOutgoingInvoiceDraftHeader
} from "@/lib/outgoing-invoice-service";
import { deleteOutgoingInvoiceDraftDocument } from "@/lib/outgoing-invoice-delete";
import { fiscalPrisma, prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";
import { getInventoryContext } from "../_shared";

function text(value: FormDataEntryValue | null) {
  return String(value ?? "").trim();
}

function detail(id: string, message: string): never {
  redirect(`/agencija/robno/izlazne-fakture/${id}?poruka=${message}`);
}

async function context(action: "create" | "update" | "post" | "delete", firmaId: string) {
  const [ctx, work] = await Promise.all([
    getInventoryContext(action, action !== "delete"),
    readWorkContext()
  ]);
  if (
    !ctx.allowed ||
    !ctx.firma ||
    !ctx.user.agencija_id ||
    ctx.firma.id !== firmaId ||
    !work.poslovnaGodinaId
  ) {
    redirect("/agencija/robno/izlazne-fakture?poruka=prava");
  }
  const ordinaryDraftOnly = (action === "create" || action === "update") &&
    !!await currentRestriction("ROBNO") &&
    !await hasPermission(ctx.user, { firmaId, modul: "fiskalizacija", akcija: "create" });
  const year = await prisma.poslovnaGodina.findFirst({
    where: { id: work.poslovnaGodinaId, firma_id: firmaId },
    select: { id: true, godina: true, zakljucena: true }
  });
  if (!year || year.zakljucena) {
    redirect("/agencija/robno/izlazne-fakture?poruka=zakljucana");
  }
  return { ...ctx, firma: ctx.firma, year, ordinaryDraftOnly };
}

function serviceContext(ctx: Awaited<ReturnType<typeof context>>) {
  return {
    agencijaId: ctx.user.agencija_id!,
    firmaId: ctx.firma.id,
    poslovnaGodinaId: ctx.year.id,
    userId: ctx.user.id,
    userName: ctx.user.korisnicko_ime
  };
}

function serviceErrorCode(error: unknown) {
  return error instanceof OutgoingInvoiceServiceError
    ? error.redirectCode
    : null;
}

export async function createOutgoingInvoice(formData: FormData) {
  const firmaId = text(formData.get("firma_id"));
  const ctx = await context("create", firmaId);
  try {
    const result = await createOutgoingInvoiceDraft({
      context: serviceContext(ctx),
      formData,
      options: { accountingMode: "CONFIGURED", partnerAccess: "AGENCY", ordinaryDraftOnly: ctx.ordinaryDraftOnly }
    });
    redirect(
      `/agencija/robno/izlazne-fakture/${result.invoiceId}?poruka=kreirana`
    );
  } catch (error) {
    const code = serviceErrorCode(error);
    if (code) {
      redirect(`/agencija/robno/nova-izlazna-faktura?${text(formData.get("vrsta_racuna")) === "ADVANCE" ? "tip=avans&" : ""}poruka=${code}`);
    }
    throw error;
  }
}

export async function saveOutgoingInvoiceDraft(formData: FormData) {
  const id = text(formData.get("faktura_id"));
  const firmaId = text(formData.get("firma_id"));
  const ctx = await context("update", firmaId);
  try {
    await saveOutgoingInvoiceDraftService({
      context: serviceContext(ctx),
      formData,
      options: { accountingMode: "CONFIGURED", partnerAccess: "AGENCY", ordinaryDraftOnly: ctx.ordinaryDraftOnly }
    });
  } catch (error) {
    const code = serviceErrorCode(error);
    if (code) detail(id, code);
    throw error;
  }
  revalidatePath(`/agencija/robno/izlazne-fakture/${id}`);
  detail(id, "sacuvana");
}

export async function updateOutgoingInvoiceHeader(formData: FormData) {
  const id = text(formData.get("faktura_id"));
  const firmaId = text(formData.get("firma_id"));
  const ctx = await context("update", firmaId);
  try {
    await updateOutgoingInvoiceDraftHeader({
      context: serviceContext(ctx),
      formData,
      options: { accountingMode: "CONFIGURED", partnerAccess: "AGENCY", ordinaryDraftOnly: ctx.ordinaryDraftOnly }
    });
  } catch (error) {
    const code = serviceErrorCode(error);
    if (code) detail(id, code);
    throw error;
  }
  revalidatePath(`/agencija/robno/izlazne-fakture/${id}`);
  detail(id, "zaglavlje");
}

export async function fiscalizeOutgoingInvoice(formData: FormData) {
  const id = text(formData.get("faktura_id"));
  const firmaId = text(formData.get("firma_id"));
  const ctx = await context("post", firmaId);
  await requirePermissionForUser(ctx.user, { firmaId, modul: "fiskalizacija", akcija: "post" });
  try {
    const result = await fiscalizeOutgoingInvoiceDocument({
      context: serviceContext(ctx),
      formData,
      options: { accountingMode: "CONFIGURED", partnerAccess: "AGENCY" }
    });
    if (result.status === "reviewed") detail(id, "provjereno&razmjena=" + encodeURIComponent(result.retryExchangeId));
    if (result.status === "pending") detail(id, "fiskalizacija_u_toku");
    if (result.status === "failed") detail(id, "fiskalizacija_greska");
  } catch (error) {
    const code = serviceErrorCode(error);
    if (code) detail(id, code);
    throw error;
  }
  return finalizeOutgoingInvoice(formData);
}

async function resolveAccount(
  tx: Prisma.TransactionClient,
  firmaId: string,
  code: string
) {
  const existing = await tx.firmaKonto.findUnique({
    where: { firma_id_sifra: { firma_id: firmaId, sifra: code } }
  });
  if (existing) {
    return existing.aktivan &&
      existing.override_type !== accountOverrideTypes.deactivated &&
      (existing.tip_konta === "analiticko" && existing.sifra.trim().length >= 4)
      ? existing
      : null;
  }
  const base = await tx.konto.findFirst({
    where: { sifra: code, aktivan: true, tip_konta: "analiticko" }
  });
  if (!base) return null;
  return tx.firmaKonto.create({
    data: {
      firma_id: firmaId,
      konto_id: base.id,
      sifra: base.sifra,
      naziv: base.naziv,
      tip_konta: base.tip_konta,
      analitika_obavezna: base.analitika_obavezna,
      sinteticki_konto: base.sinteticki_konto,
      normalni_saldo: base.normalni_saldo,
      koristi_radnu_jedinicu: base.koristi_radnu_jedinicu,
      override_type: accountOverrideTypes.baseLink,
      aktivan: true
    }
  });
}

export async function finalizeOutgoingInvoice(formData: FormData) {
  const id = text(formData.get("faktura_id"));
  const firmaId = text(formData.get("firma_id"));
  const ctx = await context("post", firmaId);
  if (await currentRestriction("IZLAZNI_RACUNI", "NALOZI")) detail(id, "pretplata");
  const advance = await prisma.fiskalniIzlazniRacun.findFirst({where:{id,firma_id:firmaId,agencija_id:ctx.user.agencija_id!,poslovna_godina_id:ctx.year.id,vrsta_racuna:"ADVANCE",is_deleted:false},select:{id:true}});
  if (advance) {
    let code:string|null=null;
    try { await finishAdvanceAccounting(serviceContext(ctx),id); }
    catch(error) { if(error instanceof AdvanceWorkflowError) code=error.message; else throw error; }
    revalidatePath(`/agencija/robno/izlazne-fakture/${id}`);
    revalidatePath("/agencija/robno/avansni-racuni");
    if(code) redirect(`/agencija/robno/izlazne-fakture/${id}?avans_poruka=${encodeURIComponent(code)}`);
    detail(id,"avans_knjizen");
  }
  // The sale owns the stock movement. Journal and KIF writes still require accounting access.
  let confirmedFiscalInvoice = false;
  const result = await fiscalPrisma.$transaction(async (tx) => {
    // Serialize monthly numbering with manual KIF import. No fiscal API calls in this transaction.
    await tx.$queryRaw`SELECT id FROM firme WHERE id=${firmaId}::uuid AND agencija_id=${ctx.user.agencija_id}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${ctx.year.id}::uuid AND firma_id=${firmaId}::uuid FOR UPDATE`;
    await tx.$executeRaw(
      Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${`outgoing-invoice:${id}`}))`
    );
    const invoice = await tx.fiskalniIzlazniRacun.findFirst({
      where: {
        id,
        agencija_id: ctx.user.agencija_id!,
        firma_id: firmaId,
        poslovna_godina_id: ctx.year.id,
        document_type: "INVOICE",
        sales_channel: "OFFICE",
        OR: [
          { status: outgoingInvoiceStatuses.draft },
          { status: "FINALIZED", fiscal_status: "Fiscalized", kif_status: { in: [deferredAccounting, "ACCOUNTING_PENDING"] } }
        ],
        is_deleted: false
      },
      include: { stavke: true, magacin: true, pos_kif_membership: true,
        firma: { select: { fiscalCompanyLink: { select: { fiscal_api_company_id: true } } } }
      }
    });
    if (!invoice) return { ok: false as const, reason: "nije_nacrt" };
    if (invoice.fiskalizacija_rezim !== outgoingInvoiceFiscalModes.summa) {
      if (!isOrdinaryInvoice(invoice)) await requireAccountingWrite("ROBNO");
      else if (!isAccountingInvoice(invoice)) return { ok: false as const, reason: "fiskalizacija_obavezna" };
      await requirePermissionForUser(ctx.user, { firmaId, modul: "nalozi", akcija: "create" });
    }
    if (invoice.vrsta_racuna === "ADVANCE") return { ok: false as const, reason: "Avans se završava fiskalizacijom, bez robnog knjiženja." };
    if (
      invoice.fiskalizacija_rezim === outgoingInvoiceFiscalModes.summa &&
      invoice.fiscal_status !== "Fiscalized"
    ) {
      return { ok: false as const, reason: "fiskalizacija_obavezna" };
    }
    if (invoice.fiskalizacija_rezim === outgoingInvoiceFiscalModes.summa) {
      confirmedFiscalInvoice = true;
      if (invoice.kif_status === "NOT_REQUIRED" || invoice.pos_kif_membership) return { ok: false as const, reason: "povezan" };
    }
    const blocked = await recoveryBlock(tx, serviceContext(ctx), invoice);
    if (blocked) return { ok: false as const, reason: blocked };
    if (!invoice.stavke.length) {
      return { ok: false as const, reason: "stavke" };
    }
    const plan = await prepareFiscalAutomation(tx, invoice, ctx.user);
    const goods = invoice.stavke.filter((line) => !line.usluga);
    if (goods.length && invoice.status !== "FINALIZED" &&
        (!invoice.magacin || invoice.magacin.agencija_id !== ctx.user.agencija_id ||
         invoice.magacin.firma_id !== firmaId || invoice.magacin.is_deleted || !invoice.magacin.aktivan)) {
      return { ok: false as const, reason: "magacin_obavezan" };
    }
    const [settings, journalType] = await Promise.all([
      effectiveDefaultAccounts(tx, {
        where: {
          firma_id: firmaId,
          dokument_tip: outgoingInvoicePostingScope.documentType,
          podvrsta: outgoingInvoicePostingScope.subtype
        }
      }),
      tx.vrstaNaloga.findFirst({
        where: {
          sifra: standardJournalTypes[2][0],
          aktivan: true,
          ...journalTypeScope(ctx.user.agencija_id, firmaId)
        },
        select: { id: true, prefiks: true }
      })
    ]);
    if (!journalType) {
      return { ok: false as const, reason: "vrsta_naloga" };
    }

    let cogs = BigInt(0);
    for (const line of goods) {
      // Fiscal-only finalization already moved the stock. Reuse its cost snapshot.
      if (invoice.status === "FINALIZED") {
        if (line.nabavna_vrijednost == null) throw new PostingError(`nabavna:${line.naziv_artikla}`);
        cogs += decimalToScaled(line.nabavna_vrijednost, 2);
        continue;
      }
      await tx.$queryRaw`SELECT "id" FROM "stanja_zaliha" WHERE "firma_id"=${firmaId}::uuid AND "poslovna_godina_id"=${ctx.year.id}::uuid AND "magacin_id"=${invoice.magacin_id}::uuid AND "artikal_id"=${line.artikal_id}::uuid FOR UPDATE`;
      const state = await tx.stanjeZaliha.findUnique({
        where: {
          firma_id_poslovna_godina_id_magacin_id_artikal_id: {
            firma_id: firmaId,
            poslovna_godina_id: ctx.year.id,
            magacin_id: invoice.magacin_id!,
            artikal_id: line.artikal_id
          }
        }
      });
      const quantity = decimalToScaled(line.kolicina, 3);
      const available = decimalToScaled(state?.kolicina ?? 0, 3);
      const allowNegative =
        invoice.magacin?.dozvoli_negativan_lager ??
        ctx.firma.dozvoli_negativan_lager;
      if (!allowNegative && available < quantity) {
        throw new PostingError(`lager:${line.naziv_artikla}:${Number(available) / 1000}`);
      }
      const unitCost = decimalToScaled(
        state?.prosjecna_nabavna_cijena ?? 0,
        4
      );
      if (unitCost <= BigInt(0)) {
        throw new PostingError(`nabavna:${line.naziv_artikla}`);
      }
      const lineCost =
        (quantity * unitCost + BigInt(50000)) / BigInt(100000);
      cogs += lineCost;
      const newQuantity = available - quantity;
      const oldValue = decimalToScaled(state?.nabavna_vrijednost ?? 0, 2);
      const newValue = oldValue - lineCost;
      const lineBase = decimalToScaled(line.osnovica, 2);
      const priceDifference = lineBase > lineCost ? lineBase - lineCost : BigInt(0);

      if (state) {
        await tx.stanjeZaliha.update({
          where: { id: state.id },
          data: {
            kolicina: scaledToDecimal(newQuantity, 3),
            nabavna_vrijednost: scaledToDecimal(newValue, 2),
            maloprodajna_vrijednost: { decrement: line.ukupno_sa_pdv },
            razlika_u_cijeni: {
              decrement: scaledToDecimal(priceDifference, 2)
            },
            ukalkulisani_pdv: { decrement: line.pdv_iznos }
          }
        });
      } else {
        await tx.stanjeZaliha.create({
          data: {
            agencija_id: ctx.user.agencija_id!,
            firma_id: firmaId,
            poslovna_godina_id: ctx.year.id,
            magacin_id: invoice.magacin_id!,
            artikal_id: line.artikal_id,
            kolicina: scaledToDecimal(newQuantity, 3),
            prosjecna_nabavna_cijena: scaledToDecimal(unitCost, 4),
            nabavna_vrijednost: scaledToDecimal(newValue, 2)
          }
        });
      }
      await tx.stavkaIzlazneFakture.update({
        where: { id: line.id },
        data: {
          jedinicna_nabavna_cijena: scaledToDecimal(unitCost, 4),
          nabavna_vrijednost: scaledToDecimal(lineCost, 2),
          updated_by: ctx.user.id
        }
      });
      await tx.prometZaliha.create({
        data: {
          agencija_id: ctx.user.agencija_id!,
          firma_id: firmaId,
          poslovna_godina_id: ctx.year.id,
          magacin_id: invoice.magacin_id!,
          artikal_id: line.artikal_id,
          tip_dokumenta: "OUTGOING_INVOICE",
          dokument_id: invoice.id,
          stavka_dokumenta_id: line.id,
          datum_prometa: invoice.datum_prometa,
          smjer: "OUT",
          kolicina: line.kolicina,
          jedinicna_nabavna_cijena: scaledToDecimal(unitCost, 4),
          nabavna_vrijednost: scaledToDecimal(lineCost, 2),
          prodajna_cijena_sa_pdv: line.jedinicna_cijena_sa_pdv,
          prodajna_vrijednost: line.ukupno_sa_pdv,
          prosjecna_cijena_nakon: scaledToDecimal(unitCost, 4),
          kolicina_nakon: scaledToDecimal(newQuantity, 3),
          created_by: ctx.user.id
        }
      });
    }

    const postingLines = buildOutgoingInvoicePostingLines({settings, lines: invoice.stavke,
      gross: decimalToScaled(invoice.ukupno_sa_pdv, 2), cogs});
    if (!postingLines) throw new PostingError("podesavanja");
    const debit = postingLines
      .filter((line) => line.direction === "D")
      .reduce((sum, line) => sum + line.amount, BigInt(0));
    const credit = postingLines
      .filter((line) => line.direction === "P")
      .reduce((sum, line) => sum + line.amount, BigInt(0));
    if (debit !== credit) throw new PostingError("balans");

    const lastJournal = await tx.nalog.findFirst({
      where: {
        firma_id: firmaId,
        poslovna_godina_id: ctx.year.id,
        vrsta_naloga_id: journalType.id
      },
      orderBy: { broj: "desc" },
      select: { broj: true }
    });
    const number = (lastJournal?.broj ?? 0) + 1;
    const journal = await tx.nalog.create({
      data: {
        agencija_id: ctx.user.agencija_id!,
        firma_id: firmaId,
        poslovna_godina_id: ctx.year.id,
        poslovna_jedinica_id: invoice.poslovna_jedinica_id,
        vrsta_naloga_id: journalType.id,
        broj: number,
        sifra: formatJournalCode(journalType.prefiks, ctx.year.godina, number),
        datum: invoice.datum_racuna,
        opis: `Izlazna faktura ${invoice.interni_broj}`,
        status: journalStatuses.draft,
        source_type: "OUTGOING_INVOICE",
        source_module: "agencija.robno.izlazne-fakture",
        izvorni_dokument_id: invoice.id,
        kreirao_korisnik_id: ctx.user.id,
        created_by: ctx.user.id,
        updated_by: ctx.user.id
      }
    });
    let order = 1;
    for (const line of postingLines) {
      const account = await resolveAccount(tx, firmaId, line.code);
      if (!account) throw new PostingError("konto");
      await tx.stavkaNaloga.create({
        data: {
          nalog_id: journal.id,
          konto_id: account.id,
          komitent_id: account.analitika_obavezna ? invoice.kupac_id : null,
          poslovna_jedinica_id: invoice.poslovna_jedinica_id,
          duguje:
            line.direction === "D" ? scaledToDecimal(line.amount, 2) : "0.00",
          potrazuje:
            line.direction === "P" ? scaledToDecimal(line.amount, 2) : "0.00",
          opis: `Faktura ${invoice.interni_broj}`,
          broj_dokumenta: invoice.broj_racuna,
          datum_dokumenta: invoice.datum_racuna,
          datum_valute: invoice.datum_valute,
          redni_broj: order++,
          created_by: ctx.user.id,
          updated_by: ctx.user.id
        }
      });
    }

    const taxGroups = new Map<
      string,
      {
        code: string;
        name: string;
        percent: Prisma.Decimal;
        base: bigint;
        vat: bigint;
        total: bigint;
      }
    >();
    for (const line of invoice.stavke) {
      const group = taxGroups.get(line.pdv_stopa_sifra) ?? {
        code: line.pdv_stopa_sifra,
        name: line.pdv_stopa_naziv,
        percent: line.pdv_stopa_procenat,
        base: BigInt(0),
        vat: BigInt(0),
        total: BigInt(0)
      };
      group.base += decimalToScaled(line.osnovica, 2);
      group.vat += decimalToScaled(line.pdv_iznos, 2);
      group.total += decimalToScaled(line.ukupno_sa_pdv, 2);
      taxGroups.set(line.pdv_stopa_sifra, group);
    }
    await tx.fiskalniIzlazniRacunPorez.deleteMany({
      where: { fiskalni_izlazni_racun_id: invoice.id }
    });
    await tx.fiskalniIzlazniRacunPorez.createMany({
      data: [...taxGroups.values()].map((group) => ({
        fiskalni_izlazni_racun_id: invoice.id,
        vat_rate_code: group.code,
        vat_rate_name: group.name,
        vat_rate_percent: group.percent,
        tax_base: scaledToDecimal(group.base, 2),
        output_vat_amount: scaledToDecimal(group.vat, 2),
        total_with_vat: scaledToDecimal(group.total, 2),
        created_by: ctx.user.id
      }))
    });
    const saved = await tx.fiskalniIzlazniRacun.update({
      where: { id: invoice.id, firma_id: firmaId, agencija_id: ctx.user.agencija_id!,
        poslovna_godina_id: ctx.year.id, AND: [{ nalog_id: null, kif_entry_id: null }] },
      include: { poreske_stavke: true },
      data: {
        status: outgoingInvoiceStatuses.waitingKif,
        kif_status: "WAITING_KIF",
        nalog_id: journal.id,
        posted_at: new Date(),
        posted_by: ctx.user.id,
        updated_by: ctx.user.id
      }
    });
    const kifEntryId = plan ? await completeFiscalAutomation(tx, plan, ctx.user, saved) : null;
    const completed = { ok: true as const, journal: journal.sifra, posted: !!plan?.post, kifEntryId };
    await auditLogInTransaction(tx, {
      korisnikId: ctx.user.id, agencijaId: ctx.user.agencija_id, firmaId, modul: inventoryModule,
      akcija: "finalize_outgoing_invoice", tipEntiteta: "FiskalniIzlazniRacun", entitetId: id,
      novaVrijednost: completed
    });
    return completed;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30000 }).catch((error: unknown) => {
    if (error instanceof PostingError) return { ok: false as const, reason: error.message };
    if (error instanceof AccountingReadOnly) return { ok: false as const, reason: "pretplata" };
    if (error instanceof Error && "code" in error && ["P2034", "P2002", "P2025", "P2028"].includes(String(error.code)))
      return { ok: false as const, reason: "auto_provjera" };
    if (confirmedFiscalInvoice) {
      // The external confirmation is durable. Do not show a failed sale or expose SQL details.
      console.error("outgoing_invoice_accounting_failed", id, error instanceof Error ? error.name : "unknown");
      return { ok: false as const, reason: "auto_obrada" };
    }
    throw error;
  });

  revalidatePath("/agencija/robno/izlazne-fakture", "layout");
  if (!result.ok) detail(id, result.reason);
  revalidatePath("/agencija/nalozi", "layout");
  revalidatePath("/agencija/racuni", "layout");
  if (result.posted) revalidatePath("/agencija/izvjestaji", "layout");
  revalidatePath("/agencija");
  detail(id, `zavrsena:${result.journal}`);
}

export async function deleteOutgoingInvoiceDraft(formData: FormData) {
  await requireAccountingWrite("ROBNO");
  const ctx = await context("delete", text(formData.get("firma_id")));
  const id = text(formData.get("faktura_id"));
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) redirect("/agencija/robno/izlazne-fakture?poruka=nije_nacrt");
  const cancelUnsubmitted = text(formData.get("cancel_unsubmitted")) === id;
  if (cancelUnsubmitted && ctx.user.rola !== "admin_agencije") detail(id, "prava");
  const result = await deleteOutgoingInvoiceDraftDocument({ agencijaId: ctx.user.agencija_id!, firmaId: ctx.firma.id, yearId: ctx.year.id, userId: ctx.user.id }, id, cancelUnsubmitted);
  revalidatePath("/agencija/robno/izlazne-fakture");
  revalidatePath(`/agencija/robno/izlazne-fakture/${id}`);
  if (result !== "obrisana") detail(id, result);
  redirect("/agencija/robno/izlazne-fakture?poruka=obrisana");
}
