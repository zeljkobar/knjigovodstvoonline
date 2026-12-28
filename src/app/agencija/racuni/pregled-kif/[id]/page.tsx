import { loadInvoiceJournalStatuses, invoiceBookPostingLabel, invoiceEntryPostingLabel } from "@/lib/invoice-posting-status";
import Link from "next/link";
import { requireAnyRole } from "@/lib/auth";
import { normalizeFiscalInvoiceNumber } from "@/lib/invoice-number";
import { requirePermissionForUser } from "@/lib/permissions";
import { kifEntryKinds } from "@/lib/kif-pazar";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";

type PregledKifDetailPageProps = {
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

  return numeric.toLocaleString("de-DE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function displayDate(date: Date) {
  return date.toLocaleDateString("sr-Latn-ME");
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


export default async function PregledKifDetailPage({ params }: PregledKifDetailPageProps) {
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
        orderBy: {
          redni_broj: "desc"
        },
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
      }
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

  const totals = kifBook.entries.reduce(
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
  const journalStatusesById = await loadInvoiceJournalStatuses(kifBook.entries, user.agencija_id);

  const isPdvLocked = Boolean(await prisma.pdvPeriod.findFirst({
    where: { agencija_id: user.agencija_id!, firma_id: activeCompany.id, status: "LOCKED", datum_od: { lte: kifBook.kif_date }, datum_do: { gte: kifBook.kif_date } },
    select: { id: true }
  }));

  const bookStatusLabel = invoiceBookPostingLabel(kifBook.entries, journalStatusesById);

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
          <strong>{kifBook.entries.length}</strong>
          <small>{bookStatusLabel}</small>
        </div>
        <div className="metric">
          <span>Osnovica</span>
          <strong>{decimalText(totals.base)}</strong>
          <small>zbir poreskih osnovica</small>
        </div>
        <div className="metric">
          <span>PDV / Ukupno</span>
          <strong>{decimalText(totals.vat)} / {decimalText(totals.gross)}</strong>
          <small>izlazni PDV i bruto iznos</small>
        </div>
      </section>

      <section className="admin-panel">
        <div className="panel-header">
          <h3>Računi u KIF knjizi</h3>
          <span>{kifBook.entries.length} redova</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>KIF broj</th>
                <th>Kupac</th>
                <th>Račun</th>
                <th>Konto prihoda</th>
                <th>Datum</th>
                <th className="amount">Osnovica</th>
                <th className="amount">PDV</th>
                <th className="amount">Ukupno</th>
                <th>Razrada</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {kifBook.entries.length === 0 ? (
                <tr>
                  <td colSpan={10}>Nema unesenih računa u ovoj KIF knjizi.</td>
                </tr>
              ) : (
                kifBook.entries.map((entry) => {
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
                    <td data-label="Konto prihoda">
                      {entry.revenue_account
                        ? `${entry.revenue_account.sifra} - ${entry.revenue_account.naziv}`
                        : "-"}
                    </td>
                    <td data-label="Datum">{displayDate(entry.invoice_date)}</td>
                    <td className="amount" data-label="Osnovica">{decimalText(entry.total_base)}</td>
                    <td className="amount" data-label="PDV">{decimalText(entry.total_output_vat)}</td>
                    <td className="amount" data-label="Ukupno">{decimalText(entry.total_gross)}</td>
                    <td data-label="Razrada">
                      {entry.tax_lines.map((line) => (
                        <small key={line.id}>
                          {decimalText(line.vat_rate_percent)}%: {decimalText(line.tax_base)} +{" "}
                          {decimalText(line.output_vat_amount)}
                        </small>
                      ))}
                    </td>
                    <td data-label="Status">
                      <span className={statusClass(entryStatus)}>{entryStatus}</span>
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
