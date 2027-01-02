"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccountingWrite } from "@/lib/accounting-write";
import { requireAccountingAgency } from "@/lib/accounting-restriction";
import { auditLogInTransaction, auditRequestMetadata } from "@/lib/audit";
import { requireAnyRole } from "@/lib/auth";
import { parseScaledInteger } from "@/lib/inventory-calculation";
import {
  inventoryPriceAdjustmentNumber,
  financialRates,
  financialRows,
  money,
  cents,
} from "@/lib/inventory-price-adjustment";
import { fail, snapshot, postAdjustment, removeAdjustment } from "@/lib/price-adjustment-service";
import { checkStockDate, stockYear, StockError } from "@/lib/stock-ledger";
import { hasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";

const inventoryPath = "/agencija/robno/nivelacija";
const financialPath = "/agencija/zavrsni-racun/obracun-zaliha/nivelacija";
type Action = "create" | "header" | "add" | "update" | "remove" | "refresh" | "post" | "delete";
function go(path: string, message: string): never {
  redirect(path + (path.includes("?") ? "&poruka=" : "?poruka=") + encodeURIComponent(message));
}
function amount(raw: string) {
  if (!/^\d{1,12}([.,]\d{1,2})?$/.test(raw)) fail("Unesite iznos sa najviše dvije decimale, bez predznaka.");
  return parseScaledInteger(raw, 2)!;
}
function summary(form: FormData, payer: boolean) {
  const rows: { rate: number; gross: string }[] = [];
  for (const rate of financialRates) {
    for (const side of ["plus", "minus"]) {
      const key = side + "_" + rate;
      const raw = String(form.get(key) ?? "").trim();
      if (!raw) continue;
      const n = amount(raw);
      if (!n) continue;
      if ((!payer && rate !== 0) || form.getAll(key).length !== 1) fail("Provjerite PDV stope.");
      rows.push({ rate, gross: money(side === "minus" ? -n : n) });
    }
  }
  if (!rows.length) fail("Unesite povećanje ili sniženje za najmanje jednu stopu.");
  return rows;
}

async function mutate(form: FormData, action: Action) {
  const fromLedger = form.get("iz_obracuna") === "1";
  const listPath = fromLedger ? financialPath : inventoryPath;
  const link = (doc: string) => listPath + (fromLedger ? "?id=" : "/") + doc;
  if (fromLedger) await requireAccountingWrite("ZAVRSNI_RACUN", "NALOZI");
  else await requireAccountingWrite("ROBNO");
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const { firmaId, poslovnaGodinaId } = await readWorkContext();
  const text = (name: string) => String(form.get(name) ?? "").trim();
  const agency = user.agencija_id;
  if (!agency || !firmaId || !poslovnaGodinaId || firmaId !== text("firma_id")) go(listPath, "prava");
  const id = text("nivelacija_id");
  if (action !== "create" && !/^[a-f0-9-]{36}$/i.test(id)) go(listPath, "prava");
  const path = action === "create" ? listPath : link(id);
  const scope = { agencija_id: agency, firma_id: firmaId, poslovna_godina_id: poslovnaGodinaId };
  const metadata = await auditRequestMetadata();
  let result;
  try {
    result = await prisma.$transaction(
      async (tx) => {
        if (fromLedger) {
          await requireAccountingAgency(tx, agency, firmaId, "ZAVRSNI_RACUN", "NALOZI");
          if (
            !["create", "header", "post", "delete"].includes(action) ||
            (action === "create" && text("vrsta") !== "FINANCIAL") ||
            !(await hasPermission(user, { firmaId, modul: "zavrsni_racun", akcija: "manage" }, tx)) ||
            !(await hasPermission(user, { firmaId, modul: "nalozi", akcija: "view" }, tx))
          )
            fail("prava");
        } else await requireAccountingAgency(tx, agency, firmaId, "ROBNO");
        const permission = action === "create" || action === "post" || action === "delete" ? action : "update";
        if (
          !(await hasPermission(
            user,
            { firmaId, modul: fromLedger ? "nalozi" : "robno", akcija: permission },
            tx,
          )) ||
          (user.rola !== "admin_agencije" &&
            !(await tx.firma.findFirst({
              where: {
                id: firmaId,
                agencija_id: agency,
                korisnici: { some: { korisnik_id: user.id, is_deleted: false } },
              },
            })))
        )
          fail("prava");
        await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${poslovnaGodinaId}::uuid AND firma_id=${firmaId}::uuid FOR UPDATE`;
        const year = await stockYear(tx, scope);
        if (year.zakljucena) fail("zakljucana_godina");
        const payer = year.firma.pdv_obveznik;
        async function check(date: Date) {
          if (date < year.datum_od || date > year.datum_do) fail("datum_van_godine");
          await tx.$queryRaw`SELECT id FROM pdv_periodi WHERE firma_id=${firmaId}::uuid AND datum_od<=${date} AND datum_do>=${date} FOR UPDATE`;
          await checkStockDate(tx, scope, date);
        }
        async function audit(docId: string, before: unknown, after: unknown) {
          await auditLogInTransaction(
            tx,
            {
              korisnikId: user.id,
              agencijaId: agency,
              firmaId,
              modul: fromLedger ? "zavrsni_racun" : "robno",
              akcija: action + "_inventory_price_adjustment",
              tipEntiteta: "NivelacijaCijena",
              entitetId: docId,
              staraVrijednost: before,
              novaVrijednost: after,
            },
            metadata,
          );
        }
        const date = new Date(text("datum") + "T00:00:00Z");
        if (action === "create" || action === "header") {
          if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== text("datum"))
            fail("obavezna_polja");
          await check(date);
        }
        const header = { datum: date, napomena: text("napomena") || null, updated_by: user.id };
        if (action === "create") {
          const financial = text("vrsta") === "FINANCIAL";
          if (financial && (!year.periodicno_razduzenje || text("magacin_id")))
            fail("Za zbirnu nivelaciju izaberite periodično razduženje u obračunu zaliha.");
          const warehouse = financial
            ? null
            : await tx.magacin.findFirst({
                where: {
                  id: text("magacin_id") || undefined,
                  agencija_id: agency,
                  firma_id: firmaId,
                  aktivan: true,
                  is_deleted: false,
                  tip_prodaje: { in: ["RETAIL", "WHOLESALE"] },
                },
              });
          if (!financial && (!warehouse || !text("magacin_id"))) fail("magacin");
          const last = await tx.nivelacijaCijena.findFirst({
            where: scope,
            orderBy: { broj: "desc" },
            select: { broj: true },
          });
          const broj = (last?.broj ?? 0) + 1;
          const created = await tx.nivelacijaCijena.create({
            data: {
              ...scope,
              ...header,
              vrsta: warehouse?.tip_prodaje ?? "FINANCIAL",
              zbirna: financial ? summary(form, payer) : undefined,
              magacin_id: warehouse?.id,
              poslovna_jedinica_id: warehouse?.poslovna_jedinica_id,
              broj,
              interni_broj: inventoryPriceAdjustmentNumber(year.godina, broj),
              created_by: user.id,
            },
          });
          await audit(created.id, undefined, created);
          return { id: created.id, message: financial ? "zbirna" : "kreirana" };
        }
        const doc = await tx.nivelacijaCijena.findFirst({
          where: { ...scope, id, is_deleted: false, ...(fromLedger ? { vrsta: "FINANCIAL" } : {}) },
          include: { magacin: true, stavke: { orderBy: { redni_broj: "asc" } } },
        });
        if (!doc || (action !== "delete" && doc.status !== "DRAFT")) fail("nije_nacrt");
        await check(doc.datum);
        const financial = doc.vrsta === "FINANCIAL";
        if (action !== "delete") {
          if (financial && !year.periodicno_razduzenje) fail("Provjerite režim razduženja.");
          if (
            !financial &&
            (!doc.magacin?.aktivan ||
              doc.magacin.is_deleted ||
              doc.magacin.tip_prodaje !== doc.vrsta ||
              doc.magacin.firma_id !== firmaId ||
              doc.magacin.agencija_id !== agency)
          )
            fail("magacin");
        }
        if (action === "post" || (action === "delete" && doc.status === "POSTED")) {
          if (doc.vrsta !== "WHOLESALE") {
            await requireAccountingAgency(tx, agency, firmaId, "NALOZI");
            const actions = action === "post" ? (["create", "post"] as const) : (["delete", "update"] as const);
            for (const akcija of actions)
              if (!(await hasPermission(user, { firmaId, modul: "nalozi", akcija }, tx))) fail("prava");
            if (
              await tx.nalog.findFirst({
                where: { ...scope, is_deleted: false, source_type: "STOCK_RETAIL", datum: { gte: doc.datum } },
              })
            )
              fail("Prvo poništite zavisni obračun zaliha.");
          }
        }
        if (action === "post") {
          if (financial && !payer && financialRows(doc.zbirna).some((r) => r.rate !== 0))
            fail("Provjerite PDV status firme.");
          const posted = await postAdjustment(
            tx,
            doc,
            payer,
            user.id,
            year.godina,
            text("ispod_nabavne") === "on",
          );
          await audit(id, doc, posted);
          return { id, message: posted.nalog_id ? "proknjizena" : "cjenovnik" };
        }
        if (action === "delete") {
          const removed = await removeAdjustment(
            tx,
            doc,
            user.id,
            doc.status === "POSTED" ? text("razlog") : "Obrisan nacrt nivelacije.",
          );
          await audit(id, doc, removed);
          return { id, message: doc.status === "POSTED" ? "ponistena" : "obrisana" };
        }
        if (action === "header") {
          const saved = await tx.nivelacijaCijena.update({
            where: { id },
            data: { ...header, zbirna: financial ? summary(form, payer) : undefined },
          });
          await audit(id, doc, saved);
          return { id, message: "zaglavlje_sacuvano" };
        }
        if (financial) fail("Zbirna nivelacija nema artikle.");
        const line = doc.stavke.find((l) => l.id === text("stavka_id"));
        const log = (before: unknown, after: unknown) => audit(id, before, after);
        if (action === "add") {
          const artikal_id = text("artikal_id");
          if (!artikal_id) fail("artikal");
          if (doc.stavke.some((l) => l.artikal_id === artikal_id)) fail("dupli_artikal");
          const data = await snapshot(tx, doc, artikal_id, amount(text("nova_cijena")), payer);
          const added = await tx.stavkaNivelacijeCijena.create({
            data: {
              ...data,
              artikal_id,
              nivelacija_cijena_id: id,
              redni_broj: (doc.stavke.at(-1)?.redni_broj ?? 0) + 1,
              created_by: user.id,
              updated_by: user.id,
            },
          });
          await log(undefined, added);
          return { id, message: "stavka_dodata" };
        }
        if (action === "refresh") {
          for (const l of doc.stavke) {
            const data = await snapshot(tx, doc, l.artikal_id, cents(l.nova_prodajna_cijena_sa_pdv), payer);
            await tx.stavkaNivelacijeCijena.update({
              where: { id: l.id },
              data: { ...data, updated_by: user.id },
            });
          }
          await log(doc.stavke, await tx.stavkaNivelacijeCijena.findMany({ where: { nivelacija_cijena_id: id } }));
          return { id, message: "stanje_osvjezeno" };
        }
        if (!line) fail("stavka");
        if (action === "remove") {
          await tx.stavkaNivelacijeCijena.delete({ where: { id: line.id } });
          await log(line, undefined);
          return { id, message: "stavka_obrisana" };
        }
        const data = await snapshot(tx, doc, line.artikal_id, amount(text("nova_cijena")), payer);
        const saved = await tx.stavkaNivelacijeCijena.update({
          where: { id: line.id },
          data: { ...data, updated_by: user.id },
        });
        await log(line, saved);
        return { id, message: "stavka_sacuvana" };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 60000 },
    );
  } catch (e) {
    if (e instanceof StockError) go(path, e.message);
    if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      ["P2034", "P2002", "P2025", "P2023", "P2020"].includes(e.code)
    )
      go(path, "Provjerite iznose i osvježite dokument prije ponovnog pokušaja.");
    throw e;
  }
  const detail = link(result.id);
  for (const route of [
    inventoryPath,
    financialPath,
    inventoryPath + "/" + result.id,
    "/stampa/zavrsni-racun/nivelacija/" + result.id,
    "/stampa/robno/nivelacija/" + result.id,
    "/agencija/robno/promet",
    "/agencija/robno/lager",
    "/agencija/robno/cijene",
    "/agencija/robno/kartica-artikla",
    "/agencija/izvjestaji/lager-lista",
    "/agencija/izvjestaji/kartica-artikla",
    "/agencija/nalozi",
    "/agencija/zavrsni-racun/obracun-zaliha",
  ])
    revalidatePath(route);
  go(action === "delete" ? listPath : detail, result.message);
}
export async function createInventoryPriceAdjustment(form: FormData) {
  return mutate(form, "create");
}
export async function updateInventoryPriceAdjustmentHeader(form: FormData) {
  return mutate(form, "header");
}
export async function addInventoryPriceAdjustmentLine(form: FormData) {
  return mutate(form, "add");
}
export async function updateInventoryPriceAdjustmentLine(form: FormData) {
  return mutate(form, "update");
}
export async function deleteInventoryPriceAdjustmentLine(form: FormData) {
  return mutate(form, "remove");
}
export async function refreshInventoryPriceAdjustmentSnapshot(form: FormData) {
  return mutate(form, "refresh");
}
export async function postInventoryPriceAdjustment(form: FormData) {
  return mutate(form, "post");
}
export async function deleteInventoryPriceAdjustment(form: FormData) {
  return mutate(form, "delete");
}
