import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";
import { mappingData } from "@/lib/chart-mapping";
import { saveGlobalMapping, saveAgencyMapping, saveFirmMapping } from "@/app/admin/mapiranje-konta/actions";
import { EditDialog } from "@/app/agencija/podesavanja/EditDialog";
import type { PreslikavanjeKonta } from "@prisma/client";
import { SchemeReview } from "./SchemeReview";
import "./chart.css";

export type Params=Promise<{iz?:string;u?:string;nivo?:string;q?:string;poruka?:string}>;
export async function MappingPage({global,searchParams}:{global:boolean;searchParams:Params}) {
  const user=await requireRole(global?"admin":"admin_agencije");
  const agency=global?undefined:user.agencija_id??undefined;
  if(!global&&!agency) return null;
  const params=await searchParams;
  const level=global?"global":params.nivo==="company"?"company":"agency";
  const ctx=global?null:await readWorkContext();
  const firm=agency&&ctx?.firmaId?await prisma.firma.findFirst({where:{agencija_id:agency,id:ctx.firmaId,aktivan:true,is_deleted:false},select:{id:true,naziv:true}}):null;
  const plans=await prisma.kontniPlan.findMany({orderBy:{datum_od:{sort:"asc",nulls:"first"}}});
  const from=plans.find(p=>p.id===Number(params.iz))??plans[0];
  const to=plans.find(p=>p.id===Number(params.u))??plans.at(-1)!;
  const q=params.q?.slice(0,100).trim()??"";
  const action=global?saveGlobalMapping:level==="company"?saveFirmMapping:saveAgencyMapping;
  const map=from.id!==to.id && (level!=="company"||firm) ?
    await mappingData(prisma,from.id,to.id,{agency,firm:level==="company"?firm?.id:undefined}):null;
  const rows=Array.from(map?.effective.values()??[]).filter(r=>[r.sifra,r.naziv,r.opis,...r.ciljevi].join(" ").toLowerCase().includes(q.toLowerCase()))
    .sort((a,b)=>a.sifra.localeCompare(b.sifra));
  function editor(row?:PreslikavanjeKonta) {
    const own=row && (row.firma_id?"company":row.agencija_id?"agency":"global")===level;
    return <form action={action} className="plan-grid">
      <input type="hidden" name="iz" value={from.id}/><input type="hidden" name="u" value={to.id}/>
      <input type="hidden" name="verzija" value={map?.revision}/><input type="hidden" name="firma" value={firm?.id??""}/>
      <label>Izvorna šifra<input name="sifra" required readOnly={!!row} defaultValue={row?.sifra} pattern="[0-9]{2,16}"/></label>
      {!row&&<label>Naziv u izvoru<input name="naziv" maxLength={250}/></label>}
      <label>Ciljna konta<input name="ciljevi" required defaultValue={row?.ciljevi.join(", ")} placeholder="4300, 4350"/></label>
      <label>Način<select name="nacin" defaultValue={row?.automatski?"auto":"review"}>
        <option value="review">Ručna provjera</option><option value="auto">Automatski predlog</option></select></label>
      <label className="plan-name">Objašnjenje<textarea required name="opis" maxLength={900} defaultValue={row?.opis||row?.vrsta}/></label>
      <button className="primary-button" name="radnja" value="snimi">Sačuvaj</button>
      {own&&!row.stranica&&<button className="table-button" name="radnja" value="vrati" formNoValidate>Ukloni svoje pravilo</button>}
    </form>;
  }
  return <div className="admin-stack chart-register" key={[from.id,to.id,level,firm?.id,map?.revision].join("/")}>
    <header className="admin-header"><div><h1>Mapiranje kontnih planova</h1>
      <p>Prvo se provjerava puna šifra, zatim sintetika i grupa. Za istu šifru prednost ima firma, potom agencija.</p></div>
      <Link href={global?"/admin/kontni-plan":"/agencija/podesavanja/kontni-plan"}>Kontni plan</Link></header>
    {params.poruka&&<p className="admin-message" role="status">{params.poruka==="ok"?"Pravilo je sačuvano.":params.poruka==="staro"?"Pravila su promijenjena. Ponovite izbor.":"Provjerite kontekst i ciljne šifre. Za automatski predlog izaberite jedno aktivno analitičko konto."}</p>}
    <section className="admin-panel"><form className="plan-grid">
      {[["iz","Iz plana"],["u","U plan"]].map(([k,label])=><label key={k}>{label}<select name={k} defaultValue={k==="iz"?from.id:to.id}>
        {plans.map(p=><option key={p.id} value={p.id}>{p.naziv}</option>)}</select></label>)}
      {!global&&<label>Važi za<select name="nivo" defaultValue={level}><option value="agency">Agenciju</option><option value="company">{firm?.naziv??"Aktivnu firmu"}</option></select></label>}
      <label>Pretraga<input name="q" defaultValue={q} placeholder="Šifra ili naziv"/></label>
      <button className="primary-button">Prikaži</button>
    </form></section>
    {!map?<p>Izaberite različite planove i odgovarajuću firmu.</p>:<>
      <section className="admin-panel"><details><summary>Dodaj pravilo</summary>
        <p>Unesite ciljnu analitiku ili više šifara odvojenih zarezom. Sintetičko konto označava izbor njegove analitike. Pojedinačnu analitiku izvora možete posebno povezati.</p>
        {editor()}</details></section>
      {agency&&firm&&level==="company"&&<SchemeReview agency={agency} firm={firm.id} map={map} />}
      <section className="admin-panel"><h2>{from.naziv} → {to.naziv} · {rows.length} pravila</h2>
        <div className="table-wrap"><table className="admin-table"><thead><tr><th>Izvor</th><th>Cilj</th><th>Promjena i obrazloženje</th><th>Potvrda</th><th>Nivo</th><th>Radnja</th></tr></thead>
        <tbody>{rows.map(r=><tr key={r.id} data-code={r.sifra}><td><strong>{r.sifra}</strong> {r.naziv}</td>
          <td>{r.ciljevi.join(", ")||"Ukinuto"}</td><td><strong>{r.vrsta}</strong>{r.stranica&&" · Prilog 2, str. "+r.stranica}<small>{r.opis}</small></td>
          <td>{r.automatski?"Predlog":"Ručni izbor"}</td><td>{r.firma_id?"Firma":r.agencija_id?"Agencija":"Globalno"}</td>
          <td><EditDialog title={"Poveži "+r.sifra}>{editor(r)}</EditDialog></td></tr>)}</tbody></table></div>
        {!rows.length&&<p>Nema posebnog pravila. Provjerite podudaranje šifre i namjene.</p>}
      </section></>}
  </div>;
}
