import { roundDivision } from "./inventory-calculation";
import type { TransferStockValues } from "./inventory-transfer";

export const inventoryWriteOffStatuses = {
  draft: "DRAFT",
  posted: "POSTED",
  deleted: "DELETED",
} as const;

export const inventoryWriteOffReasons = [
  { value: "DAMAGED", label: "Oštećena roba" },
  { value: "EXPIRED", label: "Istekao rok" },
  { value: "BREAKAGE", label: "Kalo, rastur, kvar ili lom" },
  { value: "INVENTORY_SHORTAGE", label: "Manjak van redovnog popisa" },
  { value: "OTHER", label: "Drugi razlog" },
] as const;

export const inventoryWriteOffPostingScope = {
  documentType: "WRITE_OFF",
  subtype: "GENERAL",
  vatRate: "GENERAL",
} as const;

export const inventoryWriteOffPostingFields = [
  {
    purpose: "WRITE_OFF_EXPENSE",
    label: "Trošak otpisa robe",
    defaultCode: "5771",
    defaultDirection: "D",
    description: "Nabavna vrijednost i izlazni PDV na teret firme.",
  },
  {
    purpose: "WRITE_OFF_SHORTAGE_EXPENSE",
    label: "Manjak van popisa",
    defaultCode: "5741",
    defaultDirection: "D",
    description: "Samo za manjak van redovnog popisa.",
  },
  {
    purpose: "WRITE_OFF_INVENTORY",
    label: "Roba u veleprodaji",
    defaultCode: "1320",
    defaultDirection: "P",
    description: "Puna nabavna vrijednost otpisa u VP.",
  },
  {
    purpose: "WRITE_OFF_RETAIL",
    label: "Roba u maloprodaji",
    defaultCode: "1340",
    defaultDirection: "P",
    description: "Maloprodajna vrijednost otpisa.",
  },
  {
    purpose: "WRITE_OFF_MARGIN",
    label: "Razlika u cijeni",
    defaultCode: "1349",
    defaultDirection: "D",
    description: "Razduženje RUC-a u MP.",
  },
  {
    purpose: "WRITE_OFF_INCLUDED",
    label: "Ukalkulisani PDV",
    defaultCode: "1344",
    defaultDirection: "D",
    description: "Razduženje ukalkulisanog PDV-a u MP.",
  },
  {
    purpose: "WRITE_OFF_VAT_21",
    label: "Izlazni PDV 21%",
    defaultCode: "4740",
    defaultDirection: "P",
    description: "Samo na oporezivi dio otpisa.",
  },
  {
    purpose: "WRITE_OFF_VAT_15",
    label: "Izlazni PDV 15%",
    defaultCode: "4751",
    defaultDirection: "P",
    description: "Samo na oporezivi dio otpisa.",
  },
  {
    purpose: "WRITE_OFF_VAT_7",
    label: "Izlazni PDV 7%",
    defaultCode: "4750",
    defaultDirection: "P",
    description: "Samo na oporezivi dio otpisa.",
  },
] as const;

export function inventoryWriteOffStatusLabel(status: string) {
  return { DRAFT: "Nacrt", POSTED: "Proknjižen", DELETED: "Obrisan" }[status] ?? status;
}

export function inventoryWriteOffReasonLabel(reason: string) {
  return inventoryWriteOffReasons.find((item) => item.value === reason)?.label ?? reason;
}

export function inventoryWriteOffNumber(year: number, number: number) {
  return `OTP-${year}-${String(number).padStart(4, "0")}`;
}

export function calculateWriteOffSlice(input: {
  source: TransferStockValues;
  quantityMilli: bigint;
  fallbackUnitCostTenThousand?: bigint;
}) {
  if (input.quantityMilli <= BigInt(0)) throw new Error("Količina otpisa mora biti pozitivna.");
  const unitCost =
    input.source.averageCostTenThousand > BigInt(0)
      ? input.source.averageCostTenThousand
      : (input.fallbackUnitCostTenThousand ?? BigInt(0));
  if (unitCost <= BigInt(0)) throw new Error("Otpis mora imati nabavnu cijenu.");

  const absoluteSourceQuantity =
    input.source.quantityMilli < BigInt(0) ? -input.source.quantityMilli : input.source.quantityMilli;
  const proportional = (value: bigint) => {
    if (absoluteSourceQuantity === BigInt(0)) return BigInt(0);
    const absoluteValue = value < BigInt(0) ? -value : value;
    return roundDivision(absoluteValue * input.quantityMilli, absoluteSourceQuantity);
  };
  const exactFullPositive =
    input.source.quantityMilli > BigInt(0) && input.quantityMilli === input.source.quantityMilli;
  const costCents = exactFullPositive
    ? input.source.costCents
    : roundDivision(input.quantityMilli * unitCost, BigInt(100000));
  const retailCents = exactFullPositive ? input.source.retailCents : proportional(input.source.retailCents);
  const marginCents = exactFullPositive ? input.source.marginCents : proportional(input.source.marginCents);
  const includedVatCents = exactFullPositive
    ? input.source.includedVatCents
    : proportional(input.source.includedVatCents);

  return { unitCostTenThousand: unitCost, costCents, retailCents, marginCents, includedVatCents };
}
