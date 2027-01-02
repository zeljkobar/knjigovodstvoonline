import { workPlanId } from "@/lib/chart-period";
import { bookFilter, bookWindow, bookSearch, bookSummary } from "@/lib/invoice-book-page";
import { InvoiceBookPager } from "@/components/InvoiceBookPager";
import { bookAmount, localDate } from "@/lib/report-format";
import { DokumentaOriginal } from "@/components/DokumentaOriginal";
import { AccountSearchSelect } from "@/components/AccountSearchSelect";
import { invoiceEntryPostingLabel } from "@/lib/invoice-posting-status";
import Link from "next/link";
import { Prisma } from "@prisma/client";
import { parseMoneyToCents } from "@/lib/payroll";
import "./filters.css";
import { requireAnyRole } from "@/lib/auth";
import { normalizeFiscalInvoiceNumber } from "@/lib/invoice-number";
import { requirePermissionForUser } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";

type PregledKufDetailPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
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


function statusClass(label: string) {
  if (label === "Knjiženo") {
    return "status-pill status-pill--success";
  }

  if (label === "Djelimično knjižena") {
    return "status-pill status-pill--warning";
  }

  return "status-pill";
}


export default async function PregledKufDetailPage({ params, searchParams }: PregledKufDetailPageProps) {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const { id } = await params;
  const query = await searchParams;
  const value = (key: string) => { const raw = query[key]; return (Array.isArray(raw) ? raw[0] ?? "" : raw ?? "").trim().slice(0,120); };
  const filters = { supplier:value("dobavljac"), number:value("broj"), account:value("konto"), status:value("status"), dateType:value("datum_vrsta") === "prijem" ? "prijem" : "racun", from:value("od"), to:value("do"), min:value("iznos_od"), max:value("iznos_do") };
  const workContext = await readWorkContext();

  if (workContext.firmaId) {
    await requirePermissionForUser(user, {
      firmaId: workContext.firmaId,
      modul: "ulazni_racuni",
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
        <p className="admin-message">KUF knjiga nije dostupna za aktivni kontekst.</p>
      </div>
    );
  }

  const kufBook = await prisma.kufBook.findFirst({
    where: {
      id,
      agencija_id: user.agencija_id,
      firma_id: activeCompany.id,
      poslovna_godina_id: activeYear.id,
      is_deleted: false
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
      status: true
    }
  });

  if (!kufBook) {
    return (
      <div className="admin-stack">
        <p className="admin-message">KUF knjiga nije pronađena.</p>
        <Link className="secondary-button" href="/agencija/racuni/pregled-kuf">
          Nazad na pregled
        </Link>
      </div>
    );
  }

  const dateValid = (v:string) => !v || (/^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v);
  const amount = (v:string) => {
    if (!v) return undefined;
    if (!/^-?\d{1,12}([.,]\d{1,2})?$/.test(v)) return null;
    const parsed = parseMoneyToCents(v.replace(/^-/, ""));
    return parsed === null ? null : v.startsWith("-") ? -parsed : parsed;
  };
  const min=amount(filters.min), max=amount(filters.max);
  const invalid = !dateValid(filters.from)||!dateValid(filters.to)||(filters.from&&filters.to&&filters.from>filters.to)||min===null||max===null||(min!==undefined&&max!==undefined&&min!==null&&max!==null&&min>max);
  const scope = { agencija_id: user.agencija_id!, firma_id: activeCompany.id, poslovna_godina_id: activeYear.id };
  const path = "/agencija/racuni/pregled-kuf/" + id;
  const rowScope = { ...scope, kuf_book_id: id, is_deleted: false };
  const filter = bookFilter({ q: value("q"), po_strani: value("po_strani"), strana: value("strana") });
  const preserved = Object.fromEntries(["dobavljac","broj","konto","status","datum_vrsta","od","do","iznos_od","iznos_do"]
    .filter(key => value(key)).map(key => [key, value(key)]));
  const filtered = !!filter.q || Object.entries(filters).some(([k,v]) => k !== "dateType" && v !== "");
  const { entries, view, count, totals, journalStatusesById, postingLabel, suppliers, accounts } = await prisma.$transaction(async tx => {
    const summary = await bookSummary(tx, scope, id, "KUF");
    const suppliers = await tx.komitent.findMany({
      where: { kufEntries: { some: rowScope } },
      select: { id: true, naziv: true, pib: true }
    });
    suppliers.sort((a,b) => a.naziv.localeCompare(b.naziv, "sr-Latn"));
    const accounts = await tx.firmaKonto.findMany({
      where: { plan_id: await workPlanId(tx), firma_id: activeCompany.id, kufExpenseEntries: { some: rowScope } },
      select: { sifra: true, naziv: true }
    });
    accounts.sort((a,b) => a.sifra.localeCompare(b.sifra));
    const conditions: Prisma.KufEntryWhereInput[] = [rowScope, bookSearch(filter.q).kuf];
    if (invalid) conditions.push({ id: { in: [] } });
    if (filters.supplier) conditions.push(suppliers.some(p => p.id === filters.supplier)
      ? { dobavljac_id: filters.supplier } : { id: { in: [] } });
    if (filters.account) conditions.push(filters.account === "BEZ_KONTA"
      ? { expense_account_id: null } : { expense_account: { sifra: filters.account } });
    if (filters.status) {
      const posted = [...summary.journalStatusesById].filter(([, status]) => status === "POSTED").map(([key]) => key);
      if (filters.status === "POSTED") conditions.push({ journal_id: { in: posted } });
      else if (filters.status === "DRAFT") conditions.push({ OR: [{ journal_id: null }, { journal_id: { notIn: posted } }] });
      else conditions.push({ id: { in: [] } });
    }
    if (!invalid) {
      const range = {
        gte: filters.from ? new Date(filters.from) : undefined,
        lt: filters.to ? new Date(Date.parse(filters.to) + 86400000) : undefined
      };
      if (filters.from || filters.to) conditions.push(filters.dateType === "prijem" ? { receipt_date: range } : { invoice_date: range });
      if (min != null || max != null) conditions.push({ total_gross: {
        gte: min == null ? undefined : new Prisma.Decimal(min).div(100),
        lte: max == null ? undefined : new Prisma.Decimal(max).div(100)
      } });
    }
    const where = { AND: conditions };
    if (filters.number && !invalid) {
      // Normalisation can also remove spaces and extra separators in fiscal numbers.
      const numbers = await tx.kufEntry.findMany({
        where, select: { id: true, internal_kuf_number: true, supplier_invoice_number: true }
      });
      const number = filters.number.toLocaleLowerCase("sr-Latn");
      const ids = numbers.filter(e => [e.internal_kuf_number, e.supplier_invoice_number, normalizeFiscalInvoiceNumber(e.supplier_invoice_number)]
        .some(n => (n ?? "").toLocaleLowerCase("sr-Latn").includes(number))).map(e => e.id);
      conditions.push({ id: { in: ids } });
    }
    const matches = filtered ? await tx.kufEntry.aggregate({
      where, _count: { _all: true }, _sum: { total_base: true, total_input_vat: true, total_gross: true }
    }) : null;
    const view = bookWindow(filter, matches?._count._all ?? summary.count);
    const totals = matches ? {
      base: matches._sum.total_base ?? 0, vat: matches._sum.total_input_vat ?? 0, gross: matches._sum.total_gross ?? 0
    } : summary.totals;
    const entries = await tx.kufEntry.findMany({
      where,
      orderBy: [{ redni_broj: "desc" }, { id: "desc" }],
      skip: view.skip,
      take: view.take,
      select: {
        id: true,
        dobavljac_id: true,
        internal_kuf_number: true,
        primljeniDokumenti: { select: { id: true, item_id: true, qr_link: true, naziv: true } },
        supplier_invoice_number: true,
        invoice_date: true,
        receipt_date: true,
        total_base: true,
        total_input_vat: true,
        non_deductible_vat: true,
        total_gross: true,
        status: true,
        posting_status: true,
        journal_id: true,
        note: true,
        expense_account: {
          select: {
            sifra: true,
            naziv: true
          }
        },
        dobavljac: {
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
            input_vat_amount: true
          }
        }
      }
    });
    return { ...summary, totals, entries, view, suppliers, accounts };
  }, { isolationLevel: "RepeatableRead" });
  const bookStatusLabel = count ? postingLabel : "Otvorena";
  const isPdvLocked = Boolean(await prisma.pdvPeriod.findFirst({
    where: { agencija_id: user.agencija_id!, firma_id: activeCompany.id, status: "LOCKED", datum_od: { lte: kufBook.kuf_date }, datum_do: { gte: kufBook.kuf_date } },
    select: { id: true }
  }));



  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <h2>{kufBook.internal_kuf_number}</h2>
          <p>
            Pregled KUF knjige · {mjeseci[kufBook.mjesec - 1] ?? kufBook.mjesec}{" "}
            {activeYear.godina} · {kufBook.racun_vrsta.naziv} · datum KUF-a{" "}
            {displayDate(kufBook.kuf_date)}
          </p>
        </div>
        <div className="table-actions">
          <Link className="secondary-button" href="/agencija/racuni/pregled-kuf">
            Nazad
          </Link>
          {!isPdvLocked ? <Link className="secondary-button" href={`/agencija/racuni/kuf/${kufBook.id}`}>
            Dodaj račun/e
          </Link> : null}
        </div>
      </header>

      {isPdvLocked ? <p className="admin-message">PDV period je zaključan. Za dodavanje računa prvo ga otključajte.</p> : null}

      <section className="admin-panel" aria-label="Filteri računa">
        <h3>Filteri računa</h3>
        <form method="get" className="admin-form kuf-book-filters">
          <input type="hidden" name="po_strani" value={view.size}/>
          <input type="hidden" name="q" value={view.q}/>
          <label>Dobavljač<select name="dobavljac" defaultValue={filters.supplier}><option value="">Svi dobavljači</option>{suppliers.map(p=><option key={p.id} value={p.id}>{p.naziv}{p.pib?` (${p.pib})`:""}</option>)}</select></label>
          <label>Broj računa / KUF broj<input name="broj" defaultValue={filters.number} placeholder="Unesite dio broja" maxLength={120}/></label>
          <label>Konto troška<AccountSearchSelect name="konto" defaultValue={filters.account}><option value="">Sva konta</option><option value="BEZ_KONTA">Bez konta</option>{accounts.map(a=><option key={a.sifra} value={a.sifra}>{a.sifra} — {a.naziv}</option>)}</AccountSearchSelect></label>
          <label>Status knjiženja<select name="status" defaultValue={filters.status}><option value="">Svi statusi</option><option value="POSTED">Knjiženo</option><option value="DRAFT">Neproknjiženo</option></select></label>
          <label>Vrsta datuma<select name="datum_vrsta" defaultValue={filters.dateType}><option value="racun">Datum računa</option><option value="prijem">Datum prijema</option></select></label>
          <label>Datum od<input type="date" name="od" defaultValue={filters.from}/></label>
          <label>Datum do<input type="date" name="do" defaultValue={filters.to}/></label>
          <label>Ukupno od (EUR)<input name="iznos_od" inputMode="decimal" placeholder="0,00" defaultValue={filters.min} maxLength={15}/></label>
          <label>Ukupno do (EUR)<input name="iznos_do" inputMode="decimal" placeholder="0,00" defaultValue={filters.max} maxLength={15}/></label>
          <div className="table-actions"><button type="submit">Filtriraj</button><Link className="secondary-button" href={`/agencija/racuni/pregled-kuf/${kufBook.id}`}>Poništi filtere</Link></div>
        </form>
        {invalid?<p role="alert" className="admin-message">Provjerite datume i iznose filtera. Početak raspona ne može biti veći od kraja.</p>:null}
        {filtered?<p role="status">Pronađeno {view.matched} od {count} računa. Zbirni iznosi odnose se na filtrirane račune.</p>:null}
      </section>

      <section className="metric-grid">
        <div className="metric">
          <span>Računa</span>
          <strong>{view.matched}</strong>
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
          <small>ulazni PDV i bruto iznos</small>
        </div>
      </section>

      <section id="zapisi" style={{ scrollMarginTop: 120 }} className="admin-panel">
        <div className="panel-header">
          <h3>Računi u KUF knjizi</h3>
          <span>{view.matched} redova{filtered?` / ${count} ukupno`:""}</span>
        </div>
        <InvoiceBookPager path={path} view={view} filters={preserved} />
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>KUF broj</th>
                <th>Dobavljač</th>
                <th>Račun</th>
                <th>Konto troška</th>
                <th>Datumi</th>
                <th className="amount">Osnovica</th>
                <th className="amount">PDV</th>
                <th className="amount">Ukupno</th>
                <th>Razrada</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {entries.length === 0 ? (
                <tr>
                  <td colSpan={10}>{filtered?"Nema računa koji odgovaraju izabranim filterima.":"Nema unesenih računa u ovoj KUF knjizi."}</td>
                </tr>
              ) : (
                entries.map((entry) => {
                  const entryStatus = invoiceEntryPostingLabel(entry, journalStatusesById);

                  return (
                  <tr key={entry.id}>
                    <td data-label="KUF broj">
                      <strong>{entry.internal_kuf_number}</strong>
                      <DokumentaOriginal entryId={entry.id} documents={entry.primljeniDokumenti} />
                      {entry.note ? <small>{entry.note}</small> : null}
                    </td>
                    <td data-label="Dobavljač">
                      {entry.dobavljac.naziv}
                      <small>{entry.dobavljac.pib ?? ""}</small>
                    </td>
                    <td data-label="Račun">{normalizeFiscalInvoiceNumber(entry.supplier_invoice_number)}</td>
                    <td data-label="Konto troška">
                      {entry.expense_account
                        ? `${entry.expense_account.sifra} - ${entry.expense_account.naziv}`
                        : "-"}
                    </td>
                    <td data-label="Datumi">
                      {displayDate(entry.invoice_date)}
                      <small>prijem {displayDate(entry.receipt_date)}</small>
                    </td>
                    <td className="amount" data-label="Osnovica">{decimalText(entry.total_base)}</td>
                    <td className="amount" data-label="PDV">
                      {decimalText(entry.total_input_vat)}
                      {Number(entry.non_deductible_vat.toString()) > 0 ? (
                        <small>neodbitni {decimalText(entry.non_deductible_vat)}</small>
                      ) : null}
                    </td>
                    <td className="amount" data-label="Ukupno">{decimalText(entry.total_gross)}</td>
                    <td data-label="Razrada">
                      {entry.tax_lines.map((line) => (
                        <small key={line.id}>
                          {decimalText(line.vat_rate_percent)}%: {decimalText(line.tax_base)} +{" "}
                          {decimalText(line.input_vat_amount)}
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
