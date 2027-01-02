import "server-only";
import type { Prisma } from "@prisma/client";
import { ledgerTotals } from "./ledger-totals";
import { planIdFor } from "./chart-period";
import { mappingData, fingerprint, permittedTarget, type ChartMap } from "./chart-mapping";
import { allocation, decimal, type SplitMap } from "./chart-allocation";

export const columns = {
  pocetnoDuguje:"Početno duguje", pocetnoPotrazuje:"Početno potražuje",
  duguje:"Promet duguje", potrazuje:"Promet potražuje",
  krajD:"Zaključni nalog duguje", krajP:"Zaključni nalog potražuje"
};
export const keys=Object.keys(columns) as (keyof typeof columns)[];
type Source={sifra:string;naziv:string;plan:number} & Record<keyof typeof columns,number>;
type Entry={source:Source;map:ChartMap;version:string;token:string;initial?:SplitMap;manual:boolean;pending:boolean};
function empty(sifra:string,naziv:string,plan:number):Source {
  return {sifra,naziv,plan,pocetnoDuguje:0,pocetnoPotrazuje:0,duguje:0,potrazuje:0,krajD:0,krajP:0};
}

export function validateComparison(source:Source,map:ChartMap,input:unknown) {
  if(!input || typeof input!=="object" || Array.isArray(input)) return null;
  const result:SplitMap={};
  for(const key of keys) {
    if(!source[key]) continue;
    const parts=allocation((input as SplitMap)[key],source[key]);
    if(!parts || parts.some(p=>!permittedTarget(map,source.sifra,p.code))) return null;
    result[key]=parts.map(p=>({code:p.code,amount:decimal(Math.abs(p.cents))}));
  }
  return result;
}

// Keep the closing journal separate. Only the balance sheet includes it.
export async function comparison(db:Prisma.TransactionClient,
  scope:{agency:string;company:string;year:string},targetYear:string) {
  const {agency,company:firm}=scope;
  const rows=await ledgerTotals({...scope,splitPlans:true},db);
  const sources=new Map<string,Source>();
  for(const r of rows) {
    const id=r.plan_id+"/"+r.sifra;
    const src=sources.get(id)??empty(r.sifra,r.naziv,r.plan_id!);
    src.pocetnoDuguje+=r.pocetnoDuguje;
    src.pocetnoPotrazuje+=r.pocetnoPotrazuje;
    src[r.closing?"krajD":"duguje"]+=r.duguje;
    src[r.closing?"krajP":"potrazuje"]+=r.potrazuje;
    sources.set(id,src);
  }
  const to=await planIdFor(db,targetYear);
  const plans=[...new Set(rows.map(r=>r.plan_id!).filter(id=>id!==to))];
  const maps=await Promise.all(plans.map(id=>mappingData(db,id,to,{agency,firm})));
  const saved=plans.length?await db.uporednaRaspodjela.findMany({where:{
    agencija_id:agency,firma_id:firm,poslovna_godina_id:targetYear,u_plan_id:to,iz_plan_id:{in:plans}
  }}):[];
  const totals=new Map<string,Source>();
  const entries:Entry[]=[];
  const pending:string[]=[];
  function add(code:string,name:string,key:keyof typeof columns,cents:number) {
    const row=totals.get(code)??empty(code,name,to);
    row[key]+=cents;
    if(!Number.isSafeInteger(row[key])) throw Error("BRUTO_IZNOS");
    totals.set(code,row);
  }
  for(const source of sources.values()) {
    if(!keys.some(k=>source[k])) continue;
    const code=source.sifra;
    if(source.plan===to) {
      for(const key of keys) add(code,source.naziv,key,source[key]);
      continue;
    }
    const map=maps.find(m=>m.from===source.plan)!;
    const hint=map.hint(code);
    const prev=saved.find(r=>r.iz_plan_id===source.plan && r.sifra===code);
    const version=fingerprint([scope,targetYear,to,source,hint,hint.choices.map(c=>map.usable.get(c)),map.usable.get(hint.code)]);
    const token=fingerprint([version,map.revision,prev?.updated_at,prev?.raspodjela]);
    const initial=prev?.verzija===version?validateComparison(source,map,prev.raspodjela)??undefined:undefined;
    const unresolved=!initial && (!!prev||!hint.code);
    entries.push({source,map,version,token,initial,manual:!!prev,pending:unresolved});
    if(unresolved) { pending.push(code); continue; }
    for(const key of keys) {
      if(!source[key]) continue;
      const parts=initial?allocation(initial[key],source[key])!:[{code:hint.code,cents:source[key]}];
      for(const p of parts) add(p.code,map.usable.get(p.code)!.name,key,p.cents);
    }
  }
  return {entries,pending,totals:[...totals.values()]};
}

export async function comparativeTotals(db:Prisma.TransactionClient,
  scope:{agency:string;company:string;year:string;excludeFinal:boolean},targetYear:string) {
  const {agency,company,year,excludeFinal}=scope;
  const {pending,totals}=await comparison(db,{agency,company,year},targetYear);
  return {pending,totals:totals.map(r=>({...r,duguje:r.duguje+(excludeFinal?0:r.krajD),potrazuje:r.potrazuje+(excludeFinal?0:r.krajP)}))};
}
