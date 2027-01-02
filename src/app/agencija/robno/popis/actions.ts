"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccountingWrite } from "@/lib/accounting-write";
import { requireAccountingAgency } from "@/lib/accounting-restriction";
import { auditLogInTransaction, auditRequestMetadata } from "@/lib/audit";
import { requireAnyRole } from "@/lib/auth";
import { parseScaledInteger, decimalToScaled, scaledToDecimal } from "@/lib/inventory-calculation";
import { inventoryCountNumber } from "@/lib/inventory-count";
import { countRates, type CountInput } from "@/lib/count-values";
import { money } from "@/lib/inventory-transfer";
import { postCount, removeCount, financialCount, articleRate, lineAmounts } from "@/lib/stock-count-service";
import { fail } from "@/lib/warehouse-transfer-service";
import { checkStockDate, stockYear, StockError } from "@/lib/stock-ledger";
import { hasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";

const inventoryPath = "/agencija/robno/popis";
const financialPath = "/agencija/zavrsni-racun/obracun-zaliha/popis";
type Action = "create" | "header" | "fill" | "update" | "refresh" | "post" | "delete";
function go(path: string, message: string): never {
  redirect(path + (path.includes("?") ? "&poruka=" : "?poruka=") + encodeURIComponent(message));
}
function emptyState() {
  return {
    kolicina: "0.000",
    prosjecna_nabavna_cijena: "0.0000",
    nabavna_vrijednost: "0.00",
    maloprodajna_vrijednost: "0.00",
    razlika_u_cijeni: "0.00",
    ukalkulisani_pdv: "0.00",
  };
}

function lineSnapshot(state: {
  kolicina: { toString(): string };
  prosjecna_nabavna_cijena: { toString(): string };
  nabavna_vrijednost: { toString(): string };
  maloprodajna_vrijednost: { toString(): string };
  razlika_u_cijeni: { toString(): string };
  ukalkulisani_pdv: { toString(): string };
}) {
  return {
    knjigovodstvena_kolicina: state.kolicina.toString(),
    knjigovodstvena_prosjecna_nabavna_cijena: state.prosjecna_nabavna_cijena.toString(),
    knjigovodstvena_nabavna_vrijednost: state.nabavna_vrijednost.toString(),
    knjigovodstvena_maloprodajna_vrijednost: state.maloprodajna_vrijednost.toString(),
    knjigovodstvena_razlika_u_cijeni: state.razlika_u_cijeni.toString(),
    knjigovodstveni_ukalkulisani_pdv: state.ukalkulisani_pdv.toString(),
  };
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
  const id = text("popis_id");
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
              akcija: action + "_stock_count",
              tipEntiteta: "PopisRobe",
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
        const note = text("napomena") || null;
        function reason() {
          if (!payer || text("bez_pdv") !== "1") return null;
          const r = text("razlog_pdv");
          if (r.length < 5 || r.length > 300) fail("Obrazložite izuzimanje manjka iz PDV-a (5–300 znakova).");
          return r;
        }
        async function summary() {
          if (!year.periodicno_razduzenje || text("magacin_id"))
            fail("Za zbirni popis uključite periodično razduženje.");
          if (!["MP", "VP"].includes(text("tip"))) fail("Izaberite MP ili VP.");
          const input: CountInput = { mp: text("tip") === "MP", amounts: [] };
          for (const short of [true, false])
            for (const rate of countRates) {
              const name = (short ? "manjak_" : "visak_") + rate;
              const value = text(name);
              if (!value) continue;
              if (!/^\d{1,12}([.,]\d{1,2})?$/.test(value) || form.getAll(name).length !== 1)
                fail("Provjerite iznose po stopama.");
              const n = parseScaledInteger(value, 2)!;
              if (n) input.amounts.push({ short, rate, amount: money(n) });
            }
          if (!input.amounts.length) fail("Unesite iznos manjka ili viška.");
          const bez_pdv_razlog = reason();
          const zbirni = await financialCount(tx, scope, date, input, payer, bez_pdv_razlog);
          return {
            zbirni,
            bez_pdv_razlog,
            ukupna_vrijednost_viska: zbirni.result.surplus.cost,
            ukupna_vrijednost_manjka: zbirni.result.shortage.cost,
          };
        }
        async function snapshots(magacin_id: string) {
          const [items, states] = await Promise.all([
            tx.artikal.findMany({
              where: {
                ...owner,
                is_deleted: false,
                usluga: false,
                prati_zalihe: true,
                OR: [
                  { aktivan: true },
                  {
                    stanjaZaliha: {
                      some: { poslovna_godina_id: scope.poslovna_godina_id, magacin_id, kolicina: { not: 0 } },
                    },
                  },
                ],
              },
              orderBy: { sifra: "asc" },
            }),
            tx.stanjeZaliha.findMany({ where: { ...scope, magacin_id } }),
          ]);
          const byId = new Map(states.map((r) => [r.artikal_id, r]));
          return items.map((it) => {
            const data = lineSnapshot(byId.get(it.id) ?? emptyState());
            if (!decimalToScaled(data.knjigovodstvena_prosjecna_nabavna_cijena, 4) && it.posljednja_nabavna_cijena)
              data.knjigovodstvena_prosjecna_nabavna_cijena = it.posljednja_nabavna_cijena.toString();
            return { artikal_id: it.id, ...data };
          });
        }
        if (action === "create") {
          const last = await tx.popisRobe.findFirst({ where: scope, orderBy: { broj: "desc" } });
          const broj = (last?.broj ?? 0) + 1;
          const data = {
            ...scope,
            datum: date,
            broj,
            interni_broj: inventoryCountNumber(year.godina, broj),
            napomena: note,
            created_by: user.id,
            updated_by: user.id,
          };
          let saved;
          if (fromLedger) saved = await tx.popisRobe.create({ data: { ...data, ...(await summary()) } });
          else {
            const wh = await tx.magacin.findFirst({
              where: { ...owner, id: text("magacin_id"), is_deleted: false, aktivan: true },
            });
            if (!wh) fail("magacin");
            const existing = await tx.popisRobe.findFirst({
              where: { ...scope, magacin_id: wh.id, is_deleted: false, status: "DRAFT" },
            });
            if (existing) return { id: existing.id, message: "postoji_nacrt" };
            const items = await snapshots(wh.id);
            if (!items.length) fail("bez_artikala");
            saved = await tx.popisRobe.create({
              data: {
                ...data,
                magacin_id: wh.id,
                poslovna_jedinica_id: wh.poslovna_jedinica_id,
                bez_pdv_razlog: reason(),
                stavke: {
                  createMany: {
                    data: items.map((l, i) => ({
                      ...l,
                      redni_broj: i + 1,
                      created_by: user.id,
                      updated_by: user.id,
                    })),
                  },
                },
              },
            });
          }
          await audit(saved.id, undefined, saved);
          return { id: saved.id, message: "kreiran" };
        }
        const doc = await tx.popisRobe.findFirst({
          where: { ...scope, id, is_deleted: false, magacin_id: fromLedger ? null : { not: null } },
          include: { magacin: true, stavke: { orderBy: { redni_broj: "asc" } }, kif_manjak: true },
        });
        if (!doc || !!doc.zbirni !== fromLedger || (action !== "delete" && doc.status !== "DRAFT"))
          fail("nije_nacrt");
        if (text("verzija") && text("verzija") !== doc.updated_at.toISOString())
          fail("Popis je izmijenjen. Provjerite stanje.");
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
          const saved = await postCount(tx, doc, payer, user.id, year.godina);
          await audit(id, doc, saved);
          return { id, message: saved.nalog_id ? "proknjizen" : "zakljucen_bez_razlike" };
        }
        if (action === "delete") {
          const draft = doc.status === "DRAFT";
          const saved = await removeCount(tx, doc, user.id, draft ? "Obrisan nacrt popisa." : text("razlog"));
          await audit(id, doc, saved);
          return { id, message: draft ? "obrisan" : "ponisten" };
        }
        if (action === "header") {
          const saved = await tx.popisRobe.update({
            where: { id },
            data: {
              datum: date,
              napomena: note,
              updated_by: user.id,
              ...(fromLedger ? await summary() : { bez_pdv_razlog: reason() }),
            },
          });
          await audit(id, doc, saved);
          return { id, message: "zaglavlje_sacuvano" };
        }
        if (fromLedger) fail("prava");
        const mp = doc.magacin?.tip_prodaje === "RETAIL";
        const touch = () =>
          tx.popisRobe.update({
            where: { id, status: "DRAFT" },
            data: { updated_by: user.id, updated_at: new Date() },
          });
        if (action === "fill") {
          await tx.$executeRaw`UPDATE stavke_popisa_robe SET stvarna_kolicina=knjigovodstvena_kolicina,updated_by=${user.id}::uuid,updated_at=now() WHERE popis_robe_id=${id}::uuid AND stvarna_kolicina IS NULL`;
          await touch();
          await audit(id, doc.stavke, await tx.stavkaPopisaRobe.findMany({ where: { popis_robe_id: id } }));
          return { id, message: "popunjeno" };
        }
        function price(key: string) {
          const val = text(key);
          if (!val) return null;
          if (!/^\d{1,10}([.,]\d{1,4})?$/.test(val) || !parseScaledInteger(val, 4))
            fail("Unesite pozitivnu cijenu ili ostavite prazno.");
          return parseScaledInteger(val, 4);
        }
        async function change(
          l: import("@prisma/client").StavkaPopisaRobe,
          actual: bigint,
          manual: bigint | null,
          retail: bigint | null,
        ) {
          const rate =
            actual === decimalToScaled(l.knjigovodstvena_kolicina, 3)
              ? 0
              : await articleRate(
                  tx,
                  scope,
                  l.artikal_id,
                  doc!.datum,
                  payer && (mp || actual < decimalToScaled(l.knjigovodstvena_kolicina, 3)),
                );
          const { fields } = lineAmounts(l, actual, manual, retail, !!mp, rate);
          return tx.stavkaPopisaRobe.update({
            where: { id: l.id },
            data: {
              ...fields,
              stvarna_kolicina: scaledToDecimal(actual, 3),
              rucna_nabavna_cijena_viska: manual ? scaledToDecimal(manual, 4) : null,
              mp_cijena: retail ? scaledToDecimal(retail, 4) : null,
              snimak: { rate },
              updated_by: user.id,
            },
          });
        }
        if (action === "update") {
          const l = doc.stavke.find((r) => r.id === text("stavka_id"));
          const val = text("stvarna_kolicina");
          if (!l || !/^\d{1,15}([.,]\d{1,3})?$/.test(val)) fail("kolicina");
          const saved = await change(
            l,
            parseScaledInteger(val, 3)!,
            price("rucna_cijena"),
            mp ? price("mp_cijena") : null,
          );
          await touch();
          await audit(id, l, saved);
          return { id, message: "stavka_sacuvana" };
        }
        const fresh = await snapshots(doc.magacin_id!);
        const byItem = new Map(doc.stavke.map((l) => [l.artikal_id, l]));
        let seq = doc.stavke.length;
        for (const data of fresh) {
          const l = byItem.get(data.artikal_id);
          if (!l) {
            await tx.stavkaPopisaRobe.create({
              data: { ...data, popis_robe_id: id, redni_broj: ++seq, created_by: user.id, updated_by: user.id },
            });
            continue;
          }
          const updated = await tx.stavkaPopisaRobe.update({
            where: { id: l.id },
            data: { ...data, updated_by: user.id },
          });
          if (l.stvarna_kolicina !== null)
            await change(
              updated,
              decimalToScaled(l.stvarna_kolicina, 3),
              l.rucna_nabavna_cijena_viska ? decimalToScaled(l.rucna_nabavna_cijena_viska, 4) : null,
              l.mp_cijena ? decimalToScaled(l.mp_cijena, 4) : null,
            );
        }
        await touch();
        await audit(id, doc.stavke, await tx.stavkaPopisaRobe.findMany({ where: { popis_robe_id: id } }));
        return { id, message: "stanje_osvjezeno" };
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
    "/stampa/zavrsni-racun/popis/" + result.id,
    "/stampa/robno/popis/" + result.id,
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
export async function createInventoryCount(form: FormData) {
  return mutate(form, "create");
}
export async function updateInventoryCountHeader(form: FormData) {
  return mutate(form, "header");
}
export async function fillInventoryCountBookQuantities(form: FormData) {
  return mutate(form, "fill");
}
export async function updateInventoryCountLine(form: FormData) {
  return mutate(form, "update");
}
export async function refreshInventoryCountSnapshot(form: FormData) {
  return mutate(form, "refresh");
}
export async function postInventoryCount(form: FormData) {
  return mutate(form, "post");
}
export async function deleteInventoryCount(form: FormData) {
  return mutate(form, "delete");
}
