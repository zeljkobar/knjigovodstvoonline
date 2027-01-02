import { parseScaledInteger } from "./inventory-calculation";

type StatementAmounts = {
  opening_balance: unknown;
  closing_balance: unknown;
  total_inflow: unknown;
  total_outflow: unknown;
  lines: Array<{
    line_number?: number;
    inflow_amount: unknown;
    outflow_amount: unknown;
    posting_status: string;
    direction: string;
  }>;
};

// Shared by import, editing, rule application, the list and posting. A stored
// READY flag is insufficient when an old parser produced inconsistent amounts.
export function bankStatementAmountBlockers(statement: StatementAmounts) {
  const cents = (value: unknown) => parseScaledInteger(String(value ?? ""), 2);
  const [opening, inflow, outflow, closing] = [statement.opening_balance, statement.total_inflow,
    statement.total_outflow, statement.closing_balance].map(cents);
  if (opening === null || inflow === null || outflow === null || closing === null) return ["Iznosi zaglavlja izvoda nijesu ispravni."];
  const issues: string[] = [];
  const money = (amount: bigint) => new Intl.NumberFormat("sr-Latn-ME", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(amount) / 100);
  if (opening + inflow - outflow !== closing) issues.push("Početno stanje + priliv - odliv nije jednako krajnjem stanju.");
  const active = statement.lines.filter(line => line.posting_status !== "IGNORED");
  if (!active.length) issues.push("Izvod nema aktivnih stavki za knjiženje.");
  let lineInflow = BigInt(0), lineOutflow = BigInt(0);
  for (const [index, line] of active.entries()) {
    const debit = cents(line.outflow_amount), credit = cents(line.inflow_amount);
    if (debit === null || credit === null) { issues.push(`Stavka ${line.line_number ?? index + 1}: iznos nije ispravan.`); continue; }
    lineInflow += credit;
    lineOutflow += debit;
    if ((line.direction === "INFLOW" && debit !== BigInt(0)) || (line.direction === "OUTFLOW" && credit !== BigInt(0)) || !["INFLOW", "OUTFLOW"].includes(line.direction)) {
      issues.push(`Stavka ${line.line_number ?? index + 1}: smjer se ne slaže sa iznosima priliva/odliva. Provjerite originalni izvod.`);
    }
  }
  if (lineInflow !== inflow) issues.push(`Zbir priliva stavki ${money(lineInflow)} ne odgovara prilivu zaglavlja ${money(inflow)}.`);
  if (lineOutflow !== outflow) issues.push(`Zbir odliva stavki ${money(lineOutflow)} ne odgovara odlivu zaglavlja ${money(outflow)}.`);
  return issues;
}

export function bankStatementAmountsReady(statement: StatementAmounts) {
  return bankStatementAmountBlockers(statement).length === 0
    && statement.lines.every(line => ["READY", "IGNORED"].includes(line.posting_status));
}

export type BankStatementRuleMatchInput = {
  firma_id: string | null;
  direction: string;
  auto_apply: boolean;
  counterparty_account_number_normalized: string | null;
  description_contains: string | null;
  reference_contains: string | null;
  payment_code: string | null;
  priority: number;
  times_used: number;
  id?: string;
  inherited?: boolean;
};

export type BankStatementLineMatchInput = {
  description: string;
  normalizedAccountNumber: string | null;
  referenceNumber?: string | null;
  paymentCode?: string | null;
};

export type BankStatementLineReadinessInput = {
  lineNumber: number;
  ignored: boolean;
  postingStatus: string;
  accountCode: string | null;
  accountRequiresPartner: boolean;
  partnerId: string | null;
};

function containsText(source: string | null | undefined, needle: string | null | undefined) {
  const cleanNeedle = String(needle ?? "").trim().toLowerCase();

  if (!cleanNeedle) {
    return true;
  }

  return String(source ?? "").toLowerCase().includes(cleanNeedle);
}

export function normalizeBankPaymentCode(input: string | null | undefined) {
  const clean = String(input ?? "").toUpperCase().replace(/\s+/g, "").trim();

  if (!clean) {
    return "";
  }

  return clean.match(/[A-Z]\d{2}/)?.[0] ?? clean.match(/\d{3}/)?.[0] ?? clean.match(/\d{2}/)?.[0] ?? clean;
}

function comparablePaymentCode(input: string | null | undefined) {
  return normalizeBankPaymentCode(input).replace(/^[A-Z](\d{2})$/, "$1");
}

export function bankPaymentCodesMatch(
  ruleCode: string | null | undefined,
  lineCode: string | null | undefined
) {
  const normalizedRuleCode = normalizeBankPaymentCode(ruleCode);

  if (!normalizedRuleCode) {
    return true;
  }

  const normalizedLineCode = normalizeBankPaymentCode(lineCode);

  return (
    normalizedLineCode === normalizedRuleCode ||
    comparablePaymentCode(normalizedLineCode) === comparablePaymentCode(normalizedRuleCode)
  );
}

