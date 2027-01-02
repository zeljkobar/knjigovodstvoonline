"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAccountingWrite } from "@/lib/accounting-write";
import { requireAccountingAgency } from "@/lib/accounting-restriction";
import { requireAnyRole } from "@/lib/auth";
import { auditLogInTransaction, auditRequestMetadata } from "@/lib/audit";
import { readWorkContext } from "@/lib/work-context";
import { hasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { inventoryLedgerAccount } from "@/lib/chart-period";
import { journalTypeScope } from "@/lib/journal-type-scope";
import { formatJournalCode } from "@/lib/journals";
import { postJournalInTransaction } from "@/lib/post-journal";
import { StockError, stockYear, stockPreview, checkStockDate } from "@/lib/stock-ledger";
import { calculateSettlement, settlementKinds } from "@/lib/stock-settlement";

const path = "/agencija/zavrsni-racun/obracun-zaliha";

export async function saveStock(form: FormData) {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const { firmaId, poslovnaGodinaId } = await readWorkContext();
  const agency = user.agencija_id;
  const text = (key: string) => String(form.get(key) ?? "").trim();
  if (
    !agency ||
    !firmaId ||
    !poslovnaGodinaId ||
    firmaId !== text("firm") ||
    poslovnaGodinaId !== text("year")
  )
    redirect(path + "?poruka=kontekst");
  await requireAccountingWrite("ZAVRSNI_RACUN", "NALOZI");
  const scope = { agencija_id: agency, firma_id: firmaId, poslovna_godina_id: poslovnaGodinaId };
  const action = text("action");
  const kind = text("kind") === "STOCK_WHOLESALE" ? "STOCK_WHOLESALE" : "STOCK_RETAIL";
  const metadata = await auditRequestMetadata();
  const params = new URLSearchParams({ kind, start: text("start"), end: text("end") });
  try {
    await prisma.$transaction(
      async (tx) => {
        await requireAccountingAgency(tx, agency, firmaId, "ZAVRSNI_RACUN", "NALOZI");
        const permitted = (akcija: "view" | "create" | "post" | "delete" | "update") =>
          hasPermission(user, { firmaId, modul: "nalozi", akcija }, tx);
        if (
          !(await hasPermission(user, { firmaId, modul: "zavrsni_racun", akcija: "manage" }, tx)) ||
          !(await permitted("view")) ||
          (action === "post" && (!(await permitted("create")) || !(await permitted("post")))) ||
          (action === "cancel" && (!(await permitted("delete")) || !(await permitted("update"))))
        )
          throw new StockError("Nemate pravo na ovu radnju.");
        await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${poslovnaGodinaId}::uuid AND firma_id=${firmaId}::uuid FOR UPDATE`;
        const year = await stockYear(tx, scope);
        if (year.zakljucena) throw new StockError("Godina je zaključana.");
        const audit = { korisnikId: user.id, agencijaId: agency, firmaId, modul: "zavrsni_racun" };
        if (action === "mode") {
          if (!["periodic", "automatic"].includes(text("mode"))) throw new StockError("Provjerite režim.");
          const periodicno_razduzenje = text("mode") === "periodic";
          if (periodicno_razduzenje === year.periodicno_razduzenje) return;
          if (
            (await tx.nalog.findFirst({
              where: {
                ...scope,
                is_deleted: false,
                OR: [{ razduzenje_od: { not: null } }, { source_type: "FINAL_ACCOUNT", status: "POSTED" }],
              },
            })) ||
            (await tx.otpisRobe.findFirst({where:{...scope,is_deleted:false,magacin_id:null}})) ||
            (await tx.popisRobe.findFirst({where:{...scope,is_deleted:false,magacin_id:null}})) ||
            (await tx.prenosRobe.findFirst({where:{...scope,is_deleted:false,izvorni_magacin_id:null}})) ||
            (await tx.nivelacijaCijena.findFirst({where:{...scope,is_deleted:false,vrsta:"FINANCIAL"}})) ||
            (await tx.prometZaliha.findFirst({
              where: {
                ...scope,
                tip_dokumenta: {
                  in: ["POS_SALE", "POS_RETURN", "OUTGOING_INVOICE", "OUTGOING_INVOICE_STORNO"],
                },
              },
            })) ||
            (await tx.fiskalniIzlazniRacun.findFirst({
              where: {
                ...scope,
                is_deleted: false,
                OR: [{ status: { not: "DRAFT" } }, { fiscal_status: "FiscalizationPending" }],
                stavke: { some: { usluga: false, artikal: { prati_zalihe: true } } },
              },
            }))
          )
            throw new StockError(
              "Režim se ne može promijeniti poslije prodaje robe, zbirne nivelacije, zbirnog prenosa, popisa, otpisa ili obračuna u ovoj godini.",
            );
          await tx.poslovnaGodina.update({
            where: { id: poslovnaGodinaId },
            data: { periodicno_razduzenje },
          });
          await auditLogInTransaction(
            tx,
            {
              ...audit,
              akcija: "rezim_zaliha",
              tipEntiteta: "PoslovnaGodina",
              entitetId: poslovnaGodinaId,
              staraVrijednost: { periodicno_razduzenje: year.periodicno_razduzenje },
              novaVrijednost: { periodicno_razduzenje },
            },
            metadata,
          );
          return;
        }
        if (!year.periodicno_razduzenje || kind !== text("kind"))
          throw new StockError("Provjerite vrstu obračuna.");
        if (action === "cancel") {
          const last = await tx.nalog.findFirst({
            where: { ...scope, source_type: kind, status: "POSTED", is_deleted: false },
            orderBy: { datum: "desc" },
            include: { stavke: true },
          });
          const reason = text("reason");
          if (!last || last.id !== text("id") || !reason || reason.length > 300)
            throw new StockError("Poništava se posljednji obračun iste vrste uz razlog.");
          await checkStockDate(tx, scope, last.datum);
          await tx.nalog.update({
            where: { id: last.id, ...scope, is_deleted: false, status: "POSTED" },
            data: {
              status: "DELETED",
              is_deleted: true,
              deleted_at: new Date(),
              deleted_by: user.id,
              delete_reason: reason,
              updated_by: user.id,
            },
          });
          await auditLogInTransaction(
            tx,
            {
              ...audit,
              akcija: "ponisti_razduzenje",
              tipEntiteta: "Nalog",
              entitetId: last.id,
              staraVrijednost: last,
              novaVrijednost: { reason },
            },
            metadata,
          );
          return;
        }
        if (action !== "post") throw new StockError("Provjerite radnju.");
        const preview = await stockPreview(tx, scope, kind, Number(text("start")), Number(text("end")));
        if (preview.revision !== text("revision"))
          throw new StockError("Podaci su promijenjeni. Ponovo provjerite pregled.");
        const input = {
          sales: text("sales"),
          tax: text("tax"),
          closing: text("closing"),
          reason: text("reason"),
        };
        const result = calculateSettlement(preview.source, input);
        if (!result.lines || input.reason.length > 300)
          throw new StockError(result.error || "Provjerite napomenu.");
        const type = await tx.vrstaNaloga.findFirst({
          where: { ...journalTypeScope(agency, firmaId), sifra: "MANUAL", aktivan: true },
        });
        if (!type) throw new StockError("Nedostaje vrsta ručnog naloga.");
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"journal-number:" + firmaId + ":" + poslovnaGodinaId + ":" + type.id}))`;
        const last = await tx.nalog.aggregate({
          where: { firma_id: firmaId, poslovna_godina_id: poslovnaGodinaId, vrsta_naloga_id: type.id },
          _max: { broj: true },
        });
        const broj = (last._max.broj ?? 0) + 1;
        const opis =
          "Obračun zaliha · " +
          settlementKinds[kind] +
          " · " +
          Number(text("start")) +
          "–" +
          Number(text("end")) +
          "/" +
          year.godina;
        const rows = [];
        for (const line of result.lines) {
          const account = await inventoryLedgerAccount(tx, firmaId, line.code, preview.to);
          if (!account || account.koristi_radnu_jedinicu)
            throw new StockError("Provjerite konto " + line.code + " i obaveznu analitiku.");
          rows.push({
            konto_id: account.id,
            duguje: line.debit,
            potrazuje: line.credit,
            opis,
            redni_broj: rows.length + 1,
            created_by: user.id,
            updated_by: user.id,
            datum_dokumenta: preview.to,
          });
        }
        const journal = await tx.nalog.create({
          data: {
            ...scope,
            broj,
            opis,
            sifra: formatJournalCode(type.prefiks, year.godina, broj),
            source_type: kind,
            source_module: "STOCK_SETTLEMENT",
            status: "DRAFT",
            vrsta_naloga_id: type.id,
            datum: preview.to,
            razduzenje_od: preview.from,
            kreirao_korisnik_id: user.id,
            created_by: user.id,
            updated_by: user.id,
            stavke: { create: rows },
          },
        });
        const error = await postJournalInTransaction(
          tx,
          user,
          { ...scope, id: journal.id, is_deleted: false },
          poslovnaGodinaId,
        );
        if (error) throw new StockError("Nalog nije proknjižen. Provjerite period, konta i iznose.");
        await auditLogInTransaction(
          tx,
          {
            ...audit,
            akcija: "obracun_zaliha",
            tipEntiteta: "Nalog",
            entitetId: journal.id,
            novaVrijednost: { preview, input, result },
          },
          metadata,
        );
      },
      { isolationLevel: "Serializable", timeout: 20000 },
    );
    params.set("poruka", action);
  } catch (error) {
    if (error instanceof StockError) params.set("greska", error.message);
    else if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      ["P2034", "P2002"].includes(String(error.code))
    )
      params.set("poruka", "sukob");
    else throw error;
  }
  revalidatePath(path);
  revalidatePath("/agencija/nalozi", "layout");
  revalidatePath("/agencija/izvjestaji", "layout");
  redirect(path + "?" + params.toString());
}
