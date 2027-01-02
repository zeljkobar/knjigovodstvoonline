"use client";
import { useState } from "react";
import { openingAssets } from "./actions";
import { fixedAssetCentsMoney as money } from "@/lib/fixed-assets";
export function OpeningForm({ firm, year }: { firm: string; year: string }) {
  const [result, set] = useState<Awaited<ReturnType<typeof openingAssets>>>(),
    [busy, working] = useState(false);
  const state = result && "totals" in result ? result : undefined;
  return (
    <form
      className="admin-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        working(true);
        try {
          set(await openingAssets(f));
        } finally {
          working(false);
        }
      }}
    >
      <input type="hidden" name="ocekivana_firma_id" value={firm} />
      <input type="hidden" name="ocekivana_godina_id" value={year} />
      <input type="file" name="excel" required disabled={busy} accept=".xls,.xlsx" onChange={() => set(undefined)} />
      {result?.error && <p role="alert">{result.error}</p>}
      {state?.totals && (
        <>
          <p>
            {state.done ? "Uvezeno" : "Za uvoz"} · {state.count} kartica
          </p>
          <table>
            <thead>
              <tr>
                <th>Konto</th>
                <th>Stanje registra poslije uvoza</th>
                <th>Proknjiženi PS</th>
                <th>Razlika</th>
              </tr>
            </thead>
            <tbody>
              {state.totals.map((t) => (
                <tr key={t.code}>
                  <td>{t.code}</td>
                  <td>{money(t.register)}</td>
                  <td>{state.posted ? money(t.ledger) : "—"}</td>
                  <td>{state.posted ? money(t.register - t.ledger) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!state.posted && (
            <p role="alert">Nema proknjiženog početnog stanja za poređenje. Provjerite iznose prije potvrde.</p>
          )}
          {state.mismatch ? (
            <p role="alert">Razlika sa nalogom PS. Prvo uskladite iznose.</p>
          ) : (
            <input type="hidden" name="revizija" value={state.revision} />
          )}
        </>
      )}
      {!state?.done && !state?.mismatch && (
        <button className="primary-button" disabled={busy}>
          {busy ? "Obrada…" : state?.revision ? "Potvrdi uvoz bez naloga" : "Provjeri iznose"}
        </button>
      )}
    </form>
  );
}
