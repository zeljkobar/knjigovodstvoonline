import { KifEntryDelete } from "../../kif/KifEntryDelete";
import { bookFilter, bookWindow, bookSearch, bookSummary, type BookQuery } from "@/lib/invoice-book-page";
import { InvoiceBookPager } from "@/components/InvoiceBookPager";
import { bookAmount, localDate } from "@/lib/report-format";
import { invoiceEntryPostingLabel } from "@/lib/invoice-posting-status";
import Link from "next/link";
import { requireAnyRole } from "@/lib/auth";
import { normalizeFiscalInvoiceNumber } from "@/lib/invoice-number";
import { requirePermissionForUser } from "@/lib/permissions";
import { isTapeBook, kifEntryKinds } from "@/lib/kif-pazar";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";

type PregledKifDetailPageProps = {
  searchParams?: Promise<BookQuery>;
  params: Promise<{
    id: string;
  }>;
};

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

function decimalText(value: { toString(): string } | number) {
  const numeric = typeof value === "number" ? value : Number(value.toString());

  return bookAmount(numeric);
}

function displayDate(date: Date) {
  return localDate(date);
}

function pazarPeriodLabel(entry: {
  pazar_period_from: Date | null;
  pazar_period_to: Date | null;
}) {
  if (!entry.pazar_period_from || !entry.pazar_period_to) {
    return "-";
  }

  const from = displayDate(entry.pazar_period_from);
  const to = displayDate(entry.pazar_period_to);
  return from === to ? from : `${from} – ${to}`;
}


function statusClass(label: string) {
  if (label === "Knjiženo") {
    return "status-pill status-pill--success";
  }

  if (label === "Djelimično knjižena") {
    return "status-pill status-pill--warning";
  }

  return "status-pill";
}


