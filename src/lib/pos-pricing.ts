import { itemPriceTypes } from "@/lib/inventory";

export const warehouseSalesTypes = {
  retail: "RETAIL",
  wholesale: "WHOLESALE"
} as const;

export type WarehouseSalesType = typeof warehouseSalesTypes[keyof typeof warehouseSalesTypes];

export function normalizeWarehouseSalesType(value: string | null | undefined): WarehouseSalesType {
  return value === warehouseSalesTypes.wholesale
    ? warehouseSalesTypes.wholesale
    : warehouseSalesTypes.retail;
}

export function warehouseSalesTypeLabel(value: string | null | undefined) {
  return normalizeWarehouseSalesType(value) === warehouseSalesTypes.wholesale
    ? "Veleprodajni"
    : "Maloprodajni";
}

type PosPriceCandidate = {
  tip: string;
  magacin_id: string | null;
};

export function selectPosPrice<T extends PosPriceCandidate>(
  prices: T[],
  warehouseId: string | null,
  warehouseType: string | null | undefined
) {
  const normalizedType = normalizeWarehouseSalesType(warehouseType);
  const priceType = normalizedType === warehouseSalesTypes.wholesale
    ? itemPriceTypes.wholesale : itemPriceTypes.retail;
  let fallback: T | null = null;
  for (const price of prices) {
    if (price.tip !== normalizedType && price.tip !== priceType) continue;
    if (warehouseId && price.magacin_id === warehouseId) return price;
    if (price.magacin_id === null && !fallback) fallback = price;
  }
  return fallback;
}
