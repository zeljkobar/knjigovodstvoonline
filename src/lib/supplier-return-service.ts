import { journalTypeScope } from "./journal-type-scope";
import "server-only";
import { createHash } from "node:crypto";
import { ReturnDifference } from "./supplier-return";
import { activeScheme, combine } from "./posting-schemes";
import { planIdFor } from "./chart-period";
import { snapshotOf } from "./import-calculation";
import { normalizeCorrection, returnTax, type CustomsCorrection } from "./supplier-return-tax";
import { Prisma } from "@prisma/client";
import { auditLogInTransaction } from "./audit";
import { decimalToScaled, scaledToDecimal } from "./inventory-calculation";
import { formatJournalCode } from "./journals";
import { effectiveDefaultAccounts, templateAccount } from "./posting-template";
import {
  calculateSupplierReturn,
  returnFail,
  supplierReturnFields,
  supplierReturnNumber,
  supplierReturnScope,
} from "./supplier-return";
import type { PermissionAction } from "./permission-policy";

export type ReturnContext = { userId: string; agencyId: string; companyId: string; yearId: string };
export const returnPath = "/agencija/robno/povrat-dobavljacu";
export const returnScope = (c: ReturnContext) => ({
  agencija_id: c.agencyId,
  firma_id: c.companyId,
  poslovna_godina_id: c.yearId,
});
const money = (n: bigint) => scaledToDecimal(n, 2);
const q = (n: bigint) => scaledToDecimal(n, 3);
const price = (n: bigint) => scaledToDecimal(n, 4);

// Every mutation rechecks the live user, assignment and permissions within its transaction.
export async function guardReturn(
  tx: Prisma.TransactionClient,
  c: ReturnContext,
  action: PermissionAction,
  dates: Date[] = [],
  reverse = false,
) {
  await tx.$queryRaw`SELECT id FROM korisnici WHERE id=${c.userId}::uuid FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM firme WHERE id=${c.companyId}::uuid FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${c.yearId}::uuid FOR UPDATE`;
  const user = await tx.korisnik.findFirst({
    where: {
      id: c.userId,
      agencija_id: c.agencyId,
      aktivan: true,
      is_deleted: false,
      rola: { in: ["admin_agencije", "korisnik_agencije"] },
      agencija: { aktivan: true, is_deleted: false },
    },
  });
  const company = await tx.firma.findFirst({
    where: { id: c.companyId, agencija_id: c.agencyId, aktivan: true, is_deleted: false },
  });
  const year = await tx.poslovnaGodina.findFirst({ where: { id: c.yearId, firma_id: c.companyId } });
  if (!user || !company || !year) returnFail("Nemate pristup izabranoj firmi i godini.");
  if (year.zakljucena) returnFail("Poslovna godina je zaključana.");
  if (user.rola !== "admin_agencije") {
    if (
      !(await tx.korisnikFirma.findFirst({
        where: { korisnik_id: c.userId, firma_id: c.companyId, is_deleted: false },
      }))
    )
      returnFail("Nemate pristup firmi.");
    const checks = [
      ...(reverse
        ? [
            ["nalozi", "delete"],
            ["ulazni_racuni", "delete"],
          ]
        : []),
      ["robno", "view"],
      ["robno", action],
      ...(action === "post"
        ? [
            ["nalozi", "create"],
            ["nalozi", "post"],
            ["ulazni_racuni", "create"],
          ]
        : []),
    ];
    for (const [modul, akcija] of checks) {
      if (
        !(await tx.korisnikPravo.findFirst({
          where: {
            agencija_id: c.agencyId,
            korisnik_id: c.userId,
            firma_id: c.companyId,
            modul,
            akcija,
            dozvoljeno: true,
          },
        }))
      )
        returnFail("Nemate potrebna prava za povrat, nalog ili KUF.");
    }
  }
  for (const date of dates) {
    if (date < year.datum_od || date > year.datum_do) returnFail("Datum je van izabrane poslovne godine.");
    const periods = await tx.$queryRaw<
      { status: string }[]
    >`SELECT status FROM pdv_periodi WHERE firma_id=${c.companyId}::uuid AND datum_od<=${date}::date AND datum_do>=${date}::date FOR UPDATE`;
    if (periods.some((p) => p.status === "LOCKED")) returnFail("PDV period je zaključan.");
  }
  return { user, company, year };
}

