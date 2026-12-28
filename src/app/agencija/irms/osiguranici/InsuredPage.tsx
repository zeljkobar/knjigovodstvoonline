import { getIrmsCompany } from "@/lib/irms-context";
import { readIrmsInsured } from "@/lib/irms-insured";
import { IrmsError } from "@/lib/irms-client";
import { insuredViews, type InsuredView } from "@/lib/irms-insured-types";
import { InsuredTable } from "./InsuredTable";

export async function renderInsuredPage(view: InsuredView) {
  const context = await getIrmsCompany().catch(()=>null);
  if (!context) return <section className="admin-panel"><h1>Osiguranici</h1><p>Izaberite dostupnu aktivnu firmu sa ispravnim PIB-om i pravom pregleda izvještaja.</p></section>;
  let data: Awaited<ReturnType<typeof readIrmsInsured>> | null = null, error = "";
  try { data = await readIrmsInsured(context.firm.id); }
  catch (e) {
    const messages: Record<string,string> = { CERTIFICATE_MISSING:"Prvo sačuvajte svoj sertifikat u Podešavanja → SEP sertifikat.", NOT_AUTHORIZED:"IRMS nije potvrdio ovlašćenje sertifikata za ovu firmu.", ACCESS_CHANGED:"Firma, pristup ili sertifikat su promijenjeni. Osvježite stranicu.", BUSY:"Preuzimanje je već u toku. Sačekajte i osvježite stranicu.", TIMEOUT:"IRMS nije odgovorio na vrijeme. Pokušajte ponovo.", INCOMPLETE_LIST:"IRMS lista nije potpuna ili se promijenila tokom preuzimanja. Pokušajte ponovo.", FORMAT_CHANGED:"IRMS je vratio neprepoznatljiv format. Pregled nije prikazan." };
    error = e instanceof IrmsError ? messages[e.code] ?? "IRMS trenutno nije omogućio pregled osiguranika." : "Pregled nije učitan. Provjerite pristup i pokušajte ponovo.";
  }
  const current = insuredViews.find(v => v.key === view)!;
  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <p className="eyebrow">IRMS · Osiguranici</p>
          <h1>{current.label}</h1>
          <p>{context.firm.naziv} · PIB {context.firm.pib}</p>
        </div>
        {data && <p>Preuzeto iz IRMS-a · {new Intl.DateTimeFormat("sr-Latn-ME", {
          timeZone: "Europe/Podgorica", dateStyle: "short", timeStyle: "medium"
        }).format(new Date(data.fetchedAt))}</p>}
      </header>
      {error && (
        <form className="admin-card header-actions" action={current.href} method="get">
          <p className="admin-message" role="alert">{error}</p>
          <button type="submit" className="table-button">Pokušaj ponovo</button>
        </form>
      )}
      {data && <InsuredTable key={`${context.firm.id}:${view}`} rows={data.rows} view={view} />}
    </div>
  );
}
