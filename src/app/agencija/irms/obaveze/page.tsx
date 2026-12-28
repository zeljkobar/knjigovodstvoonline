import { getIrmsCompany } from "@/lib/irms-context";
import { readIrmsDebts } from "@/lib/irms-debts";
import { IrmsError } from "@/lib/irms-client";
import { validateIrmsCardPeriod } from "@/lib/irms-card";
import { formatIrmsDebt } from "@/lib/irms-debts-values";

export const dynamic = "force-dynamic";

export default async function IrmsDebtsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const context = await getIrmsCompany().catch(() => null), query = await searchParams;
  if (!context) return <section className="admin-panel"><h1>Obaveze u stvarnom vremenu</h1><p>Izaberite dostupnu aktivnu firmu sa ispravnim PIB-om i pravom pregleda izvještaja.</p></section>;
  const todayParts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Podgorica", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map(p => [p.type,p.value]));
  const today = `${todayParts.year}-${todayParts.month}-${todayParts.day}`;
  const date = typeof query.do === "string" ? query.do : today;
  let error = "", result: Awaited<ReturnType<typeof readIrmsDebts>> | null = null;
  try {
    validateIrmsCardPeriod({ from: date, to: date, dueTo: "" });
    if (query.firma_id && query.firma_id !== context.firm.id) throw new Error("Promijenjena firma");
    result = await readIrmsDebts(context.firm.id, date);
  } catch (e) {
    const messages: Record<string, string> = {
      CERTIFICATE_MISSING: "Prvo sačuvajte svoj sertifikat u Podešavanja → SEP sertifikat.",
      NOT_AUTHORIZED: "IRMS nije potvrdio ovlašćenje sertifikata za ovu firmu.",
      ACCESS_CHANGED: "Firma, pristup ili sertifikat su promijenjeni. Ponovite pregled.",
      BUSY: "Preuzimanje je već u toku. Sačekajte i ponovo kliknite Preračunaj.",
      TIMEOUT: "IRMS nije odgovorio na vrijeme. Pokušajte ponovo.",
      FORMAT_CHANGED: "IRMS je vratio neprepoznatljiv odgovor. Pregled nije prikazan.",
    };
    error = e instanceof IrmsError ? messages[e.code] ?? "IRMS trenutno nije omogućio pregled obaveza. Pokušajte ponovo." : "Pregled nije učitan. Provjerite datum, aktivnu firmu i sertifikat pa pokušajte ponovo.";
  }
  return <div className="admin-stack">
    <header className="admin-header"><div><p className="eyebrow">IRMS</p><h1>Obaveze u stvarnom vremenu</h1><p className="muted-text">{context.firm.naziv} · PIB {context.firm.pib}</p></div></header>
    <section className="admin-card">
      <form action="/agencija/irms/obaveze" method="get" className="admin-form irms-debt-filter"
        data-irms-filters="" key={`${context.firm.id}:${date}`}>
        <input type="hidden" name="firma_id" value={context.firm.id} />
        <label>Obaveze do<input type="date" name="do" defaultValue={date} required /></label>
        <button className="primary-button" type="submit">Preračunaj <kbd>Enter</kbd></button>
      </form>
      {error && <p className="admin-message" role="alert">{error}</p>}
      <p className="irms-note">Svaki pregled preuzima stanje iz IRMS-a vašim sertifikatom. Ne pokreće plaćanje i ne mijenja knjigovodstvene evidencije.</p>
    </section>
    {result && (
      <section className="admin-card">
        <div className="card-header">
          <h2>Obaveze po šifri prihoda <span>{result.rows.length}</span></h2>
          <span>Preuzeto iz IRMS-a · {new Intl.DateTimeFormat("sr-Latn-ME", {
            timeZone: "Europe/Podgorica", dateStyle: "short", timeStyle: "medium"
          }).format(new Date(result.fetchedAt))}</span>
        </div>
        <div className="table-wrap" tabIndex={0} role="region" aria-label="Obaveze po šifri prihoda">
          <table className="admin-table irms-debts">
            <thead>
              <tr>
                <th>Šifra prihoda</th><th>Glavno zaduženje</th><th>Knjižene kamate</th>
                <th>Neknjižene kamate</th><th>Ukupno po šifri prihoda</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map(row => (
                <tr key={row.revenueCode}>
                  <td>{row.revenueCode}</td>
                  <td>{formatIrmsDebt(row.mainDebit)}</td>
                  <td>{formatIrmsDebt(row.bookedInterest)}</td>
                  <td>{formatIrmsDebt(row.notBookedInterest)}</td>
                  <td><strong>{formatIrmsDebt(row.totalPerRevenueCode)}</strong></td>
                </tr>
              ))}
              {!result.rows.length && <tr><td colSpan={5}>IRMS nije vratio obaveze za izabrani datum.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    )}
  </div>;
}
