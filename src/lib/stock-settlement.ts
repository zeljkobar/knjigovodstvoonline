import { parseScaledInteger, roundDivision, scaledToDecimal } from "./inventory-calculation";

export const settlementKinds = { STOCK_RETAIL: "Maloprodaja", STOCK_WHOLESALE: "Veleprodaja" };
export type Kind = keyof typeof settlementKinds;
export type StockOrigin = {
  kind: Kind;
  accounts: { goods: string; margin: string; vat: string; cost: string };
  balance: string;
  margin: string;
  included: string;
  sales: string;
  tax: string;
  payer: boolean;
};
export type StockInput = { sales: string; tax: string; closing: string; reason: string };
export const money = (amount: bigint) => scaledToDecimal(amount, 2);
const zero = BigInt(0);
const cents = (value: string) =>
  /^\d{1,12}([.,]\d{1,2})?$/.test(value.trim()) ? parseScaledInteger(value, 2) : null;

export function settlementPeriod(year: number, start: number, end: number) {
  if (![start, end].every((x) => Number.isInteger(x) && x >= 1 && x <= 12) || end < start) return null;
  return { from: new Date(Date.UTC(year, start - 1, 1)), to: new Date(Date.UTC(year, end, 0)) };
}

export function calculateSettlement(source: StockOrigin, input: StockInput) {
  const { accounts } = source;
  const balance = cents(source.balance);
  if (balance === null || balance <= zero)
    return { error: "Nema pozitivnog salda robe na kontu " + accounts.goods + "." };
  let cost: bigint,
    gross: bigint,
    margin = zero,
    vat = zero,
    rate = "";
  if (source.kind === "STOCK_WHOLESALE") {
    const closing = cents(input.closing);
    if (closing === null || closing >= balance)
      return { error: "Unesite popis po nabavnoj vrijednosti manji od raspoložive zalihe." };
    gross = cost = balance - closing;
  } else {
    const reserve = cents(source.margin),
      included = cents(source.included);
    const sales = cents(input.sales),
      tax = cents(input.tax);
    if (reserve === null || included === null || balance <= included || reserve > balance - included)
      return { error: "Provjerite saldo robe, ukalkulisanog PDV-a i razlike u cijeni." };
    if (sales === null || sales <= zero || sales > balance)
      return { error: "Promet mora biti pozitivan i u okviru raspoložive robe." };
    if (tax === null || tax > included || tax >= sales || (!source.payer && tax !== zero))
      return { error: "Provjerite iznos PDV-a u prodatom dijelu zalihe." };
    if ((sales !== cents(source.sales) || tax !== cents(source.tax)) && !input.reason.trim())
      return { error: "Upišite osnov za dopunu ili ispravku iznosa sa traka." };
    const net = balance - included;
    if (sales - tax > net || (sales - tax === net && tax !== included))
      return { error: "Prodaja bez PDV-a i preostali ukalkulisani PDV nijesu usaglašeni sa zalihom." };
    gross = sales;
    vat = tax;
    rate = money(roundDivision(reserve * BigInt(10000), net)) + "%";
    margin = roundDivision((sales - tax) * reserve, net);
    cost = sales - tax - margin;
  }
  const lines = [
    { code: accounts.cost, debit: cost, credit: zero },
    { code: accounts.margin, debit: margin, credit: zero },
    { code: accounts.vat, debit: vat, credit: zero },
    { code: accounts.goods, debit: zero, credit: gross },
  ]
    .filter((line) => line.debit || line.credit)
    .map((line) => ({ code: line.code, debit: money(line.debit), credit: money(line.credit) }));
  const openingCost =
    source.kind === "STOCK_RETAIL" ? balance - cents(source.included)! - cents(source.margin)! : balance;
  return { lines, rate, remaining: money(balance - gross), remainingCost: money(openingCost - cost) };
}
