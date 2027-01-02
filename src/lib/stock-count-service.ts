import type { OtpisRobe, Prisma, PopisRobe, StavkaPopisaRobe, Magacin } from "@prisma/client";
import { isDeepStrictEqual } from "node:util";
import { decimalToScaled, scaledToDecimal, roundDivision } from "./inventory-calculation";
import { calculateInventoryCountAdjustment, inventoryCountPostingFields } from "./inventory-count";
import { money, retailValue, type TransferEntry } from "./inventory-transfer";
import {
  signedRound,
  countRates,
  countResult,
  cents,
  financialDifferences,
  type CountInput,
  type CountSummary,
  type Difference,
} from "./count-values";
import { planIdFor } from "./chart-period";
import { effectiveDefaultAccounts } from "./posting-template";
import { type StockScope } from "./stock-ledger";
import { after, state, checkLater, fail, stockJournal } from "./warehouse-transfer-service";
type Db = Prisma.TransactionClient;
export type CountDoc = PopisRobe & { magacin: Magacin | null; stavke: StavkaPopisaRobe[] };
const scope = (d: PopisRobe | OtpisRobe) => ({
  agencija_id: d.agencija_id,
  firma_id: d.firma_id,
  poslovna_godina_id: d.poslovna_godina_id,
});
const zero = BigInt(0),
  one = BigInt(1);
