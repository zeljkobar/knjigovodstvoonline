import Link from "next/link";
import type { KontniPlan } from "@prisma/client";
import { chartPaths, chartRevision, levelNames, scheduleRevision, type ChartRow, type Level } from "@/lib/chart-management";
import { workPlanId } from "@/lib/chart-period";
import { prisma } from "@/lib/prisma";
import { EditDialog } from "@/app/agencija/podesavanja/EditDialog";
import { saveSchedule } from "@/app/admin/kontni-plan/actions";
import "./chart.css";

export type ChartParams = { plan?: string; q?: string; poruka?: string; strana?: string; firma?: string };
type Firm = { id:string; naziv:string; pib:string|null };
type Props = { level:Level; params:ChartParams; agency?:string; firms?:Firm[]; selected?:Firm; action:(form:FormData)=>Promise<void> };
const titles = { global:"Globalni kontni plan", agency:"Kontni plan agencije", company:"Kontni plan firme" };
const info = {
  global:"Agencije nasljeđuju ovaj plan dok ne sačuvaju svoje izmjene.",
  agency:"Izmjene važe samo za ovu agenciju i njene firme koje nemaju svoju verziju konta.",
  company:"Izmjene važe samo za izabranu firmu. Vraćanjem na naslijeđeni plan ponovo pratite izmjene agencije."
};
const messages: Record<string,string> = {
  sacuvano:"Izmjene su sačuvane.", prava:"Nemate pravo na ovu izmjenu.", plan:"Izaberite postojeći plan.",
  duplikat:"Šifra već postoji. Koristite Izmijeni.", staro:"Konto ili period je promijenjen. Ponovo pregledajte podatke.",
  podaci:"Provjerite naziv i brojčanu šifru konta.", tip:"Analitičko konto mora imati najmanje četiri cifre.",
  roditelj:"Roditelj mora biti postojeće sintetičko konto čija je šifra početak nove šifre.",
  koriscen:"Konto već ima stavke i ne može promijeniti tip.",
  datum:"Provjerite naziv i datume. Periodi moraju biti uzastopni, bez praznina i preklapanja.",
  istorija:"Promjena bi izmijenila plan već unesenih naloga. Datumi su ostali nepromijenjeni."
};
const iso = (d:Date|null) => d?.toISOString().slice(0,10) ?? "";
const period = (p:KontniPlan) => [p.datum_od ? "od "+iso(p.datum_od).split("-").reverse().join(".") : "",
  p.datum_do ? "do "+iso(p.datum_do).split("-").reverse().join(".") : ""].filter(Boolean).join(" ");

function Schedule({ plans, plan }: { plans:KontniPlan[]; plan:KontniPlan }) {
  const hidden = <><input type="hidden" name="raspored" value={scheduleRevision(plans)} />
    <input type="hidden" name="plan" value={plan.id}/></>;
  return <section className="admin-panel plan-schedule">
    <details><summary>Periodi važenja</summary>
      <p className="muted-text">Oba datuma ulaze u period. Prvi plan nema početni datum, a posljednji nema završni.</p>
      <form action={saveSchedule}>{hidden}
        {plans.map((p,i)=><div className="plan-grid" key={p.id}><strong>{p.naziv}</strong>
          <label>Važi od<input type="date" name={"od_"+p.id} defaultValue={iso(p.datum_od)} disabled={i===0} required={i!==0}/></label>
          <label>Važi do<input type="date" name={"do_"+p.id} defaultValue={iso(p.datum_do)} disabled={i===plans.length-1} required={i!==plans.length-1}/></label>
        </div>)}
        <button className="primary-button" name="radnja" value="periodi">Sačuvaj periode</button>
      </form>
    </details>
    <details><summary>Novi plan iz kopije</summary>
      <p className="muted-text">Kopiraju se samo globalna konta iz plana {plan.naziv}. Prethodni period se završava dan prije početka novog plana.</p>
      <form action={saveSchedule} className="plan-grid">{hidden}
        <label>Naziv plana<input required name="naziv" maxLength={100}/></label>
        <label>Važi od<input required name="od" type="date"/></label>
        <button className="primary-button" name="radnja" value="kopija">Kreiraj plan</button>
      </form>
    </details>
  </section>;
}

