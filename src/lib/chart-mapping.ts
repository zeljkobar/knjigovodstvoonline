import "server-only";
import { createHash } from "node:crypto";
import type { Prisma, PreslikavanjeKonta } from "@prisma/client";
import { mergeCompanyAccountPlan } from "./account-plan";
import { planIdFor } from "./chart-period";

type Db = Prisma.TransactionClient;
export type MappingScope = { agency?: string; firm?: string };
export type Hint = { code: string; choices: string[]; explanation: string; review: boolean; blocked:boolean };
export const fingerprint = (data: unknown) => createHash("sha256").update(JSON.stringify(data)).digest("hex");

export async function mappingData(db: Db, from: number, to: number, scope: MappingScope) {
  const { agency, firm } = scope;
  if (firm && (!agency || !await db.firma.findFirst({where:{id:firm,agencija_id:agency,is_deleted:false},select:{id:true}})))
    throw Error("Nedostupna firma.");
  const [rules, base, company, agencyRows, original, sourceOverrides] = await Promise.all([
    db.preslikavanjeKonta.findMany({where:{iz_plan_id:from,u_plan_id:to,aktivno:true,OR:[
      {agencija_id:null,firma_id:null},
      ...(agency?[{agencija_id:agency,firma_id:null}]:[]),
      ...(firm?[{agencija_id:agency,firma_id:firm}]:[])
    ]},orderBy:{id:"asc"}}),
    db.konto.findMany({where:{plan_id:to},orderBy:{sifra:"asc"}}),
    firm ? db.firmaKonto.findMany({where:{plan_id:to,firma_id:firm}}) : [],
    agency && !firm ? db.agencijaKonto.findMany({where:{plan_id:to,agencija_id:agency,naslijedi_globalno:false}}) : [],
    from===1 && to===2 ? db.konto.findMany({
      where:{plan_id:from,aktivan:true,tip_konta:"analiticko"},select:{sifra:true}
    }) : [],
    from!==1 || to!==2 ? [] : firm ? db.firmaKonto.findMany({
      where:{plan_id:from,firma_id:firm,override_type:{not:"BASE_LINK"}},select:{sifra:true}
    }) : agency ? db.agencijaKonto.findMany({
      where:{plan_id:from,agencija_id:agency,naslijedi_globalno:false},select:{sifra:true}
    }) : []
  ]);
  const effective = new Map<string, PreslikavanjeKonta>();
  const level = (r: PreslikavanjeKonta) => r.firma_id ? 2 : r.agencija_id ? 1 : 0;
  for (const rule of rules.sort((a,b)=>level(a)-level(b))) effective.set(rule.sifra,rule);
  const accounts = mergeCompanyAccountPlan(base,[...company,...agencyRows.map(a=>({...a,override_type:"AGENCY_LINK",napomena:null}))])
    .filter(a=>a.aktivan && a.tip_konta==="analiticko" && a.sifra.length>=4)
    .map(a=>({code:a.sifra,name:a.naziv,partner:a.analitika_obavezna,unit:a.koristi_radnu_jedinicu}));
  const usable = new Map(accounts.map(a=>[a.code,a]));
  // CG 2026 → 2027. Extra detail under an unchanged synthetic account should
  // not invalidate an existing exact match. FX accounts changed classification
  // even at the same number. Explicit mapping rules always take precedence.
  const existing = new Set(original.map(r=>r.sifra));
  const local = new Set([...sourceOverrides,...agencyRows,...company.filter(r=>r.override_type!=="BASE_LINK")].map(r=>r.sifra));
  const retained = new Set(base.filter(r=>existing.has(r.sifra) && !local.has(r.sifra) && r.sifra.length===4 &&
    !/^(563|663)/.test(r.sifra)).map(r=>r.sifra));
  const revision = fingerprint([from,to,rules,accounts,[...retained]]);
  function hint(source: string): Hint {
    const rule = effective.get(source) ?? effective.get(source.slice(0,3)) ?? effective.get(source.slice(0,2));
    const choices = rule ? accounts.filter(a=>rule.ciljevi.some(t=>t.length<4?a.code.startsWith(t):a.code===t)).map(a=>a.code) : [];
    // A specific local analytic code must not be silently collapsed into its parent.
    const exact = usable.has(source) ? source : "";
    let code = exact;
    if (rule) {
      code = rule.automatski ? (choices.includes(source) ? source : choices.length===1 ? choices[0] : "") : "";
    } else if (from!==to && source.length>=3) {
      const siblings=accounts.filter(a=>a.code.startsWith(source.slice(0,3)));
      if (siblings.length>1) {
        choices.push(...siblings.map(a=>a.code));
        if (!retained.has(source)) code="";
      }
    }
    return {code,choices,review:!code,blocked:!!rule&&!choices.length,explanation:rule ?
      [rule.vrsta,rule.ciljevi.join(", "),rule.opis].filter(Boolean).join(" · ") :
      code ? "Ista šifra · provjerite naziv" : "Provjerite ciljnu analitiku."};
  }
  return {from,to,effective,accounts,usable,hint,revision};
}

export async function openingMap(db:Db, agency:string, firm:string, date:Date, source?:number) {
  const to=await planIdFor(db,date);
  const from=source ?? await planIdFor(db,new Date(+date-86400000));
  return mappingData(db,from,to,{agency,firm});
}

export type ChartMap = Awaited<ReturnType<typeof mappingData>>;
export function permittedTarget(map:ChartMap, source:string, code:string) {
  const hint=map.hint(source);
  const rule=map.effective.get(source) ?? map.effective.get(source.slice(0,3)) ?? map.effective.get(source.slice(0,2));
  return map.usable.has(code) && (!rule || hint.choices.includes(code));
}

export async function transferMap(db:Db, agency:string, firm:string, to:number,
  sources:{firma_konto:{id:string;plan_id:number;analitika_obavezna:boolean}}[],
  lines:import("./opening-balance").OpeningBalanceLine[]) {
  const original=new Map(sources.map(s=>[s.firma_konto.id,s.firma_konto]));
  const ids=[...new Set(lines.map(l=>original.get(l.accountId)!.plan_id))].sort((a,b)=>a-b);
  const maps=await Promise.all(ids.map(id=>mappingData(db,id,to,{agency,firm})));
  const byId=new Map(maps.map(m=>[m.from,m]));
  const rows=lines.map(line=>{
    const account=original.get(line.accountId)!;
    const map=byId.get(account.plan_id)!;
    const single=!!line.partnerId && account.analitika_obavezna && /^[24]/.test(line.accountCode);
    const hint=map.hint(line.accountCode);
    return {line,map,single,hint,key:line.accountId+"/"+(line.partnerId??"-")};
  });
  const stable=rows.map(({key,line,single})=>({key,line,single})).sort((a,b)=>a.key.localeCompare(b.key));
  return {rows,revision:fingerprint([stable,maps.map(m=>m.revision)])};
}
