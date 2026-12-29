"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { postReadyBankStatements, postSelectedBankStatements } from "./actions";

type Progress = { processed: number; total: number };
type Mode = "ready" | "selected";

export function StatementPostingForm({ companyId, yearId, heading, children }: {
  companyId: string; yearId: string; heading: ReactNode; children: ReactNode;
}) {
  const submitting = useRef(false);
  const [mode, setMode] = useState<Mode | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [warning, setWarning] = useState("");
  const locked = mode !== null;
  const busy = locked && !warning;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const button = (event.nativeEvent as SubmitEvent).submitter;
    const choice = button?.dataset.mode === "ready" ? "ready" : "selected";
    const ids = choice === "selected" ? new FormData(event.currentTarget).getAll("statement_id") : [];
    if (choice === "selected" && !ids.length) {
      setWarning("Izaberite bar jedan izvod za knjiženje.");
      return;
    }
    submitting.current = true;
    setWarning("");
    setMode(choice);
    try {
      const response = await fetch("/api/izvodi/knjizenje", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyId, yearId, mode: choice, ids })
      });
      if (response.redirected || [400, 401, 403, 409, 413, 415].includes(response.status)) {
        setWarning(response.status === 409 ? "Promijenjena je aktivna firma ili godina. Osvježite pregled."
          : "Knjiženje nije pokrenuto. Provjerite prijavu i prava za knjiženje.");
        return;
      }
      if (!response.ok || !response.body) throw new Error("Missing posting response");
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const lines = (buffer + value).split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const update = JSON.parse(line);
          if (update.message) {
            const params = new URLSearchParams({ poruka: update.message });
            if (update.statementId) params.set("izvod", update.statementId);
            window.location.replace(`/agencija/izvodi?${params}`);
            return;
          }
          if (update.total) setProgress({ processed: update.processed, total: update.total });
        }
      }
    } catch {
      // A lost response does not say whether the transaction committed.
    }
    setWarning("Nema potvrde o ishodu knjiženja. Provjerite stanje izvoda prije novog pokušaja.");
  }

  return <form action={postSelectedBankStatements} onSubmit={submit} data-accounting-write="">
    <div className="section-title-row">
      {heading}
      <div className="table-action-row statement-top-actions" aria-busy={busy}>
        <button className="primary-button compact-action" type="submit" disabled={locked}>
          {busy && mode === "selected" ? "Knjižim izabrane…" : "Proknjiži izabrane"}
        </button>
        <button className="secondary-button compact-action" type="submit" data-mode="ready"
          formAction={postReadyBankStatements} disabled={locked}>
          {busy && mode === "ready" ? "Knjižim spremne…" : "Proknjiži spremne"}
        </button>
      </div>
    </div>
    {warning ? <p role="alert" className="status-banner error">{warning}{" "}
      {locked && <a href="/agencija/izvodi">Osvježi pregled</a>}
    </p> : busy && <div className="statement-posting-progress">
      <div role="status" aria-atomic="true">
        <strong>{!progress ? "Pripremam izvode za knjiženje…"
          : progress.processed === progress.total ? "Čekam potvrdu knjiženja…"
          : `Obrađeno ${progress.processed} od ${progress.total} izvoda`}</strong>
        {progress && <span>{Math.floor(100 * progress.processed / progress.total)}%</span>}
      </div>
      <progress aria-label="Obrada izvoda" value={progress?.processed} max={progress?.total} />
    </div>}
    <fieldset className="statement-posting-list" disabled={locked} aria-label="Izbor izvoda">
      {children}
    </fieldset>
  </form>;
}