function Fields({row,company}:{row?:ChartRow;company:boolean}) {
  return <>
    {!row && <label>Šifra<input required name="sifra" inputMode="numeric" pattern="[0-9]{1,16}" placeholder="npr. 2431"/></label>}
    <label className="plan-name">Naziv<input required name="naziv" maxLength={500} defaultValue={row?.naziv}/></label>
    <label>Tip<select name="tip_konta" defaultValue={row?.tip_konta ?? "analiticko"}>
      <option value="analiticko">Analitičko</option><option value="sinteticko">Sintetičko</option>
    </select></label>
    <label>Sintetičko konto<input name="sinteticki_konto" defaultValue={row?.sinteticki_konto ?? ""}/></label>
    <label>Normalni saldo<select name="normalni_saldo" defaultValue={row?.normalni_saldo ?? ""}>
      <option value="">{row?"Nije definisano":"Prema klasi"}</option><option value="D">Duguje</option><option value="P">Potražuje</option>
    </select></label>
    {company && <label>Napomena<input name="napomena" defaultValue={row && "napomena" in row ? row.napomena ?? "" : ""}/></label>}
    <label className="plan-check"><input name="analitika_obavezna" type="checkbox" defaultChecked={row?.analitika_obavezna}/>Obavezan partner</label>
    <label className="plan-check"><input name="koristi_radnu_jedinicu" type="checkbox" defaultChecked={row?.koristi_radnu_jedinicu}/>Radna jedinica</label>
    <button className="primary-button" type="submit" name="radnja" value={row?"izmjena":"novo"}>{row?"Sačuvaj":"Dodaj konto"}</button>
  </>;
}

export async function chartData({level,params,agency,selected}:Props) {
  const plans=await prisma.kontniPlan.findMany({orderBy:{datum_od:{sort:"asc",nulls:"first"}}});
  const requested=Number(params.plan) || await workPlanId(prisma);
  const current=plans.find(p=>p.id===requested);
  const plan=current ?? plans[0];
  const plan_id=plan.id;
  const [base,custom,local]=await Promise.all([
    prisma.konto.findMany({where:{plan_id}}),
    agency ? prisma.agencijaKonto.findMany({where:{plan_id,agencija_id:agency,naslijedi_globalno:false}}) : [],
    selected ? prisma.firmaKonto.findMany({where:{plan_id,firma_id:selected.id,override_type:{notIn:["BASE_LINK","AGENCY_LINK"]}}}) : []
  ]);
  const merged=new Map<string,{row:ChartRow;source:Level;reset:boolean}>();
  function add(rows:ChartRow[],source:Level) {
    for(const row of rows) merged.set(row.sifra,{row,source,reset:level===source && merged.has(row.sifra)});
  }
  add(base,"global"); add(custom,"agency"); add(local,"company");
  const q=params.q?.trim().slice(0,100) ?? "";
  const rows=[...merged.values()].filter(({row})=>row.sifra.includes(q)||row.naziv.toLowerCase().includes(q.toLowerCase()))
    .sort((a,b)=>a.row.sifra.localeCompare(b.row.sifra));
  return {plan,plans,rows,q};
}

