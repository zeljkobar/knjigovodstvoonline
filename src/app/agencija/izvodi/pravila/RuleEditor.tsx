"use client";

import { useRef, useState, type ReactNode } from "react";
import { PartnerSearchInput, type PartnerResult } from "@/components/PartnerSearchInput";
import { suggestedPriority } from "@/lib/bank-statement-rules";
import { createBankPostingRule, previewBankPostingRule } from "../actions";

export function RuleEditor({ company, year, priority, editing, partner, children }: {
  company: string; year: string; priority?: number; editing: boolean;
  partner: PartnerResult | null; children: ReactNode;
}) {
  const [manual, setManual] = useState(editing);
  const [suggestion, setSuggestion] = useState(10);
  const [number, setNumber] = useState(String(priority ?? 10));
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof previewBankPostingRule>>>();
  const form = useRef<HTMLFormElement>(null);
  const checked = useRef("");
  const revision = useRef(0);
  function reset() {
    revision.current++;
    checked.current = "";
    setPreview(undefined);
  }
  function suggest() {
    if (!form.current) return;
    const data = new FormData(form.current);
    const next = suggestedPriority(String(data.get("description_contains") ?? ""),
      String(data.get("payment_code") ?? ""), String(data.get("reference_contains") ?? ""));
    setSuggestion(next);
    if (!manual) setNumber(String(next));
    return next;
  }
  async function test() {
    if (!form.current?.reportValidity() || busy) return;
    reset();
    const request = revision.current;
    const data = new FormData(form.current);
    setBusy(true);
    try {
      const response = await previewBankPostingRule(data);
      if (request !== revision.current) return;
      setPreview(response);
      if (response.result) checked.current = JSON.stringify(Array.from(data));
    } catch { setPreview({ error: "Provjera nije uspjela. Pokušajte ponovo." }); }
    finally { setBusy(false); }
  }
  const result = preview?.result;
  return <form ref={form} className="admin-form bank-rule" action={createBankPostingRule}
    onChange={event => {
      reset();
      if (event.target instanceof HTMLInputElement && ["description_contains", "payment_code", "reference_contains"].includes(event.target.name)) suggest();
    }}
    onSubmit={event => {
      if (busy || !result || checked.current !== JSON.stringify(Array.from(new FormData(event.currentTarget)))) {
        event.preventDefault();
        void test();
      } else setBusy(true);
    }}>
    <input name="company" type="hidden" value={company} />
    <input name="year" type="hidden" value={year} />
    {children}
    <div>
      <label><span>Prioritet</span>
        <input type="number" name="priority" required min={0} max={2147483647} step={1}
          value={number} onChange={e => { setManual(true); setNumber(e.target.value); }} />
      </label>
      {manual ? <button type="button" className="table-button" onClick={() => {
        setNumber(String(suggest() ?? suggestion)); setManual(false); reset();
      }}>Vrati automatski prioritet</button> : <small>Automatski prijedlog · veći broj ima prednost</small>}
    </div>
    <PartnerSearchInput name="partner_id" label="Partner (opciono)" initialPartner={partner} onPartnerChange={reset} />
    <div className="bank-rule-results" aria-live="polite">
      {preview?.error && <p className="status-banner error">{preview.error}</p>}
      {result && <div className="status-banner">
        <strong>Proba za aktivnu firmu i godinu · {result.wins} od {result.matches} podudarnih stavki bi koristilo ovo pravilo</strong>
        <p>{result.accounts.map(([code, total]) => "Konto " + code + " (" + total + ")").join(" · ")}
          {result.transfers > 0 && " · Sopstveni prenosi (" + result.transfers + ")"}</p>
        <small>Simulacija novog uvoza. Postojeće stavke i nalozi ostaju nepromijenjeni.</small>
        {result.warnings.length > 0 && <details open><summary>Moguća preklapanja i izmjene ({result.warnings.length})</summary>
          <ul>{result.warnings.map((warning, i) => <li key={i}>{warning}</li>)}</ul>
        </details>}
      </div>}
      <div className="bank-rule-actions">
        <button type="button" className="secondary-button" disabled={busy} onClick={test}>Testiraj pravilo</button>
        <button type="submit" className="primary-button" disabled={busy}>{busy ? "Obrađujem…" : !result ? "Provjeri prije čuvanja"
          : editing ? "Sačuvaj izmjenu" : "Sačuvaj pravilo"}</button>
      </div>
    </div>
  </form>;
}