async function audit(
  tx: Prisma.TransactionClient,
  c: ReturnContext,
  action: string,
  id: string,
  oldValue: unknown,
  newValue: unknown,
) {
  await auditLogInTransaction(tx, {
    korisnikId: c.userId,
    agencijaId: c.agencyId,
    firmaId: c.companyId,
    modul: "robno",
    akcija: action,
    tipEntiteta: "PovratDobavljacu",
    entitetId: id,
    staraVrijednost: oldValue,
    novaVrijednost: newValue,
  });
}
export type ReturnHeader = {
  date: Date;
  warehouseId: string;
  supplierId: string;
  calculationId: string | null;
  originalKufId: string | null;
  bookId: string | null;
  creditNumber: string;
  note: string | null;
  correction?: CustomsCorrection | null;
};
async function validateHeader(tx: Prisma.TransactionClient, c: ReturnContext, h: ReturnHeader) {
  if (!h.creditNumber || h.creditNumber.length > 120 || (h.note?.length ?? 0) > 2000)
    returnFail("Unesite broj odobrenja/povrata i ispravnu napomenu.");
  const warehouse = await tx.magacin.findFirst({
    where: { id: h.warehouseId, agencija_id: c.agencyId, firma_id: c.companyId, aktivan: true, is_deleted: false },
  });
  if (!warehouse) returnFail("Magacin nije dostupan.");
  if (
    warehouse.poslovna_jedinica_id &&
    !(await tx.poslovnaJedinica.findFirst({
      where: {
        id: warehouse.poslovna_jedinica_id,
        agencija_id: c.agencyId,
        firma_id: c.companyId,
        aktivna: true,
        is_deleted: false,
      },
    }))
  )
    returnFail("Poslovna jedinica nije aktivna.");
  const supplier = await tx.komitent.findFirst({
    where: {
      id: h.supplierId,
      aktivan: true,
      OR: [
        { agencija_id: null, firma_id: null },
        { agencija_id: c.agencyId, firma_id: null },
        { agencija_id: c.agencyId, firma_id: c.companyId },
      ],
    },
  });
  if (!supplier) returnFail("Dobavljač nije dostupan.");
  const foreign = supplier.is_foreign;
  const calculation = h.calculationId
    ? await tx.kalkulacija.findFirst({
        where: {
          id: h.calculationId,
          agencija_id: c.agencyId,
          firma_id: c.companyId,
          magacin_id: h.warehouseId,
          status: { in: ["WAITING_KUF", "POSTED"] },
          is_deleted: false,
          tip: foreign ? "IMPORT" : "DOMESTIC",
          datum_kalkulacije: { lte: h.date },
        },
      })
    : null;
  if (h.calculationId && !calculation) returnFail("Izvorna kalkulacija ne odgovara magacinu ili datumu.");
  let originalId = h.originalKufId;
  if (calculation) {
    if (foreign) {
      const uk = snapshotOf(calculation.uvoz);
      if (!uk || !uk.form.bills.some((b) => b.supplier === h.supplierId))
        returnFail("Izaberite dobavljača sa UK.");
      if (!originalId && calculation.status === "POSTED") {
        const candidates = await tx.kufEntry.findMany({
          where: {
            agencija_id: c.agencyId,
            firma_id: c.companyId,
            journal_id: calculation.nalog_id,
            dobavljac_id: h.supplierId,
            source_type: "CALCULATION",
            is_deleted: false,
          },
        });
        if (candidates.length !== 1) returnFail("Izaberite konkretnu fakturu iz UK.");
        originalId = candidates[0].id;
      }
    } else {
      if (calculation.dobavljac_id !== h.supplierId) returnFail("Kalkulacija ne pripada dobavljaču.");
      originalId ??= calculation.kuf_entry_id;
    }
  }
  const original = originalId
    ? await tx.kufEntry.findFirst({
        where: {
          id: originalId,
          agencija_id: c.agencyId,
          firma_id: c.companyId,
          dobavljac_id: h.supplierId,
          is_deleted: false,
          vat_transaction_type: foreign ? "IMPORT" : "DOMESTIC",
          total_gross: { gt: 0 },
          invoice_date: { lte: h.date },
        },
      })
    : null;
  if (originalId && !original) returnFail("Izvorni KUF račun ne odgovara dobavljaču ili datumu.");
  if (
    original &&
    calculation &&
    (foreign
      ? !calculation.nalog_id ||
        original.journal_id !== calculation.nalog_id ||
        original.source_type !== "CALCULATION"
      : calculation.kuf_entry_id !== original.id)
  )
    returnFail("Izvorni račun ne pripada kalkulaciji.");
  if (foreign && original && original.customs_declaration_date && original.customs_declaration_date > h.date)
    returnFail("Povrat je prije izvorne JCI.");
  if (h.correction && (!foreign || !original?.is_import))
    returnFail("Za carinsku korekciju izaberite izvorni uvozni KUF račun.");
  const correction = h.correction ? normalizeCorrection(h.correction, h.date) : null;
  if (
    correction &&
    original?.customs_declaration_date &&
    original.customs_declaration_date > new Date(correction.date)
  )
    returnFail("Korekcija je prije izvorne JCI.");
  const calculationId =
    calculation?.id ??
    (original?.source_type === "CALCULATION" && original.journal_id
      ? (
          await tx.kalkulacija.findFirst({
            where: {
              agencija_id: c.agencyId,
              firma_id: c.companyId,
              nalog_id: original.journal_id,
              magacin_id: h.warehouseId,
              is_deleted: false,
              datum_kalkulacije: { lte: h.date },
            },
          })
        )?.id
      : null);
  if (original?.source_type === "CALCULATION" && !calculationId)
    returnFail("Provjerite magacin i datum izvorne kalkulacije.");
  if (h.bookId) {
    const book = await tx.kufBook.findFirst({
      where: {
        id: h.bookId,
        ...returnScope(c),
        is_deleted: false,
        status: "OPEN",
        mjesec: h.date.getUTCMonth() + 1,
        racun_vrsta: { aktivna: true },
      },
    });
    if (!book) returnFail("Izaberite otvorenu KUF knjigu u mjesecu povrata.");
  }
  return { warehouse, foreign, originalId, calculationId: calculationId ?? null, correction };
}

