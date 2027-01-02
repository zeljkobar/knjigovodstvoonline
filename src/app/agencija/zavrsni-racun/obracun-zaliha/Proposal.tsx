"use client";

import { useState } from "react";
import { calculateSettlement, type StockOrigin } from "@/lib/stock-settlement";
import { saveStock } from "./actions";

export function Proposal({
  source,
  fields,
  allowed,
}: {
  source: StockOrigin;
  fields: Record<string, string>;
  allowed: boolean;
}) {
  const [input, setInput] = useState({ sales: source.sales, tax: source.tax, closing: "", reason: "" });
  const result = calculateSettlement(source, input);
  const retail = source.kind === "STOCK_RETAIL";
  const display = (amount: string) => amount.replace(".", ",") + " €";
  const field = (name: "sales" | "tax" | "closing", label: string) => (
    <label>
      {label}
      <input
        name={name}
        required
        inputMode="decimal"
        readOnly={name === "tax" && !source.payer}
        value={input[name]}
        onChange={(e) => setInput({ ...input, [name]: e.target.value })}
      />
    </label>
  );
  return (
    <form action={saveStock} className="admin-stack">
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <section className="admin-panel">
        <h3>Stanje prije razduženja</h3>
        <p>
          Roba ({source.accounts.goods}) <strong>{display(source.balance)}</strong>
          {retail && (
            <>
              {" "}
              · Ukalkulisani PDV ({source.accounts.vat}) <strong>{display(source.included)}</strong> · Razlika
              u cijeni ({source.accounts.margin}) <strong>{display(source.margin)}</strong>
            </>
          )}
        </p>
        {retail && (
          <p className="admin-hint">
            Dugovni promet 2419 za period iznosi {display(source.sales)}. Početno stanje i potražna strana su
            isključeni. Provjerite da je u prometu samo roba.
            {source.tax === ""
              ? " Za dio prometa nema povezane trake. Unesite ukupan PDV iz svih traka za period."
              : " PDV u prometu iznosi " + display(source.tax) + "."}
          </p>
        )}
        <div className="admin-form journal-header-form">
          {retail ? (
            <>
              {field("sales", "Promet robe sa PDV-om (€)")}
              {field("tax", "PDV u prometu (€)")}
              <label>
                Razlog dopune ili ispravke
                <input
                  name="reason"
                  maxLength={300}
                  value={input.reason}
                  onChange={(e) => setInput({ ...input, reason: e.target.value })}
                />
              </label>
            </>
          ) : (
            field("closing", "Zaliha po popisu na kraju perioda, po nabavnoj vrijednosti (€)")
          )}
        </div>
      </section>
      <section className="admin-panel" aria-live="polite">
        <h3>Predlog naloga</h3>
        {result.error ? (
          <p>{result.error}</p>
        ) : (
          <>
            {retail && (
              <p>
                Prosječna stopa razlike u cijeni <strong>{result.rate?.replace(".", ",")}</strong> na
                vrijednost bez PDV-a.
              </p>
            )}
            <div className="table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Konto</th>
                    <th>Duguje</th>
                    <th>Potražuje</th>
                  </tr>
                </thead>
                <tbody>
                  {result.lines?.map((line) => (
                    <tr key={line.code}>
                      <td>{line.code}</td>
                      <td>{display(line.debit)}</td>
                      <td>{display(line.credit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              Preostala zaliha po nabavnoj vrijednosti <strong>{display(result.remainingCost!)}</strong>
              {retail && (
                <>
                  {" "}
                  · Po maloprodajnoj vrijednosti <strong>{display(result.remaining!)}</strong>
                </>
              )}
            </p>
            {allowed ? (
              <button className="primary-button" name="action" value="post">
                Proknjiži razduženje
              </button>
            ) : (
              <p>Za knjiženje su potrebna prava kreiranja i knjiženja naloga.</p>
            )}
          </>
        )}
      </section>
    </form>
  );
}