const qty = (n: { toString(): string }) => decimalToScaled(n, 3);
const unit = (n: { toString(): string }) => decimalToScaled(n, 4);
async function accounts(tx: Db, firm: string, date: Date) {
  const values = await effectiveDefaultAccounts(
    tx,
    { where: { firma_id: firm, dokument_tip: "STOCK_COUNT", podvrsta: "GENERAL", pdv_stopa_sifra: "GENERAL" } },
    date,
  );
  const codes: Record<string, string> = {};
  for (const f of inventoryCountPostingFields) {
    const row = values.find((r) => r.namjena === f.purpose);
    const code = row ? row.sifra_konta : f.defaultCode;
    if (
      !code ||
      !code.startsWith(f.defaultCode.slice(0, ["5", "6"].includes(f.defaultCode[0]) ? 1 : 2)) ||
      (row && row.smjer !== f.defaultDirection)
    )
      fail("Provjerite konto i smjer za " + f.label + ".");
    codes[f.purpose.slice("STOCK_COUNT_".length)] = code;
  }
  if (
    new Set([codes.RETAIL, codes.MARGIN, codes.INCLUDED, codes.SURPLUS_INVENTORY, codes.SHORTAGE_INVENTORY])
      .size !== (codes.SURPLUS_INVENTORY === codes.SHORTAGE_INVENTORY ? 4 : 5) ||
    new Set([codes.VAT_21, codes.VAT_15, codes.VAT_7]).size !== 3
  )
    fail("Provjerite različita konta zaliha i PDV-a za popis.");
  return codes;
}
export async function financialStockBase(
  tx: Db,
  key: StockScope,
  date: Date,
  mp: boolean,
  codes: Record<string, string>,
) {
  const list = mp ? [codes.RETAIL, codes.MARGIN, codes.INCLUDED] : [codes.SHORTAGE_INVENTORY];
  const lines = await tx.stavkaNaloga.findMany({
    where: {
      nalog: { ...key, is_deleted: false, status: "POSTED", datum: { lte: date } },
      firma_konto: { firma_id: key.firma_id, plan_id: await planIdFor(tx, date), sifra: { in: list } },
    },
    select: { duguje: true, potrazuje: true, firma_konto: { select: { sifra: true } } },
  });
  const balance = (code: string) =>
    lines.reduce((s, r) => (r.firma_konto.sifra === code ? s + cents(r.duguje) - cents(r.potrazuje) : s), zero);
  return {
    balance: money(balance(list[0])),
    margin: money(-balance(codes.MARGIN)),
    included: money(-balance(codes.INCLUDED)),
  };
}
export async function financialCount(
  tx: Db,
  key: StockScope,
  date: Date,
  input: CountInput,
  payer: boolean,
  reason: string | null,
): Promise<CountSummary> {
  const codes = await accounts(tx, key.firma_id, date);
  const base = await financialStockBase(tx, key, date, input.mp, codes);
  if (!payer && (cents(base.included) || input.amounts.some((r) => r.rate))) fail("Provjerite PDV status firme.");
  let rows: Difference[];
  try {
    rows = financialDifferences(input, base);
  } catch (err) {
    fail((err as Error).message);
  }
  if (rows.some((r) => r.cost <= zero)) fail("Provjerite nabavnu vrijednost.");
  const percent = input.mp
    ? money(signedRound(cents(base.margin) * BigInt(10000), cents(base.balance) - cents(base.included))) + "%"
    : "";
  return { ...input, base, percent, result: countResult(rows, payer && !reason) };
}
export function lineAmounts(
  line: Pick<
    StavkaPopisaRobe,
    | "knjigovodstvena_kolicina"
    | "knjigovodstvena_prosjecna_nabavna_cijena"
    | "knjigovodstvena_nabavna_vrijednost"
    | "knjigovodstvena_maloprodajna_vrijednost"
    | "knjigovodstvena_razlika_u_cijeni"
    | "knjigovodstveni_ukalkulisani_pdv"
  >,
  actual: bigint,
  manual: bigint | null,
  price: bigint | null,
  mp: boolean,
  rate: number,
) {
  const available = qty(line.knjigovodstvena_kolicina);
  if (available < zero) fail("Prvo uskladite negativan lager.");
  const avg = unit(line.knjigovodstvena_prosjecna_nabavna_cijena ?? 0);
  const book = {
    quantityMilli: available,
    averageCostTenThousand: avg,
    costCents: cents(line.knjigovodstvena_nabavna_vrijednost),
    retailCents: cents(line.knjigovodstvena_maloprodajna_vrijednost),
    marginCents: cents(line.knjigovodstvena_razlika_u_cijeni),
    includedVatCents: cents(line.knjigovodstveni_ukalkulisani_pdv),
  };
  if (actual > available && !avg && !manual) fail("cijena_viska");
  const adj = calculateInventoryCountAdjustment({
    book,
    actualQuantityMilli: actual,
    surplusUnitCostTenThousand: manual ?? undefined,
  });
  const cost = adj.costCents,
    short = adj.kind === "SHORTAGE";
  if (adj.kind !== "NONE" && cost <= zero) fail("Razlika mora imati nabavnu vrijednost.");
  let gross = zero,
    margin = zero,
    included = zero;
  if (mp && adj.kind !== "NONE") {
    if (short) {
      gross = adj.retailCents;
      included = adj.includedVatCents;
      margin = gross - included - cost;
    } else {
      if (!price && (!available || !book.retailCents)) fail("Unesite MP cijenu viška za artikal bez stanja.");
      gross = price ? roundDivision(price * adj.absoluteQuantityMilli, BigInt(100000)) : adj.retailCents;
      included = retailValue(cost, gross, BigInt(rate * 100)).vat;
      margin = gross - cost - included;
    }
    if (gross <= zero) fail("Provjerite prodajnu vrijednost.");
  }
  const diff = { rate, short, cost, gross, margin, included };
  const fields = {
    razlika_kolicina: scaledToDecimal(adj.differenceMilli, 3),
    nabavna_vrijednost_razlike: money(cost),
    maloprodajna_vrijednost_razlike: money(gross),
    razlika_u_cijeni_razlike: money(margin),
    ukalkulisani_pdv_razlike: money(included),
  };
  return { diff, fields, adj };
}
export async function articleRate(tx: Db, key: StockScope, id: string, date: Date, payer: boolean) {
  const item = await tx.artikal.findFirst({
    where: {
      id,
      firma_id: key.firma_id,
      agencija_id: key.agencija_id,
      is_deleted: false,
      prati_zalihe: true,
      usluga: false,
    },
    select: { oslobodjeno: true, pdv_stopa: true },
  });
  if (!item) fail("Artikal nije dostupan.");
  if (!payer || item.oslobodjeno) return 0;
  const tax = item.pdv_stopa;
  if (
    !tax ||
    tax.agencija_id !== key.agencija_id ||
    !tax.aktivna ||
    (tax.vazi_od && tax.vazi_od > date) ||
    (tax.vazi_do && tax.vazi_do < date) ||
    !countRates.includes(Number(tax.procenat))
  )
    fail("Provjerite stopu PDV-a artikla na datum popisa.");
  return Number(tax.procenat);
}
export async function lockedState(
  tx: Db,
  doc: CountDoc | OtpisRobe,
  line: Pick<StavkaPopisaRobe, "id" | "artikal_id">,
) {
  const key = { ...scope(doc), magacin_id: doc.magacin_id!, artikal_id: line.artikal_id };
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`stock:${doc.firma_id}:${doc.poslovna_godina_id}:${line.artikal_id}`}))`;
  await tx.$queryRaw`SELECT id FROM stanja_zaliha WHERE firma_id=${doc.firma_id}::uuid AND poslovna_godina_id=${doc.poslovna_godina_id}::uuid AND magacin_id=${doc.magacin_id}::uuid AND artikal_id=${line.artikal_id}::uuid FOR UPDATE`;
  const current = await tx.stanjeZaliha.findFirst({ where: key });
  return { key, current, ref: { ...key, dokument_id: doc.id, stavka_dokumenta_id: line.id } };
}
type Snap = { before: ReturnType<typeof state>; after: ReturnType<typeof state>; existed: boolean; rate: number };
async function applyStock(tx: Db, doc: CountDoc, payer: boolean, user: string) {
  const rows: Difference[] = [];
  if (!doc.stavke.length || doc.stavke.some((l) => l.stvarna_kolicina === null)) fail("nepopunjeno");
  const warehouse = doc.magacin_id!;
  // Compare the whole warehouse in the serializable snapshot. Only differences need write locks.
  const states = await tx.stanjeZaliha.findMany({ where: { ...scope(doc), magacin_id: warehouse } });
  const byItem = new Map(states.map((row) => [row.artikal_id, row]));
  const known = new Set(doc.stavke.map((l) => l.artikal_id));
  if (states.some((row) => !row.kolicina.isZero() && !known.has(row.artikal_id)))
    fail("Osvježite popis zbog novih artikala.");
  await checkLater(tx, doc, warehouse, null);
  const mp = doc.magacin!.tip_prodaje === "RETAIL";
  for (const l of doc.stavke) {
    const before = state(byItem.get(l.artikal_id) ?? null);
    if (
      qty(before.kolicina) !== qty(l.knjigovodstvena_kolicina) ||
      cents(before.nabavna_vrijednost) !== cents(l.knjigovodstvena_nabavna_vrijednost) ||
      cents(before.maloprodajna_vrijednost) !== cents(l.knjigovodstvena_maloprodajna_vrijednost) ||
      cents(before.razlika_u_cijeni) !== cents(l.knjigovodstvena_razlika_u_cijeni) ||
      cents(before.ukalkulisani_pdv) !== cents(l.knjigovodstveni_ukalkulisani_pdv) ||
      (unit(before.prosjecna_nabavna_cijena) &&
        unit(before.prosjecna_nabavna_cijena) !== unit(l.knjigovodstvena_prosjecna_nabavna_cijena ?? 0))
    )
      fail("Lager se promijenio. Osvježite popis.");
    const actual = qty(l.stvarna_kolicina!);
    if (actual === qty(before.kolicina)) continue;
    const { current, key, ref } = await lockedState(tx, doc, l);
    const rate = await articleRate(
      tx,
      key,
      l.artikal_id,
      doc.datum,
      payer && (mp || actual < qty(before.kolicina)),
    );
    const { diff, fields, adj } = lineAmounts(
      l,
      actual,
      l.rucna_nabavna_cijena_viska ? unit(l.rucna_nabavna_cijena_viska) : null,
      l.mp_cijena ? unit(l.mp_cijena) : null,
      mp,
      rate,
    );
    if (
      mp &&
      (cents(before.maloprodajna_vrijednost) !==
        cents(before.nabavna_vrijednost) + cents(before.razlika_u_cijeni) + cents(before.ukalkulisani_pdv) ||
        (!payer && diff.included))
    )
      fail("Provjerite vrijednosti MP na lageru.");
    if (
      !l.nabavna_vrijednost_razlike.eq(fields.nabavna_vrijednost_razlike) ||
      !l.maloprodajna_vrijednost_razlike.eq(fields.maloprodajna_vrijednost_razlike) ||
      !l.ukalkulisani_pdv_razlike.eq(fields.ukalkulisani_pdv_razlike) ||
      (l.snimak && (l.snimak as { rate: number }).rate !== rate)
    )
      fail("Osvježite popis i provjerite cijene i stope.");
    const next = after(
      before,
      { ...diff, vat: diff.included },
      adj.absoluteQuantityMilli,
      diff.short ? -one : one,
    );
    const snimak = { before, after: next, existed: !!current, rate };
    await tx.stavkaPopisaRobe.update({ where: { id: l.id }, data: { ...fields, snimak, updated_by: user } });
    if (current) await tx.stanjeZaliha.update({ where: { id: current.id }, data: next });
    else await tx.stanjeZaliha.create({ data: { ...key, ...next } });
    await tx.prometZaliha.create({
      data: {
        ...ref,
        tip_dokumenta: diff.short ? "STOCK_COUNT_SHORTAGE" : "STOCK_COUNT_SURPLUS",
        smjer: diff.short ? "OUT" : "IN",
        datum_prometa: doc.datum,
        kolicina: scaledToDecimal(adj.absoluteQuantityMilli, 3),
        jedinicna_nabavna_cijena: scaledToDecimal(adj.unitCostTenThousand, 4),
        nabavna_vrijednost: money(diff.cost),
        prodajna_cijena_sa_pdv: scaledToDecimal(
          roundDivision(diff.gross * BigInt(100000), adj.absoluteQuantityMilli),
          4,
        ),
        prodajna_vrijednost: money(diff.gross),
        razlika_u_cijeni: money(diff.margin),
        ukalkulisani_pdv: money(diff.included),
        prosjecna_cijena_nakon: next.prosjecna_nabavna_cijena,
        kolicina_nakon: next.kolicina,
        created_by: user,
      },
    });
    rows.push(diff);
  }
  return rows;
}
export async function postCount(tx: Db, doc: CountDoc, payer: boolean, user: string, year: number) {
  if (doc.status !== "DRAFT" || doc.nalog_id || doc.snimak) fail("nije_nacrt");
  const summary = doc.zbirni as CountSummary | null;
  const mp = summary ? summary.mp : doc.magacin?.tip_prodaje === "RETAIL";
  const codes = await accounts(tx, doc.firma_id, doc.datum);
  const computed = summary
    ? await financialCount(
        tx,
        scope(doc),
        doc.datum,
        { mp: summary.mp, amounts: summary.amounts },
        payer,
        doc.bez_pdv_razlog,
      )
    : null;
  const result =
    computed?.result ?? countResult(await applyStock(tx, doc, payer, user), payer && !doc.bez_pdv_razlog);
  if (summary && !isDeepStrictEqual(summary, computed))
    fail("Promijenjena su salda ili PDV status. Osvježite obračun.");
  const parts: TransferEntry[] = [];
  const add = (key: string, side: "D" | "P", amount: bigint) => {
    if (amount) parts.push({ code: codes[key], side, amount, unit: doc.poslovna_jedinica_id });
  };
  const taxes = result.taxes.map((r) => ({ ...r, konto: codes["VAT_" + r.stopa] }));
  const output = taxes.reduce((t, r) => t + cents(r.pdv), zero);
  for (const short of [false, true]) {
    const v = short ? result.shortage : result.surplus;
    if (!cents(v.cost)) continue;
    if (short) add("SHORTAGE_EXPENSE", "D", cents(v.cost) + output);
    if (mp) {
      add("RETAIL", short ? "P" : "D", cents(v.gross));
      add("MARGIN", short ? "D" : "P", cents(v.margin));
      add("INCLUDED", short ? "D" : "P", cents(v.included));
    } else add(short ? "SHORTAGE_INVENTORY" : "SURPLUS_INVENTORY", short ? "P" : "D", cents(v.cost));
    if (!short) add("SURPLUS_INCOME", "P", cents(v.cost));
  }
  for (const t of taxes) add("VAT_" + t.stopa, "P", cents(t.pdv));
  const journal = await stockJournal(tx, doc, parts, year, user);
  return tx.popisRobe.update({
    where: { id: doc.id, status: "DRAFT", is_deleted: false },
    data: {
      status: journal ? "POSTED" : "COMPLETED",
      nalog_id: journal?.id,
      posted_at: new Date(),
      posted_by: user,
      updated_by: user,
      ukupna_vrijednost_viska: result.surplus.cost,
      ukupna_vrijednost_manjka: result.shortage.cost,
      snimak: { codes, result, journal: journal?.id ?? null, payer, mp },
      kif_manjak: { create: taxes },
    },
    include: { kif_manjak: true },
  });
}
export async function reverseStockJournal(tx: Db, doc: PopisRobe | OtpisRobe, deleted: Prisma.NalogUpdateInput) {
  if (doc.nalog_id) {
    const id = doc.nalog_id;
    if (
      !(await tx.nalog.findFirst({
        where: {
          ...scope(doc),
          id,
          is_deleted: false,
          status: "POSTED",
          source_type: "razlog" in doc ? "WRITE_OFF" : "STOCK_COUNT",
          izvorni_dokument_id: doc.id,
          datum: doc.datum,
        },
      }))
    )
      fail("Provjerite vezu sa nalogom.");
    const owner = { agencija_id: doc.agencija_id, firma_id: doc.firma_id };
    if (
      (await tx.zatvaranjeStavki.count({
        where: {
          ...owner,
          is_deleted: false,
          OR: [{ duguje_stavka: { nalog_id: id } }, { potrazuje_stavka: { nalog_id: id } }],
        },
      })) ||
      (await tx.prenosOtvorenihStavki.count({ where: { ...owner, izvorna_stavka: { nalog_id: id } } }))
    )
      fail("Stavke su zatvorene ili prenesene.");
    await tx.nalog.update({ where: { id }, data: deleted });
  }
}
export async function removeCount(tx: Db, doc: CountDoc, user: string, reason: string) {
  const deleted = {
    status: "DELETED",
    is_deleted: true,
    deleted_at: new Date(),
    deleted_by: user,
    delete_reason: reason,
    updated_by: user,
  };
  if (doc.status === "DRAFT") {
    if (doc.nalog_id) fail("Provjerite nalog popisa.");
  } else {
    if (!reason || reason.length > 300) fail("Unesite razlog poništavanja do 300 znakova.");
    if (!doc.snimak || (doc.snimak as { journal: string | null }).journal !== doc.nalog_id)
      fail("Nedostaje snimak ili veza sa nalogom popisa.");
    await reverseStockJournal(tx, doc, deleted);
    for (const l of doc.stavke) {
      if (!qty(l.razlika_kolicina)) continue;
      await reverseStockLine(tx, doc, l, user);
    }
  }
  return tx.popisRobe.update({ where: { id: doc.id, is_deleted: false }, data: deleted });
}

export async function reverseStockLine(
  tx: Db,
  doc: CountDoc | OtpisRobe,
  l: Pick<StavkaPopisaRobe, "id" | "snimak" | "artikal_id">,
  user: string,
) {
  const otp = "razlog" in doc;
  const snap = l.snimak as Snap | null;
  const { key, current, ref } = await lockedState(tx, doc, l);
  const prior = await tx.prometZaliha.findFirst({
    where: {
      ...ref,
      tip_dokumenta: { in: otp ? ["WRITE_OFF"] : ["STOCK_COUNT_SHORTAGE", "STOCK_COUNT_SURPLUS"] },
    },
  });
  if (!prior || !snap?.before || !current || !isDeepStrictEqual(state(current), snap.after))
    fail("Lager je promijenjen poslije knjiženja.");
  await checkLater(tx, doc, key.magacin_id, l.artikal_id, prior.created_at);
  if (snap.existed) await tx.stanjeZaliha.update({ where: { id: current.id }, data: snap.before });
  else await tx.stanjeZaliha.delete({ where: { id: current.id } });
  await tx.prometZaliha.create({
    data: {
      ...ref,
      tip_dokumenta: otp ? "WRITE_OFF_REVERSAL" : "STOCK_COUNT_REVERSAL",
      datum_prometa: doc.datum,
      smjer: prior.smjer,
      kolicina: prior.kolicina.negated(),
      jedinicna_nabavna_cijena: prior.jedinicna_nabavna_cijena,
      nabavna_vrijednost: prior.nabavna_vrijednost.negated(),
      prodajna_cijena_sa_pdv: prior.prodajna_cijena_sa_pdv,
      prodajna_vrijednost: prior.prodajna_vrijednost.negated(),
      razlika_u_cijeni: prior.razlika_u_cijeni.negated(),
      ukalkulisani_pdv: prior.ukalkulisani_pdv.negated(),
      prosjecna_cijena_nakon: snap.before.prosjecna_nabavna_cijena,
      kolicina_nakon: snap.before.kolicina,
      created_by: user,
    },
  });
}