export function Chart({props,data}:{props:Props;data:Awaited<ReturnType<typeof chartData>>|null}) {
  const {level,params,firms,selected,action}=props;
  const path=chartPaths[level];
  const msg=messages[params.poruka??""];
  const company=level==="company";
  const query=new URLSearchParams({plan:String(data?.plan.id??""),q:data?.q??""});
  if(selected)query.set("firma",selected.id);
  const count=data?.rows.length??0, pages=Math.max(1,Math.ceil(count/50));
  const page=Math.min(pages,Math.max(1,Math.floor(Number(params.strana)||1)));
  const shared=<>
    <input type="hidden" name="plan" value={data?.plan.id}/>
    <input type="hidden" name="strana" value={page}/>
    <input type="hidden" name="q" value={data?.q}/>
    {selected && <input type="hidden" name="firma_id" value={selected.id}/>}
  </>;
  const pager=<div className="plan-pager">
    {page>1&&<Link prefetch={false} href={path+"?"+query+"&strana="+(page-1)}>← Prethodna</Link>}
    <span>{page} / {pages}</span>
    {page<pages&&<Link prefetch={false} href={path+"?"+query+"&strana="+(page+1)}>Sljedeća →</Link>}
  </div>;
  return <div className="admin-stack chart-register" key={[selected?.id,data?.plan.id,page,data?.q].join("/")}>
    <header className="admin-header"><div><h1>{titles[level]}</h1><p className="muted-text">{info[level]}</p></div>
      <Link className="table-link" href={level==="global"?"/admin/mapiranje-konta":"/agencija/podesavanja/mapiranje-konta"+(company?"?nivo=company":"")}>Mapiranje konta</Link>
      {level==="agency"&&<Link className="table-link" href={chartPaths.company+"?plan="+data?.plan.id}>Kontni plan firme</Link>}
    </header>
    {msg&&<p className="admin-message" role="status">{msg}</p>}
    <section className="admin-panel">
      <form className="plan-grid" action={path}>
        {firms&&<label>Firma<select name="firma" required defaultValue={selected?.id??""}>
          <option value="">Izaberite firmu</option>{firms.map(f=><option key={f.id} value={f.id}>{f.naziv}{f.pib?" ("+f.pib+")":""}</option>)}
        </select></label>}
        {data&&<label>Kontni plan<select name="plan" defaultValue={data.plan.id}>
          {data.plans.map(p=><option key={p.id} value={p.id}>{p.naziv} · {period(p)}</option>)}
        </select></label>}
        <label>Pretraga<input type="search" name="q" placeholder="Šifra ili naziv" defaultValue={data?.q}/></label>
        <button className="primary-button">Prikaži</button>
      </form>
    </section>
    {data&&<>
      {level==="global"&&<Schedule plans={data.plans} plan={data.plan}/>}
      <section className="admin-panel"><details><summary>Dodaj konto · {data.plan.naziv}</summary>
        <form action={action} className="plan-grid">{shared}<Fields company={company}/></form>
      </details></section>
      <section className="admin-panel">
        <div className="panel-header"><h3>{data.plan.naziv} · {count} konta</h3>{pager}</div>
        <div className="table-wrap"><table><thead><tr><th>Šifra</th><th>Naziv i tip</th>
          {level!=="global"&&<th>Izvor</th>}<th>Saldo</th><th>Status</th><th>Radnje</th></tr></thead>
          <tbody>{data.rows.map(({row,source,reset})=>{
            const fields=<>{shared}<input type="hidden" name="sifra" value={row.sifra}/>
              <input type="hidden" name="verzija" value={chartRevision(row)}/></>;
            return <tr key={chartRevision(row)} data-code={row.sifra}>
              <td><strong>{row.sifra}</strong></td>
              <td>{row.naziv}<small>{row.tip_konta==="analiticko"?"Analitičko":"Sintetičko"}
                {row.sinteticki_konto && " · "+row.sinteticki_konto}{row.analitika_obavezna&&" · Partner"}{row.koristi_radnu_jedinicu&&" · RJ"}</small></td>
              {level!=="global"&&<td>{levelNames[source]}</td>}
              <td>{row.normalni_saldo??"–"}</td><td>{row.aktivan?"Aktivno":"Neaktivno"}</td>
              <td><div className="plan-buttons"><EditDialog title={"Izmijeni konto "+row.sifra}>
                <form className="plan-grid" action={action}>{fields}<Fields row={row} company={company}/></form>
              </EditDialog>
              <form action={action}>{fields}<button className="table-button" name="radnja" value="status">{row.aktivan?"Deaktiviraj":"Aktiviraj"}</button>
                {reset&&<button className="table-button" name="radnja" value="vrati">Vrati naslijeđeno</button>}
              </form></div></td>
            </tr>;
          })}</tbody></table></div>
        {!count&&<p>Nema konta koja odgovaraju pretrazi.</p>}
        {pages>1&&pager}
      </section>
    </>}
  </div>;
}
