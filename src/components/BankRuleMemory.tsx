"use client";

import { EntryDialog } from "./EntryDialog";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { merchantText, memoryFields, type RememberRule, type RuleConditions, type RulePromptLine } from "@/lib/bank-statement-rules";
import { previewBankPostingRule } from "@/app/agencija/izvodi/actions";

export type MemoryContext = { company: string; year: string; lines: RulePromptLine[] };
type Change = RulePromptLine & { target: string; partner: string; partnerName: string };
type Selection = Omit<RememberRule, "mode"> & {
  mode: RememberRule["mode"] | "once"; conditions: RuleConditions; reference: string;
};

function changes(context: MemoryContext, form: HTMLFormElement, data: FormData, manual: boolean) {
  const sources = new Map(context.lines.map(line => [line.id, line]));
  const ignored = new Set(data.getAll("ignored_line_id"));
  const partnerFields = form.querySelectorAll<HTMLInputElement>(manual ? '[name="komitent_id"]' : '[name="partner_id"]');
  const partners = data.getAll(manual ? "komitent_id" : "partner_id");
  const debit = data.getAll(manual ? "konto_sifra" : "debit_account_code");
  const credit = manual ? debit : data.getAll("credit_account_code");
  return data.getAll(manual ? "bank_source_id" : "line_id").flatMap((id, i) => {
    const line = sources.get(String(id));
    if (!line || ignored.has(id)) return [];
    const target = String((line.direction === "INFLOW" ? credit : debit)[i] ?? "").trim();
    const partner = String(partners[i] ?? "");
    if (!target || (target === line.initialAccount && partner === line.initialPartner)) return [];
    const partnerName = partnerFields[i]?.closest("td")?.querySelector<HTMLInputElement>('input:not([type=hidden])')?.value ?? "";
    return [{ ...line, target, partner, partnerName }];
  });
}

function ConditionPicker({ row, choice, change }: {
  row: Change; choice: Selection & { mode: "custom" }; change: (patch: Partial<Selection>) => void;
}) {
  const flags = choice.conditions;
  const { fields, error } = memoryFields(row, choice);
  function toggle(key: keyof RuleConditions, name: string, value: string) {
    return <label>
      <input type="checkbox" checked={flags[key]} disabled={!value}
        onChange={e => change({ conditions: { ...flags, [key]: e.target.checked } })} />
      {name}
    </label>;
  }
  return <fieldset className="bank-rule-conditions">
    <legend>Uslovi za stavku {row.number}</legend>
    <div>{toggle("account", "Žiro račun", row.account)}<span>{row.account || "Nije dostupan"}</span></div>
    <div>{toggle("description", "Opis sadrži", row.description.trim())}
      <input type="text" aria-label="Dio opisa" disabled={!flags.description} value={choice.description}
        onChange={e => change({ description: e.target.value })} /></div>
    <div>{toggle("payment", "Šifra plaćanja", row.code)}<span>{row.code || "Nije dostupna"}</span></div>
    <div>{toggle("reference", "Poziv na broj sadrži", row.reference)}
      {row.reference ? <input type="text" aria-label="Dio poziva na broj" disabled={!flags.reference}
        value={choice.reference} onChange={e => change({ reference: e.target.value })} /> : <span>Nije dostupan</span>}</div>
    <div>{toggle("direction", "Smjer", row.direction)}
      <span>{flags.direction ? (row.direction === "INFLOW" ? "Priliv" : "Odliv") : "Priliv i odliv"}</span></div>
    {!flags.direction && <p role="alert">Isti izbor konta i partnera važiće za oba smjera.</p>}
    {!flags.account && row.account && <p>Pravilo može obuhvatiti i druge žiro račune.</p>}
    {!flags.description && !flags.reference && (flags.account || flags.payment) &&
      <p role="alert">Isti konto i izabrani partner mogu se primijeniti na sve trgovce koji ispunjavaju ove uslove.</p>}
    <p role="status">{fields ? "Automatski prioritet · " + fields.priority : error}</p>
  </fieldset>;
}