export async function saveReturnHeader(
  tx: Prisma.TransactionClient,
  c: ReturnContext,
  h: ReturnHeader,
  id?: string,
) {
  await guardReturn(tx, c, id ? "update" : "create", [h.date]);
  const previous = id ? await editableReturn(tx, c, id) : null;
  const { warehouse, originalId, calculationId, correction } = await validateHeader(tx, c, h);
  if (
    previous?.stavke.length &&
    (previous.magacin_id !== h.warehouseId ||
      previous.dobavljac_id !== h.supplierId ||
      previous.kalkulacija_id !== calculationId ||
      previous.originalni_kuf_id !== originalId)
  )
    returnFail("Prije promjene magacina, dobavljača ili izvora uklonite stavke nacrta.");
  const data = {
    datum: h.date,
    magacin_id: h.warehouseId,
    dobavljac_id: h.supplierId,
    poslovna_jedinica_id:
      previous && previous.magacin_id === h.warehouseId
        ? previous.poslovna_jedinica_id
        : warehouse.poslovna_jedinica_id,
    kalkulacija_id: calculationId,
    originalni_kuf_id: originalId,
    korekcija_carine: correction ?? Prisma.DbNull,
    kuf_book_id: h.bookId,
    broj_odobrenja: h.creditNumber,
    napomena: h.note,
    updated_by: c.userId,
  };
  let saved;
  if (id) saved = await tx.povratDobavljacu.update({ where: { id }, data });
  else {
    const last = await tx.povratDobavljacu.findFirst({
      where: { firma_id: c.companyId, poslovna_godina_id: c.yearId },
      orderBy: { broj: "desc" },
    });
    const n = (last?.broj ?? 0) + 1;
    const year = await tx.poslovnaGodina.findUniqueOrThrow({ where: { id: c.yearId } });
    saved = await tx.povratDobavljacu.create({
      data: {
        ...returnScope(c),
        ...data,
        broj: n,
        interni_broj: supplierReturnNumber(year.godina, n),
        created_by: c.userId,
      },
    });
  }
  await audit(tx, c, id ? "update_supplier_return" : "create_supplier_return", saved.id, previous, saved);
  return saved.id;
}

