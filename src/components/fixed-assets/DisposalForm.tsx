"use client";
import { useState, useRef } from "react";
import { previewDisposal, confirmDisposal } from "@/app/agencija/osnovna-sredstva/disposal-actions";
import { fixedAssetCentsMoney as money, parseFixedAssetMoney, fixedAssetCentsToDecimal } from "@/lib/fixed-assets";
type Card = { id: string; name: string };
type Props = {
  firm: string;
  year: string;
  first: Card;
  assets: Card[];
  date: string;
  min: string;
  max: string;
  invoice?: string;
  total: number;
  posted: boolean;
  revenues: string[];
};
export function DisposalForm({ firm, year, first, assets, date, min, max, invoice, total, posted, revenues }: Props) {
  const [rows, setRows] = useState([{ ...first, price: invoice ? fixedAssetCentsToDecimal(total) : "" }]);
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof previewDisposal>>>();
  const [busy, setBusy] = useState(false);
  const [term, setTerm] = useState("");
  const version = useRef(0);
  const allocated = rows.reduce((n, r) => n + (parseFixedAssetMoney(r.price) ?? 0), 0);
  const choices = assets
    .filter((a) => !rows.some((r) => a.id === r.id) && a.name.toLocaleLowerCase().includes(term.toLocaleLowerCase()))
    .slice(0, 50);
  function refresh() {
    version.current++;
    setPreview(undefined);
  }
  return (
    <form
      className="admin-form"
      action={confirmDisposal}
      onChange={refresh}
      onSubmit={(e) => {
        if (!preview?.revision || busy) e.preventDefault();
      }}
    >
      <input type="hidden" name="kartica" value={first.id} />
      <input type="hidden" name="ocekivana_firma_id" value={firm} />
      <input type="hidden" name="ocekivana_godina_id" value={year} />
      <input type="hidden" name="racun" value={invoice ?? ""} />
      <label>
        Datum {invoice ? "prodaje" : "rashodovanja"}
        <input type="date" min={min} max={max} name="datum" defaultValue={date} readOnly={!!invoice} required />
      </label>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Sredstvo</th>
              {invoice && <th>Cijena bez PDV-a (€)</th>}
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={row.id}>
                <td>
                  {row.name}
                  <input type="hidden" name="sredstvo" value={row.id} />
                </td>
                {invoice && (
                  <td>
                    <input
                      aria-label={"Cijena · " + row.name}
                      name="cijena"
                      required
                      inputMode="decimal"
                      value={row.price}
                      onChange={(e) => setRows(rows.map((r) => (r === row ? { ...r, price: e.target.value } : r)))}
                    />
                  </td>
                )}
                <td>
                  {i > 0 && (
                    <button
                      className="table-button"
                      type="button"
                      onClick={() => {
                        refresh();
                        setRows(rows.filter((r) => r !== row));
                      }}
                    >
                      Ukloni
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <label>
        Pronađi još sredstava
        <input value={term} placeholder="Inventarski broj ili naziv" onChange={(e) => setTerm(e.target.value)} />
      </label>
      <label>
        Dodaj sredstvo
        <select
          value=""
          onChange={(e) => {
            const card = choices.find((a) => a.id === e.target.value);
            if (card) {
              setRows([
                ...rows,
                { ...card, price: invoice && allocated < total ? fixedAssetCentsToDecimal(total - allocated) : "" },
              ]);
              setTerm("");
            }
          }}
        >
          <option value="">Izaberite sredstvo</option>
          {choices.map((a) => (
            <option value={a.id} key={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      {invoice ? (
        <>
          <p>
            Raspoređeno <strong>{money(allocated)} €</strong> · Preostalo za robu i usluge{" "}
            <strong>{money(total - allocated)} €</strong>
          </p>
          {allocated < total && revenues.length > 1 && (
            <fieldset>
              <legend>Dio prihoda koji pripada sredstvima</legend>
              {revenues.map((k) => (
                <label key={k}>
                  Konto {k}
                  <input inputMode="decimal" name={"prihod_" + k} />
                </label>
              ))}
            </fieldset>
          )}
          <label>
            Ugovor o prodaji (opciono, PDF do 900 kB)
            <input type="file" name="ugovor" accept="application/pdf" />
          </label>
          <p>
            {posted
              ? "Korekcija se knjiži kroz OS. Izvorni nalog, kupac i PDV ostaju isti."
              : "Račun će biti proknjižen direktno kroz KIF."}{" "}
            Uključite sva sredstva sa ove fakture.
          </p>
        </>
      ) : (
        <>
          <label>
            Razlog rashodovanja
            <textarea name="razlog" required />
          </label>
          <label>
            Članovi komisije, po jedan u redu
            <textarea name="komisija" required />
          </label>
        </>
      )}
      <button
        type="button"
        className="secondary-button"
        disabled={busy}
        onClick={async (e) => {
          const form = e.currentTarget.form!;
          if (!form.reportValidity()) return;
          const v = ++version.current;
          setBusy(true);
          setPreview(undefined);
          try {
            const data = new FormData(form);
            data.delete("ugovor");
            const result = await previewDisposal(data);
            if (v === version.current) setPreview(result);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Obračunavam…" : "Pregled prije knjiženja"}
      </button>
      {preview?.error && (
        <p role="alert" className="admin-note">
          {preview.error}
        </p>
      )}
      {preview?.record && (
        <>
          <input type="hidden" name="revizija" value={preview.revision} />
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Sredstvo</th>
                  <th>Nabavna</th>
                  <th>Nova AM</th>
                  <th>Ukupna ispravka</th>
                  <th>Neotpisano</th>
                  <th>Cijena</th>
                  <th>Dobitak / gubitak</th>
                </tr>
              </thead>
              <tbody>
                {preview.record.cards.map((c) => (
                  <tr key={c.id}>
                    <td>{c.label}</td>
                    {[c.gross, c.depreciation, c.correction, c.gross - c.correction, c.price, c.result].map((n, i) => (
                      <td key={i}>{money(n)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details>
            <summary>Stavke isknjiženja</summary>
            {preview.record.lines.map((l, i) => (
              <p key={i}>
                {l.code} · {l.side === "D" ? "Duguje" : "Potražuje"} {money(l.cents)} € · {l.desc}
              </p>
            ))}
          </details>
          <button className="primary-button" type="submit" disabled={busy}>
            {invoice ? "Potvrdi prodaju i isknjiži" : "Proknjiži rashodovanje"}
          </button>
        </>
      )}
    </form>
  );
}
