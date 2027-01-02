import type { Prisma, KufEntry, PovratDobavljacu, StavkaPovrataDobavljacu } from "@prisma/client";
import { allocateByValue, decimalToScaled, roundDivision, scaledToDecimal } from "./inventory-calculation";
import { returnDecimal, returnFail, supplierReturnPreview } from "./supplier-return";
import { snapshotOf } from "./import-calculation";

export type CustomsCorrection = {
  number: string;
  date: string;
  base: string;
  duty: string;
  vat21: string;
  vat15: string;
  vat7: string;
};
const zero = BigInt(0);
const cents = (n: Prisma.Decimal) => decimalToScaled(n, 2);
export function normalizeCorrection(input: CustomsCorrection, date: Date) {
  const number = input.number.trim().toUpperCase();
  const day = new Date(input.date);
  if (
    !number ||
    number.length > 120 ||
    !Number.isFinite(day.getTime()) ||
    day.toISOString().slice(0, 10) !== input.date ||
    day > date ||
    input.date.slice(0, 7) !== date.toISOString().slice(0, 7)
  )
    returnFail("Unesite broj i datum carinske isprave u mjesecu povrata, najkasnije na dan povrata.");
  const amount = (v: string) => scaledToDecimal(returnDecimal(v || "0", 2, true), 2);
  const values = {
    base: amount(input.base),
    duty: amount(input.duty),
    vat21: amount(input.vat21),
    vat15: amount(input.vat15),
    vat7: amount(input.vat7),
  };
  if (Object.values(values).every((v) => decimalToScaled(v, 2) === zero))
    returnFail("Unesite iznose sa carinske isprave.");
  return { number, date: input.date, ...values };
}

function customsAmounts(entry: KufEntry) {
  const seven = cents(entry.carinski_pdv_7),
    fifteen = cents(entry.carinski_pdv_15);
  return [
    cents(entry.customs_base_amount),
    cents(entry.customs_duty_amount),
    cents(entry.customs_vat_amount) - seven - fifteen,
    fifteen,
    seven,
  ];
}

// Work against the remaining credited amounts, including prior years and excluding deleted returns.
export async function returnTax(
  tx: Prisma.TransactionClient,
  doc: PovratDobavljacu & { stavke: StavkaPovrataDobavljacu[] },
  foreign: boolean,
  payer: boolean,
) {
  const scope = {
    agencija_id: doc.agencija_id,
    firma_id: doc.firma_id,
    dobavljac_id: doc.dobavljac_id,
    is_deleted: false,
  };
  const original = doc.originalni_kuf_id
    ? await tx.kufEntry.findFirst({ where: { ...scope, id: doc.originalni_kuf_id }, include: { tax_lines: true } })
    : null;
  if (doc.originalni_kuf_id && !original) returnFail("Provjerite izvorni KUF račun.");
  const previous = original
    ? await tx.povratDobavljacu.findMany({
        where: { ...scope, originalni_kuf_id: original.id, status: "POSTED" },
        select: { kuf_entry: { include: { tax_lines: true } } },
      })
    : [];
  const used = previous.map((p) => p.kuf_entry ?? returnFail("Nedostaje KUF prethodnog povrata."));
  const deductible = new Map<string, bigint>();
  const groups = new Map<string, { base: bigint; vat: bigint; deductible: bigint }>();
  if (original && !foreign)
    for (const entry of [original, ...used]) {
      for (const t of entry.tax_lines) {
        const key = t.vat_rate_percent.toString();
        const g = groups.get(key) ?? { base: zero, vat: zero, deductible: zero };
        g.base += cents(t.tax_base);
        g.vat += cents(t.input_vat_amount);
        g.deductible += cents(t.deductible_vat_amount);
        groups.set(key, g);
      }
    }
  const lines = doc.stavke.map((line) => ({ line, ...supplierReturnPreview([line]) }));
  if (!foreign)
    for (const percent of new Set(lines.map((l) => l.line.pdv_procenat.toString()))) {
      const rows = lines.filter((l) => l.line.pdv_procenat.toString() === percent);
      const base = rows.reduce((s, l) => s + l.base, zero),
        vat = rows.reduce((s, l) => s + l.vat, zero);
      let amount = payer ? vat : zero;
      if (original) {
        const g = groups.get(percent);
        if (!g || base > g.base || vat > g.vat || g.deductible < zero || g.deductible > g.vat)
          returnFail("Stopa ili iznos prelazi preostalu osnovicu ili PDV izvornog KUF računa (" + percent + "%).");
        amount = payer && g.vat ? roundDivision(vat * g.deductible, g.vat) : zero;
      }
      for (const [id, n] of allocateByValue(
        amount,
        rows.map((l) => ({ id: l.line.id, valueCents: l.vat })),
      ))
        deductible.set(id, n);
    }
  if (
    original &&
    foreign &&
    lines.reduce((s, l) => s + l.base, zero) >
      cents(original.goods_value) + used.reduce((s, e) => s + cents(e.goods_value), zero)
  )
    returnFail("Odobrenje prelazi preostalu vrijednost ino fakture.");
  const correction = doc.korekcija_carine
    ? normalizeCorrection(doc.korekcija_carine as CustomsCorrection, doc.datum)
    : null;
  let dutyCost = zero,
    stockCredit = zero,
    forwarder: string | null = null;
  const [base, duty, ...vat] = correction
    ? [correction.base, correction.duty, correction.vat21, correction.vat15, correction.vat7].map((v) =>
        decimalToScaled(v, 2),
      )
    : [zero, zero, zero, zero, zero];
  const total = vat.reduce((s, v) => s + v, zero);
  if (correction) {
    if (!foreign || !original || !original.is_import || !original.carinska_obaveza)
      returnFail("Korekcija traži izvorni uvoz sa evidentiranom carinskom obavezom.");
    const available = customsAmounts(original);
    for (const e of used) customsAmounts(e).forEach((v, i) => (available[i] += v));
    if ([base, duty, ...vat].some((v, i) => v > available[i]))
      returnFail("Korekcija prelazi preostale iznose JCI po izvornoj fakturi i stopi.");
    if (original.carinska_obaveza === "SPEDITER") {
      forwarder = original.spediter_id;
      if (
        !forwarder ||
        !(await tx.firmaKomitent.count({
          where: {
            firma_id: doc.firma_id,
            komitent_id: forwarder,
            aktivan: true,
            komitent: { aktivan: true, is_foreign: false },
          },
        }))
      )
        returnFail("Provjerite izvornog špeditera.");
    }
    const uk =
      original.source_type === "CALCULATION" && original.journal_id
        ? await tx.kalkulacija.findFirst({
            where: {
              agencija_id: doc.agencija_id,
              firma_id: doc.firma_id,
              nalog_id: original.journal_id,
              tip: "IMPORT",
              is_deleted: false,
            },
          })
        : null;
    if (original.source_type === "CALCULATION" && !uk?.uvoz) returnFail("Nedostaje izvorna UK.");
    if (!uk || snapshotOf(uk.uvoz).form.treatment === "EXPENSE") dutyCost = duty;
    if (total && (payer ? cents(original.non_deductible_vat) > zero : cents(original.deductible_vat) > zero))
      returnFail("Provjerite pravo na odbitak uvoznog PDV-a iz izvornog perioda.");
    stockCredit = duty - dutyCost + (payer ? zero : total);
  }
  const allocated = allocateByValue(
    stockCredit,
    lines.map((l) => ({ id: l.line.id, valueCents: l.base })),
  );
  return { deductible, allocated, correction, base, duty, vat, total, dutyCost, forwarder };
}
