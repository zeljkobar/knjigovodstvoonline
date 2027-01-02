import Link from "next/link";
import { requireAnyRole } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { readWorkContext } from "@/lib/work-context";
import { prisma } from "@/lib/prisma";
import { comparison, columns, keys } from "@/lib/chart-comparison";
import { decimal } from "@/lib/chart-allocation";
import { Allocate } from "@/components/chart/Allocate";
import { saveComparison } from "../actions";

export default async function Page({searchParams}:{searchParams:Promise<{izbor?:string;poruka?:string}>}) {
  const user=await requireAnyRole(["admin_agencije","korisnik_agencije"]);
  const {firmaId:company,poslovnaGodinaId:target}=await readWorkContext();
  const agency=user.agencija_id;
  if(!company||!agency||!target) return <p>Izaberite firmu i godinu.</p>;
  if(!await hasPermission(user,{firmaId:company,modul:"zavrsni_racun",akcija:"view"})) return <p>Nemate pravo pregleda.</p>;
  const current=await prisma.poslovnaGodina.findFirst({where:{id:target,firma_id:company,firma:{agencija_id:agency,is_deleted:false,aktivan:true}}});
  if(!current) return <p>Provjerite firmu i godinu.</p>;
  const previous=await prisma.poslovnaGodina.findFirst({where:{firma_id:company,godina:current.godina-1}});
  const canEdit=!current.zakljucena && await hasPermission(user,{firmaId:company,modul:"zavrsni_racun",akcija:"manage"});
  const {entries,pending}=previous?await comparison(prisma,{agency,company,year:previous.id},target):{entries:[],pending:[]};
  const {izbor,poruka}=await searchParams;
  entries.sort((a,b)=>Number(b.pending)-Number(a.pending)||a.source.sifra.localeCompare(b.source.sifra));
  return <div className="admin-stack">
    <header className="admin-header"><div><h2>Uporedna konta · {current.godina}</h2>
      <p>Za raspodjelu je ostalo {pending.length} konta. Izvorni nalozi ostaju sačuvani.</p></div>
      <Link href="/agencija/zavrsni-racun/obrasci">Obrasci završnog računa</Link></header>
    {poruka&&<p role="status">{poruka==="ok"?"Raspodjela je sačuvana.":"Provjerite iznose, važeća pravila i status poslovne godine."}</p>}
    {!entries.length&&<p>Nema proknjiženih iznosa iz prethodne godine koji prelaze u drugi plan.</p>}
    {entries.map(({source,map,token,initial,pending:missing,manual})=>{
      const key=source.plan+"-"+source.sifra;
      const hint=map.hint(source.sifra);
      return <section key={key} className="admin-panel">
        <h3>{source.sifra} · {source.naziv} → {missing?"Potrebna raspodjela":manual?"Ručna raspodjela":hint.code}</h3>
        <p>{hint.explanation}</p>
        {keys.filter(k=>source[k]).map(k=><p key={k}>{columns[k]} · {decimal(source[k])} €
          {initial?.[k]?.map(p=><span key={p.code}> · {p.code} ({p.amount} €)</span>)}</p>)}
        {canEdit && izbor!==key && <Link href={"?izbor="+key+"#raspodjela"}>Rasporedi</Link>}
        {canEdit && izbor===key && <form key={token} id="raspodjela" action={saveComparison}>
          <input type="hidden" name="godina" value={target}/><input type="hidden" name="firma" value={company}/>
          <input type="hidden" name="token" value={token}/>
          {keys.filter(k=>source[k]).map(k=><div key={k}><strong>{columns[k]} · {decimal(source[k])} €</strong>
            <Allocate name={k} hint={hint} total={source[k]} initial={initial?.[k]} accounts={map.accounts}/></div>)}
          <button className="primary-button">Potvrdi raspodjelu</button>
        </form>}
      </section>;
    })}
  </div>;
}
