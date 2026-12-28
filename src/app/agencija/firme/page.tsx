import { PanelTitle } from "./PanelTitle";
import Link from "next/link";
import { Pagination } from "@/components/Pagination";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const PAGE_SIZE = 25;

type FirmePageProps = {
  searchParams?: Promise<{
    poruka?: string;
    stranica?: string;
  }>;
};

const poruke: Record<string, string> = {
  firma_kreirana: "Firma je kreirana i poslovna godina je otvorena.",
  firma_obrisana: "Firma i svi podaci koji su joj pripadali trajno su obrisani.",
  firma_brisanje_greska: "Firma nije pronađena ili nije mogla biti obrisana.",
  pib_postoji: "Firma sa ovim PIB-om već postoji u agenciji."
};

export default async function FirmePage({ searchParams }: FirmePageProps) {
  const user = await requireRole("admin_agencije");
  const params = await searchParams;
  const message = params?.poruka ? poruke[params.poruka] : null;
  const currentPage = Math.max(1, parseInt(params?.stranica ?? "1"));
  const skip = (currentPage - 1) * PAGE_SIZE;

  if (!user.agencija_id) {
    return null;
  }

  const where = {
    agencija_id: user.agencija_id,
    is_deleted: false
  };

  const [firme, ukupno] = await Promise.all([
    prisma.firma.findMany({
      where,
      orderBy: {
        created_at: "desc"
      },
      take: PAGE_SIZE,
      skip,
      select: {
        id: true,
        naziv: true,
        skraceni_naziv: true,
        tip_subjekta: true,
        pib: true,
        pdv_broj: true,
        pdv_obveznik: true,
        adresa: true,
        grad: true,
        opstina: true,
        telefon: true,
        email: true,
        aktivan: true,
        status_firme: true,
        created_at: true,
        poslovne_godine: {
          orderBy: {
            godina: "desc"
          },
          select: {
            id: true,
            godina: true,
            datum_od: true,
            datum_do: true,
            zakljucena: true
          }
        },
        korisnici: {
          where: {
            is_deleted: false
          },
          select: {
            id: true
          }
        }
      }
    }),
    prisma.firma.count({ where })
  ]);

  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <h1>Lista firmi</h1>
        </div>
        {user.rola === "admin_agencije" ? (
          <Link className="primary-link" href="/agencija/firme/nova">
            <span aria-hidden="true">+</span> Dodaj firmu
          </Link>
        ) : null}
      </header>

      {message ? <p className="admin-message">{message}</p> : null}

      <section className="admin-panel">
        <div className="panel-header">
          <PanelTitle icon="list">Spisak firmi</PanelTitle>
          <span>{ukupno} ukupno</span>
        </div>

        {ukupno === 0 ? (
          <p className="empty-state">Nema dodatih firmi.</p>
        ) : (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Firma</th>
                    <th>Tip</th>
                    <th>PIB / PDV</th>
                    <th>Kontakt</th>
                    <th>Godine</th>
                    <th>Korisnici</th>
                    <th>Status</th>
                    <th>Akcija</th>
                  </tr>
                </thead>
                <tbody>
                  {firme.map((firma) => (
                    <tr key={firma.id}>
                      <td data-label="Firma">
                        <Link className="inline-link" href={`/agencija/firme/${firma.id}`}>{firma.naziv}</Link>
                        <small>
                          {firma.skraceni_naziv ||
                            [firma.adresa, firma.grad].filter(Boolean).join(", ") ||
                            "Bez adrese"}
                        </small>
                      </td>
                      <td data-label="Tip">{firma.tip_subjekta}</td>
                      <td data-label="PIB / PDV">
                        {firma.pib ?? "-"}
                        <small>
                          {firma.pdv_obveznik
                            ? firma.pdv_broj ?? "PDV"
                            : "Nije PDV obveznik"}
                        </small>
                      </td>
                      <td data-label="Kontakt">
                        {firma.email ?? "-"}
                        <small>{firma.telefon ?? firma.opstina ?? "-"}</small>
                      </td>
                      <td data-label="Godine">{firma.poslovne_godine.length}</td>
                      <td data-label="Korisnici">{firma.korisnici.length}</td>
                      <td data-label="Status"><span className="firm-state" data-active={firma.aktivan}>{firma.aktivan ? "Aktivna" : "Neaktivna"}</span></td>
                      <td data-label="Akcija">
                        <Link className="table-link" href={`/agencija/firme/${firma.id}`}>
                          Otvori
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Pagination
              currentPage={currentPage}
              pageSize={PAGE_SIZE}
              searchParams={params ?? {}}
              total={ukupno}
            />
          </>
        )}
      </section>
    </div>
  );
}
