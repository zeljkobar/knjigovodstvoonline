"use client";
import { useState } from "react";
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
  const [filters,setFilters] = useState<InsuredFilters>(blank), [page,setPage] = useState(1);
  const filtered = filterIrmsInsured(rows,view,filters), pages = Math.max(1,Math.ceil(filtered.length/25));
  const current = Math.min(page,pages);
  const municipalities = [...new Set(rows.map(r=>r.municipality).filter(Boolean))].sort();
  const bases = [...new Map(rows.map(r=>[r.insuranceCode+":"+r.insuranceBasis,{ key:r.insuranceCode+":"+r.insuranceBasis,label:[r.insuranceCode,r.insuranceBasis].filter(Boolean).join(" · ") }])).values()].filter(b=>b.label).sort((a,b)=>a.label.localeCompare(b.label));
  function update(key: keyof InsuredFilters,value: string) { setFilters(previous=>({...previous,[key]:value}));setPage(1); }
  return <div className="admin-stack">
    <div className="admin-form">
      <label><span>Ime i prezime</span><input value={filters.name} onChange={e=>update("name",e.target.value)} placeholder="Pretraži po imenu" maxLength={200}/></label>
      <label><span>JMB</span><input value={filters.idNumber} onChange={e=>update("idNumber",e.target.value)} placeholder="Cijeli ili dio JMB-a" maxLength={64} autoComplete="off"/></label>
      <label><span>Opština osiguranja</span><select value={filters.municipality} onChange={e=>update("municipality",e.target.value)}><option value="">Sve opštine</option>{municipalities.map(m=><option key={m} value={m}>{m}</option>)}</select></label>
      <label><span>Osnov osiguranja</span><select value={filters.basis} onChange={e=>update("basis",e.target.value)}><option value="">Svi osnovi</option>{bases.map(b=><option key={b.key} value={b.key}>{b.label}</option>)}</select></label>
      <div className="form-wide admin-actions"><button type="button" className="table-button" onClick={()=>{setFilters(blank);setPage(1);}}>Očisti filtere</button><button type="button" className="table-button" onClick={()=>router.refresh()}>Osvježi iz IRMS-a</button></div>
    </div>
    <p>Prikazano {filtered.length} od {rows.length} zapisa osiguranja · Aktivni {rows.filter(r=>r.active).length} · Neaktivni {rows.filter(r=>!r.active).length}</p>
    <div className="table-wrap"><table className="admin-table">
      <thead><tr><th>JMB</th><th>Ime i prezime</th><th>Trenutno osiguran</th><th>Opština osiguranja</th><th>Šifra osnova osiguranja</th><th>JPRK status</th><th>Broj sati</th><th>Nivo obrazovanja</th><th>Kvalifikacija</th><th>Nivo obrazovanja za radno mjesto</th><th>Kvalifikacija za radno mjesto</th><th>Datum sticanja svojstva osiguranika</th><th>Osnov prestanka osiguranja</th><th>Datum prestanka osiguranja</th></tr></thead>
      <tbody>{filtered.slice((current-1)*25,current*25).map(row=><tr key={row.id}><td>{row.idNumber}</td><td>{row.fullName}</td><td>{row.active?"Da":"Ne"}</td><td>{row.municipality||"—"}</td><td>{row.insuranceCode||"—"}</td><td>{row.jprkStatus||"—"}</td><td>{row.weeklyHours||"—"}</td><td>{row.education||"—"}</td><td>{row.qualification||"—"}</td><td>{row.workplaceEducation||"—"}</td><td>{row.workplaceQualification||"—"}</td><td>{date(row.startDate)}</td><td>{row.termination||"—"}</td><td>{date(row.endDate)}</td></tr>)}</tbody>
    </table></div>
    {!filtered.length?<p>Nema osiguranika koji odgovaraju izabranom prikazu i filterima.</p>:null}
    {pages>1?<div className="admin-actions"><button type="button" className="table-button" disabled={current===1} onClick={()=>setPage(current-1)}>Prethodna</button><span>Stranica {current} od {pages}</span><button type="button" className="table-button" disabled={current===pages} onClick={()=>setPage(current+1)}>Sljedeća</button></div>:null}
  </div>;
}