export function bankStatementRuleMatchesLine(
  rule: BankStatementRuleMatchInput,
  direction: string,
  line: BankStatementLineMatchInput
) {
  if (!rule.auto_apply || (direction !== "INFLOW" && direction !== "OUTFLOW") ||
      (rule.direction !== "BOTH" && rule.direction !== direction)) {
    return false;
  }

  if (
    rule.counterparty_account_number_normalized &&
    rule.counterparty_account_number_normalized !== line.normalizedAccountNumber
  ) {
    return false;
  }

  return (
    containsText(line.description, rule.description_contains) &&
    containsText(line.referenceNumber, rule.reference_contains) &&
    bankPaymentCodesMatch(rule.payment_code, line.paymentCode)
  );
}

export function suggestedPriority(description: string, code: string, reference: string) {
  return 10 + 10 * [description, code, reference].filter(v => v.trim()).length;
}

export function ruleSpecificity(rule: BankStatementRuleMatchInput) {
  return (
    (rule.counterparty_account_number_normalized ? 20 : 0) +
    (rule.description_contains ? 30 : 0) +
    (rule.payment_code ? 25 : 0) +
    (rule.reference_contains ? 20 : 0) +
    (rule.direction === "BOTH" ? 0 : 1)
  );
}

function ruleRank(rule: BankStatementRuleMatchInput, company: string) {
  return [Number(!rule.inherited), rule.priority, ruleSpecificity(rule), Number(rule.firma_id === company), rule.times_used];
}

export function compareRules(a: BankStatementRuleMatchInput, b: BankStatementRuleMatchInput, company: string) {
  const left = ruleRank(a, company), right = ruleRank(b, company);
  for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return right[i] - left[i];
  // A preview has no database ID yet. Resolve equivalent ranks by the conditions first.
  const conditions = (r: BankStatementRuleMatchInput) => JSON.stringify([r.counterparty_account_number_normalized,
    r.description_contains?.toLowerCase(), r.payment_code, r.reference_contains?.toLowerCase()]);
  return conditions(a).localeCompare(conditions(b), "sr-Latn") || (a.id ?? "").localeCompare(b.id ?? "");
}

export function ruleAdvantage(winner: BankStatementRuleMatchInput, other: BankStatementRuleMatchInput | undefined, company: string) {
  if (!other) return "Jedino podudaranje";
  const right = ruleRank(other, company);
  const index = ruleRank(winner, company).findIndex((v, i) => v !== right[i]);
  return ["Prednost nad šablonom", "Veći prioritet", "Precizniji uslovi", "Prednost firme", "Više upotreba"][index] ?? "Isti rang, stalni redosljed uslova i ID-a";
}

export function rankedRules<T extends BankStatementRuleMatchInput>(
  rules: T[], direction: string, line: BankStatementLineMatchInput, firmaId: string
) {
  return rules.filter(rule => bankStatementRuleMatchesLine(rule, direction, line))
    .sort((a, b) => compareRules(a, b, firmaId));
}

export function bestBankStatementRuleForLine<T extends BankStatementRuleMatchInput>(
  rules: T[], direction: string, line: BankStatementLineMatchInput, firmaId: string
) {
  return rankedRules(rules, direction, line, firmaId)[0] ?? null;
}

export type RuleSource = {
  description: string;
  counterparty_account_number_normalized: string | null;
  reference_number: string | null;
  payment_code: string | null;
};

export function matchInput(line: RuleSource) {
  return { description: line.description, normalizedAccountNumber: line.counterparty_account_number_normalized,
    referenceNumber: line.reference_number, paymentCode: line.payment_code };
}

export function ruleSummary(rule: BankStatementRuleMatchInput & { account_code: string | null }) {
  return [rule.inherited ? "Šablon" : rule.firma_id ? "Firma" : "Agencija",
    rule.direction === "BOTH" ? "Oba smjera" : rule.direction === "INFLOW" ? "Priliv" : "Odliv",
    rule.counterparty_account_number_normalized, rule.description_contains && "opis „" + rule.description_contains + "“",
    rule.payment_code && "šifra " + rule.payment_code, rule.reference_contains && "poziv „" + rule.reference_contains + "“",
    "prioritet " + rule.priority, rule.account_code && "konto " + rule.account_code].filter(Boolean).join(" · ");
}

export function rulesOverlap(a: BankStatementRuleMatchInput, b: BankStatementRuleMatchInput) {
  // Different substrings can occur together. Only equality constraints can exclude overlap.
  return (a.direction === b.direction || a.direction === "BOTH" || b.direction === "BOTH") && (!a.counterparty_account_number_normalized ||
    !b.counterparty_account_number_normalized || a.counterparty_account_number_normalized === b.counterparty_account_number_normalized)
    && (!a.payment_code || !b.payment_code || bankPaymentCodesMatch(a.payment_code, b.payment_code));
}

