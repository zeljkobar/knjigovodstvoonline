import Link from "next/link";
import { PdvStatusPill } from "../_components";
import { money, pdvMonths } from "@/lib/pdv";
import { prisma } from "@/lib/prisma";
import { requirePdvContext } from "@/lib/pdv-service";

export default async function PdvArhivaPage() {
  const context = await requirePdvContext("view");
  const prijave = await prisma.pdvPrijava.findMany({
    where: {
      agencija_id: context.agencijaId,
      firma_id: context.firma.id,
      poslovna_godina_id: context.poslovnaGodina.id
    },
    orderBy: {
      pdv_period: {
        mjesec: "asc"
      }
    },
    include: {
      pdv_period: {include:{verzije:{orderBy:{broj:"desc"}}}},
      journal: {
        select: {
          id: true,
          sifra: true,
          is_deleted: true
        }
      }
    }
  });

  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <h2>Arhiva PDV prijava</h2>
          <p>Sačuvane, proknjižene i zaključane prijave za aktivnu godinu.</p>
        </div>
      </header>

      <section className="admin-panel table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th scope="col">Mjesec</th>
              <th scope="col">Status</th>
              <th scope="col" className="numeric">Obaveza</th>
              <th scope="col" className="numeric">Kredit</th>
              <th scope="col">XML</th>
              <th scope="col">Nalog</th>
              <th scope="col">Detalj</th>
            </tr>
          </thead>
          <tbody>
            {prijave.length === 0 ? (
              <tr>
                <td colSpan={7}>Nema PDV prijava u arhivi.</td>
              </tr>
            ) : (
              prijave.map((prijava) => {
                const activeJournal = prijava.journal && !prijava.journal.is_deleted ? prijava.journal : null;
                const status = prijava.status === "POSTED" && !activeJournal ? "DRAFT" : prijava.status;

                return (
                  <tr key={prijava.id}>
                    <td data-label="Mjesec">{pdvMonths[prijava.pdv_period.mjesec - 1]}</td>
                    <td data-label="Status">
                      <PdvStatusPill status={status} />
                    </td>
                    <td data-label="Obaveza" className="numeric">{money(Number(prijava.payable_vat.toString()))}</td>
                    <td data-label="Kredit" className="numeric">{money(Number(prijava.credit_vat.toString()))}</td>
                    <td data-label="XML">
                      <Link className="secondary-button" href={`/api/pdv/xml?mjesec=${prijava.pdv_period.mjesec}`}>
                        XML
                      </Link>
                    </td>
                    <td data-label="Nalog">
                      {activeJournal ? (
                        <Link href={`/agencija/nalozi/${activeJournal.id}`}>{activeJournal.sifra}</Link>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td data-label="Detalj">
                      <Link className="secondary-button" href={`/agencija/pdv/prijava?mjesec=${prijava.pdv_period.mjesec}`}>
                        Otvori
                      </Link>
                      {prijava.pdv_period.verzije.map(v=><div key={v.id}><Link href={`/agencija/pdv/arhiva/${v.id}`}>Verzija {v.broj}</Link></div>)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
