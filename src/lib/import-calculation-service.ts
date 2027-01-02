import { randomUUID } from "node:crypto";
import type { Prisma, Kalkulacija } from "@prisma/client";
import { auditLogInTransaction } from "./audit";
import { allocateByValue, decimalToScaled, scaledToDecimal } from "./inventory-calculation";
import {
  computeImport,
  euro,
  newDeclaration,
  newImportBill,
  newImportLine,
  problem,
  snapshotOf,
  type Declaration,
  type ImportSnapshot,
} from "./import-calculation";

type Db = Prisma.TransactionClient;
type Scope = { agencija_id: string; firma_id: string; poslovna_godina_id: string };
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const date = (s: string) => {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(s) ||
    !Number.isFinite(Date.parse(s)) ||
    new Date(s).toISOString().slice(0, 10) !== s
  )
    problem("Provjerite datume deklaracije i faktura.");
  return new Date(s);
};
function fields<T extends object>(template: T, input: unknown): T {
  if (!input || typeof input !== "object") problem("Nepotpun dokument.");
  for (const [key, v] of Object.entries(template)) {
    const val = (input as Record<string, unknown>)[key];
    if (typeof v === "string") {
      if (typeof val !== "string" || val.length > 150) problem("Provjerite obavezna polja dokumenta.");
      Object.assign(template, { [key]: val.trim() });
    } else if (!Array.isArray(val) || !val.length || val.length > 1000)
      problem("Unesite fakturu i najmanje jedan artikal.");
  }
  return template;
}
export function readDeclaration(raw: string) {
  let data: Declaration;
  try {
    data = JSON.parse(raw);
  } catch {
    return problem("Neispravni podaci kalkulacije.");
  }
  const f = fields(newDeclaration(), data);
  f.bills = data.bills.map((b) => ({
    ...fields(newImportBill(), b),
    lines: b.lines.map((l) => fields(newImportLine(), l)),
  }));
  f.jci = f.jci.toUpperCase();
  if (
    !f.jci ||
    !uuid.test(f.warehouse) ||
    !["CARINA", "SPEDITER"].includes(f.creditor) ||
    !["STOCK", "EXPENSE"].includes(f.treatment) ||
    !["AUTO", "MANUAL"].includes(f.allocation)
  )
    problem("Provjerite broj JCI, magacin i način obračuna.");
  if (f.creditor === "CARINA") f.forwarder = "";
  if (f.creditor === "SPEDITER" && !uuid.test(f.forwarder)) problem("Izaberite špeditera.");
  if (date(f.date) < date(f.jciDate) || f.date.slice(0, 7) !== f.jciDate.slice(0, 7))
    problem("Datum kalkulacije mora biti u mjesecu JCI, od datuma JCI nadalje.");
  const keys = new Set<string>();
  for (const b of f.bills) {
    b.currency = b.currency.toUpperCase();
    if (
      !uuid.test(b.supplier) ||
      !b.number ||
      date(b.date) > date(f.date) ||
      !/^[A-Z]{3}$/.test(b.currency) ||
      b.lines.some((l) => !uuid.test(l.item))
    )
      problem("Provjerite dobavljača, broj, datum, valutu i artikle svake fakture.");
    const key = b.supplier + b.number.toUpperCase();
    if (keys.has(key)) problem("Ista faktura je dodata dva puta.");
    keys.add(key);
  }
  return f;
}

