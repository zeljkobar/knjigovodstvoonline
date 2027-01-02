import assert from "node:assert/strict";
import test from "node:test";
import {
  bankSuggestion, bankStatementLineBlockers,
  bankStatementAmountBlockers,
  bankStatementAmountsReady,
  bestBankStatementRuleForLine,
  memoryFields, bankStatementRuleMatchesLine, rulesOverlap,
  type BankStatementRuleMatchInput
} from "../src/lib/bank-statement-rules";

type TestRule = BankStatementRuleMatchInput & {
  id: string;
};

test("spremnost izvoda provjerava oba zbira i smjer, a ne samo oznake READY", () => {
  const statement = { opening_balance: "10.00", total_inflow: "0.30", total_outflow: "0.20", closing_balance: "10.10", lines: [
    { line_number: 1, direction: "INFLOW", inflow_amount: "0.10", outflow_amount: "0", posting_status: "READY" },
    { line_number: 2, direction: "INFLOW", inflow_amount: "0.20", outflow_amount: "0", posting_status: "READY" },
    { line_number: 3, direction: "OUTFLOW", inflow_amount: "0", outflow_amount: "0.20", posting_status: "READY" }
  ] };
  assert.equal(bankStatementAmountsReady(statement), true);
  assert.deepEqual(bankStatementAmountBlockers(statement), []);
  const commission = { ...statement, lines: statement.lines.map((line, index) => index === 2 ? { ...line, inflow_amount: "0.36" } : line) };
  assert.equal(bankStatementAmountsReady(commission), false);
  assert.match(bankStatementAmountBlockers(commission).join(" "), /smjer.*Zbir priliva.*0,66.*0,30/);
  const wrongDirection = { ...statement, lines: statement.lines.map((line, index) => index === 0 ? { ...line, direction: "OUTFLOW" } : line) };
  assert.equal(bankStatementAmountsReady(wrongDirection), false);
  assert.equal(bankStatementAmountsReady({ ...statement, lines: statement.lines.map(line => ({ ...line, posting_status: "IGNORED" })) }), false);
  assert.equal(bankStatementAmountsReady({ ...statement, total_inflow: "1.00" }), false);
  assert.equal(bankStatementAmountsReady({ ...statement, opening_balance: null }), false);
  assert.equal(bankStatementAmountsReady({ ...statement, lines: [] }), false);
  assert.equal(bankStatementAmountsReady({ ...statement, lines: statement.lines.map(line => ({ ...line, posting_status: "NEEDS_REVIEW" })) }), false);
});

function rule(overrides: Partial<TestRule> & Pick<TestRule, "id">): TestRule {
  return {
    firma_id: "firma-1",
    direction: "OUTFLOW",
    auto_apply: true,
    counterparty_account_number_normalized: null,
    description_contains: null,
    reference_contains: null,
    payment_code: null,
    priority: 10,
    times_used: 0,
    ...overrides
  };
}

test("M02 pravilo važi za karticu bez obzira na trgovca i nedostatak žiro računa", () => {
  const matched = bestBankStatementRuleForLine(
    [rule({ id: "m02", payment_code: "M02" })],
    "OUTFLOW",
    {
      description: "POS kupovina kod proizvoljnog trgovca",
      normalizedAccountNumber: null,
      paymentCode: "02"
    },
    "firma-1"
  );

  assert.equal(matched?.id, "m02");
});

test("pravilo po žiro računu ne zavisi od rednog broja, opisa ili šifre plaćanja", () => {
  const matched = bestBankStatementRuleForLine(
    [
      rule({
        id: "bank-account",
        direction: "INFLOW",
        counterparty_account_number_normalized: "53000000001922456"
      })
    ],
    "INFLOW",
    {
      description: "36 - Uplata robe · potpuno novi opis",
      normalizedAccountNumber: "53000000001922456",
      paymentCode: "120"
    },
    "firma-1"
  );

  assert.equal(matched?.id, "bank-account");
});

test("veći prioritet agencije ima prednost nad pravilom firme", () => {
  const matched = bestBankStatementRuleForLine(
    [
      rule({
        id: "agency",
        firma_id: null,
        payment_code: "121",
        priority: 100,
        times_used: 50
      }),
      rule({
        id: "firm",
        firma_id: "firma-1",
        payment_code: "121",
        priority: 1
      })
    ],
    "OUTFLOW",
    {
      description: "Plaćanje dobavljaču",
      normalizedAccountNumber: null,
      paymentCode: "121"
    },
    "firma-1"
  );

  assert.equal(matched?.id, "agency");
});

test("analitičko konto bez partnera jasno blokira knjiženje", () => {
  assert.deepEqual(
    bankStatementLineBlockers({
      lineNumber: 4,
      ignored: false,
      postingStatus: "NEEDS_REVIEW",
      accountCode: "4290",
      accountRequiresPartner: true,
      partnerId: null
    }),
    ["Stavka 4: partner je obavezan za analitički konto 4290."]
  );

  assert.deepEqual(
    bankStatementLineBlockers({
      lineNumber: 4,
      ignored: false,
      postingStatus: "READY",
      accountCode: "4290",
      accountRequiresPartner: true,
      partnerId: "partner-1"
    }),
    []
  );
});

test("neanalitičko konto može biti spremno bez partnera", () => {
  assert.deepEqual(
    bankStatementLineBlockers({
      lineNumber: 1,
      ignored: false,
      postingStatus: "READY",
      accountCode: "2422",
      accountRequiresPartner: false,
      partnerId: null
    }),
    []
  );
});

