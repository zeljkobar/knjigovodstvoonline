import { loadInvoiceJournalStatuses, invoiceBookPostingLabel } from "@/lib/invoice-posting-status";
import Link from "next/link";
import { invoicePostingDocumentTypes } from "@/lib/account-plan";
import { requireAnyRole } from "@/lib/auth";
import { requirePermissionForUser } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";
import { deleteKufBook } from "../actions";

const mjeseci = [
  "Januar",
  "Februar",
  "Mart",
  "April",
  "Maj",
  "Jun",
  "Jul",
  "Avgust",
  "Septembar",
  "Oktobar",
  "Novembar",
  "Decembar"
];

function decimalText(value: number) {
  return value.toLocaleString("de-DE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function displayDate(date: Date) {
  return date.toLocaleDateString("sr-Latn-ME");
}


function bookPostingClass(label: string) {
  if (label === "Knjiženo") {
    return "status-pill status-pill--success";
  }

  if (label === "Djelimično knjižena") {
    return "status-pill status-pill--warning";
  }

  return "status-pill";
}

type PregledKufPageProps = {
  searchParams?: Promise<{
    datum_do?: string;
    datum_od?: string;
    poruka?: string;
  }>;
};

const poruke: Record<string, string> = {
  kuf_kontekst: "Izaberite firmu i poslovnu godinu u gornjoj traci.",
  kuf_knjiga_obrisana: "KUF knjiga je obrisana.",
  kuf_knjiga_greska: "KUF knjiga nije pronađena ili nije moguće brisanje.",
  kuf_knjiga_nije_rasknjizena: "KUF knjiga mora biti rasknjižena prije brisanja.",
  kuf_nema_pravo: "Nemate pravo za brisanje KUF knjige.",
  prava: "Nemate pravo za brisanje KUF knjige."
};

function parseDateFilter(value?: string) {
  if (!value) {
    return null;
  }

  return new Date(`${value}T00:00:00.000Z`);
}

function printHref(params?: { datum_do?: string; datum_od?: string }) {
  return hrefWithDateFilters("/stampa/kuf", params);
}

function exportHref(params?: { datum_do?: string; datum_od?: string }) {
  return hrefWithDateFilters("/api/racuni/export/kuf", params);
}

function hrefWithDateFilters(basePath: string, params?: { datum_do?: string; datum_od?: string }) {
  const query = new URLSearchParams();

  if (params?.datum_od) {
    query.set("datum_od", params.datum_od);
  }

  if (params?.datum_do) {
    query.set("datum_do", params.datum_do);
  }

  return `${basePath}${query.toString() ? `?${query.toString()}` : ""}`;
}

export default async function PregledKufPage({ searchParams }: PregledKufPageProps) {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const workContext = await readWorkContext();

  if (workContext.firmaId) {
    await requirePermissionForUser(user, {
      firmaId: workContext.firmaId,
      modul: "ulazni_racuni",
      akcija: "view"
    });
  }
  const params = await searchParams;
  const dateFrom = parseDateFilter(params?.datum_od);
  const dateTo = parseDateFilter(params?.datum_do);
  const message = params?.poruka ? poruke[params.poruka] : null;

  if (!user.agencija_id) {
    return null;
  }

  const activeCompany = workContext.firmaId
    ? await prisma.firma.findFirst({
        where: {
          id: workContext.firmaId,
          agencija_id: user.agencija_id,
          is_deleted: false,
          aktivan: true,
          ...(user.rola === "admin_agencije"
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
        select: {
          id: true
        }
      })
    : null;

  const activeYear =
    activeCompany && workContext.poslovnaGodinaId
      ? await prisma.poslovnaGodina.findFirst({
          where: {
            id: workContext.poslovnaGodinaId,
            firma_id: activeCompany.id
          },
          select: {
            id: true,
            godina: true
          }
        })
      : null;

  const kufBooks =
    activeCompany && activeYear
      ? await prisma.kufBook.findMany({
          where: {
            agencija_id: user.agencija_id,
            firma_id: activeCompany.id,
            poslovna_godina_id: activeYear.id,
            is_deleted: false,
            ...(dateFrom || dateTo
              ? {
                  kuf_date: {
                    ...(dateFrom ? { gte: dateFrom } : {}),
                    ...(dateTo ? { lte: dateTo } : {})
                  }
                }
              : {})
          },
          orderBy: {
            redni_broj: "desc"
          },
          select: {
            id: true,
            internal_kuf_number: true,
            racun_vrsta: {
              select: {
                naziv: true
              }
            },
            mjesec: true,
            kuf_date: true,
            status: true,
            entries: {
              where: {
                is_deleted: false
              },
              select: {
                id: true,
                total_base: true,
                total_input_vat: true,
                total_gross: true,
                journal_id: true,
                posting_status: true
              }
            }
          }
        })
      : [];

  const journalStatusesById = await loadInvoiceJournalStatuses(kufBooks.flatMap(book => book.entries), user.agencija_id);

  const linkedKufBookIds =
    activeCompany && activeYear && kufBooks.length > 0
      ? new Set(
          (
            await prisma.nalog.findMany({
              where: {
                agencija_id: user.agencija_id,
                firma_id: activeCompany.id,
                poslovna_godina_id: activeYear.id,
                source_type: invoicePostingDocumentTypes.kuf,
                izvorni_dokument_id: {
                  in: kufBooks.map((book) => book.id)
                },
                is_deleted: false
              },
              select: {
                izvorni_dokument_id: true
              }
            })
          )
            .map((journal) => journal.izvorni_dokument_id)
            .filter((id): id is string => Boolean(id))
        )
      : new Set<string>();

  const totals = kufBooks.reduce(
    (sum, book) => {
      for (const entry of book.entries) {
        sum.base += Number(entry.total_base.toString());
        sum.vat += Number(entry.total_input_vat.toString());
        sum.gross += Number(entry.total_gross.toString());
        sum.entries += 1;
      }

      return sum;
    },
    {
      base: 0,
      vat: 0,
      gross: 0,
      entries: 0
    }
  );

  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <h2>Pregled KUF</h2>
          <p>Pregled otvorenih i unesenih knjiga ulaznih faktura.</p>
        </div>
        {activeCompany && activeYear ? (
          <div className="button-row">
            <Link className="secondary-button" href={exportHref(params)}>
              Excel
            </Link>
            <Link className="secondary-button" href={printHref(params)} target="_blank">
              Štampa
            </Link>
          </div>
        ) : null}
      </header>

      {message ? <p className="admin-message">{message}</p> : null}

      {!activeCompany || !activeYear ? (
        <section className="admin-panel">
          <h3>Izaberite firmu i godinu</h3>
          <p className="empty-state">
            KUF se vodi za aktivnu firmu i poslovnu godinu iz gornje trake.
          </p>
        </section>
      ) : (
        <>
          <section className="metric-grid">
            <div className="metric">
              <span>KUF knjiga</span>
              <strong>{kufBooks.length}</strong>
              <small>{totals.entries} računa ukupno</small>
            </div>
            <div className="metric">
              <span>Ukupno KUF</span>
              <strong>{decimalText(totals.gross)}</strong>
              <small>
                Osnovica {decimalText(totals.base)} · PDV {decimalText(totals.vat)}
              </small>
            </div>
            <div className="metric">
              <span>Godina</span>
              <strong>{activeYear.godina}</strong>
              <small>Aktivni kontekst</small>
            </div>
          </section>

          <section className="admin-panel">
            <form className="admin-form inline-filter-form" method="get">
              <label>
                Datum KUF-a od
                <input name="datum_od" type="date" defaultValue={params?.datum_od ?? ""} />
              </label>
              <label>
                Datum KUF-a do
                <input name="datum_do" type="date" defaultValue={params?.datum_do ?? ""} />
              </label>
              <button type="submit">Prikaži</button>
              <Link className="secondary-button" href="/agencija/racuni/pregled-kuf">
                Svi periodi
              </Link>
            </form>
          </section>

          <section className="admin-panel">
            <div className="panel-header">
              <h3>Spisak KUF knjiga</h3>
              <span>{kufBooks.length} ukupno</span>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Broj</th>
                    <th>Vrsta</th>
                    <th>Mjesec</th>
                    <th>Datum KUF-a</th>
                    <th>Računa</th>
                    <th className="amount">Osnovica</th>
                    <th className="amount">PDV</th>
                    <th className="amount">Ukupno</th>
                    <th>Status</th>
                    <th>Akcija</th>
                  </tr>
                </thead>
                <tbody>
                  {kufBooks.length === 0 ? (
                    <tr>
                      <td colSpan={10}>Nema KUF knjiga za izabranu firmu i godinu.</td>
                    </tr>
                  ) : (
                    kufBooks.map((book) => {
                      const bookTotals = book.entries.reduce(
                        (sum, entry) => ({
                          base: sum.base + Number(entry.total_base.toString()),
                          vat: sum.vat + Number(entry.total_input_vat.toString()),
                          gross: sum.gross + Number(entry.total_gross.toString())
                        }),
                        {
                          base: 0,
                          vat: 0,
                          gross: 0
                        }
                      );
                      const statusLabel = invoiceBookPostingLabel(book.entries, journalStatusesById);
                      const canDeleteBook =
                        book.status === "OPEN" &&
                        !linkedKufBookIds.has(book.id) &&
                        book.entries.every(
                          (entry) => !entry.journal_id && entry.posting_status === "UNPOSTED"
                        );

                      return (
                        <tr key={book.id}>
                          <td data-label="Broj">
                            <strong>{book.internal_kuf_number}</strong>
                          </td>
                          <td data-label="Vrsta">{book.racun_vrsta.naziv}</td>
                          <td data-label="Mjesec">{mjeseci[book.mjesec - 1] ?? book.mjesec}</td>
                          <td data-label="Datum KUF-a">{displayDate(book.kuf_date)}</td>
                          <td data-label="Računa">{book.entries.length}</td>
                          <td className="amount" data-label="Osnovica">{decimalText(bookTotals.base)}</td>
                          <td className="amount" data-label="PDV">{decimalText(bookTotals.vat)}</td>
                          <td className="amount" data-label="Ukupno">{decimalText(bookTotals.gross)}</td>
                          <td data-label="Status">
                            <span className={bookPostingClass(statusLabel)}>{statusLabel}</span>
                          </td>
                          <td data-label="Akcija">
                            <div className="table-actions">
                              <Link className="table-button" href={`/agencija/racuni/pregled-kuf/${book.id}`}>
                                Otvori
                              </Link>
                              {canDeleteBook ? (
                                <form action={deleteKufBook}>
                                  <input type="hidden" name="kuf_book_id" value={book.id} />
                                  <button className="table-button table-button-danger" type="submit">
                                    Obriši
                                  </button>
                                </form>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