export async function existingImport(
  tx: Db,
  scope: Scope,
  jci: string | null,
  bills: { supplier: string; number: string; date: string }[],
  exclude?: string,
) {
  const [conflict] = await tx.$queryRaw<{ hit: boolean }[]>`
 SELECT EXISTS (
   SELECT 1 FROM kalkulacije k
   WHERE k.agencija_id=${scope.agencija_id}::uuid AND k.firma_id=${scope.firma_id}::uuid
     AND k.poslovna_godina_id=${scope.poslovna_godina_id}::uuid AND NOT k.is_deleted
     AND k.tip='IMPORT' AND k.id IS DISTINCT FROM ${exclude || null}::uuid
     AND (upper(btrim(k.uvoz->>'jci'))=upper(btrim(${jci}::text)) OR EXISTS (
       SELECT 1 FROM jsonb_array_elements(k.uvoz->'form'->'bills') b
       JOIN jsonb_array_elements(${JSON.stringify(bills.map(({ supplier, number, date }) => ({ supplier, number, date })))}::jsonb) v
         ON b->>'supplier'=v->>'supplier' AND upper(b->>'number')=upper(btrim(v->>'number'))
         AND b->>'date'=v->>'date'
     ))
 ) AS hit`;
  return conflict.hit;
}
export async function kufConflict(tx: Db, scope: Scope, f: Declaration) {
  return tx.kufEntry.findFirst({
    where: {
      ...scope,
      is_deleted: false,
      OR: [
        { customs_declaration_number: { equals: f.jci, mode: "insensitive" } },
        ...f.bills.map((b) => ({
          dobavljac_id: b.supplier,
          supplier_invoice_number: { equals: b.number, mode: "insensitive" as const },
          invoice_date: date(b.date),
        })),
      ],
    },
    select: { id: true },
  });
}

export async function validateImport(tx: Db, scope: Scope, f: Declaration) {
  const { firma_id, agencija_id, poslovna_godina_id } = scope;
  const day = date(f.date);
  const year = await tx.poslovnaGodina.findFirst({
    where: {
      id: poslovna_godina_id,
      firma_id,
      zakljucena: false,
      datum_od: { lte: date(f.jciDate) },
      datum_do: { gte: day },
    },
    select: { firma: { select: { pdv_obveznik: true } } },
  });
  if (
    !year ||
    (await tx.pdvPeriod.count({ where: { ...scope, status: "LOCKED", mjesec: day.getUTCMonth() + 1 } }))
  )
    problem("Provjerite godinu i zaključavanje PDV perioda JCI.");
  const warehouse = await tx.magacin.findFirst({
    where: { id: f.warehouse, agencija_id, firma_id, aktivan: true, is_deleted: false },
  });
  if (!warehouse) problem("Izaberite aktivan magacin.");
  const ids = [...new Set(f.bills.flatMap((b) => b.lines.map((l) => l.item)))];
  const items = await tx.artikal.findMany({
    where: { id: { in: ids }, firma_id, agencija_id, aktivan: true, is_deleted: false, usluga: false },
    select: { id: true, sifra: true, naziv: true, pdv_stopa: { select: { procenat: true, aktivna: true } } },
  });
  if (items.length !== ids.length || items.some((i) => year.firma.pdv_obveznik && !i.pdv_stopa?.aktivna))
    problem("Provjerite artikle i njihove prodajne stope PDV-a.");
  const partners = await tx.komitent.findMany({
    where: {
      id: { in: [...f.bills.map((b) => b.supplier), ...(f.forwarder ? [f.forwarder] : [])] },
      aktivan: true,
      OR: [
        { scope: "GLOBAL" },
        { scope: "AGENCY", agencija_id },
        { scope: "COMPANY", agencija_id, firma_id },
      ],
    },
    select: { id: true, naziv: true, is_foreign: true },
  });
  const partnerMap = new Map(partners.map((p) => [p.id, p]));
  if (f.bills.some((b) => !partnerMap.get(b.supplier)?.is_foreign))
    problem("Sve fakture moraju imati dostupnog ino dobavljača.");
  if (f.forwarder && partnerMap.get(f.forwarder)?.is_foreign !== false)
    problem("Izaberite domaćeg špeditera.");
  if (await kufConflict(tx, scope, f)) problem("JCI ili neka od faktura već postoji u KUF-u.");
  return {
    warehouse,
    partnerMap,
    payer: year.firma.pdv_obveznik,
    items: items.map((i) => ({
      id: i.id,
      label: i.sifra + " · " + i.naziv,
      rate: i.pdv_stopa?.procenat.toString() ?? "0",
    })),
  };
}

