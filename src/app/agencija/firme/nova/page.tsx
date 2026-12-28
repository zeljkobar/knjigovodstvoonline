import { PanelTitle } from "../PanelTitle";
import { AgencyCapacity } from "@/components/AgencyCapacity";
import Link from "next/link";
import { createCompany } from "../../actions";
import { CompanyForm } from "@/components/CompanyForm";
import { requireRole } from "@/lib/auth";

type NovaFirmaPageProps = {
  searchParams?: Promise<{
    poruka?: string;
  }>;
};

const poruke: Record<string, string> = {
  firma_obavezno: "Naziv firme je obavezan.",
  firma_greska: "Firma nije sačuvana. Provjerite podatke.",
  tip_nevalidan: "Tip subjekta nije validan.",
  direktor_nevalidan: "JMBG izvršnog direktora mora imati 13 cifara i mora biti vezan za ime direktora.",
  agencija_nedostaje: "Korisnik nije povezan sa agencijom."
  ,fiskalni_transfer_zahtjev: "Firma sa ovim PIB-om već koristi Summa fiskalizaciju. Zahtjev za povezivanje je poslat platformskoj administraciji.",
  pib_druga_agencija: "Firma sa ovim PIB-om već postoji u sistemu. Kontaktirajte platformsku administraciju radi provjere."
};

export default async function NovaFirmaPage({ searchParams }: NovaFirmaPageProps) {
  const user = await requireRole("admin_agencije");
  const params = await searchParams;
  const message = params?.poruka ? poruke[params.poruka] : null;
  const currentYear = new Date().getFullYear();

  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <h1>Dodaj firmu</h1>
        </div>
        <Link className="table-link" href="/agencija/firme">
          Lista firmi
        </Link>
      </header>
      {params?.poruka === "limit_firmi" && (
        <AgencyCapacity agency={user.agencija_id} resource="firms" closeHref="/agencija/firme/nova" />
      )}

      {message ? <p className="admin-message">{message}</p> : null}

      <section className="admin-form-section">
        <PanelTitle icon="company">Nova firma</PanelTitle>
        <CompanyForm action={createCompany} currentYear={currentYear} />
      </section>
    </div>
  );
}
