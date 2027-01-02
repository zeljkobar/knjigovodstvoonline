import { closingFields } from "./closing-accounts";
import { managedPayrollComponents, managedPayrollAccounts, managedPayrollExpense } from "./payroll-posting";
import { payrollObligations } from "./payroll-liabilities";
import { calculationPostingFields } from "./inventory-calculation";
import { inventoryCountPostingFields } from "./inventory-count";
import { inventoryWriteOffPostingFields } from "./inventory-write-off";
import { inventoryTransferPostingFields } from "./inventory-transfer";
import { inventoryPriceAdjustmentPostingFields } from "./inventory-price-adjustment";
import { supplierReturnFields } from "./supplier-return";
import { defaultAccountPurposes, importPostingSchemeFields } from "./account-plan";
import { pazarPostingSchemeFields } from "./kif-pazar";

export const modules: Record<string, string> = {
  GENERAL: "Partneri",
  VAT: "PDV po stopama",
  KIF: "KIF",
  KUF: "KUF",
  IMPORT: "Uvoz i carina",
  PAZAR: "Pazar",
  OUTGOING_INVOICE: "Izlazne fakture",
  ADVANCE_INVOICE: "Avansi",
  CALCULATION: "Kalkulacije",
  SUPPLIER_RETURN: "Povrat dobavljaču",
  PRICE_ADJUSTMENT: "Nivelacija",
  WAREHOUSE_TRANSFER: "Prenos robe",
  STOCK_COUNT: "Popis",
  WRITE_OFF: "Otpis",
  PDV: "PDV prijava",
  BANK: "Izvodi",
  PAY: "Plate",
  ASSET: "Osnovna sredstva",
  TRAVEL: "Putni nalozi",
  CLOSE: "Zaključna knjiženja",
};
export const payrollGroups: Record<string, string> = {
  REDOVAN_RAD: "Redovan rad",
  UGOVOR_O_DJELU: "Ugovor o djelu",
  ZAKUP: "Zakup",
  OSTALI_UGOVORI: "Ostali ugovori",
};
export const categories: Record<string, string> = {
  SOFTVER: "Softver",
  OBJEKTI: "Građevinski objekti",
  PROIZVODNJA: "Proizvodna oprema",
  KANCELARIJA: "Kancelarijska oprema",
  RACUNARI: "Računarska oprema",
  VOZILA: "Vozila",
  NAMJESTAJ: "Namještaj",
  ZEMLJISTE: "Zemljište",
  INVESTICIONE: "Investicione nekretnine",
  OSTALO: "Ostala osnovna sredstva",
  ULAGANJA: "Ulaganja na tuđim nekretninama i opremi",
};
export const rates = ["21", "15", "7", "0", "EXEMPT"];
export const books = ["VIRMANI", "GOTOVINA", "KARTICA"];
export type Definition = {
  key: string;
  group: string;
  label: string;
  value: string;
  side: string;
  kind: "account" | "journal" | "switch";
  optional: boolean;
};
export const catalog: Definition[] = [];
function add(
  key: string,
  label: string,
  value: string,
  side = "",
  kind: Definition["kind"] = "account",
  optional = false,
) {
  catalog.push({ group: key.split(".")[0], key, label, value, side, kind, optional });
}
function journal(group: string, label: string, value: string) {
  add(group + ".kind", label + " · vrsta naloga", value, "", "journal");
}
for (const [i, [purpose, label]] of defaultAccountPurposes.entries())
  add("GENERAL." + purpose, label, ["2020", "2030", "4330", "4340"][i]);
for (const [i, rate] of rates.slice(0, 3).entries()) {
  add("VAT.in." + rate, "Ulazni PDV " + rate + "%", ["2700", "2711", "2710"][i], "D");
  add("VAT.out." + rate, "Izlazni PDV " + rate + "%", ["4700", "4711", "4710"][i], "P");
  add("ADVANCE_INVOICE.vat." + rate, "PDV na primljene avanse " + rate + "%", ["4720", "4731", "4730"][i], "P");
  add("VAT.import." + rate, "PDV pri uvozu " + rate + "%", ["2740", "2751", "2750"][i], "D");
}
journal("KIF", "KIF", "OUTGOING_INVOICE");
add("KIF.total", "Ukupan iznos", "@GENERAL.DEFAULT_CUSTOMER_ACCOUNT", "D");
add("KIF.foreign", "Ino kupac", "@GENERAL.DEFAULT_FOREIGN_CUSTOMER_ACCOUNT", "D");
add("KIF.EXPORT", "Izvoz", "6130", "P");
add("KIF.NON_TAXABLE", "Van PDV-a", "6128", "P");
for (const [i, book] of books.entries()) {
  journal("KUF." + book, book, "INCOMING_INVOICE");
  add(
    "KUF." + book + ".total",
    book + " · ukupan iznos",
    ["@GENERAL.DEFAULT_SUPPLIER_ACCOUNT", "2430", "2421"][i],
    "P",
  );
  add("KUF." + book + ".foreign", book + " · ino dobavljač", ["@GENERAL.DEFAULT_FOREIGN_SUPPLIER_ACCOUNT", "2430", "2421"][i], "P");
}
add("IMPORT.IMPORT_DIRECT_CUSTOMS_ACCOUNT", "Obaveza prema Upravi carina", "4823", "P");
for (const [i, [key, label, side]] of importPostingSchemeFields.entries()) {
  if (key !== "IMPORT_CUSTOMS_VAT_ACCOUNT")
    add(
      "IMPORT." + key,
      key === "IMPORT_CUSTOMS_PAYABLE_ACCOUNT" ? "Obaveza prema špediteru" : label,
      ["1310", "5556", "", "@GENERAL.DEFAULT_FOREIGN_SUPPLIER_ACCOUNT", "@GENERAL.DEFAULT_SUPPLIER_ACCOUNT"][i],
      side,
    );
}
for (const [i, [key, label]] of pazarPostingSchemeFields.entries())
  add("PAZAR." + key, label, ["2430", "2419", "2410", "2419"][i], "D");