export async function saveImport(
  tx: Db,
  scope: Scope,
  userId: string,
  form: Declaration,
  editId: string,
  version: string,
) {
  const { firma_id, agencija_id, poslovna_godina_id } = scope;
  await tx.$queryRaw`SELECT id FROM firme WHERE id=${firma_id}::uuid AND agencija_id=${agencija_id}::uuid FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${poslovna_godina_id}::uuid AND firma_id=${firma_id}::uuid FOR UPDATE`;
  const old =
    editId && uuid.test(editId)
      ? await tx.kalkulacija.findFirst({
          where: { ...scope, id: editId, tip: "IMPORT", is_deleted: false, status: "DRAFT" },
        })
      : null;
  if (editId && (!old || old.updated_at.toISOString() !== version))
    problem("Nacrt više nije dostupan ili je promijenjen. Osvježite stranicu.");
  if (
    old &&
    (await tx.pdvPeriod.count({
      where: { ...scope, status: "LOCKED", mjesec: old.datum_kalkulacije.getUTCMonth() + 1 },
    }))
  )
    problem("PDV period je zaključan.");
  if (await existingImport(tx, scope, form.jci, form.bills, editId))
    problem("JCI ili jedna od faktura već postoji u drugoj kalkulaciji.");
  const { warehouse, partnerMap, payer, items } = await validateImport(tx, scope, form);
  const calc = computeImport(form, items, payer);
  const id = old?.id ?? randomUUID();
  const last = await tx.kalkulacija.findFirst({
    where: { firma_id, poslovna_godina_id },
    orderBy: { broj: "desc" },
    select: { broj: true },
  });
  const broj = old?.broj ?? (last?.broj ?? 0) + 1;
  const invoices = form.bills.map((b, i) => ({
    source: i ? randomUUID() : id,
    supplierName: partnerMap.get(b.supplier)!.naziv,
    eur: euro(calc.bills[i].eur),
  }));
  const uvoz: ImportSnapshot = {
    form,
    invoices,
    items,
    payer,
    jci: form.jci,
    forwarderName: partnerMap.get(form.forwarder)?.naziv ?? "",
  };
  const data = {
    ...scope,
    tip: "IMPORT",
    uvoz,
    magacin_id: warehouse.id,
    poslovna_jedinica_id: warehouse.poslovna_jedinica_id,
    tip_prodaje: warehouse.tip_prodaje,
    dobavljac_id: form.bills[0].supplier,
    broj_racuna_dobavljaca: form.bills[0].number,
    datum_racuna_dobavljaca: date(form.bills[0].date),
    datum_kalkulacije: date(form.date),
    ...calc.totals,
    updated_by: userId,
  };
  if (old) {
    await tx.kalkulacija.update({
      where: { id, status: "DRAFT", is_deleted: false, updated_at: old.updated_at },
      data,
    });
    await tx.stavkaKalkulacije.deleteMany({ where: { kalkulacija_id: id } });
  } else
    await tx.kalkulacija.create({
      data: {
        ...data,
        id,
        broj,
        interni_broj: "UK-" + form.date.slice(0, 4) + "-" + String(broj).padStart(4, "0"),
        created_by: userId,
      },
    });
  await tx.stavkaKalkulacije.createMany({
    data: calc.lines.map((l) => ({ ...l.row, kalkulacija_id: id, created_by: userId })),
  });
  await auditLogInTransaction(tx, {
    korisnikId: userId,
    agencijaId: agencija_id,
    firmaId: firma_id,
    modul: "robno",
    akcija: old ? "update_import_calculation" : "create_import_calculation",
    tipEntiteta: "Kalkulacija",
    entitetId: id,
    staraVrijednost: old?.uvoz,
    novaVrijednost: data,
  });
  return id;
}

