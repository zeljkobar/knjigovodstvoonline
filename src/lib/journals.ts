export const journalStatuses = {
  draft: "DRAFT",
  posted: "POSTED",
  deleted: "DELETED"
} as const;

export const importCalculationType = ["IMPORT_CALCULATION", "Uvozna kalkulacija", "UK"] as const;
export const advanceJournalType = ["ADVANCE_INVOICE", "Avansni računi", "AV"] as const;

export const standardJournalTypes = [
  ["OPENING_BALANCE", "Početno stanje", "PS"],
  ["INCOMING_INVOICE", "Ulazni računi", "UR"],
  ["OUTGOING_INVOICE", "Izlazni računi", "IR"],
  ["CALCULATION", "Kalkulacije", "KAL"],
  ["BANK_STATEMENT", "Izvodi", "IZV"],
  ["PAYROLL", "Plate", "PL"],
  ["CASH_REGISTER", "Blagajna", "BLG"],
  ["DEPRECIATION", "Amortizacija", "AM"],
  ["FINAL_ACCOUNT", "Završni račun", "ZR"],
  ["MANUAL", "Ručni nalog", "RN"],
  ["CORRECTION", "Korektivni nalog", "KOR"],
  ["WAREHOUSE_TRANSFER", "Prenos robe", "PRN"],
  ["STOCK_COUNT", "Popis robe", "POP"],
  ["WRITE_OFF", "Otpis robe", "OTP"],
  ["SUPPLIER_RETURN", "Povrat dobavljaču", "POV"],
  ["PRICE_ADJUSTMENT", "Nivelacija cijena", "NIV"],
  advanceJournalType,
  importCalculationType,
  ["ASSET_DISPOSAL", "Prodaja i rashodovanje osnovnih sredstava", "OS"],
  ["PDV_RETURN", "PDV prijava", "PDV"],
  ["BANK_STATEMENT_2", "Izvodi banke 2", "IZV2"],
  ["BANK_STATEMENT_3", "Izvodi banke 3", "IZV3"],
  ["BANK_STATEMENT_4", "Izvodi banke 4", "IZV4"],
  ["TRAVEL_ORDER", "Putni nalozi", "PN"],
] as const;

export function formatJournalCode(
  prefix: string | null | undefined,
  year: number,
  number: number
) {
  const safePrefix = prefix?.trim() || "NAL";

  return `${safePrefix}-${year}-${String(number).padStart(4, "0")}`;
}

export function journalStatusLabel(status: string) {
  if (status === journalStatuses.posted) {
    return "Proknjižen";
  }

  if (status === journalStatuses.deleted) {
    return "Obrisan";
  }

  return "Nacrt";
}
