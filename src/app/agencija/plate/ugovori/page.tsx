import { hasPermission } from "@/lib/permissions";
import styles from "../employees.module.css";
import Link from "next/link";
import {prisma} from "@/lib/prisma";
import {getPlateContext,MissingPlateContext} from "../_shared";
import {saveEmploymentContract} from "./actions";
import { jobPositions } from "@/lib/job-positions";
import { contractMissingFields } from "@/lib/employment-contract-readiness";
import { NewContractForm } from "./NewContractForm";
const messages:Record<string,string>={sacuvano:"Ugovor je sačuvan.",prava:"Nemate pravo za ovu radnju.",podaci:"Provjerite broj, datum i zaposlenog. Datum ugovora mora biti u izabranoj poslovnoj godini.",zakljucano:"Godina ugovora ili izabrana godina je zaključana.",nedostaje:"Dopunite karticu zaposlenog: JMBG, adresu, opštinu, radno mjesto, mjesto rada, trajanje ugovora, datume, neto zaradu i radno vrijeme. Firma mora imati PIB, adresu i izvršnog direktora.",zastarjelo:"Ugovor je promijenjen. Osvježite stranicu.",status:"Potvrđeni i poništeni ugovori se ne mijenjaju.",broj:"Broj ugovora već postoji za ovu firmu."};
export default async function PayrollContractsPage({searchParams}:{searchParams?:Promise<{radnik?:string;ugovor?:string;poruka?:string}>}) {
 const c=await getPlateContext("view"),p=await searchParams;
 if(!c.firma||!c.godina||!c.user.agencija_id)return <MissingPlateContext title="Ugovori o radu"/>;
 if(!c.allowed)return <p>Nemate pravo pregleda plata.</p>;
 const where={agencija_id:c.user.agencija_id,firma_id:c.firma.id};
 const [workers,contracts,createAccess,updateAccess,deleteAccess,firm,jobs]=await Promise.all([
  prisma.plateRadnik.findMany({where:{...where,is_deleted:false},orderBy:[{prezime:"asc"},{ime:"asc"}]}),
  prisma.ugovorORadu.findMany({where,include:{radnik:{select:{ime:true,prezime:true}}},orderBy:{created_at:"desc"}}),
  hasPermission(c.user, { firmaId: c.firma.id, modul: "plate", akcija: "create" }),hasPermission(c.user, { firmaId: c.firma.id, modul: "plate", akcija: "update" }),hasPermission(c.user, { firmaId: c.firma.id, modul: "plate", akcija: "delete" }),
  prisma.firma.findFirst({where:{id:c.firma.id,agencija_id:c.user.agencija_id,is_deleted:false,aktivan:true},include:{odgovorna_lica:{where:{aktivan:true,is_deleted:false,uloga:"IZVRSNI_DIREKTOR"},orderBy:{primarno:"desc"}}}}),
  jobPositions(c.user.agencija_id)
 ]);
 const fields=<><input type="hidden" name="firma_id" defaultValue={c.firma.id}/><input type="hidden" name="godina_id" defaultValue={c.godina.id}/></>;
 if(!firm)return <p>Firma nije dostupna. Osvježite radni kontekst.</p>;
 const jobsById = new Map(jobs.map(job => [job.id, job]));
 const readiness=workers.map(w=>({id:w.id,label:`${w.prezime} ${w.ime}`,missing:contractMissingFields(w,firm,firm.odgovorna_lica[0]?.ime_prezime,w.radno_mjesto_id ? jobsById.get(w.radno_mjesto_id) : undefined).worker}));
 const companyMissing=contractMissingFields({jmbg:null,adresa:null,opstina:null,mjesto_rada:null,datum_pocetka:null,tip_ugovora:null,ugovoreni_istek:null,vrsta_radnog_vremena:null,neto_iznos_cent:0},firm,firm.odgovorna_lica[0]?.ime_prezime,null).company;
 return <div className={`admin-stack ${styles.page}`}><header className="admin-header"><div><h1>Ugovori o radu</h1><p>{c.firma.naziv} · {c.godina.godina}</p></div></header>
 {p?.poruka&&messages[p.poruka]?<p role="status" className="admin-message">{p.poruka==="nedostaje"?"Nacrt nije sačuvan. Ispod su označeni podaci koje treba dopuniti za izabranog zaposlenog i firmu.":messages[p.poruka]}</p>:null}
 <p className="muted-text">Podaci se preuzimaju sa kartice zaposlenog. Pregledajte nacrt prije potvrde.</p>
 {createAccess&&!c.godina.zakljucena?<section className="admin-panel"><h2>Novi ugovor</h2><NewContractForm key={`${c.firma.id}:${c.godina.id}:${p?.radnik??""}`} workers={readiness} companyMissing={companyMissing} firmId={c.firma.id} yearId={c.godina.id} year={c.godina.godina} initialWorker={p?.radnik??""}/></section>:null}
 <section className="admin-panel"><h2>Sačuvani ugovori</h2>{contracts.length===0?<p>Nema sačuvanih ugovora.</p>:<div className="table-wrap"><table><thead><tr><th>Broj / datum</th><th>Zaposleni</th><th>Status</th><th>Radnje</th></tr></thead><tbody>{contracts.map(row=><tr key={row.id}><td>{row.broj}<small>{row.datum.toLocaleDateString("sr-Latn",{timeZone:"UTC"})}</small></td><td>{row.radnik.prezime} {row.radnik.ime}</td><td>{row.status==="DRAFT"?"Nacrt":row.status==="CONCLUDED"?"Potvrđen":"Poništen"}</td><td><div className="table-actions"><Link className="table-button" href={`/stampa/plate/ugovori/${row.id}`} target="_blank">Pregled / štampa</Link><Link className="table-button" href={`/agencija/plate?edit=${row.radnik_id}`}>Kartica zaposlenog</Link></div>{!c.godina!.zakljucena&&row.status!=="CANCELLED"?<div key={row.updated_at.toISOString()}>
{row.status==="DRAFT"&&updateAccess?<>
<form action={saveEmploymentContract} className="admin-form">{fields}<input type="hidden" name="id" defaultValue={row.id}/><input type="hidden" name="verzija" defaultValue={row.updated_at.toISOString()}/><input type="hidden" name="akcija" defaultValue="osvjezi"/>
<label><span>Broj ugovora</span><input name="broj" defaultValue={row.broj} required maxLength={80}/></label><label><span>Datum zaključenja</span><input name="datum" type="date" defaultValue={row.datum.toISOString().slice(0,10)} required/></label><button type="submit">Sačuvaj i preuzmi podatke zaposlenog</button></form>
<form action={saveEmploymentContract}>{fields}<input type="hidden" name="id" defaultValue={row.id}/><input type="hidden" name="verzija" defaultValue={row.updated_at.toISOString()}/><input type="hidden" name="akcija" defaultValue="potvrdi"/><button type="submit">Potvrdi sačuvani nacrt</button></form>
</>:null}
{deleteAccess?<form action={saveEmploymentContract}>{fields}<input type="hidden" name="id" defaultValue={row.id}/><input type="hidden" name="verzija" defaultValue={row.updated_at.toISOString()}/><input type="hidden" name="akcija" defaultValue="ponisti"/><button type="submit" className="table-button table-button-danger">Poništi ugovor</button></form>:null}
</div>:null}</td></tr>)}</tbody></table></div>}</section></div>;
}
