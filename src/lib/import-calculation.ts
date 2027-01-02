import {
  allocateByValue,
  calculateLineAmounts,
  parseScaledInteger,
  roundDivision,
  scaledToDecimal,
} from "./inventory-calculation";

export const newImportLine = () => ({ item: "", qty: "1", price: "", sale: "", duty: "" });
export const newImportBill = () => ({
  supplier: "",
  number: "",
  date: "",
  currency: "EUR",
  rate: "1",
  total: "",
  lines: [newImportLine()],
});
export const newDeclaration = () => ({
  warehouse: "",
  date: "",
  jci: "",
  jciDate: "",
  base: "",
  duty: "",
  vat21: "",
  vat15: "",
  vat7: "",
  creditor: "CARINA",
  forwarder: "",
  treatment: "STOCK",
  allocation: "AUTO",
  transport: "",
  freight: "",
  insurance: "",
  other: "",
  bills: [newImportBill()],
});
export type Declaration = ReturnType<typeof newDeclaration>;
export class ImportProblem extends Error {}
export function problem(message: string): never {
  throw new ImportProblem(message);
}
export const euro = (amount: bigint) => scaledToDecimal(amount, 2);
const zero = BigInt(0);
function value(s: string, digits = 2, positive = false) {
  if (
    typeof s !== "string" ||
    s.length > 19 ||
    (s && !/^\d+([.,]\d+)?$/.test(s)) ||
    (s.split(/[.,]/)[1]?.length ?? 0) > digits
  )
    problem("Provjerite iznose, količine i broj decimala.");
  const n = parseScaledInteger(s || "0", digits);
  if (n === null || n < (positive ? BigInt(1) : zero) || n >= BigInt("100000000000000"))
    problem("Provjerite količine, cijene i iznose.");
  return n;
}
export type ImportItem = { id: string; rate: string; label: string };
export type ImportSnapshot = {
  form: Declaration;
  invoices: { source: string; supplierName: string; eur: string }[];
  items: ImportItem[];
  payer: boolean;
  forwarderName: string;
  jci: string;
};
export const snapshotOf = (data: unknown) => data as ImportSnapshot;
export function computeImport(form: Declaration, items: ImportItem[], payer: boolean) {
  const duty = value(form.duty),
    base = value(form.base, 2, true);
  const vat = [form.vat21, form.vat15, form.vat7].map((v) => value(v));
  const totalVat = vat.reduce((a, b) => a + b, zero);
  const costs = [form.transport, form.freight, form.insurance, form.other].reduce(
    (s, v) => s + value(v),
    zero,
  );
  const capitalize = form.treatment === "STOCK",
    manual = capitalize && form.allocation === "MANUAL";
  const itemMap = new Map(items.map((item) => [item.id, item]));
  const bills = form.bills.map((b, i) => {
    const rate = value(b.rate, 6, true);
    if (b.currency === "EUR" && rate !== BigInt(1000000)) problem("Kurs za EUR mora biti 1.");
    const lines = b.lines.map((l, j) => {
      const item = itemMap.get(l.item);
      if (!item) problem("Izaberite artikal za svaku stavku.");
      const qty = value(l.qty, 3, true),
        price = value(l.price, 4, true);
      const original = roundDivision(qty * price, BigInt(100000));
      if (!original) problem("Vrijednost stavke mora biti pozitivna.");
      return {
        id: i + "-" + j,
        original,
        qty,
        item,
        sale: value(l.sale, 4, true),
        duty: manual ? value(l.duty) : zero,
      };
    });
    const total = lines.reduce((s, l) => s + l.original, zero);
    if (total !== value(b.total, 2, true))
      problem(
        "Zbir stavki fakture " +
          (i + 1) +
          " iznosi " +
          euro(total) +
          " " +
          b.currency +
          ". Provjerite ukupan iznos.",
      );
    const eur = roundDivision(total * rate, BigInt(1000000));
    const converted = allocateByValue(
      eur,
      lines.map((l) => ({ id: l.id, valueCents: l.original })),
    );
    return { eur, lines: lines.map((l) => ({ ...l, valueCents: converted.get(l.id)! })) };
  });
  const all = bills.flatMap((b) => b.lines);
  if (all.some((l) => l.valueCents <= zero)) problem("Vrijednost stavke u EUR mora biti pozitivna.");
  if (manual && all.reduce((s, l) => s + l.duty, zero) !== duty)
    problem("Ručna raspodjela mora odgovarati carini sa JCI.");
  const dutySplit = allocateByValue(capitalize ? duty : zero, all);
  const costSplit = allocateByValue(costs, all);
  const taxSplit = allocateByValue(payer ? zero : totalVat, all);
  const lines = all.map((l, index) => {
    const assigned = manual ? l.duty : dutySplit.get(l.id)!;
    const cost = costSplit.get(l.id)!,
      tax = taxSplit.get(l.id)!;
    const unit = roundDivision(l.valueCents * BigInt(100000), l.qty);
    const amount = calculateLineAmounts({
      quantityMilli: l.qty,
      invoiceUnitPriceTenThousand: unit,
      netInvoiceValueCentsOverride: l.valueCents,
      inputVatCentsOverride: zero,
      rebatePercentTenThousand: zero,
      vatPercentHundred: payer ? value(l.item.rate) : zero,
      dependentCostCents: assigned + cost + tax,
      marginPercentTenThousand: zero,
      saleGrossUnitPriceTenThousand: l.sale,
    });
    const row = {
      artikal_id: l.item.id,
      redni_broj: index + 1,
      kolicina: scaledToDecimal(l.qty, 3),
      fakturna_cijena: scaledToDecimal(unit, 4),
      neto_fakturna_cijena: scaledToDecimal(unit, 4),
      fakturna_vrijednost: euro(l.valueCents),
      neto_fakturna_vrijednost: euro(l.valueCents),
      zavisni_trosak: euro(cost),
      nabavna_vrijednost: euro(amount.acquisitionValueCents),
      jedinicna_nabavna_cijena: scaledToDecimal(amount.unitAcquisitionTenThousand, 4),
      ulazni_pdv_stopa: "0",
      ulazni_pdv_iznos: "0",
      marza_iznos: euro(amount.marginCents),
      marza_procenat: scaledToDecimal(amount.marginPercentTenThousand, 4),
      ruc_procenat: scaledToDecimal(amount.rucPercentTenThousand, 4),
      prodajna_cijena_bez_pdv: scaledToDecimal(amount.saleNetUnitTenThousand, 4),
      prodajna_cijena_sa_pdv: scaledToDecimal(l.sale, 4),
      prodajna_vrijednost_bez_pdv: euro(amount.saleNetValueCents),
      prodajna_vrijednost_sa_pdv: euro(amount.saleGrossValueCents),
      razlika_u_cijeni: euro(amount.marginCents),
      ukalkulisani_pdv_iznos: euro(amount.includedVatCents),
    };
    return { row, amount, assigned, tax, cost, item: l.item };
  });
  const goods = bills.reduce((s, b) => s + b.eur, zero);
  const sum = (field: keyof ReturnType<typeof calculateLineAmounts>) =>
    lines.reduce((s, l) => s + l.amount[field], zero);
  const gross = sum("saleGrossValueCents"),
    margin = sum("marginCents"),
    included = sum("includedVatCents"),
    stock = sum("acquisitionValueCents");
  const totals = {
    ukupno_fakturno_bez_pdv: euro(goods),
    ukupno_neto_fakturno: euro(goods),
    ukupno_ulazni_pdv: euro(totalVat),
    ukupno_racun_sa_pdv: euro(goods + duty + totalVat),
    ukupno_zavisni_troskovi: euro(costs),
    ukupno_nabavna_vrijednost: euro(stock),
    ukupno_prodajna_vrijednost_bez_pdv: euro(gross - included),
    ukupno_prodajna_vrijednost_sa_pdv: euro(gross),
    ukupno_razlika_u_cijeni: euro(margin),
    ukupno_ukalkulisani_pdv: euro(included),
  };
  return {
    lines,
    bills,
    goods,
    duty,
    vat,
    totalVat,
    base,
    costs,
    capitalize,
    stock,
    margin,
    included,
    gross,
    totals,
  };
}

