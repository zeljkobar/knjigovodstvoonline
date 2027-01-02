import "server-only";
import type { Prisma } from "@prisma/client";
import { assertBankStatementAccess, BankStatementError } from "./bank-statement-lifecycle";
import { auditLogInTransaction } from "./audit";
import { bankStatementRuleMatchesLine, matchInput, normalizeBankPaymentCode,
  memoryFields, type RememberRule, type RuleSource } from "./bank-statement-rules";

type Db = Prisma.TransactionClient;
type Actor = { userId: string; agencyId: string; companyId: string };
type Account = { id: string; sifra: string };
type Input = {
  scope: string; direction: string; account: string; description: string; reference: string;
  payment: string; priority: number; partner: string | null;
};
type Source = RuleSource & { id: string; direction: string; counterparty_account_number: string | null };

function invalid(): never { throw new BankStatementError("pravilo_obavezno"); }

export function ruleData(input: Input, company: string) {
  const number = input.account.replace(/\D/g, "") || null;
  const description = input.description.trim() || null;
  const reference = input.reference.trim() || null;
  const payment = normalizeBankPaymentCode(input.payment) || null;
  if (!["FIRM", "AGENCY"].includes(input.scope) || !["INFLOW", "OUTFLOW", "BOTH"].includes(input.direction)
    || !(number || description || reference || payment) || (input.account && !number)
    || !Number.isInteger(input.priority) || input.priority < 0 || input.priority > 2147483647) invalid();
  return {
    firma_id: input.scope === "FIRM" ? company : null, direction: input.direction,
    counterparty_account_number_normalized: number, counterparty_account_number: input.account || null,
    description_contains: description, reference_contains: reference, payment_code: payment,
    rule_type: description || reference || payment ? "ADVANCED" : "BANK_ACCOUNT",
    partner_id: input.partner, priority: input.priority, active: true, auto_apply: true, requires_review: false
  };
}

type Data = ReturnType<typeof ruleData>;
export function ruleKey(rule: Pick<Data, "firma_id" | "direction" | "counterparty_account_number_normalized" | "description_contains" | "reference_contains" | "payment_code">) {
  return JSON.stringify([rule.firma_id, rule.direction, rule.counterparty_account_number_normalized,
    rule.description_contains?.toLowerCase(), rule.reference_contains?.toLowerCase(), rule.payment_code]);
}

export async function validateRulePartner(tx: Db, actor: Actor, data: Data) {
  if (!data.partner_id) return;
  const partner = /^[0-9a-f-]{36}$/i.test(data.partner_id) && await tx.komitent.findFirst({
    where: { id: data.partner_id, aktivan: true, OR: [
      { scope: "GLOBAL" }, { scope: "AGENCY", agencija_id: actor.agencyId },
      ...(data.firma_id ? [{ scope: "COMPANY" as const, agencija_id: actor.agencyId, firma_id: actor.companyId }] : [])
    ] }, select: { id: true }
  });
  if (!partner) throw new BankStatementError("pravilo_partner");
}

export async function writeRule(tx: Db, actor: Actor, data: Data, account: Account,
  editId?: string, sourceId?: string) {
  await assertBankStatementAccess(tx, actor, actor.companyId, ["manage"]);
  await validateRulePartner(tx, actor, data);
  const agencija_id = actor.agencyId;
  // Serialise competing "remember" requests, including the first insert for this key.
  await tx.$queryRaw`SELECT id FROM agencije WHERE id=${agencija_id}::uuid FOR NO KEY UPDATE`;
  const { plan_id } = await tx.firmaKonto.findFirstOrThrow({ where: { id: account.id, firma_id: actor.companyId }, select: { plan_id: true } });
  const candidates = await tx.bankPostingRule.findMany({ where: { agencija_id, firma_id: data.firma_id, account: { plan_id },
    OR: [{ direction: data.direction, counterparty_account_number_normalized: data.counterparty_account_number_normalized },
      ...(editId ? [{ id: editId }] : [])] }, orderBy: [{ active: "desc" }, { id: "asc" }] });
  const duplicate = candidates.find(r => ruleKey(r) === ruleKey(data) && r.id !== editId);
  const old = editId ? candidates.find(r => r.id === editId && r.active) : duplicate;
  if (editId && (!old || duplicate?.active)) invalid();
  const values = { ...data, account_code: account.sifra, account_id: account.id, updated_by: actor.userId };
  const saved = old ? await tx.bankPostingRule.update({ where: { id: old.id }, data: values })
    : await tx.bankPostingRule.create({ data: { ...values, agencija_id, created_by: actor.userId } });
  await auditLogInTransaction(tx, { korisnikId: actor.userId, agencijaId: agencija_id, firmaId: actor.companyId,
    modul: "agencija.izvodi", akcija: old ? "update_posting_rule" : "create_posting_rule", tipEntiteta: "BankPostingRule",
    entitetId: saved.id, staraVrijednost: old, novaVrijednost: { ...saved, sourceId } });
  return saved;
}

export function memoryChoices(form: FormData) {
  const choices = new Map<string, RememberRule>();
  for (const raw of form.getAll("remember_rule")) {
    let item: RememberRule;
    try { item = JSON.parse(String(raw)); } catch { invalid(); }
    if (!item || typeof item.id !== "string" || !item.id || choices.has(item.id)
      || typeof item.description !== "string" || !["merchant", "account", "payment", "custom"].includes(item.mode)) invalid();
    choices.set(item.id, item);
  }
  return choices;
}

export function rememberedData(line: Source, choice: RememberRule, company: string, partner: string | null) {
  const { fields } = memoryFields({
    direction: line.direction, description: line.description, reference: line.reference_number ?? "",
    code: normalizeBankPaymentCode(line.payment_code),
    account: line.counterparty_account_number ?? line.counterparty_account_number_normalized ?? ""
  }, choice);
  if (!fields) invalid();
  const data = ruleData({ ...fields, scope: choice.scope, partner: choice.mode === "payment" ? null : partner }, company);
  if (!bankStatementRuleMatchesLine({ ...data, times_used: 0 }, line.direction, matchInput(line))) invalid();
  return data;
}

export async function rememberLine(tx: Db, actor: Actor, line: Source, choice: RememberRule,
  account: Account, partner: string | null, seen: Map<string, string>) {
  const data = rememberedData(line, choice, actor.companyId, partner);
  const key = ruleKey(data), result = JSON.stringify([account.sifra, data.partner_id]);
  if (seen.has(key)) {
    if (seen.get(key) !== result) throw new BankStatementError("pravilo_sukob");
    return;
  }
  seen.set(key, result);
  await writeRule(tx, actor, data, account, undefined, line.id);
}