async function editableReturn(tx: Prisma.TransactionClient, c: ReturnContext, id: string) {
  await tx.$queryRaw`SELECT id FROM povrati_dobavljacu WHERE id=${id}::uuid AND firma_id=${c.companyId}::uuid FOR UPDATE`;
  const doc = await tx.povratDobavljacu.findFirst({
    where: { id, ...returnScope(c), is_deleted: false },
    include: { stavke: { orderBy: { redni_broj: "asc" } } },
  });
  if (!doc || doc.status !== "DRAFT" || doc.nalog_id || doc.kuf_entry_id)
    returnFail("Dokument nije dostupan nacrt.");
  await guardReturn(tx, c, "view", [doc.datum]);
  return doc;
}
export type ReturnLine = {
  itemId: string;
  quantity: bigint;
  creditPrice: bigint;
  vatRateId: string;
  calculationLineId: string | null;
};
export async function saveReturnLine(
  tx: Prisma.TransactionClient,
  c: ReturnContext,
  id: string,
  line: ReturnLine,
  lineId?: string,
) {
  await guardReturn(tx, c, "update");
  const doc = await editableReturn(tx, c, id);
  const existing = lineId ? doc.stavke.find((l) => l.id === lineId) : null;
  if (lineId && !existing) returnFail("Stavka nije pronađena.");
  const item = await tx.artikal.findFirst({
    where: {
      id: line.itemId,
      firma_id: c.companyId,
      agencija_id: c.agencyId,
      aktivan: true,
      is_deleted: false,
      usluga: false,
      prati_zalihe: true,
    },
  });
  const supplier = await tx.komitent.findUniqueOrThrow({ where: { id: doc.dobavljac_id } });
  if (!supplier.is_foreign && !line.vatRateId) returnFail("Izaberite ulaznu stopu PDV-a.");
  const rate = await tx.pdvStopa.findFirst({
    where: {
      ...(supplier.is_foreign ? { procenat: 0 } : { id: line.vatRateId }),
      agencija_id: c.agencyId,
      aktivna: true,
    },
  });
  if (!rate && supplier.is_foreign) returnFail("Aktivirajte PDV stopu 0% za ino odobrenje.");
  if (!item || !rate || line.quantity <= BigInt(0) || line.creditPrice <= BigInt(0))
    returnFail("Izaberite aktivnu robu, stopu i pozitivnu količinu/cijenu.");
  if (doc.stavke.some((l) => l.id !== lineId && l.artikal_id === line.itemId)) returnFail("Artikal je već dodat.");
  if (line.calculationLineId) {
    if (!doc.kalkulacija_id) returnFail("Prvo povežite kalkulaciju u zaglavlju.");
    const source = await tx.stavkaKalkulacije.findFirst({
      where: { id: line.calculationLineId, kalkulacija_id: doc.kalkulacija_id, artikal_id: line.itemId },
    });
    if (!source || line.quantity > decimalToScaled(source.kolicina, 3))
      returnFail("Izvorna stavka ili količina nije ispravna.");
  }
  const data = {
    artikal_id: line.itemId,
    kolicina: q(line.quantity),
    cijena_odobrenja: price(line.creditPrice),
    pdv_stopa_id: rate.id,
    pdv_procenat: rate.procenat,
    stavka_kalkulacije_id: line.calculationLineId,
    updated_by: c.userId,
  };
  const saved = lineId
    ? await tx.stavkaPovrataDobavljacu.update({ where: { id: lineId }, data })
    : await tx.stavkaPovrataDobavljacu.create({
        data: {
          ...data,
          povrat_dobavljacu_id: id,
          redni_broj: Math.max(0, ...doc.stavke.map((l) => l.redni_broj)) + 1,
          created_by: c.userId,
        },
      });
  await audit(tx, c, "save_supplier_return_line", id, existing, saved);
}
export async function deleteReturnDraft(
  tx: Prisma.TransactionClient,
  c: ReturnContext,
  id: string,
  lineId?: string,
) {
  await guardReturn(tx, c, lineId ? "update" : "delete");
  const doc = await editableReturn(tx, c, id);
  if (lineId) {
    if (!doc.stavke.some((l) => l.id === lineId)) returnFail("Stavka nije pronađena.");
    await tx.stavkaPovrataDobavljacu.delete({ where: { id: lineId } });
  } else {
    // The audit retains source references; a discarded draft must not pin an empty KUF book.
    await tx.stavkaPovrataDobavljacu.updateMany({
      where: { povrat_dobavljacu_id: id },
      data: { stavka_kalkulacije_id: null },
    });
    await tx.povratDobavljacu.update({
      where: { id },
      data: {
        status: "DELETED",
        is_deleted: true,
        deleted_at: new Date(),
        deleted_by: c.userId,
        delete_reason: "Brisanje nacrta povrata",
        kuf_book_id: null,
        originalni_kuf_id: null,
        kalkulacija_id: null,
        updated_by: c.userId,
      },
    });
  }
  await audit(tx, c, lineId ? "delete_supplier_return_line" : "delete_supplier_return_draft", id, doc, {
    lineId,
    deleted: true,
  });
}

async function resolveReturnAccount(tx: Prisma.TransactionClient, c: ReturnContext, code: string, date: Date) {
  const account = await templateAccount(tx, c.companyId, code, true, date);
  if (!account) returnFail(`Konto ${code} nije dostupan.`);
  if (
    !account.aktivan ||
    account.override_type === "DEACTIVATED" ||
    account.tip_konta !== "analiticko" ||
    code.length < 4
  )
    returnFail(`Konto ${code} nije aktivno analitičko konto.`);
  return account;
}

