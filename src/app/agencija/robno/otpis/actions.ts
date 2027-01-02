"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccountingWrite } from "@/lib/accounting-write";
import { requireAccountingAgency } from "@/lib/accounting-restriction";
import { auditLogInTransaction, auditRequestMetadata } from "@/lib/audit";
import { requireAnyRole } from "@/lib/auth";
import { parseScaledInteger, scaledToDecimal } from "@/lib/inventory-calculation";
import { inventoryWriteOffNumber, inventoryWriteOffReasons } from "@/lib/inventory-write-off";
import { countRates } from "@/lib/count-values";
import { money } from "@/lib/inventory-transfer";
import { postWrite, removeWrite, summaryWrite, writeLine, lineInput } from "@/lib/write-off-service";
import { type Treatment, type WriteInput } from "@/lib/write-off-values";
import { fail } from "@/lib/warehouse-transfer-service";
import { checkStockDate, stockYear, StockError } from "@/lib/stock-ledger";
import { hasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";

const inventoryPath = "/agencija/robno/otpis";
const financialPath = "/agencija/zavrsni-racun/obracun-zaliha/otpis";
type Action = "create" | "header" | "add" | "drop" | "update" | "refresh" | "post" | "delete";
function go(path: string, message: string): never {
  redirect(path + (path.includes("?") ? "&poruka=" : "?poruka=") + encodeURIComponent(message));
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
  const id = text("otpis_id");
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
              akcija: action + "_write_off",
              tipEntiteta: "OtpisRobe",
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
        function amount(name: string, digits = 2) {
          const raw = text(name);
          if (!raw) return null;
          if (
            form.getAll(name).length !== 1 ||
            !new RegExp("^\\d{1," + (digits === 3 ? 15 : 14 - digits) + "}([.,]\\d{1," + digits + "})?$").test(raw)
          )
            fail("Provjerite količine i iznose.");
          return parseScaledInteger(raw, digits)!;
        }
        async function header() {
          const razlog = text("razlog"),
            opis_razloga = text("opis_razloga") || null;
          if (!inventoryWriteOffReasons.some((r) => r.value === razlog) || (razlog === "OTHER" && !opis_razloga))
            fail("Provjerite razlog otpisa.");
          const komisija = text("komisija")
            .split(/\r?\n/)
            .map((s) => s.trim())
            .filter(Boolean);
          if (komisija.length > 30 || komisija.some((s) => s.length > 140) || text("broj_zapisnika").length > 80)
            fail("Provjerite članove komisije i broj zapisnika.");
          const mode = (payer ? text("pdv_tretman") : "NONE") as Treatment;
          if (!["NONE", "PARTIAL", "FULL"].includes(mode)) fail("Izaberite PDV tretman.");
          const osnov_izuzeca = payer && mode !== "FULL" ? text("osnov_izuzeca") : null;
          if (osnov_izuzeca !== null && (osnov_izuzeca.length < 5 || osnov_izuzeca.length > 300))
            fail("Obrazložite neoporezivi dio otpisa (5–300 znakova).");
          const data = {
            datum: date,
            razlog,
            opis_razloga,
            napomena: text("napomena") || null,
            komisija,
            broj_zapisnika: text("broj_zapisnika") || null,
            pdv_tretman: mode,
            osnov_izuzeca,
            updated_by: user.id,
          };
          if (!fromLedger) return data;
          if (!year.periodicno_razduzenje || text("magacin_id") || !["VP", "MP"].includes(text("tip")))
            fail("Za zbirni otpis izaberite VP ili MP i periodično razduženje.");
          const input: WriteInput = { mp: text("tip") === "MP", amounts: [] };
          for (const rate of countRates) {
            const total = amount("iznos_" + rate) ?? BigInt(0);
            const part = amount("oporezivo_" + rate);
            if (!total) {
              if (part) fail("Unesite ukupan iznos otpisa.");
              continue;
            }
            if (rate && mode === "PARTIAL" && part === null)
              fail("Unesite oporezivi dio za svaku korišćenu stopu, uključujući nulu.");
            if ((mode !== "PARTIAL" || !rate) && part) fail("Provjerite oporezive iznose i PDV tretman.");
            input.amounts.push({
              rate,
              amount: money(total),
              taxable: money(mode === "FULL" && rate ? total : (part ?? BigInt(0))),
            });
          }
          const zbirni = await summaryWrite(tx, scope, date, input, mode, payer);
          const r = zbirni.result;
          return {
            ...data,
            zbirni,
            ukupna_nabavna_vrijednost: r.cost,
            ukupna_maloprodajna_vrijednost: r.gross,
            ukupni_ukalkulisani_pdv: r.included,
            ukupna_razlika_u_cijeni: r.margin,
          };
        }
        if (action === "create") {
          const last = await tx.otpisRobe.findFirst({ where: scope, orderBy: { broj: "desc" } });
          const broj = (last?.broj ?? 0) + 1;
          const wh = fromLedger
            ? null
            : await tx.magacin.findFirst({
                where: { ...owner, id: text("magacin_id"), aktivan: true, is_deleted: false },
              });
          if (!fromLedger && !wh) fail("magacin");
          const saved = await tx.otpisRobe.create({
            data: {
              ...scope,
              ...(await header()),
              magacin_id: wh?.id,
              poslovna_jedinica_id: wh?.poslovna_jedinica_id,
              broj,
              interni_broj: inventoryWriteOffNumber(year.godina, broj),
              created_by: user.id,
            },
          });
          await audit(saved.id, undefined, saved);
          return { id: saved.id, message: "kreiran" };
        }
        const doc = await tx.otpisRobe.findFirst({
          where: { ...scope, id, is_deleted: false, magacin_id: fromLedger ? null : { not: null } },
          include: { magacin: true, stavke: { orderBy: { redni_broj: "asc" } }, kif_otpis: true },
        });
        if (!doc || !!doc.zbirni !== fromLedger || (action !== "delete" && doc.status !== "DRAFT"))
          fail("nije_nacrt");
        if (text("verzija") && text("verzija") !== doc.updated_at.toISOString())
          fail("Otpis je izmijenjen. Provjerite stanje.");
        await check(doc.datum);
        if (fromLedger && !year.periodicno_razduzenje && action !== "delete") fail("Provjerite režim razduženja.");
        if (
          !fromLedger &&
          action !== "delete" &&
          (!doc.magacin?.aktivan ||
            doc.magacin.is_deleted ||
            doc.magacin.firma_id !== firmaId ||
            doc.magacin.agencija_id !== agency ||
            doc.magacin.poslovna_jedinica_id !== doc.poslovna_jedinica_id)
        )
          fail("magacin");
        if (action === "post" || (action === "delete" && doc.status !== "DRAFT")) {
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
          if (
            await tx.pdvPrijava.findFirst({
              where: {
                ...scope,
                pdv_period: { datum_od: { lte: doc.datum }, datum_do: { gte: doc.datum } },
                journal_id: { not: null },
              },
            })
          )
            fail("Prvo rasknjižite PDV prijavu.");
          await requireAccountingAgency(tx, agency, firmaId, "NALOZI");
          for (const akcija of action === "post" ? (["create", "post"] as const) : (["delete", "update"] as const))
            if (!(await hasPermission(user, { firmaId, modul: "nalozi", akcija }, tx))) fail("prava");
        }
        if (action === "post") {
          const saved = await postWrite(
            tx,
            scope,
            doc,
            payer,
            year.firma.dozvoli_negativan_lager,
            user.id,
            year.godina,
          );
          await audit(id, doc, saved);
          return { id, message: "proknjizen" };
        }
        if (action === "delete") {
          const draft = doc.status === "DRAFT";
          const saved = await removeWrite(tx, doc, user.id, draft ? "Obrisan nacrt otpisa." : text("ponistenje"));
          await audit(id, doc, saved);
          return { id, message: draft ? "obrisan" : "ponisten" };
        }
        const negative = year.firma.dozvoli_negativan_lager;
        const mode = doc.pdv_tretman as Treatment;
        if (action === "header") {
          const data = await header();
          if (!fromLedger && mode !== data.pdv_tretman)
            await tx.stavkaOtpisaRobe.updateMany({
              where: { otpis_robe_id: id },
              data: { snimak: Prisma.DbNull, oporeziva_kolicina: null, updated_by: user.id },
            });
          const saved = await tx.otpisRobe.update({ where: { id }, data });
          await audit(id, doc, saved);
          return { id, message: "zaglavlje_sacuvano" };
        }
        if (fromLedger) fail("prava");
        async function touch() {
          const { _sum } = await tx.stavkaOtpisaRobe.aggregate({
            where: { otpis_robe_id: id },
            _sum: {
              nabavna_vrijednost: true,
              maloprodajna_vrijednost: true,
              razlika_u_cijeni: true,
              ukalkulisani_pdv: true,
            },
          });
          await tx.otpisRobe.update({
            where: { id, status: "DRAFT" },
            data: {
              updated_by: user.id,
              updated_at: new Date(),
              ukupna_nabavna_vrijednost: _sum.nabavna_vrijednost ?? 0,
              ukupna_maloprodajna_vrijednost: _sum.maloprodajna_vrijednost ?? 0,
              ukupna_razlika_u_cijeni: _sum.razlika_u_cijeni ?? 0,
              ukupni_ukalkulisani_pdv: _sum.ukalkulisani_pdv ?? 0,
            },
          });
        }
        const line = doc.stavke.find((l) => l.id === text("stavka_id"));
        if (action === "drop") {
          if (!line) fail("stavka");
          await tx.stavkaOtpisaRobe.delete({ where: { id: line.id } });
          await touch();
          await audit(id, line, null);
          return { id, message: "stavka_obrisana" };
        }
        if (!mode) fail("Sačuvajte PDV tretman otpisa.");
        if (action === "refresh") {
          for (const l of doc.stavke) {
            const { fields } = await writeLine(tx, doc, lineInput(l), payer, negative, mode);
            await tx.stavkaOtpisaRobe.update({ where: { id: l.id }, data: { ...fields, updated_by: user.id } });
          }
          await touch();
          await audit(id, doc.stavke, await tx.stavkaOtpisaRobe.findMany({ where: { otpis_robe_id: id } }));
          return { id, message: "stavka_sacuvana" };
        }
        if (action === "update" && !line) fail("stavka");
        const artikal_id = action === "add" ? text("artikal_id") : line!.artikal_id;
        if (action === "add" && doc.stavke.some((l) => l.artikal_id === artikal_id)) fail("dupli_artikal");
        const q = amount("kolicina", 3),
          price = amount("procijenjena_cijena", 4),
          part = amount("oporeziva_kolicina", 3);
        if (!q || price === BigInt(0) || !artikal_id || (mode !== "PARTIAL" && part !== null)) fail("stavka");
        const values = {
          kolicina: scaledToDecimal(q, 3),
          procijenjena_nabavna_cijena: price ? scaledToDecimal(price, 4) : null,
          oporeziva_kolicina: part === null ? null : scaledToDecimal(part, 3),
        };
        const { fields } = await writeLine(
          tx,
          doc,
          { ...values, artikal_id, id: line?.id ?? "" },
          payer,
          negative,
          mode,
        );
        const data = { ...fields, ...values, napomena: text("napomena_stavke") || null, updated_by: user.id };
        const saved =
          action === "add"
            ? await tx.stavkaOtpisaRobe.create({
                data: {
                  ...data,
                  otpis_robe_id: id,
                  redni_broj: (doc.stavke.at(-1)?.redni_broj ?? 0) + 1,
                  artikal_id,
                  created_by: user.id,
                },
              })
            : await tx.stavkaOtpisaRobe.update({ where: { id: line!.id }, data });
        await touch();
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
    "/agencija/pdv",
    "/agencija/pdv/izlazni",
    "/agencija/pdv/prijava",
    "/agencija/pdv/kontrole",
    "/agencija/racuni/kif/manjkovi",
    financialPath,
    inventoryPath + "/" + result.id,
    "/stampa/zavrsni-racun/otpis/" + result.id,
    "/stampa/robno/otpis/" + result.id,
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
export async function createInventoryWriteOff(form: FormData) {
  return mutate(form, "create");
}
export async function updateInventoryWriteOffHeader(form: FormData) {
  return mutate(form, "header");
}
export async function addInventoryWriteOffLine(form: FormData) {
  return mutate(form, "add");
}
export async function updateInventoryWriteOffLine(form: FormData) {
  return mutate(form, "update");
}
export async function deleteInventoryWriteOffLine(form: FormData) {
  return mutate(form, "drop");
}
export async function refreshWriteOff(form: FormData) {
  return mutate(form, "refresh");
}
export async function postInventoryWriteOff(form: FormData) {
  return mutate(form, "post");
}
export async function deleteInventoryWriteOff(form: FormData) {
  return mutate(form, "delete");
}
