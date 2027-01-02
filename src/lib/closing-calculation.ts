import type { ClosingAccounts } from "./closing-accounts";

export type ClosingLine = {
  code: string;
  description: string;
  partner: string | null;
  unit: string | null;
  // A positive amount is a debit, a negative amount is a credit, always in cents.
  cents: number;
};
export type ClosingInput = {
  accounts: ClosingAccounts;
  sources: ClosingLine[];
  income: number;
  expenses: number;
  bookedTax: number;
};

export function parseClosingTax(raw: string) {
  if (!/^\d{1,12}([.,]\d{1,2})?$/.test(raw.trim())) return null;
  const [whole, fraction = ""] = raw.trim().split(/[.,]/);
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function calculateClosing(input: ClosingInput, tax: number) {
  const { accounts: a, sources, income, expenses, bookedTax } = input;
  if (!Number.isSafeInteger(tax) || tax < 0 || (bookedTax && bookedTax !== tax))
    throw Error("zr_porez");
  const beforeTax = income - expenses;
  const net = beforeTax - tax;
  const lines: ClosingLine[] = sources.map(line => ({ ...line, cents: -line.cents }));
  function add(code: string, cents: number, description: string) {
    if (cents) lines.push({ code, description, cents, partner: null, unit: null });
  }
  function transfer(debit: string, credit: string, cents: number, description: string) {
    add(debit, cents, description);
    add(credit, -cents, description);
  }
  add(a.expense, expenses, "Prenos rashoda");
  add(a.income, -income, "Prenos prihoda");
  transfer(a.balance, a.expense, expenses, "Zatvaranje rashoda");
  transfer(a.income, a.balance, income, "Zatvaranje prihoda");
  transfer(a.balance, a.transfer, beforeTax, "Prenos ukupnog rezultata");
  transfer(a.transfer, a.result, beforeTax, "Rezultat prije poreza");
  transfer(a.tax, a.payable, tax - bookedTax, "Porez na dobit");
  transfer(a.result, a.tax, tax, "Zatvaranje poreza na dobit");
  transfer(a.result, a.net, net, "Prenos neto rezultata");
  if (net > 0) transfer(a.net, a.profit, net, "Dobit tekuće godine");
  if (net < 0) transfer(a.loss, a.net, -net, "Gubitak tekuće godine");

  let debit = 0, credit = 0;
  for (const { cents } of lines) {
    if (!Number.isSafeInteger(cents) || Math.abs(cents) >= 1e14) throw Error("zr_iznos");
    if (cents > 0) debit += cents;
    else credit -= cents;
  }
  if (!Number.isSafeInteger(debit) || debit !== credit) throw Error("nalog_nebalansiran");
  return { beforeTax, net, lines, total: debit };
}
