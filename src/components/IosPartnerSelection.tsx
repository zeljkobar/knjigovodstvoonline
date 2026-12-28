"use client";

import { useState } from "react";
import { iosMoney } from "@/lib/ios-format";

type Props = {
  query: string;
  rows: { id: string; name: string; tax: string | null; count: number; debit: number; credit: number }[];
};

export function IosPartnerSelection({ query, rows }: Props) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set());

  function toggle(id: string, checked: boolean) {
    setSelected(current => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  return (
    <form action="/stampa/ios" method="get" target="_blank">
      {Array.from(new URLSearchParams(query)).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div className="card-header">
        <div>
          <h2>Partneri</h2>
          <span aria-live="polite">Izabrano {selected.size} od {rows.length}</span>
        </div>
        <button type="submit" className="primary-button" disabled={!selected.size}>Štampaj izabrane IOS-e</button>
      </div>
      <div className="table-wrap">
        <table className="admin-table ios-table">
          <thead>
            <tr>
              <th>
                <input type="checkbox" aria-label="Označi sve partnere za IOS" disabled={!rows.length}
                  checked={rows.length > 0 && selected.size === rows.length}
                  onChange={event => setSelected(new Set(event.target.checked ? rows.map(row => row.id) : []))} />
              </th>
              <th>Partner / PIB</th><th>Otvorene stavke</th><th>Otvoreno duguje</th><th>Otvoreno potražuje</th><th>Štampa</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.id}>
                <td>
                  <input type="checkbox" name="partner" value={row.id} aria-label={`IOS za ${row.name}`}
                    checked={selected.has(row.id)} onChange={event => toggle(row.id, event.target.checked)} />
                </td>
                <td><strong>{row.name}</strong><small>{row.tax}</small></td>
                <td>{row.count}</td><td>{iosMoney(row.debit)}</td><td>{iosMoney(row.credit)}</td>
                <td><a className="table-link" target="_blank" href={`/stampa/ios?${query}&partner=${encodeURIComponent(row.id)}`}>Štampaj IOS</a></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={6}>Nema partnera za izabrane filtere.</td></tr>}
          </tbody>
        </table>
      </div>
    </form>
  );
}