export function importPosting(data: ImportSnapshot, retail: boolean, get: (key: string) => string) {
  const { form, payer } = data;
  const c = computeImport(form, data.items, payer);
  const rows: {
    accountCode: string;
    direction: string;
    amount: bigint;
    partner: string | null;
    number: string;
    date: Date;
  }[] = [];
  function add(
    key: string,
    amount: bigint,
    side = "D",
    partner: string | null = null,
    number = form.jci,
    date = form.jciDate,
  ) {
    if (!amount) return;
    const accountCode = get(key);
    if (!accountCode) problem("Nedostaje konto za uvoz. Provjerite šeme knjiženja.");
    rows.push({
      accountCode,
      amount: amount < zero ? -amount : amount,
      direction: amount < zero ? (side === "D" ? "P" : "D") : side,
      partner,
      number,
      date: new Date(date),
    });
  }
  add(retail ? "CALCULATION.retail" : "CALCULATION.CALCULATION_GOODS", retail ? c.gross : c.stock);
  if (retail) {
    add("CALCULATION.CALCULATION_PRICE_DIFFERENCE", c.margin, "P");
    add("CALCULATION.CALCULATION_INCLUDED_VAT", c.included, "P");
  }
  if (!c.capitalize) add("IMPORT.IMPORT_CUSTOMS_DUTY_COST_ACCOUNT", c.duty);
  if (payer) c.vat.forEach((v, i) => add("VAT.import." + [21, 15, 7][i], v));
  form.bills.forEach((b, i) =>
    add("IMPORT.IMPORT_SUPPLIER_ACCOUNT", c.bills[i].eur, "P", b.supplier, b.number, b.date),
  );
  const direct = form.creditor === "CARINA";
  add(
    direct ? "IMPORT.IMPORT_DIRECT_CUSTOMS_ACCOUNT" : "IMPORT.IMPORT_CUSTOMS_PAYABLE_ACCOUNT",
    c.duty + c.totalVat,
    "P",
    direct ? null : form.forwarder,
  );
  add("CALCULATION.CALCULATION_DEPENDENT_COSTS", c.costs, "P");
  return rows;
}
