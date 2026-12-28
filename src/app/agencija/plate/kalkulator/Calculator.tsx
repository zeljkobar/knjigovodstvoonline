"use client";

import { useState } from "react";
import { simulate, simulationIssues, type SimulationField, simulationTotals, parseSalary, type Comparison, type Models, type Scenario, type Strategy } from "@/lib/payroll-simulation";
import { authorizeSimulationExport } from "./actions";
import s from "./calculator.module.css";

const tabs = ["Pojedinačni obračun","Simulacija za firmu","Poređenje modela"];
const directions = { net:"Neto", gross:"Bruto 1", cost:"Bruto 2", coefficient:"Koeficijent" };
const levels = {1:"I – II",3:"III – IV",5:"V",6:"VI i viši"};
const format = new Intl.NumberFormat("de-DE",{minimumFractionDigits:2,maximumFractionDigits:2});
const euro = (value:number) => format.format(value/100)+" €";
const delta = (value:number) => (value>0?"+":"")+euro(value);
const fields: [keyof Comparison["old"],string][] = [
  ["base","Osnovna zarada"],["special","Posebni dio"],["bonus","Minuli rad"],["supplement","Doplata do minimuma (bruto)"],
  ["grossAmountCents","Bruto 1"],["personalIncomeTaxCents","Porez na dohodak"],["employeePioCents","PIO zaposlenog"],
  ["employeeUnemploymentCents","Nezaposlenost zaposlenog"],["netAmountCents","Neto zarada"],
  ["employerUnemploymentCents","Nezaposlenost poslodavca"],["laborFundCents","Fond rada"],["unionCents","Sindikat"],
  ["chamberCents","Privredna komora"],["surtaxCents","Prirez poslodavca"],["totalCostCents","Bruto 2 · ukupan trošak"]
];
type EmployeeScenario = Scenario & {
  employeeUrl: string | null;
  jobName?: string;
  jobInactive: boolean;
  jobUrl: string | null;
  companyUrl: string | null;
};

type Props = {company:string; scope:string; place:string; staff:EmployeeScenario[]; models:Models; canExport:boolean};
type Row = {data:Scenario; result:Comparison|null};

function rowIssues(models: Models, data: Scenario, employee?: EmployeeScenario) {
  return simulationIssues(models, data).map(({field, message}) => {
    let href: string | null = null;
    let label = "Dopuni u simulaciji";
    // An invalid trial edit should lead back to the simulation, never to a valid saved record.
    if (employee && field !== "newValue" && field !== "coefficientValue" && employee[field] === data[field]) {
      const edit = (id: string) => employee.employeeUrl && employee.employeeUrl + "#" + id;
      if (field === "level" && employee.jobName) {
        message = `Za radno mjesto „${employee.jobName}“ nedostaje nivo kvalifikacije važeći 1. 1. 2027.`;
        href = employee.jobUrl;
        label = "Dopuni nivo i datum važenja";
      } else if (field === "level") {
        message = employee.jobInactive ? "Radno mjesto je neaktivno." : "Zaposlenom nije dodijeljeno radno mjesto iz šifarnika.";
        href = edit("radno-mjesto");
        label = "Izaberi radno mjesto";
      } else if (field === "place") {
        message = "Za opštinu firme nije pronađena važeća stopa prireza.";
        href = employee.companyUrl;
        label = "Provjeri opštinu firme";
      } else if (field === "share" || field === "years") {
        href = edit(field === "share" ? "radno-vrijeme" : "minuli_rad_godina");
        label = field === "share" ? "Uredi radno vrijeme" : "Uredi staž";
      } else if (field === "value" && data.mode === employee.mode && data.mode !== "cost") {
        href = edit({net:"neto_iznos", gross:"bruto_iznos", coefficient:"koeficijent_slozenosti"}[data.mode]);
        label = "Dopuni podatke za obračun";
      }
    }
    return { field, message, href, label: href ? label : "Dopuni u simulaciji" };
  });
}

function Breakdown({result}:{result:Comparison}) {
  return <div className="table-wrap"><table><thead><tr>
    <th>Mjesečni obračun</th><th>2026.</th><th>Euro model</th><th>Razlika</th>
  </tr></thead><tbody>{fields.map(([key,label],i)=>{
    const a=result.old[key], b=result.next[key];
    if (i<4 && !a && !b) return null;
    return <tr key={key} className={[4,8,14].includes(i)?s.strong:""}>
      <td>{label}</td><td>{euro(a)}</td><td>{euro(b)}</td><td>{delta(b-a)}</td>
    </tr>;
  })}</tbody></table></div>;
}

