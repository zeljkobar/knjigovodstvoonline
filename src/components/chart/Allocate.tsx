"use client";
import { useState } from "react";
import { allocation, decimal, type Part } from "@/lib/chart-allocation";
import type { Hint } from "@/lib/chart-mapping";

type Option = {code:string;name:string};
export function Allocate({name, total, hint, accounts, initial, single, change}:{
  name:string; total:number; hint:Hint; accounts:Option[]; initial?:Part[]; single?:boolean;
  change?:(parts:Part[])=>void;
}) {
  const [parts,set]=useState<Part[]>(initial ?? [{code:hint.code,amount:decimal(Math.abs(total))}]);
  function update(next:Part[]) { set(next); change?.(next); }
  if(hint.blocked) return <p role="alert">{hint.explanation} · Prvo podesite pravilo mapiranja.</p>;
  const allowed=hint.choices.length ? accounts.filter(a=>hint.choices.includes(a.code)) : accounts;
  return <div className="map-parts">
    <input type="hidden" name={name} value={JSON.stringify(parts)} />
    <small>{hint.explanation}</small>
    {parts.map((part,i)=><div key={i} style={{display:"flex",gap:6,flexWrap:"wrap",marginBlock:6}}>
      <select aria-label="Ciljno konto" style={{maxWidth:350}} required value={part.code}
        onChange={e=>update(parts.map((p,j)=>i===j?{...p,code:e.target.value}:p))}>
        <option value="">Izaberi konto</option>
        {allowed.map(a=><option key={a.code} value={a.code}>{a.code} · {a.name}</option>)}
      </select>
      <input aria-label="Iznos raspodjele" style={{width:115}} required inputMode="decimal" value={part.amount}
        readOnly={parts.length===1} onChange={e=>update(parts.map((p,j)=>i===j?{...p,amount:e.target.value}:p))}/>
      {parts.length>1&&<button type="button" className="table-button" onClick={()=>update(parts.length===2?
        [{code:parts[1-i].code,amount:decimal(Math.abs(total))}]:parts.filter((_,j)=>i!==j))}>Ukloni</button>}
    </div>)}
    {!single && parts.length<Math.min(allowed.length,100) && <button type="button" className="table-button"
      onClick={()=>update([...parts,{code:"",amount:""}])}>+ Podijeli iznos</button>}
    {!allocation(parts,total)&&<p role="status">Rasporedite tačno {decimal(Math.abs(total))} € na različita konta.</p>}
  </div>;
}
