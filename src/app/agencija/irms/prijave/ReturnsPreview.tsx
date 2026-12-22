"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { IrmsSnapshot } from "@/lib/irms-types";
import { irmsCategories, irmsCategoryForType, type IrmsCategory } from "@/lib/irms-categories";

function date(value: string) {
  const d = new Date(value);
  if (!value || Number.isNaN(d.getTime())) return value || "—";
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/Podgorica" }).formatToParts(d).map(p => [p.type, p.value]));
  return `${parts.day}.${parts.month}.${parts.year}. ${parts.hour}:${parts.minute}`;
}
function amount(value: string) {
  // Preserve the portal's decimal without floating-point money calculations.
  if (!/^-?\d+(\.\d{1,2})?$/.test(value)) return value || "—";
  const [whole, fraction = ""] = value.split("."); return `${whole},${fraction.padEnd(2, "0")}`;
}
export function ReturnsPreview({ firmaId, initial, category }: { firmaId: string; initial: IrmsSnapshot; category: IrmsCategory }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false), [refreshing, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [page, setPage] = useState(1);
  async function load() {
    setBusy(true); setMessage("Preuzimam sve prijave iz IRMS-a i čuvam ih za ovu firmu…");
    try {
      const response = await fetch("/agencija/irms/prijave/preuzmi", { method: "POST", headers: { "x-firma-id": firmaId } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Preuzimanje nije uspjelo.");
      setPage(1); setMessage(`Sačuvano preuzimanje: ${data.total} prijava. Novih: ${data.added}, izmijenjenih: ${data.changed}.`);
      startTransition(() => router.refresh());
    } catch (error) { setMessage(error instanceof Error ? error.message : "Preuzimanje nije uspjelo. Ranije sačuvane prijave ostaju dostupne."); }
    finally { setBusy(false); }
  }
  const rows = category === "sve" ? initial.rows : initial.rows.filter(row => irmsCategoryForType(row.type) === category);
  const label = irmsCategories.find(c => c.key === category)!.label;
  const totalPages = Math.max(1, Math.ceil(rows.length / 50));
  const currentPage = Math.min(page, totalPages);
  return <div className="admin-stack">
    <div className="admin-actions"><button data-accounting-write="" type="button" className="primary-button" disabled={busy || refreshing} onClick={() => { void load(); }}>{busy ? "Preuzimanje…" : "Preuzmi prijave iz IRMS-a"}</button></div>
    {message ? <p className="admin-message" role="status" aria-live="polite">{message}</p> : null}
    <p>PIB {initial.pib} · {category === "sve" ? `Sačuvano ${rows.length} prijava` : `${label}: ${rows.length} od ${initial.rows.length} sačuvanih prijava`} · Sve godine i svi statusi</p>
    <p className="muted-text">{initial.syncedAt ? `Posljednje uspješno preuzimanje: ${date(initial.syncedAt)} (${initial.lastTotal} prijava na IRMS-u).` : "Prijave još nijesu preuzete za ovu firmu."}</p>
    {rows.length ? <>
      <div className="table-wrap"><table className="admin-table">
        <thead><tr><th>Vrsta</th><th>Broj dokumenta</th><th>Period</th><th>Tip</th><th>Kreirana</th><th>Podnesena</th><th>Obaveza</th><th>Podnosilac</th><th>Status</th></tr></thead>
        <tbody>{rows.slice((currentPage - 1) * 50, currentPage * 50).map(row => <tr key={row.id}>
          <td>{row.type}</td><td><Link href={`/agencija/irms/prijave/detalji/${row.id}?firma_id=${firmaId}`}>{row.number}</Link></td><td>{row.period}</td><td>{row.model}</td><td>{date(row.created)}</td><td>{date(row.submitted)}</td><td>{amount(row.amount)}</td><td>{row.actor}</td><td>{row.status}</td>
        </tr>)}</tbody>
      </table></div>
      <div className="admin-actions">
        <button type="button" className="table-button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Prethodna</button>
        <span>Stranica {currentPage} od {totalPages}</span>
        <button type="button" className="table-button" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)}>Sljedeća</button>
      </div>
    </> : initial.syncedAt ? <p className="muted-text">Nema sačuvanih prijava u ovom pregledu.</p> : null}
  </div>;
}
