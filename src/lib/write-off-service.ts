import type { Prisma, OtpisRobe, StavkaOtpisaRobe, Magacin } from "@prisma/client";
import { isDeepStrictEqual } from "node:util";
import { decimalToScaled, scaledToDecimal, roundDivision } from "./inventory-calculation";
import { calculateWriteOffSlice, inventoryWriteOffPostingFields } from "./inventory-write-off";
import { money, type TransferEntry } from "./inventory-transfer";
import {
  writeResult,
  financialWrite,
  type Treatment,
  type WriteInput,
  type WriteSummary,
} from "./write-off-values";
import { cents } from "./count-values";
import { effectiveDefaultAccounts } from "./posting-template";
import { type StockScope } from "./stock-ledger";
import { fail, stockJournal, after, state, checkLater } from "./warehouse-transfer-service";
import {
  articleRate,
  financialStockBase,
  lockedState,
  reverseStockJournal,
  reverseStockLine,
} from "./stock-count-service";
type Db = Prisma.TransactionClient;
type Doc = OtpisRobe & { magacin: Magacin | null; stavke: StavkaOtpisaRobe[] };
const zero = BigInt(0);
const quantity = (v: { toString(): string }) => decimalToScaled(v, 3);
const unit = (v: { toString(): string }) => decimalToScaled(v, 4);
async function settings(tx: Db, firm: string, date: Date) {
  const rules = await effectiveDefaultAccounts(
    tx,
    { where: { firma_id: firm, dokument_tip: "WRITE_OFF", podvrsta: "GENERAL", pdv_stopa_sifra: "GENERAL" } },
    date,
  );
  const codes: Record<string, string> = {};
  for (const f of inventoryWriteOffPostingFields) {
    const r = rules.find((r) => r.namjena === f.purpose);
    const code = r ? r.sifra_konta : f.defaultCode;
    if (
      !code ||
      !code.startsWith(f.defaultCode.startsWith("5") ? "5" : f.defaultCode.slice(0, 2)) ||
      (r && r.smjer !== f.defaultDirection)
    )
      fail("Provjerite konto za " + f.label + ".");
    codes[f.purpose.slice("WRITE_OFF_".length)] = code;
  }
  if (
    new Set([codes.RETAIL, codes.INVENTORY, codes.MARGIN, codes.INCLUDED]).size !== 4 ||
    new Set([codes.VAT_21, codes.VAT_15, codes.VAT_7]).size !== 3
  )
    fail("Provjerite različita konta zaliha i PDV-a.");
  return codes;
}
export async function summaryWrite(
  tx: Db,
  key: StockScope,
  date: Date,
  input: WriteInput,
  mode: Treatment,
  payer: boolean,
) {
  const codes = await settings(tx, key.firma_id, date);
  const base = await financialStockBase(tx, key, date, input.mp, {
    ...codes,
    SHORTAGE_INVENTORY: codes.INVENTORY,
  });
  if (!payer && (cents(base.included) || input.amounts.some((r) => r.rate))) fail("Provjerite PDV status firme.");
  try {
    return financialWrite(input, base, mode);
  } catch (e) {
    fail((e as Error).message.replace("popisa", "otpisa").replace("Manjak", "Otpis"));
  }
}
type LineInput = Pick<StavkaOtpisaRobe, "artikal_id" | "id"> & {
  kolicina: string;
  procijenjena_nabavna_cijena: string | null;
  oporeziva_kolicina: string | null;
};
export async function writeLine(
  tx: Db,
  doc: Doc,
  l: LineInput,
  payer: boolean,
  allowNegative: boolean,
  mode: Treatment,
  user?: string,
) {
  const { key, current, ref } = await lockedState(tx, doc, l);
  const mp = doc.magacin!.tip_prodaje === "RETAIL";
  const item = await tx.artikal.findFirst({
    where: {
      id: l.artikal_id,
      agencija_id: doc.agencija_id,
      firma_id: doc.firma_id,
      aktivan: true,
      is_deleted: false,
      prati_zalihe: true,
      usluga: false,
    },
    select: { sifra: true, posljednja_nabavna_cijena: true },
  });
  if (!item) fail("artikal");
  const rate = await articleRate(tx, key, l.artikal_id, doc.datum, payer && mode !== "NONE");
  const before = state(current);
  const total = quantity(l.kolicina);
  const available = quantity(before.kolicina);
  if (total <= zero || (total > available && !(doc.magacin!.dozvoli_negativan_lager ?? allowNegative)))
    fail("Nedovoljno robe na lageru za artikal " + item.sifra + ".");
  if (
    mp &&
    (available <= zero ||
      cents(before.maloprodajna_vrijednost) !==
        cents(before.nabavna_vrijednost) + cents(before.razlika_u_cijeni) + cents(before.ukalkulisani_pdv) ||
      (!payer && cents(before.ukalkulisani_pdv)))
  )
    fail("Provjerite maloprodajne vrijednosti na lageru.");
  if (mode === "PARTIAL" && l.oporeziva_kolicina === null)
    fail("Unesite oporezivu količinu za svaki artikal, uključujući nulu.");
  const taxable = mode === "PARTIAL" ? quantity(l.oporeziva_kolicina!) : mode === "FULL" && rate ? total : zero;
  if (taxable > total || taxable < zero || (!rate && taxable))
    fail("Provjerite oporezivu količinu artikla " + item.sifra + ".");
  let slice;
  try {
    slice = calculateWriteOffSlice({
      source: {
        quantityMilli: available,
        averageCostTenThousand: unit(before.prosjecna_nabavna_cijena),
        costCents: cents(before.nabavna_vrijednost),
        retailCents: cents(before.maloprodajna_vrijednost),
        marginCents: cents(before.razlika_u_cijeni),
        includedVatCents: cents(before.ukalkulisani_pdv),
      },
      quantityMilli: total,
      fallbackUnitCostTenThousand: unit(l.procijenjena_nabavna_cijena ?? item.posljednja_nabavna_cijena ?? 0),
    });
  } catch (e) {
    fail((e as Error).message);
  }
  const cost = slice.costCents,
    gross = mp ? slice.retailCents : zero,
    included = mp ? slice.includedVatCents : zero,
    margin = mp ? gross - cost - included : zero;
  if (cost <= zero || (mp && gross <= zero)) fail("Provjerite vrijednost otpisa za " + item.sifra + ".");
  const diff = { short: true, rate, cost, gross, included, margin, total, taxable };
  const fields = {
    jedinicna_nabavna_cijena: scaledToDecimal(slice.unitCostTenThousand, 4),
    nabavna_vrijednost: money(cost),
    maloprodajna_vrijednost: money(gross),
    razlika_u_cijeni: money(margin),
    ukalkulisani_pdv: money(included),
    prodajna_cijena_sa_pdv: scaledToDecimal(roundDivision(gross * BigInt(100000), total), 4),
  };
  const next = after(before, { cost, gross, margin, vat: included }, total, -BigInt(1));
  if (quantity(next.kolicina) < zero && !unit(next.prosjecna_nabavna_cijena))
    next.prosjecna_nabavna_cijena = fields.jedinicna_nabavna_cijena;
  const snap = { before, after: next, existed: !!current, rate, mp, mode };
  if (user) {
    const line = doc.stavke.find((r) => r.id === l.id);
    if (!line || !isDeepStrictEqual(line.snimak, snap))
      fail("Promijenjen je lager, stopa ili tretman. Osvježite stavke prije knjiženja.");
    await checkLater(tx, doc, key.magacin_id, l.artikal_id);
    if (current) await tx.stanjeZaliha.update({ where: { id: current.id }, data: next });
    else await tx.stanjeZaliha.create({ data: { ...key, ...next } });
    await tx.prometZaliha.create({
      data: {
        ...ref,
        tip_dokumenta: "WRITE_OFF",
        smjer: "OUT",
        datum_prometa: doc.datum,
        kolicina: l.kolicina,
        jedinicna_nabavna_cijena: fields.jedinicna_nabavna_cijena,
        nabavna_vrijednost: fields.nabavna_vrijednost,
        prodajna_cijena_sa_pdv: fields.prodajna_cijena_sa_pdv,
        prodajna_vrijednost: fields.maloprodajna_vrijednost,
        razlika_u_cijeni: fields.razlika_u_cijeni,
        ukalkulisani_pdv: fields.ukalkulisani_pdv,
        prosjecna_cijena_nakon: next.prosjecna_nabavna_cijena,
        kolicina_nakon: next.kolicina,
        created_by: user,
      },
    });
  }
  return { diff, fields: { ...fields, snimak: snap } };
}
export function lineInput(l: StavkaOtpisaRobe) {
  return {
    id: l.id,
    artikal_id: l.artikal_id,
    kolicina: l.kolicina.toString(),
    procijenjena_nabavna_cijena: l.procijenjena_nabavna_cijena?.toString() ?? null,
    oporeziva_kolicina: l.oporeziva_kolicina?.toString() ?? null,
  };
}
export async function postWrite(
  tx: Db,
  key: StockScope,
  doc: Doc,
  payer: boolean,
  negative: boolean,
  user: string,
  year: number,
) {
  if (doc.nalog_id || doc.snimak || doc.status !== "DRAFT") fail("nije_nacrt");
  const mode = doc.pdv_tretman as Treatment;
  if (!mode || (!payer && mode !== "NONE") || (payer && mode !== "FULL" && !doc.osnov_izuzeca))
    fail("Provjerite PDV tretman i osnov izuzeća.");
  const codes = await settings(tx, doc.firma_id, doc.datum);
  const summary = doc.zbirni as WriteSummary | null;
  let result;
  if (summary) {
    const current = await summaryWrite(
      tx,
      key,
      doc.datum,
      { mp: summary.mp, amounts: summary.amounts },
      mode,
      payer,
    );
    if (!isDeepStrictEqual(summary, current)) fail("Promijenjena su salda. Osvježite obračun.");
    result = current.result;
  } else {
    const parts = [];
    for (const l of doc.stavke)
      parts.push((await writeLine(tx, doc, lineInput(l), payer, negative, mode, user)).diff);
    try {
      result = writeResult(parts, mode);
    } catch (e) {
      fail((e as Error).message);
    }
  }
  const rows: TransferEntry[] = [];
  const add = (name: string, side: "D" | "P", amount: string) => {
    if (cents(amount))
      rows.push({ code: codes[name], side, amount: cents(amount), unit: doc.poslovna_jedinica_id });
  };
  add(doc.razlog === "INVENTORY_SHORTAGE" ? "SHORTAGE_EXPENSE" : "EXPENSE", "D", result.expense);
  if (summary ? summary.mp : doc.magacin!.tip_prodaje === "RETAIL") {
    add("RETAIL", "P", result.gross);
    add("MARGIN", "D", result.margin);
    add("INCLUDED", "D", result.included);
  } else add("INVENTORY", "P", result.cost);
  const taxes = result.taxes.map((t) => ({ ...t, konto: codes["VAT_" + t.stopa] }));
  for (const t of taxes) add("VAT_" + t.stopa, "P", t.pdv);
  const journal = await stockJournal(tx, doc, rows, year, user);
  if (!journal) fail("Nedostaje nalog otpisa.");
  return tx.otpisRobe.update({
    where: { id: doc.id, status: "DRAFT", is_deleted: false },
    data: {
      status: "POSTED",
      posted_at: new Date(),
      posted_by: user,
      updated_by: user,
      nalog_id: journal.id,
      ukupna_nabavna_vrijednost: result.cost,
      ukupna_maloprodajna_vrijednost: result.gross,
      ukupna_razlika_u_cijeni: result.margin,
      ukupni_ukalkulisani_pdv: result.included,
      snimak: { result, codes, journal: journal.id, payer },
      kif_otpis: { create: taxes },
    },
    include: { kif_otpis: true },
  });
}
export async function removeWrite(tx: Db, doc: Doc, user: string, reason: string) {
  const deleted = {
    status: "DELETED",
    is_deleted: true,
    deleted_at: new Date(),
    deleted_by: user,
    delete_reason: reason,
    updated_by: user,
  };
  if (doc.status === "DRAFT") {
    if (doc.nalog_id) fail("Provjerite nalog otpisa.");
  } else {
    if (!reason || reason.length > 300) fail("Unesite razlog poništavanja do 300 znakova.");
    if (
      doc.status !== "POSTED" ||
      !doc.nalog_id ||
      (doc.snimak as { journal: string } | null)?.journal !== doc.nalog_id
    )
      fail("Nedostaje snimak ili veza sa nalogom otpisa.");
    await reverseStockJournal(tx, doc, deleted);
    for (const line of doc.stavke) await reverseStockLine(tx, doc, line, user);
  }
  return tx.otpisRobe.update({ where: { id: doc.id, is_deleted: false }, data: deleted });
}