function MemoryDialog({ context, rows, finish }: {
  context: MemoryContext; rows: Change[]; finish: (choices?: RememberRule[]) => void;
}) {
  const [choices, setChoices] = useState<Selection[]>(() => rows.map(row => ({
    id: row.id, scope: "FIRM", mode: "once", description: merchantText(row.description), reference: row.reference,
    conditions: { account: !!row.account, description: !!row.description.trim(), payment: !!row.code, reference: false, direction: true }
  })));
  const [report, setReport] = useState<string[]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  function change(i: number, patch: Partial<Selection>) {
    setChoices(old => old.map((c, index) => index === i ? { ...c, ...patch } : c));
    setReport(undefined);
    setError("");
  }
  const selected: RememberRule[] = choices.flatMap(({ mode, ...values }) =>
    mode === "once" ? [] : [{ ...values, mode }]);
  async function confirm() {
    if (busy) return;
    if (!selected.length || report) return finish(selected);
    setBusy(true);
    const notes: string[] = [];
    try {
      const targets = new Map<string, string>();
      for (const choice of selected) {
        const row = rows.find(r => r.id === choice.id)!;
        const { fields, error: invalid } = memoryFields(row, choice);
        if (!fields) { setError("Stavka " + row.number + " · " + invalid); return; }
        const { account, description, payment, reference, direction, priority } = fields;
        const partner = choice.mode === "payment" ? "" : row.partner;
        const key = JSON.stringify([choice.scope, direction, account.replace(/\D/g, ""), description.toLowerCase(),
          payment, reference.toLowerCase()]);
        const target = JSON.stringify([row.target, partner]);
        if (targets.has(key)) {
          if (targets.get(key) !== target) { setError("Isti uslovi imaju različita konta ili partnere. Sužite izbor."); return; }
          continue;
        }
        targets.set(key, target);
        const data = new FormData();
        Object.entries({ company: context.company, year: context.year, scope: choice.scope, direction,
          counterparty_account_number: account, description_contains: description, payment_code: payment, reference_contains: reference,
          priority: String(priority), partner_id: partner, account_code: row.target }).forEach(([key, value]) => data.set(key, value));
        const { error, result } = await previewBankPostingRule(data);
        if (!result) { setError(error ?? "Provjerite uslove pravila."); return; }
        notes.push("Stavka " + row.number + " · konto " + row.target + " · prioritet " + priority +
          " · prednost za " + result.wins + " od " + result.matches + " podudarnih stavki.");
        notes.push(...result.warnings);
      }
      setReport(notes);
    } catch { setError("Provjera nije uspjela. Izmjene nijesu sačuvane."); }
    finally { setBusy(false); }
  }
  return <EntryDialog className="bank-rule-dialog" title="Pamćenje pravila" onClose={() => finish()} busy={busy}>
    <h3 id="memory-heading">Zapamtiti izmjene za buduće izvode?</h3>
    <p>„Samo ova stavka“ čuva izmjenu bez promjene pravila.</p>
    <fieldset disabled={busy}>
      {rows.map((row, i) => {
        const c = choices[i];
        return <section key={row.id}>
          <strong>Stavka {row.number} · {row.description}</strong>
          <p>{row.direction === "INFLOW" ? "Priliv" : "Odliv"} · {row.account || "Bez računa"} {row.code && " · šifra " + row.code}
            {" · konto "}{row.initialAccount || "—"} → {row.target}{row.partner && " · " + (row.partnerName || "Izabrani partner")}</p>
          <div className="bank-rule-options">
            <label>Zapamti za<select value={c.mode} onChange={e => change(i, { mode: e.target.value as Selection["mode"] })}>
              <option value="once">Samo ova stavka</option>
              <option value="custom">Izaberi uslove</option>
              <option value="merchant">Ovog trgovca</option>
              {row.account && <option value="account">Cijeli žiro račun u ovom smjeru</option>}
              {!row.account && row.code === "M02" && <option value="payment">Sve M02 stavke bez partnera</option>}
            </select></label>
            {c.mode !== "once" && <label>Primjena<select value={c.scope} onChange={e => change(i, { scope: e.target.value as Selection["scope"] })}>
              <option value="FIRM">Samo aktivna firma</option><option value="AGENCY">Sve firme agencije</option>
            </select></label>}
            {c.mode === "merchant" && <label>Opis sadrži<input value={c.description} onChange={e => change(i, { description: e.target.value })} /></label>}
          </div>
          {c.mode === "custom" && <ConditionPicker row={row} choice={{ ...c, mode: c.mode }} change={patch => change(i, patch)} />}
          {c.mode === "account" && <p role="alert">Izbor važi za sve trgovce na ovom računu u istom smjeru, uključujući izabranog partnera. Preciznija pravila mogu imati prednost.</p>}
        </section>;
      })}
    </fieldset>
    {report && <div role="status"><strong>Proba po pravilu za aktivnu firmu i godinu</strong>
      <ul>{report.map((note, index) => <li key={index}>{note}</li>)}</ul></div>}
    {error && <p role="alert" className="status-banner error">{error}</p>}
    <div className="bank-rule-actions">
      <button type="button" className="secondary-button" disabled={busy} onClick={() => finish()}>Nazad na uređivanje</button>
      <button type="button" className="primary-button" disabled={busy} onClick={confirm}>
        {busy ? "Provjeravam…" : !selected.length ? "Sačuvaj bez pravila" : report ? "Sačuvaj izmjene i pravila" : "Provjeri pravila"}
      </button>
    </div>
  </EntryDialog>;
}

export function useRuleMemory(context?: MemoryContext) {
  const [rows, setRows] = useState<Change[]>([]);
  const pending = useRef<((choices?: RememberRule[]) => void) | null>(null);
  async function ask(form: HTMLFormElement, data: FormData, manual: boolean) {
    if (!context) return true;
    if (pending.current) return false;
    const changed = changes(context, form, data, manual);
    if (!changed.length) return true;
    setRows(changed);
    return new Promise<boolean>(resolve => {
      pending.current = choices => {
        pending.current = null;
        setRows([]);
        choices?.forEach(c => data.append("remember_rule", JSON.stringify(c)));
        resolve(Boolean(choices));
      };
    });
  }
  const dialog = context && rows.length ? <MemoryDialog context={context} rows={rows} finish={choices => pending.current?.(choices)} /> : null;
  return { ask, dialog };
}

export function StatementRuleForm({ context, action, children }: {
  context?: MemoryContext; action: (data: FormData) => Promise<void>; children: ReactNode;
}) {
  const { ask, dialog } = useRuleMemory(context);
  const [busy, start] = useTransition();
  return <>
    <form action={action} onSubmit={async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = new FormData(form);
      if (!busy && await ask(form, data, false)) start(() => action(data));
    }}>
      <fieldset className="bank-rule-fields" disabled={busy}>{children}</fieldset>
    </form>
    {dialog}
  </>;
}
