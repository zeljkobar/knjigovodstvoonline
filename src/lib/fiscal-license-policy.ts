import type { PeriodPretplate } from "@prisma/client";
import { initialEnd, shiftDays } from "./agency-subscription-policy";

// Position across all business units of this company. Existing contracts keep their rate.
export function licenseRate(position: number, period: PeriodPretplate) {
  const cents = position === 0 ? 1000 : position === 1 ? 1500 : position <= 3 ? 1200 : 1000;
  const months = { MJESECNI: 1, TROMJESECNI: 3, POLUGODISNJI: 6, GODISNJI: 10, SEZONSKI: 1 };
  return String(cents * months[period] / 100) + ".00";
}

export function licenseEnd(start: Date, period: PeriodPretplate) {
  if (period === "SEZONSKI") return shiftDays(start, 29);
  return initialEnd(start, { MJESECNI: 1, TROMJESECNI: 3, POLUGODISNJI: 6, GODISNJI: 12 }[period]);
}
