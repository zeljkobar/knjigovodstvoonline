"use client";

import { shortcutBlocked } from "@/lib/entry-shortcuts";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import { calculateClosing, parseClosingTax, type ClosingInput } from "@/lib/closing-calculation";
import { decimal } from "@/lib/chart-allocation";
import { createFinalClosingJournal } from "../actions";

function money(cents: number) {
  const [whole, fraction] = decimal(cents).split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + "," + fraction;
}

function Save({ update }: { update: boolean }) {
  const { pending } = useFormStatus();
  return <button disabled={pending} className="primary-button" type="submit">
    {pending ? "Čuvanje…" : update ? "Obnovi nacrt ZR" : "Kreiraj nacrt ZR"}
  </button>;
}

type Props = {
  input: ClosingInput;
  revision: string;
  company: string;
  year: string;
  draft?: string;
  previousTax: number;
};

export function ClosingForm({ input, revision, company, year, draft, previousTax }: Props) {
  const [value, setValue] = useState(decimal(input.bookedTax || previousTax).replace(".", ","));
  const tax = parseClosingTax(value);
  let result;
  let error = "";
  if (tax === null) error = "Unesite iznos od nule naviše sa najviše dvije decimale.";
  else {
    try {
      result = calculateClosing(input, tax);
    } catch {
      error = "Provjerite iznose i ravnotežu prometa.";
    }
  }
  const before = input.income - input.expenses;
  const net = result?.net;
  return <form action={createFinalClosingJournal} className="admin-stack" onKeyDown={event => {
    if (event.key === "F8" && !shortcutBlocked(event.nativeEvent)) {
      event.preventDefault();
      event.currentTarget.querySelector<HTMLButtonElement>('button[type="submit"]:enabled')?.click();
    }
  }}>
    <input type="hidden" name="firma_id" value={company} />
    <input type="hidden" name="godina_id" value={year} />
    <input type="hidden" name="verzija" value={revision} />
    {draft && <input type="hidden" name="nalog_id" value={draft} />}
    <section className="stats-grid">
      <article className="stat-card"><span>Ukupni prihodi</span><strong>{money(input.income)} €</strong></article>
      <article className="stat-card"><span>Ukupni rashodi</span><strong>{money(input.expenses)} €</strong></article>
      <article className="stat-card"><span>Rezultat prije poreza</span><strong>{money(before)} €</strong></article>
      <article className="stat-card" aria-live="polite">
        <span>{net ? net > 0 ? "Neto dobit" : "Neto gubitak" : "Neto rezultat"}</span>
        <strong>{net === undefined ? "—" : money(Math.abs(net)) + " €"}</strong>
      </article>
    </section>
    <section className="admin-panel">
      <div className="panel-header"><h3>Porez na dobit</h3></div>
      <div className="admin-form">
        <label><span>Ukupan porez za godinu (€)</span>
          <input name="porez" inputMode="decimal" required readOnly={Boolean(input.bookedTax)}
            value={value} onChange={event => setValue(event.target.value)} />
        </label>
      </div>
      <p className="admin-hint">{input.bookedTax
        ? "Porez je već knjižen. ZR samo zatvara trošak poreza."
        : "Unesite iznos iz obračuna poreza na dobit. Ako nema obaveze, ostavite 0,00."}</p>
      {error && <p role="alert" className="admin-message">{error}</p>}
      {net !== undefined && <p className="admin-hint">{net === 0 ? "Rezultat je nula." :
        `Rezultat se knjiži na ${net > 0 ? input.accounts.profit : input.accounts.loss}. U početnom stanju naredne godine prenosi se na ${net > 0 ? input.accounts.retained : input.accounts.pastLoss} prema trenutnoj šemi.`}</p>}
    </section>
    {result && <section className="admin-panel">
      <div className="panel-header"><h3>Predlog stavki ZR</h3><span>{result.lines.length} stavki</span></div>
      <div className="table-wrap">
        <table className="admin-table">
          <thead><tr><th>Konto</th><th>Opis</th><th>Duguje (€)</th><th>Potražuje (€)</th></tr></thead>
          <tbody>{result.lines.map((line, index) => <tr key={index}>
            <td>{line.code}</td><td>{line.description}</td>
            <td>{line.cents > 0 ? money(line.cents) : ""}</td>
            <td>{line.cents < 0 ? money(-line.cents) : ""}</td>
          </tr>)}</tbody>
          <tfoot><tr><th colSpan={2}>Ukupno</th><th>{money(result.total)}</th><th>{money(result.total)}</th></tr></tfoot>
        </table>
      </div>
      <p className="admin-hint">Nacrt se knjiži tek kada ga pregledate i potvrdite u Nalozima.</p>
      {result.lines.length ? <div className="journal-actions"><Save update={Boolean(draft)} /><kbd>F8</kbd></div> : <p>Nema salda za zatvaranje.</p>}
    </section>}
  </form>;
}
