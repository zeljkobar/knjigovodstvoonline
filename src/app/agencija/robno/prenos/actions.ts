"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccountingWrite } from "@/lib/accounting-write";
import { requireAccountingAgency } from "@/lib/accounting-restriction";
import { auditLogInTransaction, auditRequestMetadata } from "@/lib/audit";
import { requireAnyRole } from "@/lib/auth";
import { parseScaledInteger, decimalToScaled } from "@/lib/inventory-calculation";
import {
  inventoryTransferNumber,
  transferRates,
  money,
  financialValue,
  type FinancialTransfer,
} from "@/lib/inventory-transfer";
import { transferPrice, fail, postTransfer, removeTransfer, prepareLine } from "@/lib/warehouse-transfer-service";
import { checkStockDate, stockYear, StockError } from "@/lib/stock-ledger";
import { hasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";

const inventoryPath = "/agencija/robno/prenos";
const financialPath = "/agencija/zavrsni-racun/obracun-zaliha/prenos";
type Action = "create" | "header" | "add" | "update" | "remove" | "refresh" | "post" | "delete";
function go(path: string, message: string): never {
  redirect(path + (path.includes("?") ? "&poruka=" : "?poruka=") + encodeURIComponent(message));
}
function summary(form: FormData, payer: boolean): FinancialTransfer {
  const smjer = form.get("smjer");
  if (smjer !== "VP_MP" && smjer !== "MP_VP") fail("Izaberite smjer prenosa.");
  const read = (key: string) => {
    const raw = String(form.get(key) ?? "").trim();
    if (!raw) return BigInt(0);
    if (!/^\d{1,12}([.,]\d{1,2})?$/.test(raw) || form.getAll(key).length !== 1)
      fail("Unesite pozitivne iznose sa najviše dvije decimale.");
    return parseScaledInteger(raw, 2)!;
  };
  const nabavna = read("nabavna");
  const stope = transferRates.flatMap((stopa) => {
    const gross = read("mp_" + stopa);
    if (!payer && stopa && gross) fail("Firma je van PDV-a.");
    return gross ? [{ stopa, iznos: money(gross) }] : [];
  });
  if (nabavna <= BigInt(0) || !stope.length) fail("Unesite nabavnu i maloprodajnu vrijednost.");
  return { smjer, nabavna: money(nabavna), stope };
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
  const id = text("prenos_id");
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
        const negative = year.firma.dozvoli_negativan_lager;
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
              akcija: action + "_warehouse_transfer",
              tipEntiteta: "PrenosRobe",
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

        const owner = { agencija_id: agency, firma_id: firmaId };
        async function warehouses() {
          const a = text("izvorni_magacin_id"),
            b = text("odredisni_magacin_id");
          if (!a || !b || a === b) fail("magacini");
          const list = await tx.magacin.findMany({
            where: {
              ...owner,
              id: { in: [a, b] },
              aktivan: true,
              is_deleted: false,
              tip_prodaje: { in: ["WHOLESALE", "RETAIL"] },
            },
          });
          const source = list.find((m) => m.id === a),
            target = list.find((m) => m.id === b);
          if (!source || !target) fail("magacini");
          return {
            izvorni_magacin_id: a,
            odredisni_magacin_id: b,
            izvorna_poslovna_jedinica_id: source.poslovna_jedinica_id,
            odredisna_poslovna_jedinica_id: target.poslovna_jedinica_id,
          };
        }
        async function header() {
          const base = { datum: date, napomena: text("napomena") || null, updated_by: user.id };
          if (fromLedger) {
            if (!year.periodicno_razduzenje || text("izvorni_magacin_id") || text("odredisni_magacin_id"))
              fail("Za zbirni prenos uključite periodično razduženje i unesite samo iznose.");
            const zbirni = summary(form, payer);
            return { ...base, zbirni, ukupna_nabavna_vrijednost: money(financialValue(zbirni).cost) };
          }
          return { ...base, ...(await warehouses()) };
        }
        if (action === "create") {
          const last = await tx.prenosRobe.findFirst({
            where: scope,
            orderBy: { broj: "desc" },
            select: { broj: true },
          });
          const broj = (last?.broj ?? 0) + 1;
          const created = await tx.prenosRobe.create({
            data: {
              ...scope,
              ...(await header()),
              broj,
              interni_broj: inventoryTransferNumber(year.godina, broj),
              created_by: user.id,
            },
          });
          await audit(created.id, undefined, created);
          return { id: created.id, message: "kreiran" };
        }
        const doc = await tx.prenosRobe.findFirst({
          where: {
            ...scope,
            id,
            is_deleted: false,
            ...(fromLedger ? { zbirni: { not: Prisma.DbNull } } : { zbirni: { equals: Prisma.DbNull } }),
          },
          include: { izvorni_magacin: true, odredisni_magacin: true, stavke: { orderBy: { redni_broj: "asc" } } },
        });
        if (!doc || !!doc.zbirni !== fromLedger || (action !== "delete" && doc.status !== "DRAFT"))
          fail("nije_nacrt");
        if (text("verzija") && text("verzija") !== doc.updated_at.toISOString())
          fail("Dokument se u međuvremenu promijenio. Ponovo provjerite iznose.");
        await check(doc.datum);
        if (action !== "delete") {
          if (fromLedger && !year.periodicno_razduzenje) fail("Provjerite režim razduženja.");
          if (
            !fromLedger &&
            action !== "header" &&
            [doc.izvorni_magacin, doc.odredisni_magacin].some(
              (m) =>
                !m?.aktivan ||
                m.is_deleted ||
                m.firma_id !== firmaId ||
                m.agencija_id !== agency ||
                !["RETAIL", "WHOLESALE"].includes(m.tip_prodaje),
            )
          )
            fail("magacini");
        }
        if (action === "post" || (action === "delete" && doc.status === "POSTED")) {
          await requireAccountingAgency(tx, agency, firmaId, "NALOZI");
          const checks = action === "post" ? (["create", "post"] as const) : (["delete", "update"] as const);
          for (const akcija of checks)
            if (!(await hasPermission(user, { firmaId, modul: "nalozi", akcija }, tx))) fail("prava");
          if (
            await tx.nalog.findFirst({
              where: {
                ...scope,
                is_deleted: false,
                source_type: { in: ["STOCK_RETAIL", "STOCK_WHOLESALE"] },
                datum: { gte: doc.datum },
              },
            })
          )
            fail("Prvo poništite zavisni obračun zaliha.");
        }
        if (action === "post") {
          const saved = await postTransfer(tx, doc, payer, negative, user.id, year.godina);
          await audit(id, doc, saved);
          return { id, message: saved.nalog_id ? "proknjizen" : "lager" };
        }
        if (action === "delete") {
          const removed = await removeTransfer(
            tx,
            doc,
            user.id,
            doc.status === "POSTED" ? text("razlog") : "Obrisan nacrt prenosa.",
          );
          await audit(id, doc, removed);
          return { id, message: doc.status === "POSTED" ? "ponisten" : "obrisan" };
        }
        if (action === "header") {
          if (
            doc.stavke.length &&
            (text("izvorni_magacin_id") !== doc.izvorni_magacin_id ||
              text("odredisni_magacin_id") !== doc.odredisni_magacin_id)
          )
            fail("Prije izmjene magacina uklonite stavke.");
          const saved = await tx.prenosRobe.update({ where: { id }, data: await header() });
          await audit(id, doc, saved);
          return { id, message: "zaglavlje_sacuvano" };
        }
        if (fromLedger) fail("prava");
        async function updateDraftTotal() {
          const sums = await tx.stavkaPrenosaRobe.aggregate({
            where: { prenos_robe_id: id },
            _sum: { nabavna_vrijednost: true },
          });
          await tx.prenosRobe.update({
            where: { id },
            data: { ukupna_nabavna_vrijednost: sums._sum.nabavna_vrijednost ?? 0, updated_by: user.id },
          });
        }
        const line = doc.stavke.find((l) => l.id === text("stavka_id"));
        if (action === "refresh") {
          for (const l of doc.stavke) {
            const data = await prepareLine(
              tx,
              doc,
              l.artikal_id,
              decimalToScaled(l.kolicina, 3),
              transferPrice(l, doc.odredisni_magacin?.tip_prodaje === "RETAIL"),
              payer,
              negative,
            );
            await tx.stavkaPrenosaRobe.update({ where: { id: l.id }, data: { ...data, updated_by: user.id } });
          }
          await updateDraftTotal();
          await audit(id, doc.stavke, await tx.stavkaPrenosaRobe.findMany({ where: { prenos_robe_id: id } }));
          return { id, message: "osvjezeno" };
        }
        if (action === "remove") {
          if (!line) fail("stavka");
          await tx.stavkaPrenosaRobe.delete({ where: { id: line.id } });
          await updateDraftTotal();
          await audit(id, line, undefined);
          return { id, message: "stavka_obrisana" };
        }
        const artikal_id = action === "add" ? text("artikal_id") : line?.artikal_id;
        if (!artikal_id || !/^\d{1,15}([.,]\d{1,3})?$/.test(text("kolicina"))) fail("stavka");
        if (action === "add" && doc.stavke.some((l) => l.artikal_id === artikal_id)) fail("dupli_artikal");
        const raw = text("prodajna_cijena_sa_pdv");
        if (raw && !/^\d{1,10}([.,]\d{1,4})?$/.test(raw)) fail("Provjerite maloprodajnu cijenu.");
        const price = raw ? parseScaledInteger(raw, 4) : null;
        const data = await prepareLine(
          tx,
          doc,
          artikal_id,
          parseScaledInteger(text("kolicina"), 3)!,
          price,
          payer,
          negative,
        );
        const saved =
          action === "add"
            ? await tx.stavkaPrenosaRobe.create({
                data: {
                  ...data,
                  prenos_robe_id: id,
                  artikal_id,
                  redni_broj: (doc.stavke.at(-1)?.redni_broj ?? 0) + 1,
                  created_by: user.id,
                  updated_by: user.id,
                },
              })
            : await tx.stavkaPrenosaRobe.update({
                where: { id: line!.id },
                data: { ...data, updated_by: user.id },
              });
        await updateDraftTotal();
        await audit(id, line, saved);
        return { id, message: action === "add" ? "stavka_dodata" : "stavka_sacuvana" };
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
    "/stampa/zavrsni-racun/prenos/" + result.id,
    "/stampa/robno/prenos/" + result.id,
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
export async function createInventoryTransfer(form: FormData) {
  return mutate(form, "create");
}
export async function updateInventoryTransferHeader(form: FormData) {
  return mutate(form, "header");
}
export async function addInventoryTransferLine(form: FormData) {
  return mutate(form, "add");
}
export async function updateInventoryTransferLine(form: FormData) {
  return mutate(form, "update");
}
export async function deleteInventoryTransferLine(form: FormData) {
  return mutate(form, "remove");
}
export async function refreshInventoryTransferSnapshot(form: FormData) {
  return mutate(form, "refresh");
}
export async function postInventoryTransfer(form: FormData) {
  return mutate(form, "post");
}
export async function deleteInventoryTransfer(form: FormData) {
  return mutate(form, "delete");
}
