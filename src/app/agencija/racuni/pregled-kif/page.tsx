import { pendingKifInvoices } from "@/lib/office-kif";
import { loadInvoiceJournalStatuses, invoiceBookPostingLabel } from "@/lib/invoice-posting-status";
import Link from "next/link";
import { invoicePostingDocumentTypes } from "@/lib/account-plan";
import { requireAnyRole } from "@/lib/auth";
import { requirePermissionForUser } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";
import { deleteKifBook } from "../actions";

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

type PregledKifPageProps = {
  searchParams?: Promise<{
    datum_do?: string;
    datum_od?: string;
    poruka?: string;
  }>;
};

const poruke: Record<string, string> = {
  kif_kontekst: "Izaberite firmu i poslovnu godinu u gornjoj traci.",
  kif_knjiga_faktura: "Knjiga sadrži povezanu izlaznu fakturu i ne može se obrisati.",
  kif_pdv_zakljucan: "PDV period knjige je zaključan.",
  kif_knjiga_obrisana: "KIF knjiga je obrisana.",
  kif_knjiga_greska: "KIF knjiga nije pronađena ili nije moguće brisanje.",
  kif_knjiga_nije_rasknjizena: "KIF knjiga mora biti rasknjižena prije brisanja.",
  kif_nema_pravo: "Nemate pravo za brisanje KIF knjige.",
  prava: "Nemate pravo za brisanje KIF knjige."
};

function parseDateFilter(value?: string) {
  if (!value) {
    return null;
  }

  return new Date(`${value}T00:00:00.000Z`);
}

function printHref(params?: { datum_do?: string; datum_od?: string }) {
  return hrefWithDateFilters("/stampa/kif", params);
}

