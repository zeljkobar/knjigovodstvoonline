// Stateless formatters only. Keep each report's existing locale and time zone.
const decimals = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
export const localAmount = new Intl.NumberFormat("sr-Latn-ME", decimals).format;
export const bookAmount = new Intl.NumberFormat("de-DE", decimals).format;
export const localDate = new Intl.DateTimeFormat("sr-Latn-ME").format;
export const journalDate = new Intl.DateTimeFormat("sr-Latn-ME", { timeZone: "UTC" }).format;
export const ledgerAmount = new Intl.NumberFormat("sr-Latn", decimals).format;
export const ledgerDate = new Intl.DateTimeFormat("sr-Latn").format;
