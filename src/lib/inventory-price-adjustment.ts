import { roundDivision, decimalToScaled, scaledToDecimal } from "./inventory-calculation";

export const inventoryPriceAdjustmentStatuses = {
  draft: "DRAFT",
  posted: "POSTED",
  deleted: "DELETED",
} as const;

export const inventoryPriceAdjustmentPostingScope = {
  documentType: "PRICE_ADJUSTMENT",
  subtype: "RETAIL",
  vatRate: "GENERAL",
} as const;

export const inventoryPriceAdjustmentPostingFields = [
  {
    purpose: "PRICE_ADJUSTMENT_INVENTORY",
    label: "Roba u maloprodaji",
    defaultDirection: "D",
    description:
      "Kod povećanja cijene zadužuje se za rast maloprodajne vrijednosti. Kod sniženja iznos je negativan na istoj strani.",
  },
  {
    purpose: "PRICE_ADJUSTMENT_MARGIN",
    label: "Razlika u cijeni",
    defaultDirection: "P",
    description:
      "Kod povećanja cijene odobrava se za rast razlike u cijeni. Kod sniženja iznos je negativan na istoj strani.",
  },
  {
    purpose: "PRICE_ADJUSTMENT_INCLUDED_VAT",
    label: "Ukalkulisani PDV",
    defaultDirection: "P",
    description:
      "Kod povećanja cijene odobrava se za rast ukalkulisanog PDV-a. Kod sniženja iznos je negativan na istoj strani.",
  },
] as const;

export function inventoryPriceAdjustmentStatusLabel(status: string) {
  return { DRAFT: "Nacrt", POSTED: "Proknjižena", DELETED: "Obrisana" }[status] ?? status;
}

export function inventoryPriceAdjustmentNumber(year: number, number: number) {
  return `NIV-${year}-${String(number).padStart(4, "0")}`;
}

export type PriceAdjustmentStockValues = {
  quantityMilli: bigint;
  costCents: bigint;
  retailCents: bigint;
  marginCents: bigint;
  includedVatCents: bigint;
};

export function calculatePriceAdjustment(input: {
  stock: PriceAdjustmentStockValues;
  vatPercentHundred: bigint;
  newGrossUnitCents: bigint;
}) {
  if (input.stock.quantityMilli <= BigInt(0)) throw new Error("Nivelacija zahtijeva pozitivno stanje.");
  if (input.stock.retailCents <= BigInt(0)) throw new Error("Stara maloprodajna cijena mora postojati.");
  if (input.newGrossUnitCents <= BigInt(0)) throw new Error("Nova maloprodajna cijena mora biti pozitivna.");
  if (input.vatPercentHundred < BigInt(0)) throw new Error("PDV stopa ne može biti negativna.");
  if (input.stock.retailCents !== input.stock.costCents + input.stock.marginCents + input.stock.includedVatCents) {
    throw new Error("Vrijednosti lagera nijesu usklađene.");
  }

  const oldGrossUnitCents = roundDivision(input.stock.retailCents * BigInt(1000), input.stock.quantityMilli);
  const newRetailCents = roundDivision(input.stock.quantityMilli * input.newGrossUnitCents, BigInt(1000));
  const newNetCents = roundDivision(newRetailCents * BigInt(10000), BigInt(10000) + input.vatPercentHundred);
  const newIncludedVatCents = newRetailCents - newNetCents;
  const newMarginCents = newNetCents - input.stock.costCents;

  return {
    oldGrossUnitCents,
    newGrossUnitCents: input.newGrossUnitCents,
    oldRetailCents: input.stock.retailCents,
    newRetailCents,
    retailChangeCents: newRetailCents - input.stock.retailCents,
    oldMarginCents: input.stock.marginCents,
    newMarginCents,
    marginChangeCents: newMarginCents - input.stock.marginCents,
    oldIncludedVatCents: input.stock.includedVatCents,
    newIncludedVatCents,
    includedVatChangeCents: newIncludedVatCents - input.stock.includedVatCents,
  };
}

export const financialRates = [21, 15, 7, 0];
export const money = (n: bigint) => scaledToDecimal(n, 2);
export const cents = (n: { toString(): string }) => decimalToScaled(n, 2);
export type Change = { retail: bigint; margin: bigint; vat: bigint };

export function financialChange(rate: number, retail: bigint): Change {
  if (!financialRates.includes(rate)) throw Error("Nepoznata stopa nivelacije.");
  const sign = retail < BigInt(0) ? -BigInt(1) : BigInt(1);
  const margin = sign * roundDivision(retail * sign * BigInt(100), BigInt(100 + rate));
  return { retail, margin, vat: retail - margin };
}

export function financialRows(data: unknown) {
  if (!Array.isArray(data)) return [];
  return data.map((row: { rate: number; gross: string }) => {
    if (typeof row?.gross !== "string" || !/^-?\d{1,12}\.\d{2}$/.test(row.gross))
      throw Error("Provjerite zbirne iznose.");
    return { ...financialChange(row.rate, cents(row.gross)), rate: row.rate };
  });
}
type Values = {
  promjena_maloprodajne_vrijednosti: { toString(): string };
  promjena_razlike_u_cijeni: { toString(): string };
  promjena_ukalkulisanog_pdv: { toString(): string };
};
export function changes(doc: { zbirna: unknown; stavke: Values[] }): Change[] {
  if (doc.zbirna) return financialRows(doc.zbirna);
  return doc.stavke.map((l) => ({
    retail: cents(l.promjena_maloprodajne_vrijednosti),
    margin: cents(l.promjena_razlike_u_cijeni),
    vat: cents(l.promjena_ukalkulisanog_pdv),
  }));
}
export function changeTotals(rows: Change[]) {
  return rows.reduce(
    (s, r) => ({ retail: s.retail + r.retail, margin: s.margin + r.margin, vat: s.vat + r.vat }),
    { retail: BigInt(0), margin: BigInt(0), vat: BigInt(0) },
  );
}
export function belowCost(line: {
  samo_cjenovnik: boolean;
  nova_razlika_u_cijeni: { toString(): string };
  knjigovodstvena_kolicina: { toString(): string };
  nova_prodajna_cijena_sa_pdv: { toString(): string };
  pdv_stopa_procenat: { toString(): string };
  nabavna_vrijednost: { toString(): string };
}) {
  if (!line.samo_cjenovnik) return cents(line.nova_razlika_u_cijeni) < BigInt(0);
  const net = roundDivision(
    cents(line.nova_prodajna_cijena_sa_pdv) * BigInt(10000),
    BigInt(10000) + cents(line.pdv_stopa_procenat),
  );
  return net * decimalToScaled(line.knjigovodstvena_kolicina, 3) < cents(line.nabavna_vrijednost) * BigInt(1000);
}