function exportHref(params?: { datum_do?: string; datum_od?: string }) {
  return hrefWithDateFilters("/api/racuni/export/kif", params);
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

export default async function PregledKifPage({ searchParams }: PregledKifPageProps) {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const workContext = await readWorkContext();

  if (workContext.firmaId) {
    await requirePermissionForUser(user, {
      firmaId: workContext.firmaId,
      modul: "izlazni_racuni",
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
            godina: true, zakljucena: true
          }
        })
      : null;

  const kifBooks =
    activeCompany && activeYear
      ? await prisma.kifBook.findMany({
          where: {
            agencija_id: user.agencija_id,
            firma_id: activeCompany.id,
            poslovna_godina_id: activeYear.id,
            is_deleted: false,
            ...(dateFrom || dateTo
              ? {
                  kif_date: {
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
            internal_kif_number: true,
            racun_vrsta: {
              select: {
                naziv: true
              }
            },
            mjesec: true,
            kif_date: true,
            status: true,
            entries: {
              where: {
                is_deleted: false
              },
              select: {
                id: true,
                total_base: true,
                total_output_vat: true,
                total_gross: true,
                journal_id: true,
                source_type: true, posting_status: true
              }
            }
          }
        })
      : [];

  const pendingByMonth = new Map<number, number>();
  const lockedMonths = new Set<number>();
  if (activeCompany && activeYear) {
    const scope = { agencija_id: user.agencija_id, firma_id: activeCompany.id, poslovna_godina_id: activeYear.id };
    const [pending, locked] = await Promise.all([
      prisma.fiskalniIzlazniRacun.groupBy({
        by: ["datum_racuna"], where: pendingKifInvoices(scope), _count: { _all: true }
      }),
      prisma.pdvPeriod.findMany({ where: { ...scope, status: "LOCKED" }, select: { mjesec: true } })
    ]);
    for (const row of pending) {
      const month = row.datum_racuna.getUTCMonth() + 1;
      pendingByMonth.set(month, (pendingByMonth.get(month) ?? 0) + row._count._all);
    }
    for (const row of locked) lockedMonths.add(row.mjesec);
  }
  const journalStatusesById = await loadInvoiceJournalStatuses(kifBooks.flatMap(book => book.entries), user.agencija_id);

  const linkedKifBookIds =
    activeCompany && activeYear && kifBooks.length > 0
      ? new Set(
          (
            await prisma.nalog.findMany({
              where: {
                agencija_id: user.agencija_id,
                firma_id: activeCompany.id,
                poslovna_godina_id: activeYear.id,
                source_type: invoicePostingDocumentTypes.kif,
                izvorni_dokument_id: {
                  in: kifBooks.map((book) => book.id)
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

  const totals = kifBooks.reduce(
    (sum, book) => {
      for (const entry of book.entries) {
        sum.base += Number(entry.total_base.toString());
        sum.vat += Number(entry.total_output_vat.toString());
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
          <h2>Pregled KIF</h2>
          <p>Pregled otvorenih i unesenih knjiga izlaznih faktura.</p>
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
            KIF se vodi za aktivnu firmu i poslovnu godinu iz gornje trake.
          </p>
        </section>
      ) : (
        <>
          <section className="metric-grid">
            <div className="metric">
              <span>KIF knjiga</span>
              <strong>{kifBooks.length}</strong>
              <small>{totals.entries} računa ukupno</small>
            </div>
            <div className="metric">
              <span>Ukupno KIF</span>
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
                Datum KIF-a od
                <input name="datum_od" type="date" defaultValue={params?.datum_od ?? ""} />
              </label>
              <label>
                Datum KIF-a do
                <input name="datum_do" type="date" defaultValue={params?.datum_do ?? ""} />
              </label>
              <button type="submit">Prikaži</button>
              <Link className="secondary-button" href="/agencija/racuni/pregled-kif">
                Svi periodi
              </Link>
            </form>
          </section>

          <section className="admin-panel">
            <div className="panel-header">
              <h3>Spisak KIF knjiga</h3>
              <span>{kifBooks.length} ukupno</span>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Broj</th>
                    <th>Vrsta</th>
                    <th>Mjesec</th>
                    <th>Datum KIF-a</th>
                    <th>Računa</th>
                    <th className="amount">Osnovica</th>
                    <th className="amount">PDV</th>
                    <th className="amount">Ukupno</th>
                    <th>Status</th>
                    <th>Akcija</th>
                  </tr>
                </thead>
                <tbody>
                  {kifBooks.length === 0 ? (
                    <tr>
                      <td colSpan={10}>Nema KIF knjiga za izabranu firmu i godinu.</td>
                    </tr>
                  ) : (
                    kifBooks.map((book) => {
                      const bookTotals = book.entries.reduce(
                        (sum, entry) => ({
                          base: sum.base + Number(entry.total_base.toString()),
                          vat: sum.vat + Number(entry.total_output_vat.toString()),
                          gross: sum.gross + Number(entry.total_gross.toString())
                        }),
                        {
                          base: 0,
                          vat: 0,
                          gross: 0
                        }
                      );
                      const statusLabel = invoiceBookPostingLabel(book.entries, journalStatusesById);
                      const open = book.status === "OPEN" && !activeYear.zakljucena && !lockedMonths.has(book.mjesec);
                      const pending = pendingByMonth.get(book.mjesec) ?? 0;
                      const canDeleteBook =
                        open &&
                        !linkedKifBookIds.has(book.id) &&
                        book.entries.every(
                          (entry) => entry.source_type !== "OUTGOING_INVOICE" && !entry.journal_id && entry.posting_status === "UNPOSTED"
                        );

                      return (
                        <tr key={book.id}>
                          <td data-label="Broj">
                            <strong>{book.internal_kif_number}</strong>
                          </td>
                          <td data-label="Vrsta">{book.racun_vrsta.naziv}</td>
                          <td data-label="Mjesec">{mjeseci[book.mjesec - 1] ?? book.mjesec}</td>
                          <td data-label="Datum KIF-a">{displayDate(book.kif_date)}</td>
                          <td data-label="Računa">{book.entries.length}</td>
                          <td className="amount" data-label="Osnovica">{decimalText(bookTotals.base)}</td>
                          <td className="amount" data-label="PDV">{decimalText(bookTotals.vat)}</td>
                          <td className="amount" data-label="Ukupno">{decimalText(bookTotals.gross)}</td>
                          <td data-label="Status">
                            <span className={bookPostingClass(statusLabel)}>{statusLabel}</span>
                          </td>
                          <td data-label="Akcija">
                            <div className="table-actions">
                              <Link className="table-button" href={`/agencija/racuni/pregled-kif/${book.id}`}>
                                Otvori
                              </Link>
                              {open && pending > 0 && (
                                <Link className="table-button" href={`/agencija/racuni/kif/${book.id}#preuzmi-fakture`}>
                                  Preuzmi fakture ({pending})
                                </Link>
                              )}
                              {canDeleteBook ? (
                                <form action={deleteKifBook}>
                                  <input type="hidden" name="kif_book_id" value={book.id} />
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
