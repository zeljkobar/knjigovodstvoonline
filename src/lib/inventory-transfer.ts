import { roundDivision, parseScaledInteger, scaledToDecimal } from "./inventory-calculation";

export const inventoryTransferStatuses = {
  draft: "DRAFT",
  posted: "POSTED",
  deleted: "DELETED",
} as const;

export const inventoryTransferPostingScope = {
  documentType: "WAREHOUSE_TRANSFER",
  subtype: "GENERAL",
  vatRate: "GENERAL",
} as const;

// Keep the two pre-existing keys for stored firm/agency overrides.
export const inventoryTransferPostingFields = [
  {
    purpose: "TRANSFER_DESTINATION_INVENTORY",
    label: "Roba u maloprodaji",
    defaultDirection: "D",
    defaultCode: "1340",
    description: "Maloprodajna vrijednost sa ukalkulisanim PDV-om.",
  },
  {
    purpose: "TRANSFER_SOURCE_INVENTORY",
    label: "Roba u veleprodaji",
    defaultDirection: "P",
    defaultCode: "1320",
    description: "Nabavna vrijednost prenesene robe.",
  },
  {
    purpose: "TRANSFER_MARGIN",
    label: "Ukalkulisana razlika u cijeni",
    defaultDirection: "P",
    defaultCode: "1349",
    description: "Maloprodajna vrijednost bez PDV-a umanjena za nabavnu.",
  },
  {
    purpose: "TRANSFER_INCLUDED_VAT",
    label: "Ukalkulisani PDV",
    defaultDirection: "P",
    defaultCode: "1344",
    description: "Samo za PDV obveznike. Ne ulazi u prijavu.",
  },
] as const;

export function inventoryTransferStatusLabel(status: string) {
  return (
    {
      DRAFT: "Nacrt",
      POSTED: "Proknjižen",
      DELETED: "Obrisan",
    }[status] ?? status
  );
}

export function inventoryTransferNumber(year: number, number: number) {
  return `PRN-${year}-${String(number).padStart(4, "0")}`;
}

export type TransferStockValues = {
  quantityMilli: bigint;
  averageCostTenThousand: bigint;
  costCents: bigint;
  retailCents: bigint;
  marginCents: bigint;
  includedVatCents: bigint;
};

export function calculateTransferSlice(source: TransferStockValues, transferQuantityMilli: bigint) {
  if (transferQuantityMilli <= BigInt(0)) {
    throw new Error("Količina prenosa mora biti pozitivna.");
  }

  const fullPositiveStock = source.quantityMilli > BigInt(0) && transferQuantityMilli === source.quantityMilli;
  const proportional = (value: bigint) =>
    source.quantityMilli > BigInt(0)
      ? roundDivision(value * transferQuantityMilli, source.quantityMilli)
      : BigInt(0);
  const costCents = fullPositiveStock
    ? source.costCents
    : roundDivision(transferQuantityMilli * source.averageCostTenThousand, BigInt(100000));
  const unitCostTenThousand =
    costCents > BigInt(0)
      ? roundDivision(costCents * BigInt(100000), transferQuantityMilli)
      : source.averageCostTenThousand;

  return {
    quantityMilli: transferQuantityMilli,
    unitCostTenThousand,
    costCents,
    retailCents: fullPositiveStock ? source.retailCents : proportional(source.retailCents),
    marginCents: fullPositiveStock ? source.marginCents : proportional(source.marginCents),
    includedVatCents: fullPositiveStock ? source.includedVatCents : proportional(source.includedVatCents),
  };
}

export const transferRates = [21, 15, 7, 0];
export type FinancialTransfer = {
  smjer: "VP_MP" | "MP_VP";
  nabavna: string;
  stope: { stopa: number; iznos: string }[];
};
export type TransferValue = { cost: bigint; gross: bigint; margin: bigint; vat: bigint };
export const money = (v: bigint) => scaledToDecimal(v, 2);
const zero = BigInt(0);
export function retailValue(cost: bigint, gross: bigint, rateHundred: bigint): TransferValue {
  const net = roundDivision(gross * BigInt(10000), BigInt(10000) + rateHundred);
  return { cost, gross, margin: net - cost, vat: gross - net };
}
export function financialValue(form: FinancialTransfer) {
  const cost = parseScaledInteger(form.nabavna, 2) ?? zero;
  let gross = zero,
    vat = zero;
  for (const row of form.stope) {
    const amount = parseScaledInteger(row.iznos, 2) ?? zero;
    if (!transferRates.includes(row.stopa) || amount <= zero) throw new Error("Provjerite iznose po stopama.");
    gross += amount;
    vat += retailValue(zero, amount, BigInt(row.stopa * 100)).vat;
  }
  if (cost <= zero || gross <= zero) throw new Error("Unesite nabavnu i maloprodajnu vrijednost.");
  return { cost, gross, margin: gross - vat - cost, vat };
}
export type TransferEnd = { mp: boolean; code: string; unit: string | null };
export type TransferEntry = { code: string; unit: string | null; side: "D" | "P"; amount: bigint };
export function transferEntries(
  from: TransferEnd,
  to: TransferEnd,
  out: TransferValue,
  incoming: TransferValue,
  margin: string,
  vat: string,
) {
  const rows: TransferEntry[] = [];
  const add = (end: TransferEnd, side: "D" | "P", amount: bigint, code = end.code) => {
    if (amount !== zero) rows.push({ code, unit: end.unit, side, amount });
  };
  const mp = (end: TransferEnd, v: TransferValue, factor: bigint) => {
    add(end, "D", factor * v.gross);
    add(end, "P", factor * v.margin, margin);
    add(end, "P", factor * v.vat, vat);
  };
  if (from.mp !== to.mp) {
    const sign = from.mp ? -BigInt(1) : BigInt(1);
    mp(from.mp ? from : to, from.mp ? out : incoming, sign);
    add(from.mp ? to : from, "P", sign * out.cost);
  } else if (from.code === to.code && from.unit === to.unit) {
    if (from.mp)
      mp(
        to,
        {
          cost: zero,
          gross: incoming.gross - out.gross,
          margin: incoming.margin - out.margin,
          vat: incoming.vat - out.vat,
        },
        BigInt(1),
      );
  } else if (from.mp) {
    add(from, "P", out.gross);
    add(from, "D", out.margin, margin);
    add(from, "D", out.vat, vat);
    mp(to, incoming, BigInt(1));
  } else {
    add(to, "D", out.cost);
    add(from, "P", out.cost);
  }
  if (rows.reduce((sum, r) => sum + (r.side === "D" ? r.amount : -r.amount), zero) !== zero)
    throw new Error("Prenos nije izbalansiran.");
  return rows;
}