for (const [i, rate] of rates.entries()) {
  const label = rate === "EXEMPT" ? "oslobođeno" : rate + "%";
  add("KIF." + rate, "Osnovica · " + label, "612" + (3 + i), "P");
  for (const [item, name] of [["GOODS","Roba"], ["PRODUCT","Proizvodi"], ["SERVICE","Usluge"]])
    add("OUTGOING_INVOICE." + item + "." + rate, name + " · " + label, "@KIF." + rate, "P");
}
for (const [key, label, code, side] of [
  ["OUTGOING_INVOICE.INVOICE_CUSTOMER", "Domaći kupac", "@GENERAL.DEFAULT_CUSTOMER_ACCOUNT", "D"],
  ["OUTGOING_INVOICE.INVOICE_FOREIGN_CUSTOMER", "Ino kupac", "@GENERAL.DEFAULT_FOREIGN_CUSTOMER_ACCOUNT", "D"],
  ["OUTGOING_INVOICE.INVOICE_EXPORT", "Izvoz", "@KIF.EXPORT", "P"],
  ["OUTGOING_INVOICE.INVOICE_NON_TAXABLE", "Van PDV-a", "@KIF.NON_TAXABLE", "P"],
  ["OUTGOING_INVOICE.INVOICE_INVENTORY", "Roba · veleprodaja", "1320", "P"],
  ["OUTGOING_INVOICE.INVOICE_RETAIL", "Roba · maloprodaja", "1340", "P"],
  ["OUTGOING_INVOICE.INVOICE_MARGIN", "Ukalkulisana razlika u cijeni", "1349", "D"],
  ["OUTGOING_INVOICE.INVOICE_INCLUDED_VAT", "Ukalkulisani PDV", "1344", "D"],
  ["OUTGOING_INVOICE.INVOICE_COGS", "Nabavna vrijednost", "5010", "D"],
  ["ADVANCE_INVOICE.ADVANCE_CUSTOMER", "Domaći kupac", "@GENERAL.DEFAULT_CUSTOMER_ACCOUNT", "D"],
  ["ADVANCE_INVOICE.ADVANCE_FOREIGN_CUSTOMER", "Ino kupac", "@GENERAL.DEFAULT_FOREIGN_CUSTOMER_ACCOUNT", "D"],
  ["ADVANCE_INVOICE.ADVANCE_RECEIVED", "Primljeni avansi", "4350", "P"],
  ["PDV.VAT_PAYABLE", "Obaveza za PDV", "4790", "P"],
  ["PDV.VAT_CREDIT", "PDV kredit", "4790", "D"],
  ["TRAVEL.dnevnice", "Dnevnice u zemlji", "5296", "D"],
  ["TRAVEL.ino", "Dnevnice u inostranstvu", "5298", "D"],
  ["TRAVEL.smjestaj", "Hotel i ishrana", "5292", "D"],
  ["TRAVEL.prevoz", "Karte i taksi", "5293", "D"],
  ["TRAVEL.blagajna", "Gotovinska isplata", "@BANK.cash", "P"],
  ["TRAVEL.kilometraza", "Kilometraža", "5297", "D"],
  ["TRAVEL.ostalo", "Ostali troškovi", "5299", "D"],
  ["TRAVEL.obaveza", "Obaveza", "4632", "P"],
  ["BANK.account", "Banka 1 · tekući račun", "2410", ""],
  ["BANK.fee", "Provizije banke i POS terminala", "5530", "D"],
  ["BANK.tax", "Administrativne i sudske takse", "5557", "D"],
  ["BANK.card", "Biznis kartica", "2421", ""],
])
  add(key, label, code, side);