function Summary({rows,annual}:{rows:Row[];annual:boolean}) {
  const t=simulationTotals(rows);
  const items = [
    ["Neto zaposlenih", t.net, t.newNet],
    ["Trošak poslodavca", t.cost, t.newCost],
    ["Razlika troška",0,t.newCost-t.cost]
  ] as const;
  const n=annual?12:1;
  return <div className={s.cards}>{items.map(([label,a,b],i)=><section className="admin-panel" key={label}>
    <span>{label} · {annual?"godišnje":"mjesečno"}</span>
    <strong>{i===2?delta(b*n):euro(b*n)}</strong>
    <small>{i===2 ? "Obuhvaćeno zaposlenih · "+t.count : "2026. · "+euro(a*n)}</small>
  </section>)}</div>;
}

export default function Calculator({company,scope,place,staff,models,canExport}:Props) {
  const initial:Scenario={name:"Pojedinačni obračun",mode:"net",value:"600,00",level:3,years:0,count:1,share:100,place};
  const [tab,setTab]=useState(0);
  const [data,setData]=useState(initial);
  const [entry,setEntry]=useState<"old"|"new"|"both">("old");
  const [second,setSecond]=useState("1250,00");
  const [strategy,setStrategy]=useState<Strategy>("cost");
  const [values,setValues]=useState(["90","100"]);
  const [people,setPeople]=useState<Scenario[]>(staff);
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [annual,setAnnual]=useState(false);
  const [detail,setDetail]=useState<number|null>(null);
  const places=Object.keys(models[1].places).filter(p=>p in models[0].places);
  const coefficient=data.mode==="coefficient";
  const one=simulate(models,data,strategy,entry,second,values.map(x=>parseSalary(x)??0));
  const rows=tab===0?[{data,result:one}]:people.map(person=>({data:person,result:simulate(models,person,strategy)}));
  const totals=simulationTotals(rows);
  function update(patch:Partial<Scenario>,i?:number) {
    if(i===undefined) setData({...data,...patch});
    else setPeople(people.map((p,index)=>index===i?{...p,...patch}:p));
  }
  function focusInput(index:number,field:SimulationField) {
    setTab(1);
    requestAnimationFrame(() => document.getElementById(`sim-${index}-${field}`)?.focus());
  }
  function location(person:Scenario,i?:number) {
    return <select id={`sim-${i}-place`} aria-label={"Opština · "+person.name} value={person.place} onChange={e=>update({place:e.target.value},i)}>
      <option value="">Izaberi opštinu</option>{places.map(p=><option key={p} value={p}>{p} · {Math.round(models[1].places[p]*100)}%</option>)}
    </select>;
  }
  function level(person:Scenario,i?:number) {
    return <select id={`sim-${i}-level`} aria-label={"Nivo · "+person.name} value={person.level>=6?6:person.level===5?5:person.level>=3?3:person.level?1:0}
      onChange={e=>update({level:Number(e.target.value)},i)}>
      <option value={0}>Izaberi nivo</option>{Object.entries(levels).map(([k,label])=><option key={k} value={k}>{label}</option>)}
    </select>;
  }
  async function download() {
    setBusy(true);setNotice("");
    try {
      if(!await authorizeSimulationExport(scope)) return setNotice("Provjerite izbor firme i pravo izvoza.");
      const {utils,writeFile}=await import("xlsx");
      const sheet=utils.aoa_to_sheet([
        ["Simulacija zarada",company,"Euro model · nepotvrđeni doprinosi"],
        ["Ime","Opština","Nivo","Broj","Neto 2026","Neto 2027","Razlika neta","Trošak 2026","Trošak 2027","Razlika troška","Razlika troška godišnje"],
        ...rows.map(({data:d,result:r},i)=>[d.name,d.place,d.level,d.count,...(r?[r.old.netAmountCents,r.next.netAmountCents,
          r.next.netAmountCents-r.old.netAmountCents,r.old.totalCostCents,r.next.totalCostCents,r.next.totalCostCents-r.old.totalCostCents,
          12*(r.next.totalCostCents-r.old.totalCostCents)].map(v=>v*d.count/100):[rowIssues(models,d,staff[i]).map(issue=>issue.message).join(" ")])]),
        ["Ukupno","","",totals.count,...[totals.net,totals.newNet,totals.newNet-totals.net,totals.cost,totals.newCost,
          totals.newCost-totals.cost,12*(totals.newCost-totals.cost)].map(v=>v/100)],
        ["Redovi izvan zbira",totals.missing],["Godišnja projekcija obuhvata 12 jednakih mjeseci."]
      ]);
      sheet["!cols"]=[{wch:36},...Array(10).fill({wch:21})];
      const book=utils.book_new();
      utils.book_append_sheet(book,sheet,"Poređenje");
      const details=utils.aoa_to_sheet([["Ime","Model",...fields.map(f=>f[1])],
        ...rows.flatMap(({data:d,result:r})=>r?[r.old,r.next].map((model,i)=>[d.name,i+2026,...fields.map(([k])=>model[k]/100)]):[])]);
      details["!cols"]=Array(fields.length+2).fill({wch:26});
      utils.book_append_sheet(book,details,"Po zaposlenom");
      writeFile(book,"Simulacija-zarada-2026-2027.xlsx");
    } catch {setNotice("Izvoz nije uspio. Pokušajte ponovo.");} finally {setBusy(false);}
  }
  return <div className={"admin-stack "+s.calc}>
    <header className="admin-header"><div><h2>Kalkulator zarada</h2>
      <p>{company} · decembar 2026. i januar 2027.</p></div>
      {canExport&&<button className="secondary-button" disabled={busy || !totals.count} onClick={download}>{busy?"Priprema…":"Preuzmi Excel"}</button>}
    </header>
    <div className={s.bar}><div className={s.tabs}>{tabs.map((t,i)=>
      <button key={t} aria-pressed={tab===i} onClick={()=>{setTab(i);setNotice("");}}>{t}</button>)}</div>
      {(tab!==0 || (entry!=="both"&&!coefficient))&&<select aria-label="Uslov poređenja" value={strategy} onChange={e=>setStrategy(e.target.value as Strategy)}>
        <option value="cost">Isti trošak poslodavca</option><option value="gross">Isti bruto 1</option>
      </select>}
    </div>
    <div className={s.note}>Probni obračun · Euro model koristi 0% za PIO i nezaposlenost dok se čeka potvrda propisa. Izmjene važe samo u kalkulatoru.</div>
    {notice&&<p role="alert">{notice}</p>}
    {!tab?<div className={s.split}>
      <section className="admin-panel">
        <h3>Parametri zarade</h3>
        <div className={s.inputs} onKeyDown={e=>{
          if(e.key==="Enter"&&!e.nativeEvent.isComposing){
            e.preventDefault();const controls=Array.from(e.currentTarget.querySelectorAll<HTMLElement>("input, select"));
            controls[controls.indexOf(e.target as HTMLElement)+1]?.focus();
          }
        }}>
          <label>Obračun iz<select value={data.mode} onChange={e=>update({mode:e.target.value as Scenario["mode"],value:e.target.value==="coefficient"?"5":"600,00"})}>
            {Object.entries(directions).map(([v,t])=><option key={v} value={v}>{t}</option>)}
          </select></label>
          {!coefficient&&<label>Unosim<select value={entry} onChange={e=>setEntry(e.target.value as typeof entry)}>
            <option value="old">Staru zaradu</option><option value="new">Novu zaradu</option><option value="both">Obje zarade</option></select></label>}
          <label>{coefficient?"Koeficijent složenosti":entry==="new"?"Iznos 2027. (€)":"Iznos 2026. (€)"}
            <input inputMode="decimal" value={data.value} onChange={e=>update({value:e.target.value})}/></label>
          {entry==="both"&&!coefficient&&<label>Iznos 2027. (€)<input inputMode="decimal" value={second} onChange={e=>setSecond(e.target.value)}/></label>}
          {coefficient&&<><label>Godine staža<input type="number" min="0" max="80" value={data.years} onChange={e=>update({years:Number(e.target.value)})}/></label>
            {values.map((v,i)=><label key={i}>Vrijednost {2026+i}. (€)<input inputMode="decimal" value={v} onChange={e=>setValues(values.map((old,k)=>i===k?e.target.value:old))}/></label>)}</>}
          <label>Nivo radnog mjesta{level(data)}</label>
          <label className={s.wide}>Opština prireza{location(data)}</label>
        </div>
        {one&&<p className={s.hint}>Minimalni neto za 2027. <b>{euro(one.next.minimum)}</b></p>}
        {one&&one.next.supplement>0&&<p>Primijenjen je minimum. Trošak može premašiti zadati iznos.</p>}
        {one&&one.next.netAmountCents<one.next.minimum&&<p role="alert">Unesena zarada je ispod minimuma za 2027.</p>}
        {one&&data.mode==="cost"&&<p>Prikazan je najveći bruto koji staje u zadati trošak, prije eventualne doplate.</p>}
      </section>
      <section className="admin-panel">{one?<Breakdown result={one}/>:<div role="status">{simulationIssues(models,data,entry,second,values.map(x=>parseSalary(x)??0))
          .map(issue=><p key={issue.field}>{issue.message}</p>)}</div>}</section>
    </div>:<>
      {tab===2&&<div className={s.tabs}>{["Mjesečno","Godišnje"].map((t,i)=><button key={t} aria-pressed={annual===!!i} onClick={()=>setAnnual(!!i)}>{t}</button>)}</div>}
      <Summary rows={rows} annual={tab===2&&annual}/>
      <section className="admin-panel">
        <div className="panel-header"><h3>{tab===1?"Aktivni zaposleni":"Razlike po zaposlenom"}</h3>
          {tab===1&&<div className="button-row"><button className="secondary-button" onClick={()=>{setPeople(staff);setDetail(null);}}>Vrati podatke firme</button>
          <button className="primary-button" onClick={()=>setPeople([...people,{...initial,name:"Probni unos "+(people.length+1)}])}>+ Dodaj probni unos</button></div>}
        </div>
        <p className={s.hint}>{tab===1?"Provjerite iznose, staž i nivo radnog mjesta. Koeficijent se preračunava uz 90 € i 100 €. Zaštita radnog mjesta i naknade provjeravaju se u redovnom obračunu.":annual?"Projekcija za 12 jednakih mjeseci.":"Poređenje koristi zaposlene iz simulacije za firmu."}</p>
        {!!totals.missing&&<p className={s.hint} role="status">Izostavljeno iz zbira · {totals.missing}. Nakon čuvanja podataka u drugoj kartici osvježite kalkulator. Osvježavanje briše probne izmjene.</p>}
        {!people.length?<p className="empty-state">Nema aktivnih zaposlenih. Dodajte probni unos u simulaciji.</p>:
        <div className="table-wrap"><table><thead><tr><th>Zaposleni</th>{tab===1?<><th>Osnov i iznos</th><th>Opština i nivo</th><th>Staž / rad (%)</th></>:<><th>Neto 2026.</th><th>Trošak 2026.</th></>}
          <th>Neto 2027.</th><th>Trošak 2027.</th><th>Δ neto</th><th>Δ trošak</th></tr></thead>
          <tbody>{rows.map(({data:p,result:r},i)=>{
            const n=tab===2&&annual?12:1;
            const issues = r ? [] : rowIssues(models,p,staff[i]);
            return <tr key={i}><td>{r ? <button className="table-button" aria-expanded={detail===i} onClick={()=>setDetail(detail===i?null:i)}>{p.name}</button> : <strong>{p.name}</strong>}
              {tab===1&&i>=staff.length&&<button className="table-button" onClick={()=>{setDetail(null);setPeople(people.filter((_,k)=>k!==i));}}>Ukloni</button>}</td>
              {tab===1&&<>
                <td><select aria-label={"Osnov · "+p.name} value={p.mode} onChange={e=>update({mode:e.target.value as Scenario["mode"],value:""},i)}>
                  {Object.entries(directions).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
                  <input id={`sim-${i}-value`} aria-label={"Iznos · "+p.name} inputMode="decimal" value={p.value} onChange={e=>update({value:e.target.value},i)}/></td>
                <td>{location(p,i)}{level(p,i)}</td>
                <td><input id={`sim-${i}-years`} type="number" aria-label={"Staž · "+p.name} min="0" max="80" value={p.years} onChange={e=>update({years:+e.target.value,seniority:true},i)}/>
                  <input id={`sim-${i}-share`} type="number" aria-label={"Radno vrijeme · "+p.name} min="1" max="100" value={p.share} onChange={e=>update({share:+e.target.value,seniority:!!p.seniority},i)}/></td>
              </>}
              {!r?<td colSpan={tab===1?4:6}>
                <ul className={s.issues} aria-label={`Nedostaju podaci za ${p.name}`}>
                  {issues.map(issue=><li key={issue.field}>
                    <span>{issue.message}</span>
                    {issue.href ? <a href={issue.href} target="_blank" rel="noopener noreferrer"
                      aria-label={`${issue.label} · ${p.name} (nova kartica)`}>{issue.label} ↗</a>
                    : <button type="button" onClick={()=>focusInput(i,issue.field)}>{issue.label}</button>}
                  </li>)}
                </ul>
              </td>:<>
               {tab===2&&<><td>{euro(r.old.netAmountCents*n)}</td><td>{euro(r.old.totalCostCents*n)}</td></>}
               <td>{euro(r.next.netAmountCents*n)}</td><td>{euro(r.next.totalCostCents*n)}</td>
               <td>{delta((r.next.netAmountCents-r.old.netAmountCents)*n)}</td><td>{delta((r.next.totalCostCents-r.old.totalCostCents)*n)}</td></>}
            </tr>;
          })}</tbody></table></div>}
        {detail!==null && rows[detail]?.result && <><h3>{rows[detail].data.name}</h3><Breakdown result={rows[detail].result!}/></>}
      </section>
    </>}
  </div>;
}
