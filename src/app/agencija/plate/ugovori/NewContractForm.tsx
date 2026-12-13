"use client";
import { useState } from "react";
import Link from "next/link";
import { saveEmploymentContract } from "./actions";

type WorkerOption = { id: string; label: string; missing: string[] };
export function NewContractForm({ workers, companyMissing, firmId, yearId, year, initialWorker }: {
  workers: WorkerOption[]; companyMissing: string[]; firmId: string; yearId: string; year: number; initialWorker: string;
}) {
  const [selected, setSelected] = useState(initialWorker);
  const worker = workers.find(w => w.id === selected);
  const missing = (worker?.missing.length ?? 0) + companyMissing.length;
  return <form className="admin-form" action={saveEmploymentContract}>
    <input type="hidden" name="firma_id" value={firmId}/><input type="hidden" name="godina_id" value={yearId}/><input type="hidden" name="akcija" value="novi"/>
    <label><span>Zaposleni</span><select name="radnik_id" value={selected} onChange={e=>setSelected(e.target.value)} required aria-describedby="contract-readiness"><option value="">Izaberite zaposlenog</option>{workers.map(w=><option key={w.id} value={w.id}>{w.label}</option>)}</select></label>
    <label><span>Broj ugovora</span><input name="broj" required maxLength={80}/></label>
    <label><span>Datum zaključenja</span><input name="datum" type="date" required min={`${year}-01-01`} max={`${year}-12-31`}/></label>
    <div id="contract-readiness" role="status" style={{gridColumn:"1 / -1"}}>
      {!worker?<p>Izaberite zaposlenog da vidite tačno koji podaci nedostaju.</p>:null}
      {worker?.missing.length?<div className="admin-message"><strong>Nedostaje u kartici zaposlenog: {worker.label}</strong><ul>{worker.missing.map(field=><li key={field}>{field}</li>)}</ul><Link className="table-button" href={`/agencija/plate?edit=${worker.id}`}>Dopuni karticu zaposlenog</Link></div>:worker?<p>✓ Podaci zaposlenog potrebni za nacrt su popunjeni.</p>:null}
      {companyMissing.length?<div className="admin-message"><strong>Nedostaje u podacima firme</strong><ul>{companyMissing.map(field=><li key={field}>{field}</li>)}</ul><Link className="table-button" href={`/agencija/firme/${firmId}`}>Dopuni podatke firme</Link></div>:null}
      {worker&&!missing?<p>Unesite broj i datum zaključenja da napravite nacrt.</p>:null}
    </div>
    <button type="submit" disabled={!worker||missing>0}>Napravi nacrt</button>
  </form>;
}
