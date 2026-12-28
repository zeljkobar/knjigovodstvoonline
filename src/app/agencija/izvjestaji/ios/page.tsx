import { requireAnyRole } from "@/lib/auth";
import { AutoSubmitFilterForm } from "@/components/AutoSubmitFilterForm";
import { IosPartnerSelection } from "@/components/IosPartnerSelection";
import { loadIosReport, iosQuery, type IosParams } from "@/lib/ios";

export default async function IosPage({ searchParams }: { searchParams?: Promise<IosParams> }) {
  await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const params = await searchParams ?? {};
  let data;
  try {
    data = await loadIosReport(params);
  } catch (error) {
    return <p className="admin-message">{error instanceof Error ? error.message : "IOS nije dostupan."}</p>;
  }
  const query = iosQuery({ ...params, datum: data.date }).toString();
  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <h1>Izvod otvorenih stavki (IOS)</h1>
          <p>{data.company.naziv} · {data.year.godina} · Za svakog partnera štampa se zaseban obrazac za usaglašavanje.</p>
        </div>
      </header>
      <section className="admin-card">
        <div className="card-header">
          <h2>Filteri</h2>
          <span><kbd>Enter</kbd> Primijeni pretragu</span>
        </div>
        <AutoSubmitFilterForm action="/agencija/izvjestaji/ios" className="admin-form ios-filters">
          <label>Stanje na dan<input type="date" name="datum" defaultValue={data.date} /></label>
          <label>Partneri
            <select name="vrsta" defaultValue={params.vrsta ?? "svi"}>
              <option value="svi">Kupci i dobavljači</option>
              <option value="kupci">Kupci</option>
              <option value="dobavljaci">Dobavljači</option>
            </select>
          </label>
          <label>Prikaz
            <select name="prikaz" defaultValue={params.prikaz ?? "svi"}>
              <option value="svi">Domaći i ino</option>
              <option value="domaci">Domaći</option>
              <option value="ino">Ino</option>
            </select>
          </label>
          <label>Konto
            <select name="konto" defaultValue={params.konto ?? ""}>
              <option value="">Sva konta kupaca i dobavljača</option>
              {data.accounts.map(account => <option key={account.id} value={account.id}>{account.sifra} — {account.naziv}</option>)}
            </select>
          </label>
          <label>Pretraga partnera<input type="search" name="q" defaultValue={params.q ?? ""} placeholder="Naziv ili PIB" /></label>
          <label className="ios-zero">
            <input type="checkbox" name="nulti" value="1" defaultChecked={params.nulti === "1"} />
            Prikaži i partnere bez otvorenih stavki
          </label>
        </AutoSubmitFilterForm>
      </section>
      <section className="admin-card">
        <IosPartnerSelection key={query} query={query} rows={data.reports.map(report => ({
          id: report.partner.id, name: report.partner.naziv, tax: report.partner.pib ?? report.partner.foreign_tax_number,
          count: report.items.length, debit: report.debit, credit: report.credit
        }))} />
      </section>
    </div>
  );
}
