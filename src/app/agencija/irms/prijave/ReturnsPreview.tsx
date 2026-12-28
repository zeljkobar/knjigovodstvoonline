"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { IrmsSnapshot } from "@/lib/irms-types";
import { Pagination } from "../Pagination";
import { irmsCategoryForType, type IrmsCategory } from "@/lib/irms-categories";

function date(value: string) {
  const d = new Date(value);
  if (!value || Number.isNaN(d.getTime())) return value || "—";
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/Podgorica" }).formatToParts(d).map(p => [p.type, p.value]));
  return `${parts.day}.${parts.month}.${parts.year}. ${parts.hour}:${parts.minute}`;
}
function amount(value: string) {
  // Preserve the portal's decimal without floating-point money calculations.
  if (!/^-?\d+(\.\d{1,2})?$/.test(value)) return value || "—";
  const [whole, fraction = ""] = value.split(".");
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${fraction.padEnd(2, "0")}`;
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
  const totalPages = Math.max(1, Math.ceil(rows.length / 50));
  const currentPage = Math.min(page, totalPages);
  return (
    <section className="admin-card">
      <div className="card-header">
        <div>
          <h2>Sačuvane prijave <span>{category === "sve" ? rows.length : `${rows.length} od ${initial.rows.length}`}</span></h2>
          {initial.syncedAt && <span>Posljednje preuzimanje · {date(initial.syncedAt)} · {initial.lastTotal} prijava na IRMS-u</span>}
        </div>
        <button data-accounting-write="" type="button" className="primary-button" disabled={busy || refreshing} onClick={() => void load()}>
          {busy ? "Preuzimanje…" : "Preuzmi prijave iz IRMS-a"}
        </button>
      </div>
      {message && <p className="admin-message" role="status">{message}</p>}
      {rows.length ? (
        <>
          <div className="table-wrap" key={currentPage} tabIndex={0} role="region" aria-label="Sačuvane poreske prijave">
            <table className="admin-table irms-returns">
              <thead>
                <tr>
                  <th>Vrsta</th><th>Broj dokumenta</th><th>Period</th><th>Tip</th>
                  <th>Kreirana</th><th>Podnesena</th><th>Obaveza</th><th>Podnosilac</th><th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice((currentPage - 1) * 50, currentPage * 50).map(row => (
                  <tr key={row.id}>
                    <td><strong>{row.type}</strong></td>
                    <td><Link className="table-link" href={`/agencija/irms/prijave/detalji/${row.id}?firma_id=${firmaId}`}>{row.number}</Link></td>
                    <td>{row.period}</td><td>{row.model}</td>
                    <td>{date(row.created)}</td><td>{date(row.submitted)}</td>
                    <td>{amount(row.amount)}</td><td>{row.actor}</td>
                    <td><span className="irms-badge">{row.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={currentPage} pages={totalPages} onChange={setPage} />
        </>
      ) : (
        <p className="irms-empty">{initial.syncedAt ? "Nema sačuvanih prijava u ovom pregledu." : "Prijave još nijesu preuzete za ovu firmu."}</p>
      )}
      <p className="irms-note">Preuzimanje koristi vaš SEP sertifikat i ažurira sve prijave ove firme. Ne podnosi prijave i ne mijenja knjigovodstvene evidencije.</p>
    </section>
  );
}
