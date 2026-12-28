import { PanelTitle } from "../PanelTitle";
import Link from "next/link";
import {
  createCompanyBankAccount,
  setPrimaryCompanyBankAccount,
  toggleCompanyBankAccount
} from "../../actions";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";

type BankovniRacuniPageProps = {
  searchParams?: Promise<{
    poruka?: string;
  }>;
};

const poruke: Record<string, string> = {
  racun_kreiran: "Bankovni račun je dodat.",
  racun_obavezno: "Naziv banke i broj računa su obavezni.",
  racun_postoji: "Ovaj broj računa već postoji za firmu.",
  firma_promijenjena: "Aktivna firma se promijenila. Račun nije dodat. Provjerite izbor u gornjoj traci.",
  racun_greska: "Bankovni račun nije sačuvan. Provjerite podatke.",
  racun_glavni: "Račun je označen kao glavni.",
  racun_aktiviran: "Račun je aktiviran.",
  racun_deaktiviran: "Račun je deaktiviran.",
  valuta_nevalidna: "Valuta nije validna."
};

const valute = ["EUR", "USD", "GBP", "RSD"];

export default async function BankovniRacuniPage({
  searchParams
}: BankovniRacuniPageProps) {
  const user = await requireRole("admin_agencije");
  const params = await searchParams;
  const message = params?.poruka ? poruke[params.poruka] : null;
  const { firmaId } = await readWorkContext();
  const canManage = user.rola === "admin_agencije";

  if (!user.agencija_id) {
    return null;
  }

  const firme = await prisma.firma.findMany({
    where: {
      agencija_id: user.agencija_id,
      is_deleted: false,
      aktivan: true,
      ...(canManage
        ? {}
        : {
            korisnici: {
              some: {
                korisnik_id: user.id,
                is_deleted: false
              }
            }
          })
    },
    orderBy: {
      naziv: "asc"
    },
    select: {
      id: true,
      naziv: true,
      pib: true,
      bankovni_racuni: {
        where: {
          is_deleted: false
        },
        orderBy: [{ glavni: "desc" }, { naziv_banke: "asc" }],
        select: {
          id: true,
          naziv_banke: true,
          broj_racuna: true,
          valuta: true,
          glavni: true,
          aktivan: true,
          napomena: true
        }
      }
    }
  });

  const selectedCompany = firme.find((firma) => firma.id === firmaId);
  const racuni = firme.flatMap((firma) =>
    firma.bankovni_racuni.map((racun) => ({
      ...racun,
      firma
    }))
  );

  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <h1>Bankovni računi</h1>
        </div>
        <Link className="table-link" href="/agencija/firme">
          Lista firmi
        </Link>
      </header>

      {message ? <p className="admin-message">{message}</p> : null}

      {canManage && selectedCompany ? (
        <section className="admin-form-section">
          <PanelTitle icon="bank">Dodaj bankovni račun</PanelTitle>
          <form className="admin-form bank-form" action={createCompanyBankAccount} key={selectedCompany.id}>
            <input type="hidden" name="firma_id" value={selectedCompany.id} />
            <label>
              <span>Firma</span>
              <input
                readOnly
                title="Firmu možete promijeniti u gornjoj traci"
                value={selectedCompany.naziv + (selectedCompany.pib ? ` (${selectedCompany.pib})` : "")}
              />
            </label>
            <label>
              <span>Banka</span>
              <input name="naziv_banke" placeholder="npr. CKB" required />
            </label>
            <label>
              <span>Broj računa</span>
              <input name="broj_racuna" placeholder="510-..." required />
            </label>
            <label>
              <span>Valuta</span>
              <select name="valuta" defaultValue="EUR" required>
                {valute.map((valuta) => (
                  <option key={valuta} value={valuta}>
                    {valuta}
                  </option>
                ))}
              </select>
            </label>
            <label className="form-wide">
              <span>Napomena</span>
              <textarea name="napomena" rows={1} placeholder="Opciono" />
            </label>
            <label className="single-checkbox form-checkbox">
              <input name="glavni" type="checkbox" />
              <span>Glavni račun</span>
            </label>
            <button type="submit"><span aria-hidden="true">+</span> Dodaj račun</button>
          </form>
        </section>
      ) : canManage ? (
        <p className="admin-panel">Za dodavanje računa izaberite firmu u gornjoj traci.</p>
      ) : null}

      <section className="admin-panel">
        <div className="panel-header">
          <PanelTitle icon="list">Pregled bankovnih računa</PanelTitle>
          <span>{racuni.length} ukupno</span>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Firma</th>
                <th>Banka</th>
                <th>Broj računa</th>
                <th>Valuta</th>
                <th>Status</th>
                {canManage ? <th>Akcija</th> : null}
              </tr>
            </thead>
            <tbody>
              {racuni.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 6 : 5}>Nema unesenih bankovnih računa.</td>
                </tr>
              ) : (
                racuni.map((racun) => (
                  <tr key={racun.id}>
                    <td data-label="Firma">
                      <Link className="inline-link" href={`/agencija/firme/${racun.firma.id}`}>
                        {racun.firma.naziv}
                      </Link>
                      <small>{racun.firma.pib ?? "Bez PIB-a"}</small>
                    </td>
                    <td data-label="Banka">
                      <strong>{racun.naziv_banke}</strong>
                      {racun.napomena ? <small>{racun.napomena}</small> : null}
                    </td>
                    <td data-label="Broj računa">{racun.broj_racuna}</td>
                    <td data-label="Valuta">{racun.valuta}</td>
                    <td data-label="Status">
                      <span className="firm-state" data-active={racun.aktivan} data-primary={racun.glavni}>{racun.glavni ? "Glavni" : racun.aktivan ? "Aktivan" : "Neaktivan"}</span>
                    </td>
                    {canManage ? (
                      <td className="table-actions" data-label="Akcija">
                        {!racun.glavni && racun.aktivan ? (
                          <form action={setPrimaryCompanyBankAccount}>
                            <input name="racun_id" type="hidden" value={racun.id} />
                            <button className="table-button" type="submit">
                              Glavni
                            </button>
                          </form>
                        ) : null}
                        <form action={toggleCompanyBankAccount}>
                          <input name="racun_id" type="hidden" value={racun.id} />
                          <input name="aktivan" type="hidden" value={String(!racun.aktivan)} />
                          <button className="table-button" type="submit">
                            {racun.aktivan ? "Deaktiviraj" : "Aktiviraj"}
                          </button>
                        </form>
                      </td>
                    ) : null}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
