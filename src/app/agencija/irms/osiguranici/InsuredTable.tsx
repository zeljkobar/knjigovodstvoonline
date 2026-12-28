"use client";
import { useState } from "react";
import { Pagination } from "../Pagination";
import { useRouter } from "next/navigation";
import { filterIrmsInsured, type IrmsInsuredRow, type InsuredView, type InsuredFilters } from "@/lib/irms-insured-types";

const blank: InsuredFilters = { name: "", idNumber: "", municipality: "", basis: "" };
function date(value: string) {
  if (!value) return "—";
  const parsed = new Date(value.replace(" ","T"));
  if (Number.isNaN(parsed.getTime())) return value;
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone:"Europe/Podgorica",year:"numeric",month:"2-digit",day:"2-digit" }).formatToParts(parsed).map(p=>[p.type,p.value]));
  return `${parts.day}.${parts.month}.${parts.year}.`;
}
export function InsuredTable({ rows, view }: { rows: IrmsInsuredRow[]; view: InsuredView }) {
  const router = useRouter();
  const [filters, setFilters] = useState<InsuredFilters>(blank);
  const [page, setPage] = useState(1);
  const filtered = filterIrmsInsured(rows, view, filters);
  const active = rows.filter(row => row.active).length;
  const pages = Math.max(1, Math.ceil(filtered.length / 25));
  const current = Math.min(page, pages);
  const municipalities = [...new Set(rows.map(r => r.municipality).filter(Boolean))].sort();
  const bases = [...new Map(rows.map(row => {
    const key = row.insuranceCode + ":" + row.insuranceBasis;
    const label = [row.insuranceCode, row.insuranceBasis].filter(Boolean).join(" · ");
    return [key, label] as const;
  }))].filter(([, label]) => label).sort((a, b) => a[1].localeCompare(b[1]));

  function update(key: keyof InsuredFilters, value: string) {
    setFilters(previous => ({ ...previous, [key]: value }));
    setPage(1);
  }

  return (
    <div className="admin-stack">
      <section className="admin-card">
        <div className="card-header">
          <h2>Filteri</h2>
          <span><kbd>Enter</kbd> Sljedeće polje</span>
        </div>
        <div className="admin-form irms-insured-filters" data-irms-filters="">
          <label>Ime i prezime
            <input type="search" value={filters.name} onChange={e => update("name", e.target.value)} placeholder="Pretraži po imenu" maxLength={200} />
          </label>
          <label>JMB
            <input type="search" value={filters.idNumber} onChange={e => update("idNumber", e.target.value)} placeholder="Cijeli ili dio JMB-a" maxLength={64} autoComplete="off" />
          </label>
          <label>Opština osiguranja
            <select value={filters.municipality} onChange={e => update("municipality", e.target.value)}>
              <option value="">Sve opštine</option>
              {municipalities.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <label>Osnov osiguranja
            <select value={filters.basis} onChange={e => update("basis", e.target.value)}>
              <option value="">Svi osnovi</option>
              {bases.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <button type="button" className="table-button" onClick={() => { setFilters(blank); setPage(1); }}>Očisti filtere</button>
        </div>
      </section>
      <section className="admin-card">
        <div className="card-header">
          <div>
            <h2>Zapisi osiguranja <span aria-live="polite">{filtered.length} od {rows.length}</span></h2>
            <span>Aktivni {active} · Neaktivni {rows.length - active}</span>
          </div>
          <button type="button" className="table-button" onClick={() => router.refresh()}>Osvježi iz IRMS-a</button>
        </div>
        {filtered.length ? (
          <div className="table-wrap" key={current} tabIndex={0} role="region" aria-label="Osiguranici">
            <table className="admin-table irms-insured">
              <thead>
                <tr>
                  <th>Ime i prezime / JMB</th><th>Trenutno osiguran</th><th>Opština osiguranja</th>
                  <th>Šifra osnova osiguranja</th><th>JPRK status</th><th>Broj sati</th>
                  <th>Datum sticanja svojstva osiguranika</th><th>Datum prestanka osiguranja</th>
                  <th>Osnov prestanka osiguranja</th><th>Nivo obrazovanja</th><th>Kvalifikacija</th>
                  <th>Nivo obrazovanja za radno mjesto</th><th>Kvalifikacija za radno mjesto</th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice((current - 1) * 25, current * 25).map(row => (
                  <tr key={row.id}>
                    <td><strong>{row.fullName}</strong><small>{row.idNumber}</small></td>
                    <td><span className="irms-badge" data-active={row.active}>{row.active ? "Da" : "Ne"}</span></td>
                    <td>{row.municipality || "—"}</td><td>{row.insuranceCode || "—"}</td>
                    <td>{row.jprkStatus || "—"}</td><td>{row.weeklyHours || "—"}</td>
                    <td>{date(row.startDate)}</td><td>{date(row.endDate)}</td><td>{row.termination || "—"}</td>
                    <td>{row.education || "—"}</td><td>{row.qualification || "—"}</td>
                    <td>{row.workplaceEducation || "—"}</td><td>{row.workplaceQualification || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="irms-empty">Nema osiguranika koji odgovaraju izabranom prikazu i filterima.</p>}
        <Pagination page={current} pages={pages} onChange={setPage} />
        <p className="irms-note">Status prati IRMS oznaku „Trenutno osiguran“. Ista osoba može imati više zapisa. Pregled ne mijenja zaposlene ni obračune plata.</p>
      </section>
    </div>
  );
}