export default async function PregledKifDetailPage({ params, searchParams }: PregledKifDetailPageProps) {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const { id } = await params;
  const workContext = await readWorkContext();

  if (workContext.firmaId) {
    await requirePermissionForUser(user, {
      firmaId: workContext.firmaId,
      modul: "izlazni_racuni",
      akcija: "view"
    });
  }

  if (!user.agencija_id || !workContext.firmaId || !workContext.poslovnaGodinaId) {
    return (
      <div className="admin-stack">
        <p className="admin-message">Izaberite firmu i godinu u gornjoj traci.</p>
      </div>
    );
  }

  const activeCompany = await prisma.firma.findFirst({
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
  });

  const activeYear =
    activeCompany && workContext.poslovnaGodinaId
      ? await prisma.poslovnaGodina.findFirst({
          where: {
            id: workContext.poslovnaGodinaId,
            firma_id: activeCompany.id
          },
          select: {
            id: true,
            zakljucena: true,
            godina: true
          }
        })
      : null;

  if (!activeCompany || !activeYear) {
    return (
      <div className="admin-stack">
        <p className="admin-message">KIF knjiga nije dostupna za aktivni kontekst.</p>
      </div>
    );
  }

  const kifBook = await prisma.kifBook.findFirst({
    where: {
      id,
      agencija_id: user.agencija_id,
      firma_id: activeCompany.id,
      poslovna_godina_id: activeYear.id,
      is_deleted: false
    },
    select: {
      id: true,
      internal_kif_number: true,
      racun_vrsta: {
        select: {
          naziv: true, sifra: true, sistemska: true, dokument_tip: true
        }
      },
      mjesec: true,
      kif_date: true,
      status: true
    }
  });

  if (!kifBook) {
    return (
      <div className="admin-stack">
        <p className="admin-message">KIF knjiga nije pronađena.</p>
        <Link className="secondary-button" href="/agencija/racuni/pregled-kif">
          Nazad na pregled
        </Link>
      </div>
    );
  }

  const scope = { agencija_id: user.agencija_id!, firma_id: activeCompany.id, poslovna_godina_id: activeYear.id };
  const path = "/agencija/racuni/pregled-kif/" + id;
  const rowScope = { ...scope, kif_book_id: id, is_deleted: false };
  const filter = bookFilter(await searchParams);
  const { entries, view, count, totals, journalStatusesById, postingLabel } = await prisma.$transaction(async tx => {
    const summary = await bookSummary(tx, scope, id, "KIF");
    const where = { ...rowScope, ...bookSearch(filter.q).kif };
    const matched = filter.q ? await tx.kifEntry.count({ where }) : summary.count;
    const view = bookWindow(filter, matched);
    const entries = await tx.kifEntry.findMany({
      where,
      orderBy: [{ redni_broj: "desc" }, { id: "desc" }],
      skip: view.skip,
      take: view.take,
      select: {
        id: true,
        entry_kind: true,
        internal_kif_number: true,
        customer_invoice_number: true,
        invoice_date: true,
        pazar_period_from: true,
        pazar_period_to: true,
        pazar_report_number: true,
        pazar_cash_register: true,
        total_base: true,
        total_output_vat: true,
        total_gross: true,
        status: true,
        source_type: true,
        posting_mode: true,
        fiskalni_izlazni_racun: { select: { id: true } },
        posting_status: true,
        journal_id: true,
        note: true,
        revenue_account: {
          select: {
            sifra: true,
            naziv: true
          }
        },
        kupac: {
          select: {
            naziv: true,
            pib: true
          }
        },
        tax_lines: {
          orderBy: {
            vat_rate_percent: "desc"
          },
          select: {
            id: true,
            vat_rate_percent: true,
            tax_base: true,
            output_vat_amount: true
          }
        }
      }
    });
    return { ...summary, entries, view };
  }, { isolationLevel: "RepeatableRead" });
  const tape = isTapeBook(kifBook.racun_vrsta);
  const bookStatusLabel = count ? postingLabel : "Otvorena";
  const isPdvLocked = Boolean(await prisma.pdvPeriod.findFirst({
    where: { agencija_id: user.agencija_id!, firma_id: activeCompany.id, status: "LOCKED", datum_od: { lte: kifBook.kif_date }, datum_do: { gte: kifBook.kif_date } },
    select: { id: true }
  }));



  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <h2>{kifBook.internal_kif_number}</h2>
          <p>
            Pregled KIF knjige · {mjeseci[kifBook.mjesec - 1] ?? kifBook.mjesec}{" "}
            {activeYear.godina} · {kifBook.racun_vrsta.naziv} · datum KIF-a{" "}
            {displayDate(kifBook.kif_date)}
          </p>
        </div>
        <div className="table-actions">
          <Link className="secondary-button" href="/agencija/racuni/pregled-kif">
            Nazad
          </Link>
          {!isPdvLocked ? <Link className="secondary-button" href={`/agencija/racuni/kif/${kifBook.id}`}>
            Dodaj račun/e
          </Link> : null}
        </div>
      </header>

      {isPdvLocked ? <p className="admin-message">PDV period je zaključan. Za dodavanje računa prvo ga otključajte.</p> : null}

      <section className="metric-grid">
        <div className="metric">
          <span>Računa</span>
          <strong>{count}</strong>
          <small>{bookStatusLabel}</small>
        </div>
        {tape ? <div className="metric">
          <span>Ukupno</span>
          <strong>{decimalText(totals.gross)}</strong>
          <small>2020 Kupac · 2419 Pazar</small>
        </div> : <>
        <div className="metric">
          <span>Osnovica</span>
          <strong>{decimalText(totals.base)}</strong>
          <small>zbir poreskih osnovica</small>
        </div>
        <div className="metric">
          <span>PDV / Ukupno</span>
          <strong>{decimalText(totals.vat)} / {decimalText(totals.gross)}</strong>
          <small>izlazni PDV i bruto iznos</small>
        </div></>}
      </section>

      <section id="zapisi" style={{ scrollMarginTop: 120 }} className="admin-panel">
        <div className="panel-header">
          <h3>Računi u KIF knjizi</h3>
          <span>{count} redova</span>
        </div>
        <InvoiceBookPager path={path} view={view} />
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>KIF broj</th>
                <th>Kupac</th>
                <th>Račun</th>
                {!tape && <th>Konto prihoda</th>}
                <th>Datum</th>
                {!tape && <th className="amount">Osnovica</th>}
                {!tape && <th className="amount">PDV</th>}
                <th className="amount">Ukupno</th>
                {!tape && <th>Razrada</th>}
                <th>Status</th>
                <th>Akcija</th>
              </tr>
            </thead>
            <tbody>
              {entries.length === 0 ? (
                <tr>
                  <td colSpan={tape ? 7 : 11}>{view.q ? "Nema računa za zadatu pretragu." : "Nema unesenih računa u ovoj KIF knjizi."}</td>
                </tr>
              ) : (
                entries.map((entry) => {
                  const entryStatus = invoiceEntryPostingLabel(entry, journalStatusesById);

                  return (
                  <tr key={entry.id}>
                    <td data-label="KIF broj">
                      <strong>{entry.internal_kif_number}</strong>
                      {entry.note ? <small>{entry.note}</small> : null}
                    </td>
                    <td data-label="Kupac">
                      {entry.kupac.naziv}
                      <small>{entry.kupac.pib ?? ""}</small>
                    </td>
                    <td data-label="Račun">
                      {entry.entry_kind === kifEntryKinds.pazar
                        ? `Pazar${entry.pazar_report_number ? ` · ${entry.pazar_report_number}` : ""}`
                        : normalizeFiscalInvoiceNumber(entry.customer_invoice_number)}
                      {entry.entry_kind === kifEntryKinds.pazar ? (
                        <small>
                          {pazarPeriodLabel(entry)}
                          {entry.pazar_cash_register ? ` · ${entry.pazar_cash_register}` : ""}
                        </small>
                      ) : null}
                    </td>
                    {!tape && <>
                    <td data-label="Konto prihoda">
                      {entry.revenue_account
                        ? `${entry.revenue_account.sifra} - ${entry.revenue_account.naziv}`
                        : "-"}
                    </td>
                    </>}
                    <td data-label="Datum">{displayDate(entry.invoice_date)}</td>
                    {!tape && <>
                    <td className="amount" data-label="Osnovica">{decimalText(entry.total_base)}</td>
                    <td className="amount" data-label="PDV">{decimalText(entry.total_output_vat)}</td>
                    </>}
                    <td className="amount" data-label="Ukupno">{decimalText(entry.total_gross)}</td>
                    {!tape && <>
                    <td data-label="Razrada">
                      {entry.tax_lines.map((line) => (
                        <small key={line.id}>
                          {decimalText(line.vat_rate_percent)}%: {decimalText(line.tax_base)} +{" "}
                          {decimalText(line.output_vat_amount)}
                        </small>
                      ))}
                    </td>
                    </>}
                    <td data-label="Status">
                      <span className={statusClass(entryStatus)}>{entryStatus}</span>
                    </td>
                    <td data-label="Akcija">
                      <KifEntryDelete entry={entry} bookId={kifBook.id}
                        locked={activeYear.zakljucena || isPdvLocked || kifBook.status !== "OPEN"} />
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
