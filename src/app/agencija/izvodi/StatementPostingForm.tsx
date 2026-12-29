"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { postingBatchSize, type PostingBatch, type PostingIssue } from "@/lib/bank-posting-batch";
import { postReadyBankStatements, postSelectedBankStatements } from "./actions";

type Progress = { posted: number; total: number; issues: PostingIssue[] };
type Mode = "ready" | "selected";

export function StatementPostingForm({ companyId, yearId, heading, children }: {
  companyId: string; yearId: string; heading: ReactNode; children: ReactNode;
}) {
  const router = useRouter();
  const active = useRef<AbortController | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const [mode, setMode] = useState<Mode | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [warning, setWarning] = useState("");
  const locked = mode !== null || refreshing;
  const busy = mode !== null && !warning;
  const skipped = progress?.issues.filter(issue => issue.kind === "skipped").length ?? 0;
  const errors = (progress?.issues.length ?? 0) - skipped;
  useEffect(() => () => active.current?.abort(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (active.current || locked) return;
    const form = event.currentTarget;
    const button = (event.nativeEvent as SubmitEvent).submitter;
    const choice = button?.dataset.mode === "ready" ? "ready" : "selected";
    const selected = [...new Set(new FormData(form).getAll("statement_id").map(String))];
    if (choice === "selected" && !selected.length) {
      setWarning("Izaberite bar jedan izvod za knjiženje.");
      return;
    }

    const controller = new AbortController();
    active.current = controller;
    setWarning("");
    setProgress(null);
    setMode(choice);
    async function request(ids?: string[]) {
      const response = await fetch("/api/izvodi/knjizenje", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ companyId, yearId, mode: ids ? "batch" : "plan", ids })
      });
      if (response.redirected || [401, 403, 409].includes(response.status)) {
        setWarning(response.status === 409 ? "Promijenjena je aktivna firma ili godina."
          : "Obrada je zaustavljena. Provjerite prijavu i prava za knjiženje.");
        return null;
      }
      if (!response.ok) throw Error();
      return response.json();
    }

    try {
      // Take one snapshot. Each new request checks the session and scope again.
      const plan = choice === "ready" ? await request() : { ids: selected };
      if (plan === null) return;
      const ids: string[] = plan.ids;
      let current: Progress = { posted: 0, total: ids.length, issues: [] };
      setProgress(current);
      for (let offset = 0; offset < ids.length; offset += postingBatchSize) {
        const group = ids.slice(offset, offset + postingBatchSize);
        const result: PostingBatch | null = await request(group);
        if (result === null) return;
        if (result.stopped) {
          setWarning(result.stopped);
          return;
        }
        if (result.posted + result.issues.length !== group.length) throw Error();
        current = { ...current, posted: current.posted + result.posted, issues: current.issues.concat(result.issues) };
        setProgress(current);
      }
      form.reset();
      active.current = null;
      setMode(null);
      startRefresh(() => router.refresh());
    } catch {
      if (!controller.signal.aborted) {
        setWarning("Nema potvrde za posljednji zahtjev. Osvježite pregled prije nastavka.");
      }
    }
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
    {warning && <p role="alert" className="status-banner error">{warning}{" "}
      {locked && <a href="/agencija/izvodi">Osvježi pregled</a>}
    </p>}
    {(progress || busy) && <div className="statement-posting-progress">
      <div role="status" aria-atomic="true">
        <strong>{!progress ? "Pripremam izvode za knjiženje…"
          : !progress.total ? "Nema spremnih izvoda za knjiženje."
          : busy ? `Proknjiženo ${progress.posted} od ${progress.total} izvoda`
          : locked && warning ? "Obrada je prekinuta" : "Obrada je završena"}</strong>
        {busy && progress && progress.total > 0 && <span>{Math.floor(100 * progress.posted / progress.total)}%</span>}
      </div>
      {busy && <progress aria-label="Proknjiženi izvodi" value={progress?.posted} max={progress?.total || 1} />}
      {progress && progress.total > 0 && <>
        <p>Proknjiženo {progress.posted} · Preskočeno {skipped} · Sa greškom {errors}
          {progress.posted + progress.issues.length < progress.total &&
            ` · Bez potvrde ${progress.total - progress.posted - progress.issues.length}`}</p>
        {progress.issues.length > 0 && <ul>{progress.issues.map(issue =>
          <li key={issue.id}>{issue.number ? <a href={`/agencija/izvodi?izvod=${issue.id}&tab=nalog`}>Izvod {issue.number}</a> : "Izvod"}
            {" · "}{issue.kind === "error" ? "Greška" : "Preskočen"} · {issue.reason}</li>
        )}</ul>}
      </>}
    </div>}
    <fieldset className="statement-posting-list" disabled={locked} aria-label="Izbor izvoda">
      {children}
    </fieldset>
  </form>;
}
