import Link from "next/link";
import { getPlateContext, MissingPlateContext } from "../_shared";
import { readPayrollIrmsPreview } from "@/lib/payroll-irms-preview";
import { IrmsError } from "@/lib/irms-client";
import { ComparisonTable } from "./ComparisonTable";

export const dynamic="force-dynamic";
export default async function PayrollIrmsPreviewPage({ searchParams }: { searchParams: Promise<{ firma_id?: string }> }) {
  const context=await getPlateContext("view"),query=await searchParams;
  if(!context.firma||!context.godina)return <MissingPlateContext title="Poređenje radnika sa IRMS-om"/>;
  if(!context.allowed||context.user.rola!=="admin_agencije")return <section className="admin-panel"><p>Za ovaj pregled potrebni su administrator agencije sa svojim sertifikatom i pravo pregleda plata aktivne firme.</p></section>;
  let data:Awaited<ReturnType<typeof readPayrollIrmsPreview>>|null=null,error="";
  try{data=await readPayrollIrmsPreview(query.firma_id??context.firma.id);}
  catch(e){
    const messages:Record<string,string>={CERTIFICATE_MISSING:"Prvo sačuvajte svoj SEP sertifikat.",NOT_AUTHORIZED:"IRMS nije potvrdio ovlašćenje sertifikata za izabranu firmu.",TIMEOUT:"IRMS nije odgovorio na vrijeme. Pokušajte ponovo.",INCOMPLETE_LIST:"IRMS lista nije potpuna. Poređenje nije prikazano.",BUSY:"Čitanje osiguranika je već u toku. Sačekajte i ponovite pregled."};
    error=e instanceof IrmsError?messages[e.code]??"IRMS trenutno nije omogućio poređenje.":"Pregled nije učitan. Provjerite aktivnu firmu, poslovnu godinu, prava i sertifikat pa pokušajte ponovo.";
  }
  return <div className="admin-stack">
    <header className="admin-header"><div><p className="eyebrow">Plate · Radnici</p><h1>Poređenje sa IRMS-om</h1><p>{context.firma.naziv} · PIB {context.firma.pib}</p></div><Link className="table-button" href="/agencija/plate">Nazad na radnike</Link></header>
    <section className="admin-panel admin-stack">
      <p>Poređenje ne mijenja radnike. Možete izabrati nove aktivne osiguranike i uvesti ih; postojeći radnici i obračuni ostaju nepromijenjeni.</p>
      <p className="muted-text">Poređenje obuhvata aktivne i bivše radnike iste firme, nezavisno od godine. Datum početka rada i datum sticanja osiguranja mogu se opravdano razlikovati. Sedmični IRMS sati se ne porede sa mjesečnim fondom sati.</p>
      {error?<><p className="admin-message" role="alert">{error}</p><form method="get" action="/agencija/plate/irms-poredjenje"><input type="hidden" name="firma_id" value={context.firma.id}/><button className="table-button" type="submit">Pokušaj ponovo</button></form></>:null}
      {data?<><p>Naša evidencija: {data.localCount} radnika · IRMS: {data.remoteCount} zapisa osiguranja · Preuzeto {new Intl.DateTimeFormat("sr-Latn-ME",{timeZone:"Europe/Podgorica",dateStyle:"short",timeStyle:"medium"}).format(new Date(data.fetchedAt))}</p><ComparisonTable key={`${context.firma.id}:${context.godina.id}`} rows={data.rows} firmId={context.firma.id} yearId={context.godina.id} canImport={!context.godina.zakljucena && (await getPlateContext("create")).allowed}/></>:null}
    </section>
  </div>;
}