// Caller must use one serializable transaction. All failures throw: never commit partial stock.
export async function postSupplierReturn(
  tx: Prisma.TransactionClient,
  c: ReturnContext,
  id: string,
  confirmation = "",
) {
  const { company, year } = await guardReturn(tx, c, "post");
  await tx.$queryRaw`SELECT id FROM povrati_dobavljacu WHERE id=${id}::uuid AND firma_id=${c.companyId}::uuid FOR UPDATE`;
  const done = await tx.povratDobavljacu.findFirst({ where: { id, ...returnScope(c), is_deleted: false } });
  if (done?.status === "POSTED" && done.nalog_id && done.kuf_entry_id) return id;
  const doc = await editableReturn(tx, c, id);
  if (!doc.stavke.length || !doc.kuf_book_id) returnFail("Dodajte stavke i izaberite KUF knjigu mjeseca povrata.");
  const { warehouse, foreign, originalId } = await validateHeader(tx, c, {
    correction: doc.korekcija_carine as CustomsCorrection | null,
    date: doc.datum,
    warehouseId: doc.magacin_id,
    supplierId: doc.dobavljac_id,
    calculationId: doc.kalkulacija_id,
    originalKufId: doc.originalni_kuf_id,
    bookId: doc.kuf_book_id,
    creditNumber: doc.broj_odobrenja,
    note: doc.napomena,
  });
  if (
    doc.poslovna_jedinica_id &&
    !(await tx.poslovnaJedinica.findFirst({
      where: {
        id: doc.poslovna_jedinica_id,
        firma_id: c.companyId,
        agencija_id: c.agencyId,
        aktivna: true,
        is_deleted: false,
      },
    }))
  )
    returnFail("Poslovna jedinica dokumenta nije aktivna.");
  doc.originalni_kuf_id = originalId;
  if (foreign && doc.kalkulacija_id) {
    const uk = await tx.kalkulacija.findFirstOrThrow({
      where: {
        id: doc.kalkulacija_id,
        firma_id: c.companyId,
        agencija_id: c.agencyId,
        tip: "IMPORT",
        is_deleted: false,
      },
      include: { stavke: { orderBy: { redni_broj: "asc" } } },
    });
    const data = snapshotOf(uk.uvoz);
    const entry = originalId ? await tx.kufEntry.findUniqueOrThrow({ where: { id: originalId } }) : null;
    const valid = data.form.bills.flatMap((bill, i) =>
      bill.lines.map(
        () => bill.supplier === doc.dobavljac_id && (!entry || data.invoices[i].source === entry.source_id),
      ),
    );
    const lines = uk.stavke.filter((_, i) => valid[i]);
    for (const line of doc.stavke)
      if (
        !lines.some(
          (l) =>
            l.artikal_id === line.artikal_id &&
            (!line.stavka_kalkulacije_id || l.id === line.stavka_kalkulacije_id),
        )
      )
        returnFail("Artikal ili stavka ne pripada izabranoj ino fakturi.");
  }
  const taxes = await returnTax(tx, doc, foreign, company.pdv_obveznik);
  const before: Record<string, Record<string, string>> = {};
  const settings = await effectiveDefaultAccounts(
    tx,
    {
      where: {
        firma_id: c.companyId,
        dokument_tip: supplierReturnScope.documentType,
        podvrsta: supplierReturnScope.subtype,
      },
    },
    doc.datum,
    warehouse.tip_prodaje === "RETAIL",
  );
  const signed = new Map<string, bigint>();
  const tax = new Map<
    string,
    {
      id: string;
      code: string;
      name: string;
      percent: Prisma.Decimal;
      base: bigint;
      vat: bigint;
      deductible: bigint;
    }
  >();
  let cost = BigInt(0),
    retail = BigInt(0),
    margin = BigInt(0),
    included = BigInt(0),
    base = BigInt(0),
    vat = BigInt(0);
  for (const line of [...doc.stavke].sort((a, b) => a.artikal_id.localeCompare(b.artikal_id))) {
    const item = await tx.artikal.findFirst({
      where: {
        id: line.artikal_id,
        firma_id: c.companyId,
        agencija_id: c.agencyId,
        aktivan: true,
        is_deleted: false,
        usluga: false,
        prati_zalihe: true,
      },
    });
    const rate = await tx.pdvStopa.findFirst({
      where: { id: line.pdv_stopa_id, agencija_id: c.agencyId, aktivna: true },
    });
    if (foreign && !line.pdv_procenat.isZero()) returnFail("Ino odobrenje mora biti bez domaćeg PDV-a.");
    if (!item || !rate || !rate.procenat.equals(line.pdv_procenat))
      returnFail("Artikal ili PDV stopa su promijenjeni. Provjerite stavke.");
    const quantity = decimalToScaled(line.kolicina, 3);
    if (line.stavka_kalkulacije_id) {
      const original = await tx.stavkaKalkulacije.findFirst({
        where: {
          id: line.stavka_kalkulacije_id,
          kalkulacija_id: doc.kalkulacija_id ?? "00000000-0000-0000-0000-000000000000",
          artikal_id: line.artikal_id,
        },
      });
      if (!original) returnFail("Veza sa izvornom stavkom nije ispravna.");
      const returned = await tx.stavkaPovrataDobavljacu.aggregate({
        where: { stavka_kalkulacije_id: original.id, povrat_dobavljacu: { status: "POSTED", is_deleted: false } },
        _sum: { kolicina: true },
      });
      if (
        quantity + decimalToScaled(returned._sum.kolicina ?? new Prisma.Decimal(0), 3) >
        decimalToScaled(original.kolicina, 3)
      )
        returnFail("Ukupni povrati prelaze količinu izvorne stavke.");
    }
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`stock:${c.companyId}:${c.yearId}:${line.artikal_id}`}))`;
    await tx.$queryRaw`SELECT id FROM stanja_zaliha WHERE firma_id=${c.companyId}::uuid AND poslovna_godina_id=${c.yearId}::uuid AND magacin_id=${doc.magacin_id}::uuid AND artikal_id=${line.artikal_id}::uuid FOR UPDATE`;
    const key = {
      firma_id: c.companyId,
      poslovna_godina_id: c.yearId,
      magacin_id: doc.magacin_id,
      artikal_id: line.artikal_id,
    };
    const state = await tx.stanjeZaliha.findUnique({
      where: { firma_id_poslovna_godina_id_magacin_id_artikal_id: key },
    });
    const value = (
      field:
        | "kolicina"
        | "prosjecna_nabavna_cijena"
        | "nabavna_vrijednost"
        | "maloprodajna_vrijednost"
        | "razlika_u_cijeni"
        | "ukalkulisani_pdv",
      scale: number,
    ) => decimalToScaled(state?.[field] ?? new Prisma.Decimal(0), scale);
    const source = {
      quantityMilli: value("kolicina", 3),
      averageCostTenThousand: value("prosjecna_nabavna_cijena", 4),
      costCents: value("nabavna_vrijednost", 2),
      retailCents: value("maloprodajna_vrijednost", 2),
      marginCents: value("razlika_u_cijeni", 2),
      includedVatCents: value("ukalkulisani_pdv", 2),
    };
    if (!(warehouse.dozvoli_negativan_lager ?? company.dozvoli_negativan_lager) && quantity > source.quantityMilli)
      returnFail(`Nema dovoljno robe: ${item.sifra}.`);
    before[line.artikal_id] = Object.fromEntries(Object.entries(source).map(([k, v]) => [k, v.toString()]));
    const amounts = calculateSupplierReturn({
      source,
      deductibleCents: taxes.deductible.get(line.id),
      customsStockCredit: taxes.allocated.get(line.id),
      quantity,
      creditPrice: decimalToScaled(line.cijena_odobrenja, 4),
      vatPercent: decimalToScaled(line.pdv_procenat, 2),
      deductible: company.pdv_obveznik,
      retail: warehouse.tip_prodaje === "RETAIL",
    });
    const slice = amounts.stock;
    const afterQty = source.quantityMilli - quantity;
    const afterCost = source.costCents - slice.costCents;
    // Preserve cost/quantity ratio after cent rounding; exact empty stock has zero average.
    const avg =
      afterQty > BigInt(0) && afterCost >= BigInt(0)
        ? (afterCost * BigInt(100000) + afterQty / BigInt(2)) / afterQty
        : afterQty === BigInt(0)
          ? BigInt(0)
          : source.averageCostTenThousand || slice.unitCostTenThousand;
    const stockData = {
      kolicina: q(afterQty),
      prosjecna_nabavna_cijena: price(avg),
      nabavna_vrijednost: money(afterCost),
      maloprodajna_vrijednost: money(source.retailCents - slice.retailCents),
      razlika_u_cijeni: money(source.marginCents - slice.marginCents),
      ukalkulisani_pdv: money(source.includedVatCents - slice.includedVatCents),
    };
    await tx.stanjeZaliha.upsert({
      where: { firma_id_poslovna_godina_id_magacin_id_artikal_id: key },
      create: { ...returnScope(c), ...key, ...stockData },
      update: stockData,
    });
    await tx.prometZaliha.create({
      data: {
        ...returnScope(c),
        magacin_id: doc.magacin_id,
        artikal_id: line.artikal_id,
        tip_dokumenta: "SUPPLIER_RETURN",
        dokument_id: id,
        stavka_dokumenta_id: line.id,
        datum_prometa: doc.datum,
        smjer: "OUT",
        kolicina: q(quantity),
        jedinicna_nabavna_cijena: price(slice.unitCostTenThousand),
        nabavna_vrijednost: money(slice.costCents),
        prodajna_vrijednost: money(slice.retailCents),
        razlika_u_cijeni: money(slice.marginCents),
        ukalkulisani_pdv: money(slice.includedVatCents),
        prosjecna_cijena_nakon: price(avg),
        kolicina_nakon: q(afterQty),
        created_by: c.userId,
      },
    });
    await tx.stavkaPovrataDobavljacu.update({
      where: { id: line.id },
      data: {
        osnovica: money(amounts.base),
        ulazni_pdv: money(amounts.vat),
        jedinicna_nabavna_cijena: price(slice.unitCostTenThousand),
        nabavna_vrijednost: money(slice.costCents),
        prodajna_cijena_sa_pdv: price(quantity ? (slice.retailCents * BigInt(100000)) / quantity : BigInt(0)),
        maloprodajna_vrijednost: money(slice.retailCents),
        razlika_u_cijeni: money(slice.marginCents),
        ukalkulisani_pdv: money(slice.includedVatCents),
        updated_by: c.userId,
      },
    });
    for (const [purpose, amount] of amounts.signed)
      signed.set(purpose, (signed.get(purpose) ?? BigInt(0)) + amount);
    const group = tax.get(rate.id) ?? {
      id: rate.id,
      code: rate.sifra,
      name: rate.naziv,
      percent: rate.procenat,
      base: BigInt(0),
      vat: BigInt(0),
      deductible: BigInt(0),
    };
    group.deductible += amounts.deductible;
    group.base += amounts.base;
    group.vat += amounts.vat;
    tax.set(rate.id, group);
    cost += slice.costCents;
    retail += slice.retailCents;
    margin += slice.marginCents;
    included += slice.includedVatCents;
    base += amounts.base;
    vat += amounts.vat;
  }
  if (
    [cost, retail, margin, included, base, vat, base + vat].some(
      (amount) => amount > BigInt("99999999999999") || amount < -BigInt("99999999999999"),
    )
  )
    returnFail("Ukupan iznos prelazi dozvoljenu veličinu novčanog polja.");
  const codes: string[] = [];
  const journalLines: Prisma.StavkaNalogaUncheckedCreateWithoutNalogInput[] = [];
  const expanded = [...signed].flatMap(([purpose, amount]) => {
    if (
      !amount ||
      purpose !== "RETURN_INPUT_VAT" ||
      !settings.some((r) => r.namjena === purpose && r.pdv_stopa_sifra !== "GENERAL")
    )
      return [{ purpose, amount, rate: "GENERAL" }];
    const parts = [...tax.values()].map((t) => ({ purpose, amount: -t.deductible, rate: t.code }));
    if (parts.reduce((a, b) => a + b.amount, BigInt(0)) !== amount)
      returnFail("Razrada ulaznog PDV-a ne odgovara povratu.");
    return parts;
  });
  const scheme = foreign
    ? ((await activeScheme(tx, c.companyId, doc.datum)) ?? combine(await planIdFor(tx, doc.datum), []))
    : null;
  // A negative amount remains on the original side. Only new loss/gain lines are ordinary postings.
  async function add(
    code: string,
    side: string,
    value: bigint,
    label: string,
    partner: string | null = null,
    customs = false,
  ) {
    if (!value) return;
    const account = await resolveReturnAccount(tx, c, code, doc.datum);
    if (account.analitika_obavezna && !partner) returnFail("Konto " + code + " zahtijeva partnera.");
    if (account.koristi_radnu_jedinicu && !doc.poslovna_jedinica_id)
      returnFail("Konto " + code + " zahtijeva poslovnu jedinicu.");
    codes.push(code);
    journalLines.push({
      konto_id: account.id,
      komitent_id: partner,
      poslovna_jedinica_id: doc.poslovna_jedinica_id,
      duguje: side === "D" ? money(value) : "0",
      potrazuje: side === "P" ? money(value) : "0",
      redni_broj: journalLines.length + 1,
      opis: label + " · " + doc.interni_broj,
      broj_dokumenta: customs ? taxes.correction!.number : doc.broj_odobrenja,
      datum_dokumenta: customs ? new Date(taxes.correction!.date) : doc.datum,
      created_by: c.userId,
      updated_by: c.userId,
    });
  }
  const difference: string[] = [];
  for (const { purpose, amount, rate } of expanded) {
    if (!amount || purpose === "CUSTOMS_STOCK") continue;
    const field = supplierReturnFields.find((f) => f.purpose === purpose)!;
    const setting = settings.find((s) => s.namjena === purpose && s.pdv_stopa_sifra === rate);
    const key =
      purpose === "RETURN_SUPPLIER"
        ? "IMPORT.IMPORT_SUPPLIER_ACCOUNT"
        : "SUPPLIER_RETURN." +
          (purpose === "RETURN_INVENTORY" && warehouse.tip_prodaje === "RETAIL" ? "retail" : purpose);
    const code = scheme ? scheme.get(key) : setting?.sifra_konta;
    if (!code || (!scheme && setting?.smjer !== field.direction))
      returnFail("Podesite konto i smjer za " + field.label + ".");
    if (
      (purpose === "RETURN_LOSS" && !code.startsWith("5")) ||
      (purpose === "RETURN_GAIN" && !code.startsWith("6"))
    )
      returnFail("Konto razlike mora biti klasa 5/6.");
    const value = field.direction === "D" ? amount : -amount;
    if (purpose === "RETURN_LOSS" || purpose === "RETURN_GAIN")
      difference.push((purpose === "RETURN_LOSS" ? "Rashod" : "Prihod") + " " + money(value) + " € na " + code);
    await add(code, field.direction, value, field.label, purpose === "RETURN_SUPPLIER" ? doc.dobavljac_id : null);
  }
  if (scheme && taxes.correction) {
    await add(
      scheme.get(
        taxes.forwarder ? "IMPORT.IMPORT_CUSTOMS_PAYABLE_ACCOUNT" : "IMPORT.IMPORT_DIRECT_CUSTOMS_ACCOUNT",
      ),
      "P",
      -taxes.duty - taxes.total,
      "Korekcija dažbina",
      taxes.forwarder,
      true,
    );
    await add(
      scheme.get("IMPORT.IMPORT_CUSTOMS_DUTY_COST_ACCOUNT"),
      "D",
      -taxes.dutyCost,
      "Storno carine",
      null,
      true,
    );
    if (company.pdv_obveznik)
      for (const [i, r] of [21, 15, 7].entries())
        await add(scheme.get("VAT.import." + r), "D", -taxes.vat[i], "Carinski PDV " + r + "%", null, true);
  }
  if (
    journalLines.reduce(
      (sum, l) => sum + decimalToScaled(String(l.duguje), 2) - decimalToScaled(String(l.potrazuje), 2),
      BigInt(0),
    ) !== BigInt(0) ||
    base + vat <= BigInt(0)
  )
    returnFail("Povrat nije izbalansiran ili je iznos nula.");
  if (difference.length) {
    const token = createHash("sha256")
      .update(
        JSON.stringify([id, doc.updated_at, before, journalLines.map((l, i) => ({ ...l, konto_id: codes[i] }))]),
      )
      .digest("hex");
    if (confirmation !== token)
      throw new ReturnDifference(
        "Odobrenje se razlikuje od vrijednosti lagera. " +
          difference.join(". ") +
          ". Provjerite iznos pa potvrdite razliku.",
        token,
      );
  }
  const type = await tx.vrstaNaloga.findFirst({
    where: { sifra: "SUPPLIER_RETURN", aktivan: true, ...journalTypeScope(c.agencyId, c.companyId) },
  });
  if (!type) returnFail("Nedostaje vrsta naloga za povrat dobavljaču.");
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`journal-number:${c.companyId}:${c.yearId}:${type.id}`}))`;
  const last = await tx.nalog.findFirst({
    where: { firma_id: c.companyId, poslovna_godina_id: c.yearId, vrsta_naloga_id: type.id },
    orderBy: { broj: "desc" },
  });
  const number = (last?.broj ?? 0) + 1;
  const journal = await tx.nalog.create({
    data: {
      ...returnScope(c),
      poslovna_jedinica_id: doc.poslovna_jedinica_id,
      vrsta_naloga_id: type.id,
      broj: number,
      sifra: formatJournalCode(type.prefiks, year.godina, number),
      datum: doc.datum,
      datum_knjizenja: doc.datum,
      opis: `Povrat dobavljaču ${doc.interni_broj}`,
      status: "POSTED",
      source_type: "SUPPLIER_RETURN",
      source_module: "SUPPLIER_RETURN",
      izvorni_dokument_id: id,
      proknjizen_at: new Date(),
      proknjizen_by: c.userId,
      created_by: c.userId,
      updated_by: c.userId,
      stavke: { create: journalLines },
    },
  });
  await tx.$queryRaw`SELECT id FROM kuf_books WHERE id=${doc.kuf_book_id}::uuid FOR UPDATE`;
  const lastKuf = await tx.kufEntry.findFirst({
    where: { firma_id: c.companyId, poslovna_godina_id: c.yearId },
    orderBy: { redni_broj: "desc" },
  });
  const kn = (lastKuf?.redni_broj ?? 0) + 1;
  const input = foreign ? taxes.total : vat;
  const deductible = foreign
    ? company.pdv_obveznik
      ? input
      : BigInt(0)
    : [...tax.values()].reduce((s, t) => s + t.deductible, BigInt(0));
  const entry = await tx.kufEntry.create({
    data: {
      ...returnScope(c),
      kuf_book_id: doc.kuf_book_id,
      poslovna_jedinica_id: doc.poslovna_jedinica_id,
      dobavljac_id: doc.dobavljac_id,
      redni_broj: kn,
      internal_kuf_number: `KUF-${year.godina}-${String(kn).padStart(4, "0")}`,
      supplier_invoice_number: doc.broj_odobrenja,
      invoice_date: doc.datum,
      receipt_date: doc.datum,
      vat_transaction_type: foreign ? "IMPORT" : "DOMESTIC",
      is_import: foreign,
      ...(foreign
        ? {
            goods_value: money(-base),
            customs_declaration_number: taxes.correction?.number ?? null,
            customs_declaration_date: taxes.correction ? new Date(taxes.correction.date) : null,
            customs_base_amount: money(-taxes.base),
            customs_duty_amount: money(-taxes.duty),
            customs_vat_amount: money(-taxes.total),
            carinski_pdv_7: money(-taxes.vat[2]),
            carinski_pdv_15: money(-taxes.vat[1]),
          }
        : {}),
      total_base: money(foreign ? -taxes.base : -base),
      total_input_vat: money(-input),
      deductible_vat: money(-deductible),
      non_deductible_vat: money(deductible - input),
      total_gross: money(-base - vat),
      source_type: "SUPPLIER_RETURN",
      source_id: id,
      posting_mode: "SOURCE_DOCUMENT",
      posting_status: "POSTED",
      journal_id: journal.id,
      note: `Povrat dobavljaču ${doc.interni_broj}`,
      created_by: c.userId,
      updated_by: c.userId,
      tax_lines: {
        create: foreign
          ? []
          : [...tax.values()].map((g) => ({
              vat_rate_id: g.id,
              vat_rate_code: g.code,
              vat_rate_name: g.name,
              vat_rate_percent: g.percent,
              tax_base: money(-g.base),
              input_vat_amount: money(-g.vat),
              deductible_vat_amount: money(-g.deductible),
              non_deductible_vat_amount: money(g.deductible - g.vat),
              total_with_vat: money(-g.base - g.vat),
              created_by: c.userId,
            })),
      },
    },
  });
  const updated = await tx.povratDobavljacu.update({
    where: { id },
    data: {
      status: "POSTED",
      snimak_lagera: before,
      originalni_kuf_id: originalId,
      nalog_id: journal.id,
      kuf_entry_id: entry.id,
      ukupna_osnovica: money(base),
      ukupni_ulazni_pdv: money(vat),
      ukupno_odobrenje: money(base + vat),
      ukupna_nabavna_vrijednost: money(cost),
      ukupna_maloprodajna_vrijednost: money(retail),
      ukupna_razlika_u_cijeni: money(margin),
      ukupni_ukalkulisani_pdv: money(included),
      posted_at: new Date(),
      posted_by: c.userId,
      updated_by: c.userId,
    },
  });
  await audit(tx, c, "post_supplier_return", id, doc, updated);
  return id;
}