export type RulePromptLine = {
  id: string; number: number; description: string; account: string; code: string;
  initialAccount: string; initialPartner: string; direction: string; reference: string;
};

export type RuleConditions = {
  account: boolean; description: boolean; payment: boolean; reference: boolean; direction: boolean;
};

export type RememberRule = {
  id: string; mode: "merchant" | "account" | "payment" | "custom"; scope: "FIRM" | "AGENCY"; description: string;
  conditions?: RuleConditions; reference?: string;
};

// The preview uses the displayed source. Saving repeats the same checks on the locked statement.
export function memoryFields(row: Pick<RulePromptLine, "direction" | "description" | "account" | "code" | "reference">,
  choice: RememberRule) {
  const custom = choice.mode === "custom";
  const check = choice.conditions;
  if (custom && (!check || [check.direction, check.account, check.description, check.payment, check.reference]
    .some(flag => typeof flag !== "boolean"))) return { error: "Provjerite izbor uslova." };
  const useAccount = custom ? check?.account : choice.mode === "account" || choice.mode === "merchant" && !!row.account;
  const useDescription = custom ? check?.description : choice.mode === "merchant";
  const usePayment = custom ? check?.payment : choice.mode !== "account" && !!row.code;
  const useReference = custom && check?.reference;
  const description = useDescription ? choice.description.trim() : "";
  const reference = useReference && typeof choice.reference === "string" ? choice.reference.trim() : "";
  if (useDescription && (!description || !containsText(row.description, description)))
    return { error: "Unesite dio izvornog opisa." };
  if (useReference && (!reference || !containsText(row.reference, reference)))
    return { error: "Unesite dio izvornog poziva na broj." };
  if ((useAccount && !row.account) || (usePayment && !row.code) ||
      (choice.mode === "payment" && (row.account || row.code !== "M02")))
    return { error: "Izabrani podatak nije dostupan na stavci." };
  if (!useAccount && !useDescription && !usePayment && !useReference)
    return { error: "Izaberite žiro račun, opis, šifru plaćanja ili poziv na broj." };
  const payment = usePayment ? row.code : "";
  return { fields: { direction: custom && !check?.direction ? "BOTH" : row.direction,
    account: useAccount ? row.account : "", description, payment, reference,
    priority: suggestedPriority(description, payment, reference) } };
}

export function merchantText(description: string) {
  return description.split("·")[0].trim().replace(/^\d+\s*-\s*/, "").trim();
}

export function bankStatementLineBlockers(line: BankStatementLineReadinessInput) {
  if (line.ignored) {
    return [];
  }

  const blockers: string[] = [];

  if (!line.accountCode) {
    blockers.push(`Stavka ${line.lineNumber}: nije izabrano konto stavke.`);
  } else if (line.accountRequiresPartner && !line.partnerId) {
    blockers.push(
      `Stavka ${line.lineNumber}: partner je obavezan za analitički konto ${line.accountCode}.`
    );
  }

  if (blockers.length === 0 && line.postingStatus !== "READY") {
    blockers.push(`Stavka ${line.lineNumber}: sačuvajte predlog naloga da bi stavka bila spremna.`);
  }

  return blockers;
}

export function describeChoice(ranked: (BankStatementRuleMatchInput & { account_code: string | null; requires_review: boolean })[], company: string) {
  const [first, second] = ranked;
  if (!first) return "Nema podudarnog pravila";
  return [ruleSummary(first), ruleAdvantage(first, second, company),
    second && "ispred " + ruleSummary(second), first.requires_review && "za provjeru"].filter(Boolean).join(" · ");
}

// A suggestion only. Never split a POS deposit or infer a fee from a net amount.
export function bankSuggestion(direction: "INFLOW" | "OUTFLOW", description: string | null) {
  const text = (description ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (direction === "INFLOW") {
    if (/\bpos\b|\bpromet (po )?kartic|\bpriliv (po |od )?kartic/.test(text)) return "pos";
    if (/\bpazar(a|i)?\b/.test(text)) return "pazar";
    return /\b(uplata|polaganje|polog) gotovin/.test(text) ? "cash" : null;
  }
  if (/\bprovizij|\b(bankarsk\w*|pos) naknad|\bnaknada (za )?(pos|platni promet)\b/.test(text)) return "fee";
  if (/\b(sudsk|administrativn)\w* taks/.test(text)) return "tax";
  if (/\b(atm|bankomat\w*)\b|\b(podizanje|podignuta|isplata|podizanje sredstava u) gotovin/.test(text)) return "cash";
  return /\b(biznis|poslovn\w*) kartic/.test(text) ? "card" : null;
}
