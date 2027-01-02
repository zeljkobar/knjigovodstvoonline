"use client";

import { useState, type ReactNode } from "react";
import { AccountSearchSelect } from "./AccountSearchSelect";
import type { KufCost } from "@/lib/kuf-costs";

export function KufCostSplit({ initial, disabled, children }: {
  initial: KufCost[];
  disabled: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(initial.length > 0);
  const [rows, setRows] = useState(() =>
    (initial.length ? initial : [{ sifra: "", centi: 0 }, { sifra: "", centi: 0 }])
      .map((row, id) => ({ id, code: row.sifra, amount: row.centi ? (row.centi / 100).toFixed(2).replace(".", ",") : "" }))
  );
  const sum = rows.reduce((n, row) => {
    const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(row.amount.trim());
    return n + (match ? Number(match[1] + (match[2] ?? "").padEnd(2, "0")) : 0);
  }, 0);

  return <div className="form-wide">
    <button type="button" className="secondary-button" aria-expanded={open} disabled={disabled}
      onClick={() => setOpen(!open)}>{open ? "Vrati na jedan konto" : "Razrada troškova"}</button>
    {open && <>
      <p className="admin-hint">Rasporedite iznos računa umanjen za odbitni PDV. Prvi iznos ide na konto izabran iznad.</p>
      {rows.map((row, index) => <div key={row.id} className="kuf-cost-row">
        {index === 0 ? <span>Glavni konto</span> :
          <label><span>Konto {index + 1}</span>
            <AccountSearchSelect name="razrada_konto" required disabled={disabled} defaultValue={row.code}
              onChange={event => {
                const code = event.target.value;
                setRows(rows.map(r => r.id === row.id ? { ...r, code } : r));
              }}>
              <option value="">Izaberite konto</option>
              {children}
            </AccountSearchSelect>
          </label>}
        <label><span>Iznos {index + 1}</span>
          <input name="razrada_iznos" inputMode="decimal" value={row.amount} placeholder="0,00" required disabled={disabled}
            onChange={event => setRows(rows.map(r => r.id === row.id ? { ...r, amount: event.target.value } : r))} />
        </label>
        {index > 0 && rows.length > 2 && <button type="button" className="secondary-button" disabled={disabled}
          onClick={() => setRows(rows.filter(r => r.id !== row.id))}>Ukloni</button>}
      </div>)}
      <button type="button" className="secondary-button" disabled={disabled || rows.length >= 100}
        onClick={() => setRows([...rows, { id: rows[rows.length - 1].id + 1, code: "", amount: "" }])}>Dodaj konto</button>
      <strong aria-live="polite"> Raspoređeno {(sum / 100).toFixed(2).replace(".", ",")} €</strong>
    </>}
  </div>;
}
