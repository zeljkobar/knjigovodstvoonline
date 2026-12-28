import { decimalToScaled } from "@/lib/inventory-calculation";
import { posMoney, posQuantity } from "@/lib/pos-reports";

export function amount(value: { toString(): string }) {
  return posMoney(decimalToScaled(value, 2));
}

export function quantity(value: { toString(): string }) {
  return posQuantity(decimalToScaled(value, 3));
}
