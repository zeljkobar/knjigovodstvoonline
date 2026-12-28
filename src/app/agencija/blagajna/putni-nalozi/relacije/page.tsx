import TravelInputForm from "../TravelInputForm";
import Link from "next/link";
import { travelContext, travelPath } from "../context";
import { travelRoutes } from "@/lib/travel-route-store";
import { saveTravelConfiguration } from "../actions";
import CountrySelect from "../CountrySelect";
import { travelCountries } from "@/lib/travel-countries";
export default async function RoutesPage({ searchParams }: { searchParams: Promise<{ poruka?: string }> }) {
  const c = await travelContext(),
    rows = await travelRoutes(c.agencyId),
    p = await searchParams;
  const admin = c.user.rola === "admin_agencije" && !c.godina.zakljucena;
  const fields = (
    <>
      <input type="hidden" name="firma_id" value={c.firma.id} />
      <input type="hidden" name="godina_id" value={c.godina.id} />
      <input type="hidden" name="vrsta" value="relacija" />
    </>
  );
  return (
    <div className="admin-stack">
      <header className="admin-header">
        <h1>Relacije i kilometraža</h1>
        <Link className="table-button" href={travelPath}>
          Putni nalozi
        </Link>
      </header>
      {p.poruka ? (
        <p className="admin-message" role="status">
          {p.poruka}
        </p>
      ) : null}
      <p className="muted-text">
        Šifarnik važi za sve firme vaše agencije, u oba smjera. Početne udaljenosti preuzete su iz lista GRADOVI
        dostavljenog Excela. Izmjena ne mijenja već sačuvane naloge.
      </p>
      {admin ? (
        <section className="admin-panel">
          <h2>Nova relacija</h2>
          <TravelInputForm action={saveTravelConfiguration} className="admin-form travel-route-new">
            {fields}
            <input type="hidden" name="verzija" value="" />
            <label>
              Država polaska
              <CountrySelect name="polazak_drzava" defaultValue="ME" />
            </label>
            <label>
              Polazak
              <input name="polazak" maxLength={80} required />
            </label>
            <label>
              Država odredišta
              <CountrySelect name="odrediste_drzava" defaultValue="" />
            </label>
            <label>
              Odredište
              <input name="odrediste" maxLength={80} required />
            </label>
            <label>
              Kilometri
              <input name="km" type="number" min="0.01" max="100000" step="0.01" required />
            </label>
            <button type="submit">Sačuvaj relaciju</button>
          </TravelInputForm>
        </section>
      ) : null}
      <section className="admin-panel">
        <div className="panel-header">
          <h2>Relacije</h2>
          <span>{rows.length} ukupno</span>
        </div>
        <div className="table-wrap">
          <table className="admin-table travel-routes">
            <thead>
              <tr>
                <th>Polazak</th>
                <th>Odredište</th>
                <th className="amount">km</th>
                {admin && <th>Izmjena</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.kljuc}>
                  <td data-label="Polazak">
                    <strong>{r.polazak}</strong>
                    <small>
                      {travelCountries.find((c) => c.kod === r.polazak_drzava)?.naziv ?? "Država nije određena"}
                    </small>
                  </td>
                  <td data-label="Odredište">
                    <strong>{r.odrediste}</strong>
                    <small>
                      {travelCountries.find((c) => c.kod === r.odrediste_drzava)?.naziv ?? "Država nije određena"}
                    </small>
                  </td>
                  <td className="amount" data-label="km">
                    {r.km}
                  </td>
                  {admin && (
                    <td data-label="Izmjena">
                      <TravelInputForm className="travel-route-update" action={saveTravelConfiguration}>
                        {fields}
                        <input type="hidden" name="verzija" value={r.verzija} />
                        <input type="hidden" name="relacija_id" value={r.id} />
                        <CountrySelect
                          aria-label={`Država polaska ${r.polazak}`}
                          name="polazak_drzava"
                          defaultValue={r.polazak_drzava}
                        />
                        <CountrySelect
                          aria-label={`Država odredišta ${r.odrediste}`}
                          name="odrediste_drzava"
                          defaultValue={r.odrediste_drzava}
                        />
                        <input type="hidden" name="polazak" value={r.polazak} />
                        <input type="hidden" name="odrediste" value={r.odrediste} />
                        <input
                          aria-label={`Kilometri ${r.polazak} ${r.odrediste}`}
                          name="km"
                          type="number"
                          min="0.01"
                          max="100000"
                          step="0.01"
                          defaultValue={r.km}
                          required
                        />
                        <button type="submit">Sačuvaj</button>
                      </TravelInputForm>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
