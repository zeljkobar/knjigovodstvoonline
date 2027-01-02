import "server-only";
import { prisma } from "./prisma";
import { effectiveBankRules } from "./posting-template";
import { normalizeBankPaymentCode, describeChoice, matchInput, rankedRules, type RuleSource } from "./bank-statement-rules";

type DisplayLine = RuleSource & {
  id: string; bank_statement_id: string; line_number: number; direction: string;
  posting_status: string; counterparty_account_number: string | null; partner_id: string | null;
  credit_account: { sifra: string } | null; debit_account: { sifra: string } | null;
};

export function promptLine(line: DisplayLine) {
  return { id: line.id, number: line.line_number, description: line.description,
    account: line.counterparty_account_number ?? line.counterparty_account_number_normalized ?? "",
    reference: line.reference_number?.trim() ?? "", code: normalizeBankPaymentCode(line.payment_code), direction: line.direction, initialPartner: line.partner_id ?? "",
    initialAccount: (line.direction === "INFLOW" ? line.credit_account : line.debit_account)?.sifra ?? "" };
}

export async function ruleReasons(agency: string, company: string, lines: DisplayLine[], date: Date | string) {
  const result = new Map<string, string>();
  if (!lines.length) return result;
  const ids = [...new Set(lines.map(l => l.bank_statement_id))];
  const [audit, rules] = await Promise.all([
    prisma.auditLog.findMany({ where: { agencija_id: agency, firma_id: company, entitet_id: { in: ids },
      modul: "agencija.izvodi", tip_entiteta: "BankStatement", akcija: { in: ["import", "update_lines", "reapply_posting_rules"] } },
      orderBy: { created_at: "desc" }, select: { entitet_id: true, nova_vrijednost: true } }),
    effectiveBankRules(prisma, agency, company, date)
  ]);
  const history = new Map<string, string>();
  for (const entry of audit) {
    const data = entry.nova_vrijednost as { decisions?: Record<string, string> } | null;
    for (const [number, reason] of Object.entries(data?.decisions ?? {})) {
      const key = entry.entitet_id + "/" + number;
      if (!history.has(key)) history.set(key, reason);
    }
  }
  for (const line of lines) {
    const recorded = history.get(line.bank_statement_id + "/" + line.line_number);
    const today = describeChoice(rankedRules(rules, line.direction, matchInput(line), company), company);
    result.set(line.id, line.posting_status === "IGNORED" ? "Ignorisana stavka" :
      recorded ? recorded + (recorded === today ? "" : " · Danas bi važilo — " + today)
        : "Nema sačuvanog razloga. Trenutna pravila — " + today);
  }
  return result;
}
