"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { comparisonKinds, insuranceCalendarDate, type PayrollIrmsComparisonRow } from "@/lib/payroll-irms-comparison";
import { importSelectedIrmsEmployees } from "./actions";
import { workScheduleFromIrmsHours } from "@/lib/employment-options";
import type { IrmsEmployeeSelection } from "@/lib/payroll-irms-import";

const tabs = [ ["all","Svi"],["linked","Već povezani po JMB-u"],["new","Novi aktivni"],["terminated","Odjavljeni na IRMS-u"],["local-only","Samo kod nas"],["review","Za provjeru"] ] as const;
export function ComparisonTable({ rows, firmId, yearId, canImport }: { rows: PayrollIrmsComparisonRow[]; firmId: string; yearId: string; canImport: boolean }) {
  const router=useRouter();
  const [tab,setTab]=useState<string>("all"),[search,setSearch]=useState(""),[page,setPage]=useState(1);
  const [selected,setSelected]=useState<Record<string,IrmsEmployeeSelection>>({});
  const [busy,setBusy]=useState(false),[message,setMessage]=useState("");
  const eligible=(row:PayrollIrmsComparisonRow)=>row.kind==="new"&&row.insured.filter(r=>r.active).length===1;
  function toggle(row:PayrollIrmsComparisonRow) {
    setSelected(previous=>{
      const next={...previous};
      if(next[row.jmbg])delete next[row.jmbg];
      else {const active=row.insured.find(r=>r.active),parts=(active?.fullName??"").trim().split(/\s+/);next[row.jmbg]={jmbg:row.jmbg,ime:parts.shift()??"",prezime:parts.join(" "),procenat:String(workScheduleFromIrmsHours(active?.weeklyHours)?.percentage??100),opstina:active?.municipality??"",poreskaOpstina:active?.municipality??"",mjestoRada:active?.municipality??""};}
      return next;
    });
  }
  function field(jmbg:string,key:"ime"|"prezime"|"procenat"|"opstina"|"poreskaOpstina"|"mjestoRada",value:string){setSelected(previous=>({...previous,[jmbg]:{...previous[jmbg],[key]:value}}));}
  async function importSelected(){setBusy(true);setMessage("");try{const result=await importSelectedIrmsEmployees(firmId,yearId,Object.values(selected));setMessage(result.message);if(result.ok){setSelected({});router.refresh();}}catch{setMessage("Veza je prekinuta. Osvježite poređenje prije ponovnog pokušaja; postojeći JMB-ovi će biti preskočeni.");}finally{setBusy(false);}}
  const inTab=(row:PayrollIrmsComparisonRow,key:string)=>key==="all"||key==="linked"?key==="all"||row.matched:row.kind===key;
  const needle=search.trim().toLocaleLowerCase("sr-Latn");
  const filtered=rows.filter(row=>inTab(row,tab)&&(!needle||[row.jmbg,...row.locals.map(w=>`${w.ime} ${w.prezime}`),...row.insured.map(r=>r.fullName)].some(v=>v.toLocaleLowerCase("sr-Latn").includes(needle))));
  const pages=Math.max(1,Math.ceil(filtered.length/25)),current=Math.min(page,pages);
  return <div className="admin-stack">
    <nav className="section-subtabs" aria-label="Grupe IRMS poređenja">{tabs.map(([key,label])=><button className={tab===key?"primary-button":"table-button"} type="button" key={key} onClick={()=>{setTab(key);setPage(1);}} aria-pressed={tab===key}>{label} ({rows.filter(row=>inTab(row,key)).length})</button>)}</nav>
    <p className="muted-text">„Već povezani“ znači podudaranje po JMB-u u ovom pregledu, uključujući odjavljene sa parom kod nas. Trajna veza nije upisana. Novi su samo aktivni osiguranici bez para.</p>
    {canImport?<section className="admin-panel admin-stack"><h2>Uvoz novih aktivnih radnika</h2><p>Označite osobe u tabeli. Provjerite razdvajanje imena i prezimena i procenat radnog vremena. Početak osiguranja biće početak rada; provjerite ga nakon uvoza. Zarada ostaje 0, a mjesečni sati, ugovor i račun zahtijevaju dopunu prije obračuna. Prepoznati IRMS sati automatski popunjavaju raspored i procenat; inače raspored dopunite ručno. Opština, poreska opština i mjesto rada unaprijed se predlažu iz IRMS opštine osiguranja. Provjerite ih i po potrebi ispravite prije uvoza; IRMS ne potvrđuje da su te tri vrijednosti iste. Više aktivnih osiguranja zahtijeva ručnu provjeru.</p>
      {Object.values(selected).map(item=><fieldset key={item.jmbg} disabled={busy} className="admin-form"><legend>JMB {item.jmbg}</legend><label>Ime<input maxLength={100} value={item.ime} onChange={e=>field(item.jmbg,"ime",e.target.value)}/></label><label>Prezime<input maxLength={100} value={item.prezime} onChange={e=>field(item.jmbg,"prezime",e.target.value)}/></label><label>Radno vrijeme (%)<input type="number" min="0.01" max="100" step="0.01" value={item.procenat} onChange={e=>field(item.jmbg,"procenat",e.target.value)}/></label><label>Opština (predlog iz IRMS-a)<input maxLength={200} value={item.opstina??""} onChange={e=>field(item.jmbg,"opstina",e.target.value)}/></label><label>Poreska opština (provjerite)<input maxLength={200} value={item.poreskaOpstina??""} onChange={e=>field(item.jmbg,"poreskaOpstina",e.target.value)}/></label><label>Mjesto obavljanja rada (provjerite)<input maxLength={200} value={item.mjestoRada??""} onChange={e=>field(item.jmbg,"mjestoRada",e.target.value)}/></label></fieldset>)}
      <button className="primary-button" type="button" disabled={busy||!Object.keys(selected).length} onClick={importSelected}>{busy?"Provjeravam IRMS i uvozim…":`Uvezi izabrane (${Object.keys(selected).length})`}</button>
    </section>:<p>Za uvoz je potrebna otvorena godina i pravo dodavanja radnika.</p>}
    {message?<p role="status" className="admin-message">{message}</p>:null}
    <div className="admin-form"><label><span>Pretraga po imenu ili JMB-u</span><input value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}} autoComplete="off" maxLength={200}/></label></div>
    <p>{filtered.length} osoba / grupa u prikazu</p>
    <div className="table-wrap"><table className="admin-table">
      <thead><tr>{canImport?<th>Uvoz</th>:null}<th>JMB</th><th>Radnik kod nas</th><th>Ime na IRMS-u</th><th>Rezultat</th><th>IRMS status</th><th>Razlike i istorija</th></tr></thead>
      <tbody>{filtered.slice((current-1)*25,current*25).map(row=><tr key={row.key}>
        {canImport?<td>{eligible(row)?<input type="checkbox" aria-label={`Izaberi ${row.insured.find(r=>r.active)?.fullName}`} disabled={busy} checked={!!selected[row.jmbg]} onChange={()=>toggle(row)}/>:"—"}</td>:null}
        <td>{row.jmbg||"Nedostaje"}</td>
        <td>{row.locals.length?row.locals.map(w=><p key={w.id}>{w.ime} {w.prezime} · {w.aktivan&&w.zaposlen?"Aktivan":"Neaktivan"}</p>):"Nema radnika sa ovim JMB-om"}</td>
        <td>{[...new Set(row.insured.map(r=>r.fullName))].join(" / ")||"Nije pronađen"}</td>
        <td>{comparisonKinds[row.kind]}{row.matched&&row.kind==="terminated"?<p>Podudaranje po JMB-u postoji</p>:null}</td>
        <td>{row.insured.length?row.insured.some(r=>r.active)?"Aktivan":"Neaktivan":"Nije pronađen"}</td>
        <td>
          {row.differences.length?<ul>{row.differences.map(d=><li key={d.field}><strong>{d.field}</strong>: kod nas {d.local}; IRMS {d.remote}</li>)}</ul>:row.matched?<p>Nema razlika u jednoznačno uporedivim poljima.</p>:null}
          {row.notes.map(note=><p key={note}>{note}</p>)}
          {row.insured.length?<details><summary>Istorija osiguranja ({row.insured.length})</summary><ul>{row.insured.map(r=><li key={r.id}>{r.active?"Aktivno":"Neaktivno"} · {insuranceCalendarDate(r.startDate)||"—"} do {insuranceCalendarDate(r.endDate)||"—"} · Šifra {r.insuranceCode||"—"} · {r.weeklyHours||"—"} sati sedmično{r.termination?` · ${r.termination}`:""}</li>)}</ul></details>:null}
        </td>
      </tr>)}</tbody>
    </table></div>
    {!filtered.length?<p>Nema zapisa u izabranoj grupi i pretrazi.</p>:null}
    {pages>1?<div className="admin-actions"><button type="button" className="table-button" disabled={current===1} onClick={()=>setPage(current-1)}>Prethodna</button><span>Stranica {current} od {pages}</span><button type="button" className="table-button" disabled={current===pages} onClick={()=>setPage(current+1)}>Sljedeća</button></div>:null}
    <button type="button" className="table-button" disabled={busy} onClick={()=>{setSelected({});router.refresh();}}>Osvježi poređenje</button>
  </div>;
}