test("ONE koristi precizno pravilo, drugi trgovci zadržavaju karticu", () => {
  const base = rule({ id: "card", firma_id: "firma-1", counterparty_account_number_normalized: "530", times_used: 242 });
  const one = { ...base, id: "ONE", firma_id: null, description_contains: "PODGORICA ONE", payment_code: "220", times_used: 1 };
  const line = { description: "podgorica ONE · Šifra 220", normalizedAccountNumber: "530", paymentCode: "220" };
  const choose = (rules: TestRule[], input = line) => bestBankStatementRuleForLine(rules, "OUTFLOW", input, "firma-1")?.id;
  assert.equal(choose([one, base]), "ONE");
  assert.equal(choose([base, { ...one, priority: 11 }]), "ONE");
  assert.equal(choose([one, base], { ...line, description: "PODGORICA GLOVO" }), "card");
  assert.equal(choose([one, base], { ...line, paymentCode: "221" }), "card");
  assert.equal(choose([one, { ...base, priority: 11 }]), "card");
  assert.equal(choose([{ ...one, times_used: 999 }, { ...one, id: "local", firma_id: "firma-1" }]), "local");
  assert.equal(choose([{ ...one, inherited: true, priority: 999 }, base]), "card");
  assert.equal(choose([{ ...one, times_used: 2, id: "often" }, one]), "often");
});

test("pojedinačni izbor uslova provjerava sve 32 kombinacije i podudaranje pri uvozu", () => {
  const source = { direction: "OUTFLOW", account: "530", description: "Podgorica ONE", code: "220", reference: "RF-37/26" };
  for (let mask = 0; mask < 32; mask++) {
    const conditions = { account: !!(mask & 1), description: !!(mask & 2), payment: !!(mask & 4),
      reference: !!(mask & 8), direction: !!(mask & 16) };
    const { fields, error } = memoryFields(source, { id: "one", mode: "custom", scope: "FIRM",
      conditions, description: "one", reference: "rf-37" });
    if (!(mask & 15)) {
      assert.ok(error);
      assert.equal(fields, undefined);
      continue;
    }
    assert.ok(fields);
    const mapped = rule({ id: "one", direction: fields.direction,
      counterparty_account_number_normalized: fields.account || null, description_contains: fields.description || null,
      payment_code: fields.payment || null, reference_contains: fields.reference || null });
    const original = { normalizedAccountNumber: "530", description: "ONE", paymentCode: "220", referenceNumber: "RF-37/27" };
    assert.equal(fields.priority, 10 + 10 * [conditions.description, conditions.payment, conditions.reference].filter(Boolean).length);
    assert.equal(bankStatementRuleMatchesLine(mapped, "OUTFLOW", original), true);
    assert.equal(bankStatementRuleMatchesLine(mapped, "INFLOW", original), !conditions.direction);
    for (const [key, selected] of Object.entries({ normalizedAccountNumber: conditions.account,
      description: conditions.description, paymentCode: conditions.payment, referenceNumber: conditions.reference })) {
      assert.equal(bankStatementRuleMatchesLine(mapped, "OUTFLOW", { ...original, [key]: "999" }), !selected, mask + " " + key);
    }
  }
});

test("smjer sužava pravilo pri istom prioritetu, a oba smjera se preklapaju sa svakim pojedinačnim", () => {
  const broad = rule({ id: "oba", direction: "BOTH", reference_contains: "ONE", times_used: 20 });
  const debit = { ...broad, id: "odliv", direction: "OUTFLOW", times_used: 0 };
  const credit = { ...debit, id: "priliv", direction: "INFLOW" };
  const line = { description: "", normalizedAccountNumber: null, referenceNumber: "one" };
  assert.ok(rulesOverlap(broad, debit) && rulesOverlap(credit, broad));
  assert.equal(rulesOverlap(credit, debit), false);
  assert.equal(bestBankStatementRuleForLine([broad, debit], "OUTFLOW", line, "firma-1")?.id, debit.id);
  assert.equal(bestBankStatementRuleForLine([broad, debit], "INFLOW", line, "firma-1")?.id, broad.id);
  assert.equal(bankStatementRuleMatchesLine(broad, "INVALID", line), false);
});

test("izvod razlikuje POS priliv, naknade, pazar, biznis karticu i gotovinu", () => {
  for (const text of ["POS terminal", "POS uplata pazara", "priliv po karticama", "promet karticama"])
    assert.equal(bankSuggestion("INFLOW", text), "pos");
  assert.equal(bankSuggestion("INFLOW", "Uplata dnevnog pazara"), "pazar");
  assert.equal(bankSuggestion("INFLOW", "Polaganje gotovine"), "cash");
  assert.equal(bankSuggestion("INFLOW", "Poslovni partner"), null);
  assert.equal(bankSuggestion("OUTFLOW", "Biznis kartica"), "card");
  assert.equal(bankSuggestion("OUTFLOW", "Podizanje gotovine ATM"), "cash");
  assert.equal(bankSuggestion("OUTFLOW", "Isplata gotovine"), "cash");
  for (const text of ["POS provizija", "Bankarska naknada", "Naknada za POS", "ATM provizija"])
    assert.equal(bankSuggestion("OUTFLOW", text), "fee");
  assert.equal(bankSuggestion("OUTFLOW", "Administrativna taksa"), "tax");
  assert.equal(bankSuggestion("OUTFLOW", "POS"), null);
});