export async function transferImport(
  tx: Db,
  scope: Scope,
  doc: Kalkulacija,
  book: string,
  start: number,
  user: string,
) {
  const snapshot = snapshotOf(doc.uvoz);
  const { form, payer } = snapshot;
  const c = computeImport(form, snapshot.items, payer);
  const weights = c.bills.map((b, i) => ({ id: String(i), valueCents: b.eur }));
  const split = (n: bigint) => allocateByValue(n, weights);
  const bases = split(c.base);
  const customs = c.vat.map(split);
  const assigned = new Map(c.lines.map((l, i) => [i, l.assigned]));
  let lineIndex = 0;
  const expenseSplit = split(c.duty);
  const duties = c.bills.map((bill, i) =>
    c.capitalize
      ? bill.lines.reduce((sum) => sum + assigned.get(lineIndex++)!, BigInt(0))
      : expenseSplit.get(String(i))!,
  );
  // KUF payments match the supplier's invoice only. Customs is settled separately.
  if (form.forwarder) {
    const link = await tx.firmaKomitent.upsert({
      where: { firma_id_komitent_id: { firma_id: scope.firma_id, komitent_id: form.forwarder } },
      create: { firma_id: scope.firma_id, komitent_id: form.forwarder, tip_komitenta: "dobavljac" },
      update: {},
    });
    if (!link.aktivan) problem("Špediter nije aktivan.");
  }
  const ids: string[] = [];
  for (const [i, b] of form.bills.entries()) {
    const key = String(i),
      amount = c.bills[i].eur;
    const [v21, v15, v7] = customs.map((m) => m.get(key)!);
    const vat = v21 + v15 + v7;
    const n = start + i;
    const entry = await tx.kufEntry.create({
      data: {
        ...scope,
        kuf_book_id: book,
        dobavljac_id: b.supplier,
        poslovna_jedinica_id: doc.poslovna_jedinica_id,
        redni_broj: n,
        internal_kuf_number: "KUF-" + form.date.slice(0, 4) + "-" + String(n).padStart(4, "0"),
        supplier_invoice_number: b.number,
        invoice_date: date(b.date),
        receipt_date: doc.datum_kalkulacije,
        currency: b.currency,
        exchange_rate: scaledToDecimal(decimalToScaled(b.rate.replace(",", "."), 6), 6),
        vat_transaction_type: "IMPORT",
        is_import: true,
        customs_declaration_number: form.jci,
        customs_declaration_date: date(form.jciDate),
        goods_value: euro(amount),
        customs_base_amount: euro(bases.get(key)!),
        customs_duty_amount: euro(duties[i]),
        customs_vat_amount: euro(vat),
        carinski_pdv_7: euro(v7),
        carinski_pdv_15: euro(v15),
        total_base: euro(bases.get(key)!),
        total_input_vat: euro(vat),
        total_gross: euro(amount),
        deductible_vat: euro(payer ? vat : BigInt(0)),
        non_deductible_vat: euro(payer ? BigInt(0) : vat),
        carinska_obaveza: form.creditor,
        spediter_id: form.forwarder || null,
        posting_status: "POSTED",
        source_type: "CALCULATION",
        source_id: snapshot.invoices[i].source,
        posting_mode: "SOURCE_DOCUMENT",
        status: "RECORDED",
        journal_id: doc.nalog_id,
        note: doc.interni_broj + " · JCI " + form.jci + " · dio " + (i + 1) + "/" + form.bills.length,
        created_by: user,
        updated_by: user,
      },
    });
    ids.push(entry.id);
  }
  await tx.kalkulacija.update({
    where: { id: doc.id, status: "WAITING_KUF" },
    data: { status: "POSTED", kuf_book_id: book, kuf_entry_id: ids[0], updated_by: user },
  });
  await auditLogInTransaction(tx, {
    korisnikId: user,
    agencijaId: scope.agencija_id,
    firmaId: scope.firma_id,
    modul: "ulazni_racuni",
    akcija: "import_uk",
    tipEntiteta: "Kalkulacija",
    entitetId: doc.id,
    novaVrijednost: { ids, book },
  });
}