for (const [key, label, code] of closingFields) add("CLOSE." + key, label, code);
journal("BANK", "Banka 1", "BANK_STATEMENT");
export const bankSlots = ["BANK", "BANK.bank2", "BANK.bank3", "BANK.bank4"];
for (const [i, key] of bankSlots.entries()) {
  if (!i) continue;
  add(key + ".account", "Banka " + (i + 1) + " · tekući račun", "2410" + i);
  journal(key, "Banka " + (i + 1), "BANK_STATEMENT_" + (i + 1));
}
add("BANK.pazar", "Uplata pazara", "2419", "P");
add("BANK.pos", "Priliv sa POS terminala", "24191", "P");
add("BANK.cash", "Podizanje i polaganje gotovine", "2430");
add("BANK.transfer", "Prenos između sopstvenih banaka", "24192");
journal("TRAVEL", "Putni nalog", "TRAVEL_ORDER");
journal("PDV", "PDV prijava", "PDV_RETURN");
for (const [rate, code] of [[21, "2720"], [15, "2731"], [7, "2730"]] as const)
  add("PDV.PAID_ADVANCE_" + rate, "PDV na date avanse " + rate + "%", code, "P");
add("PDV.FOREIGN_OUTPUT", "Ino usluge · izlazni PDV (21)", "-", "D", "account", true);
add("PDV.FOREIGN_INPUT", "Ino usluge · ulazni PDV (21)", "-", "P", "account", true);
add("PDV.PAUSAL_VAT", "Paušalna nadoknada (22) · po potrebi", "-", "P", "account", true);
function fields(
  group: string,
  rows: readonly { purpose: string; label: string; defaultDirection?: string; direction?: string }[],
  values: string[],
) {
  for (const [i, r] of rows.entries())
    if (values[i]) add(group + "." + r.purpose, r.label, values[i], r.defaultDirection ?? r.direction);
}
fields("CALCULATION", calculationPostingFields, [
  "1320",
  "",
  "@GENERAL.DEFAULT_SUPPLIER_ACCOUNT",
  "1349",
  "1344",
  "1300",
]);
add("CALCULATION.retail", "Roba · maloprodaja", "1340", "D");
fields("SUPPLIER_RETURN", supplierReturnFields, [
  "@GENERAL.DEFAULT_SUPPLIER_ACCOUNT",
  "1320",
  "",
  "1349",
  "1344",
  "5799",
  "6790",
]);
add("SUPPLIER_RETURN.retail", "Roba · maloprodaja", "1340", "D");
fields("STOCK_COUNT", inventoryCountPostingFields, inventoryCountPostingFields.map(f=>f.defaultCode));
fields("PRICE_ADJUSTMENT", inventoryPriceAdjustmentPostingFields, ["1340", "1349", "1344"]);
fields("WAREHOUSE_TRANSFER", inventoryTransferPostingFields, inventoryTransferPostingFields.map(field=>field.defaultCode));
fields("WRITE_OFF", inventoryWriteOffPostingFields, inventoryWriteOffPostingFields.map(f=>f.defaultCode));
for (const [group, [code, label]] of Object.entries(payrollObligations))
  add("PAY.liability." + group, "Sve vrste obračuna · " + label, code, "P");
for (const [cat, name] of Object.entries(payrollGroups)) {
  const prefix = "PAY." + cat;
  journal(prefix, name, "PAYROLL");
  for (const c of managedPayrollComponents(cat)) {
    const label = name + " · " + c.label;
    const key = prefix + "." + c.code;
    add(key + ".enabled", label, "1", "", "switch");
    add(key + ".D", label, managedPayrollExpense(cat, c.code), "D", "account", true);
    if (c.code === "NETO_ZA_ISPLATU") add(key + ".P", label, managedPayrollAccounts[cat].net, "P");
  }
}
// Nabavna vrijednost, ispravka, rashodovanje, gubitak od prodaje, dobitak.
export const assetAccounts: Record<string, string[]> = {
  SOFTVER: ["0115", "0118", "5701", "5700", "6700"],
  OBJEKTI: ["0220", "0228", "5703", "5702", "6701"],
  PROIZVODNJA: ["0231", "0238", "5705", "5704", "6701"],
  KANCELARIJA: ["0232", "0238", "5705", "5704", "6701"],
  RACUNARI: ["0232", "0238", "5705", "5704", "6701"],
  VOZILA: ["0234", "0238", "5705", "5704", "6701"],
  NAMJESTAJ: ["0232", "0238", "5705", "5704", "6701"],
  ZEMLJISTE: ["0200", "", "5700", "5702", "6701"],
  INVESTICIONE: ["0240", "0248", "5703", "5702", "6701"],
  OSTALO: ["0260", "0268", "5709", "5700", "6701"],
  ULAGANJA: ["0290", "0298", "5709", "5700", "6701"],
};
journal("ASSET", "Isknjiženje", "ASSET_DISPOSAL");
for (const [key, name] of Object.entries(categories)) {
  const prefix = "ASSET." + key;
  const [asset, correction, disposal, loss, gain] = assetAccounts[key];
  add(prefix + ".asset", name + " · sredstvo", asset);
  if (correction) {
    add(prefix + ".accumulated", name + " · ispravka", correction, "P");
    add(prefix + ".expense", name + " · amortizacija", "5400", "D");
  }
  add(prefix + ".disposal", name + " · rashodovanje", disposal, "D");
  add(prefix + ".loss", name + " · gubitak od prodaje", loss, "D");
  add(prefix + ".gain", name + " · dobitak od prodaje", gain, "P");
}
export const definitions = new Map(catalog.map((d) => [d.key, d]));
