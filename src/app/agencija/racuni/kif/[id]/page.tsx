import { planIdFor } from "@/lib/chart-period";
import { KifEntryDelete } from "../KifEntryDelete";
import { uuidPattern } from "@/lib/dokumentacija";
import { bookFilter, bookWindow, bookSearch, bookSummary, type BookQuery } from "@/lib/invoice-book-page";
import { InvoiceBookPager, bookLink } from "@/components/InvoiceBookPager";
import { bookAmount, localDate } from "@/lib/report-format";
import { pendingKifInvoices } from "@/lib/office-kif";
import { effectiveInvoiceType } from "@/lib/posting-template";
import { AccountSearchSelect } from "@/components/AccountSearchSelect";
import { invoiceEntryPostingLabel } from "@/lib/invoice-posting-status";
import Link from "next/link";
import {
  createKifEntry,
  createKifPazar,
  importFiscalInvoicesToKif,
  postInvoiceBook,
  updateKifEntry,
  updateKifPazar
} from "../../actions";
import { KifPazarForm } from "@/components/KifPazarForm";
import { KifTaxLinesForm } from "@/components/KifTaxLinesForm";
import { PartnerSearchInput } from "@/components/PartnerSearchInput";
import { VatTransactionFields } from "@/components/VatTransactionFields";
import { VatTransactionTypeSelect } from "@/components/VatTransactionTypeSelect";
import {
  invoicePostingAccountSources,
  invoicePostingDocumentTypes,
  invoicePostingFields,
  mergeCompanyAccountPlan
} from "@/lib/account-plan";
import { requireAnyRole } from "@/lib/auth";
import { normalizeFiscalInvoiceNumber } from "@/lib/invoice-number";
import { requirePermissionForUser } from "@/lib/permissions";
import {
  isTapeBook,
  kifEntryKinds,
  pazarPaymentLabel,
  pazarPeriodTypes
} from "@/lib/kif-pazar";
import { prisma } from "@/lib/prisma";
import { vatTransactionLabels } from "@/lib/vat-transaction";
import { readWorkContext } from "@/lib/work-context";

type KifBookPageProps = {
  params: Promise<{
    id: string;
  }>;
  searchParams?: Promise<BookQuery & {
    edit?: string;
    pazar_edit?: string;
    unos?: string;
    poruka?: string;
    detalj?: string;
  }>;
};

const poruke: Record<string, string> = {
  kif_knjiga_sacuvana: "KIF knjiga je otvorena.",
  kif_sacuvan: "Račun je dodat u KIF.",
  kif_izmijenjen: "Račun je izmijenjen.",
  kif_obrisan: "Račun je obrisan iz KIF-a.",
  kif_kontekst: "Izaberite aktivnu firmu i poslovnu godinu.",
  kif_obavezno: "Kupac, broj računa, datum računa i ukupan iznos su obavezni.",
  kif_konto_obavezan: "Konto prihoda je obavezno jer šema koristi konto iz unosa računa.",
  kif_iznosi: "Provjerite osnovice i PDV iznose.",
  kif_ukupno: "Ukupno računa se ne slaže sa zbirom osnovica i PDV-a.",
  kif_konto: "Konto prihoda mora biti aktivno analitičko konto.",
  kif_knjiga: "KIF knjiga nije otvorena za unos.",
  kif_dupli_broj: "Račun sa istim kupcem, brojem i datumom već postoji u KIF-u.",
  kif_fiskalni_preuzeti: "Izabrani fiskalizovani računi su preuzeti u KIF.",
  kif_fiskalni_izbor: "Izaberite najmanje jedan fiskalizovani račun za preuzimanje.",
  kif_fiskalni_mjesec: "Fiskalizovani račun mora pripadati mjesecu ove KIF knjige.",
  kif_fiskalni_pdv: "Provjerite aktivne PDV stope i zbirove poreskih stavki na izabranim računima.",
  kif_fiskalni_nalog: "Provjerite vezu fakture sa izvornim nalogom. Izbor nije prenesen.",
  kif_fiskalni_duplikat: "Mogući duplikat. Provjerite IKOF, broj računa i postojeće naloge. Izbor nije prenesen.",
  kif_fiskalni_pretplata: "Preuzimanje fiskalnih računa u KIF čeka obnovu pretplate agencije.",
  kif_fiskalni_period: "PDV period ove KIF knjige je zaključan.",
  kif_fiskalni_greska: "Računi nijesu preuzeti. Osvježite stranicu i provjerite njihov fiskalni status.",
  kif_export_pdv: "Izvoz, oslobođeni promet i promet van PDV-a ne mogu imati obračunat PDV.",
  kif_pazar_sacuvan: "Pazar je dodat u KIF.",
  kif_pazar_izmijenjen: "Pazar je izmijenjen.",
  kif_pazar_obavezno: "Izaberite period i unesite ukupan pazar.",
  kif_pazar_mjesec: "Period pazara mora pripadati mjesecu i godini ove KIF knjige.",
  kif_pazar_iznosi: "Unesite poreske osnovice i izlazni PDV pazara.",
  kif_pazar_ukupno: "Ukupan pazar se ne slaže sa zbirom osnovica i PDV-a.",
  kif_pazar_naplata: "Zbir gotovine, kartica, virmana i ostalog mora biti jednak ukupnom pazaru.",
  kif_pazar_preklapanje:
    "Pazar za ovu kasu i period preklapa se sa već unesenim dnevnim ili mjesečnim pazarom.",
  kif_pazar_greska: "Pazar nije sačuvan. Provjerite podatke.",
  kif_pazar_uvoz: "Uvoz je istekao, promet ili podešavanja su promijenjeni ili pazar već postoji. Ponovo preuzmite izvještaj. Kasa i period sačuvanog uvoza ne mogu se mijenjati.",
  prava: "Nemate pravo za ovu akciju nad izlaznim računima.",
  knjizenje_kreiran: "Nalog je kreiran.",
  knjizenje_dodato: "Novi računi su dodati na postojeći nalog.",
  knjizenje_vrsta_naloga: "Za ovu vrstu KIF knjige prvo izaberite vrstu naloga u podešavanjima.",
  knjizenje_ino_konto: "Nije podešeno konto za ino partnera. Dopunite šemu u Računi / Podešavanja.",
  knjizenje_sema: "Šema kontiranja nije kompletna za ovu vrstu knjige.",
  knjizenje_konto: "Neko konto iz šeme nije aktivno analitičko konto.",
  knjizenje_nalog_zakljucan: "Povezani nalog nije dostupan ili ne pripada ovoj KIF knjizi.",
  knjizenje_nema: "Nema neproknjiženih računa za ovu knjigu.",
  knjizenje_razlika_racuna: "KIF nije proknjižen jer jedan zapis ima nedozvoljenu razliku.",
  knjizenje_pazar_sema:
    "KIF nije proknjižen jer nije podešeno konto za jedan od korišćenih načina naplate pazara.",
  knjizenje_nije_balansiran: "Šema knjiženja ne daje izbalansiran nalog.",
  kif_greska: "Račun nije dodat u KIF. Provjerite podatke."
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

function inputDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function displayDate(date: Date) {
  return localDate(date);
}

function decimalText(value: { toString(): string } | number) {
  const numeric = typeof value === "number" ? value : Number(value.toString());

  return bookAmount(numeric);
}

function decimalInput(value: { toString(): string } | number) {
  const numeric = typeof value === "number" ? value : Number(value.toString());

  if (!Number.isFinite(numeric) || numeric === 0) {
    return "";
  }

  return numeric.toFixed(2);
}


function postingStatusClass(label: string) {
  if (label === "Knjiženo") {
    return "status-pill status-pill--success";
  }

  if (label === "Djelimično knjižena") {
    return "status-pill status-pill--warning";
  }

  if (label === "Prazno") {
    return "status-pill status-pill--muted";
  }

  return "status-pill";
}

export default async function KifBookPage({ params, searchParams }: KifBookPageProps) {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const { id } = await params;
  const query = await searchParams;
  const baseMessage = query?.poruka ? poruke[query.poruka] : null;
  const message =
    baseMessage && query?.detalj ? `${baseMessage} ${query.detalj}` : baseMessage;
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
      id: true,
      pdv_obveznik: true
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
            godina: true,
            zakljucena: true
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
        mjesec: true,
        kif_date: true,
        status: true,
        racun_vrsta: {
          select: {
            id: true, sifra: true, sistemska: true,
            naziv: true,
            dokument_tip: true,
            kontiranjePravila: {
              where: {
                aktivno: true
              },
              select: {
                polje_sifra: true,
                konto_izvor: true,
                sifra_konta: true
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
      </div>
    );
  }
  const plan_id = await planIdFor(prisma, kifBook.kif_date);
  const [vatRates, baseAccounts, companyOverrides, businessUnits] = await Promise.all([
    prisma.pdvStopa.findMany({
      where: {
        agencija_id: user.agencija_id,
        aktivna: true
      },
      orderBy: [
        {
          procenat: "desc"
        },
        {
          redosljed: "asc"
        }
      ],
      select: {
        id: true,
        sifra: true,
        naziv: true,
        procenat: true
      }
    }),
    prisma.konto.findMany({
      where: { plan_id,
        sifra: { startsWith: "6" },
        aktivan: true
      },
      select: {
        id: true,
        sifra: true,
        naziv: true,
        klasa: true,
        tip_konta: true,
        analitika_obavezna: true,
        sinteticki_konto: true,
        normalni_saldo: true,
        koristi_radnu_jedinicu: true,
        aktivan: true
      }
    }),
    prisma.firmaKonto.findMany({
      where: { plan_id,
        firma_id: activeCompany.id
      },
      select: {
        id: true,
        konto_id: true,
        sifra: true,
        naziv: true,
        tip_konta: true,
        analitika_obavezna: true,
        sinteticki_konto: true,
        normalni_saldo: true,
        koristi_radnu_jedinicu: true,
        override_type: true,
        napomena: true,
        aktivan: true
      }
    }),
    prisma.poslovnaJedinica.findMany({
      where: {
        agencija_id: user.agencija_id,
        firma_id: activeCompany.id,
        aktivna: true,
        is_deleted: false
      },
      orderBy: [{ sifra: "asc" }, { naziv: "asc" }],
      select: { id: true, sifra: true, naziv: true }
    })
  ]);

  const scope = { agencija_id: user.agencija_id!, firma_id: activeCompany.id, poslovna_godina_id: activeYear.id };
  const rowScope = { ...scope, kif_book_id: id, is_deleted: false };
  const path = "/agencija/racuni/kif/" + id;
  const filter = bookFilter(query);
  const editIds = [query?.edit, query?.pazar_edit].filter(
    (value): value is string => typeof value === "string" && uuidPattern.test(value)
  );
  const monthStart = new Date(Date.UTC(activeYear.godina, kifBook.mjesec - 1, 1));
  const monthEnd = new Date(Date.UTC(activeYear.godina, kifBook.mjesec, 1));
  const tape = isTapeBook(kifBook.racun_vrsta);
  const [pageData, pendingFiscalInvoices, kifJournal, lockedPeriod, effectiveType] = await Promise.all([
    prisma.$transaction(async tx => {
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
          internal_kif_number: true,
          customer_invoice_number: true,
          entry_kind: true,
          pazar_period_type: true,
          pazar_period_from: true,
          pazar_period_to: true,
          pazar_report_number: true,
          pazar_cash_register: true,
          invoice_date: true,
          vat_transaction_type: true,
          total_base: true,
          total_output_vat: true,
          total_gross: true,
          source_type: true,
          posting_status: true,
          posting_mode: true,
          journal_id: true,
          note: true,
          fiskalni_izlazni_racun: {
            select: { id: true, jikr: true }
          },
          oslobodjeno:true, revenue_account: {
            select: {
              sifra: true,
              naziv: true
            }
          },
          kupac: {
            select: {
              id: true,
              naziv: true,
              pib: true,
              is_foreign: true
            }
          },
          tax_lines: {
            orderBy: {
              vat_rate_percent: "desc"
            },
            select: {
              id: true,
              vat_rate_id: true,
              vat_rate_percent: true,
              tax_base: true,
              output_vat_amount: true
            }
          },
          pazar_payments: {
            orderBy: {
              payment_method: "asc"
            },
            select: {
              payment_method: true,
              amount: true
            }
          }
        }
      });
      const editable = editIds.length ? await tx.kifEntry.findMany({
        where: { ...rowScope, id: { in: editIds } },
        include: {
          kupac: { select: { id: true, naziv: true, pib: true, is_foreign: true } },
          revenue_account: { select: { sifra: true, naziv: true } },
          fiskalni_izlazni_racun: { select: { id: true } },
          pazar_payments: { orderBy: { payment_method: "asc" } },
          tax_lines: { orderBy: { vat_rate_percent: "desc" } }
        }
      }) : [];
      return { ...summary, view, entries, editable };
    }, { isolationLevel: "RepeatableRead" }),
    tape ? [] : prisma.fiskalniIzlazniRacun.findMany({
      where: {
        ...pendingKifInvoices({ agencija_id: user.agencija_id, firma_id: activeCompany.id, poslovna_godina_id: activeYear.id }),
        datum_racuna: { gte: monthStart, lt: monthEnd }
      },
      orderBy: [{ datum_racuna: "asc" }, { broj_racuna: "asc" }],
      select: {
        id: true, nalog_id: true, interni_broj: true, broj_racuna: true, datum_racuna: true, ukupno_osnovica: true,
        ukupno_izlazni_pdv: true, ukupno_sa_pdv: true, jikr: true, fiscal_status: true,
        kupac: { select: { naziv: true, pib: true } }
      }
    }),
    prisma.nalog.findFirst({
      where: {
        ...scope,
        source_type: invoicePostingDocumentTypes.kif,
        izvorni_dokument_id: kifBook.id,
        is_deleted: false
      },
      select: { id: true }
    }),

    prisma.pdvPeriod.findFirst({
      where: { agencija_id: user.agencija_id!, firma_id: activeCompany.id, status: "LOCKED", datum_od: { lte: kifBook.kif_date }, datum_do: { gte: kifBook.kif_date } },
      select: { id: true }
    }),
    effectiveInvoiceType(prisma, activeCompany.id, kifBook.racun_vrsta.id,plan_id)
  ]);
  const { entries, view, editable, count: entryCount, unpostedCount, journalStatusesById, postingLabel, totals } = pageData;
  const isPdvLocked = Boolean(lockedPeriod);
  const isLocked = activeYear.zakljucena || kifBook.status !== "OPEN" || isPdvLocked;
  const revenueAccounts = mergeCompanyAccountPlan(baseAccounts, companyOverrides)
    .filter(
      (account) =>
        account.aktivan && account.tip_konta === "analiticko" && account.sifra.startsWith("6")
    )
    .sort((a, b) => a.sifra.localeCompare(b.sifra));
  if (effectiveType) kifBook.racun_vrsta = effectiveType;
  const fields = invoicePostingFields(kifBook.racun_vrsta.dokument_tip, vatRates);
  const ruleByField = new Map(
    kifBook.racun_vrsta.kontiranjePravila.map((rule) => [rule.polje_sifra, rule])
  );
  const baseFields = fields.filter(
    (field) => field.code.startsWith("OSNOVICA_") || field.code.startsWith("OSLOBODJENO_")
  );
  const revenueAccountRequired = baseFields.some((field) => {
    const rule = ruleByField.get(field.code);

    return (rule?.konto_izvor ?? field.accountSource) === invoicePostingAccountSources.inputExpense;
  });
  const fixedRevenueAccounts = Array.from(
    new Set(
      baseFields
        .map((field) => ruleByField.get(field.code))
        .filter((rule) => rule?.konto_izvor === invoicePostingAccountSources.fixed)
        .map((rule) => rule?.sifra_konta)
        .filter((code): code is string => Boolean(code))
    )
  );
  const defaultRevenueAccount = effectiveType?.managed || revenueAccountRequired ? "" : fixedRevenueAccounts[0] ?? "";
  const editingEntry = query?.edit
    ? editable.find(
        (entry) => entry.id === query.edit && entry.entry_kind === kifEntryKinds.invoice && !entry.fiskalni_izlazni_racun
      )
    : null;
  const editingPazar = query?.pazar_edit
    ? editable.find(
        (entry) =>
          entry.id === query.pazar_edit && entry.entry_kind === kifEntryKinds.pazar
      )
    : null;
  const showPazarForm = !tape && (query?.unos === "pazar" || Boolean(editingPazar));
  const formAction = editingEntry ? updateKifEntry : createKifEntry;
  const editingBuyer = editingEntry
    ? {
        id: editingEntry.kupac.id,
        naziv: editingEntry.kupac.naziv,
        pib: editingEntry.kupac.pib,
        scope: "RECORDED",
        isForeign: editingEntry.kupac.is_foreign,
        label: `${editingEntry.kupac.naziv}${editingEntry.kupac.pib ? ` (${editingEntry.kupac.pib})` : ""}`
      }
    : null;
  const formRevenueAccount =
    editingEntry?.revenue_account?.sifra ?? defaultRevenueAccount;
  const formHint = tape ? "Kupac 2020 duguje · Pazar 2419 potražuje" : editingEntry
    ? editingEntry.internal_kif_number
    : revenueAccountRequired
      ? "Konto prihoda je obavezno po šemi"
      : "Konto prihoda je preuzet iz šeme ako je podešen";
  const journalId = kifJournal?.id ?? null;
  const defaultMonth = `${activeYear.godina}-${String(kifBook.mjesec).padStart(2, "0")}`;
  const now = new Date();
  const defaultDailyDate =
    now.getFullYear() === activeYear.godina && now.getMonth() + 1 === kifBook.mjesec
      ? inputDate(now)
      : `${defaultMonth}-01`;

  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <h2>{kifBook.internal_kif_number}</h2>
          <p>
            {mjeseci[kifBook.mjesec - 1] ?? kifBook.mjesec} {activeYear.godina} · datum KIF-a{" "}
            {displayDate(kifBook.kif_date)} · {kifBook.racun_vrsta.naziv}
          </p>
        </div>
        <Link className="secondary-button" href="/agencija/racuni/kif">
          Novi KIF
        </Link>
      </header>

      {message ? <p className="admin-message">{message}</p> : null}

      {isPdvLocked ? <p className="admin-message">PDV period je zaključan. Za dodavanje računa prvo ga otključajte.</p> : null}

      <section className="admin-form-section">
        <div className="panel-header">
          <div>
            <h3>
              {showPazarForm
                ? editingPazar
                  ? "Izmjena pazara"
                  : "Unos pazara"
                : editingEntry
                  ? "Izmjena izlaznog računa"
                  : "Unos izlaznog računa"}
            </h3>
            <span>
              {showPazarForm
                ? "Dnevni ili mjesečni zbirni promet ulazi u KIF i PDV evidenciju."
                : formHint}
            </span>
          </div>
          {!tape && <div className="button-row kif-entry-tabs">
            <Link
              aria-current={showPazarForm ? undefined : "page"}
              className={`kif-entry-tab${showPazarForm ? "" : " kif-entry-tab--active"}`}
              href={`/agencija/racuni/kif/${kifBook.id}#kif-entry-form`}
            >
              Izlazna faktura
            </Link>
            <Link
              aria-current={showPazarForm ? "page" : undefined}
              className={`kif-entry-tab${showPazarForm ? " kif-entry-tab--active" : ""}`}
              href={`/agencija/racuni/kif/${kifBook.id}?unos=pazar#kif-pazar-form`}
            >
              Unesi pazar
            </Link>
          </div>}
        </div>

        {!tape && vatRates.length === 0 ? (
          <p className="admin-message">
            Nema aktivnih PDV stopa. Prvo ih podesite u podešavanjima.
          </p>
        ) : null}

        {showPazarForm ? (
          <div id="kif-pazar-form">
            <KifPazarForm
              action={editingPazar ? updateKifPazar : createKifPazar}
              managed={effectiveType?.managed}
              bookId={kifBook.id}
              companyId={activeCompany.id}
              defaultDailyDate={defaultDailyDate}
              defaultMonth={defaultMonth}
              defaultRevenueAccount={defaultRevenueAccount}
              disabled={isLocked}
              initial={
                editingPazar &&
                editingPazar.pazar_period_type &&
                editingPazar.pazar_period_from &&
                editingPazar.pazar_period_to
                  ? {
                      id: editingPazar.id,
                      oslobodjeno:editingPazar.oslobodjeno,
                      sourceImported: Boolean(editingPazar.pazar_source_provider),
                      periodType: editingPazar.pazar_period_type,
                      periodFrom: inputDate(editingPazar.pazar_period_from),
                      periodTo: inputDate(editingPazar.pazar_period_to),
                      reportNumber: editingPazar.pazar_report_number ?? "",
                      cashRegister: editingPazar.pazar_cash_register ?? "",
                      total: decimalInput(editingPazar.total_gross),
                      revenueAccountCode:
                        editingPazar.revenue_account?.sifra ?? defaultRevenueAccount,
                      note: editingPazar.note ?? "",
                      businessUnitId: editingPazar.poslovna_jedinica_id ?? "",
                      taxLines: editingPazar.tax_lines
                        .filter((line) => line.vat_rate_id)
                        .map((line) => ({
                          vatRateId: line.vat_rate_id!,
                          taxBase: decimalInput(line.tax_base),
                          vatAmount: decimalInput(line.output_vat_amount)
                        })),
                      payments: editingPazar.pazar_payments.map((payment) => ({
                        method: payment.payment_method,
                        amount: decimalInput(payment.amount)
                      }))
                    }
                  : null
              }
              rates={vatRates.map((rate) => ({
                id: rate.id,
                naziv: rate.naziv,
                procenat: rate.procenat.toString()
              }))}
              revenueAccountRequired={revenueAccountRequired}
              revenueAccounts={revenueAccounts.map((account) => ({
                sifra: account.sifra,
                naziv: account.naziv
              }))}
              businessUnits={businessUnits}
            />
            {editingPazar ? (
              <div className="form-actions">
                <Link
                  className="secondary-button"
                  href={bookLink(path, view, {}) + "#zapisi"}
                >
                  Odustani
                </Link>
              </div>
            ) : null}
          </div>
        ) : (
        <form
          key={editingEntry?.id ?? "new-kif-entry"}
          id="kif-entry-form"
          className="admin-form kuf-entry-form"
          action={formAction}
        >
          <input name="kif_book_id" type="hidden" value={kifBook.id} />
          {editingEntry ? <input name="kif_entry_id" type="hidden" value={editingEntry.id} /> : null}
          <PartnerSearchInput
            disabled={isLocked}
            initialPartner={editingBuyer}
            label="Kupac"
            name="kupac_id"
            required
          />
          {businessUnits.length > 0 ? (
            <label>
              <span>Poslovna jedinica (opciono)</span>
              <select
                name="poslovna_jedinica_id"
                defaultValue={editingEntry?.poslovna_jedinica_id ?? ""}
                disabled={isLocked}
              >
                <option value="">Bez poslovne jedinice</option>
                {businessUnits.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.sifra} — {unit.naziv}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {!tape && <><VatTransactionTypeSelect
            disabled={isLocked}
            documentType="KIF"
            initialValue={editingEntry?.vat_transaction_type}
          />
          <VatTransactionFields
            documentType="KIF"
            showFor="EXPORT"
            initialValue={editingEntry?.vat_transaction_type}
          >
            <label>
              <span>Broj izvozne deklaracije</span>
              <input
                name="export_declaration_number"
                defaultValue={editingEntry?.export_declaration_number ?? ""}
                disabled={isLocked}
              />
            </label>
            <label>
              <span>Datum izvozne deklaracije</span>
              <input
                name="export_declaration_date"
                type="date"
                defaultValue={
                  editingEntry?.export_declaration_date
                    ? inputDate(editingEntry.export_declaration_date)
                    : ""
                }
                disabled={isLocked}
              />
            </label>
          </VatTransactionFields></>}
          <label>
            <span>Broj izlaznog računa</span>
            <input
              name="customer_invoice_number"
              defaultValue={normalizeFiscalInvoiceNumber(editingEntry?.customer_invoice_number)}
              required
              disabled={isLocked}
            />
          </label>
          <label>
            <span>Datum računa</span>
            <input
              name="invoice_date"
              type="date"
              defaultValue={editingEntry ? inputDate(editingEntry.invoice_date) : inputDate()}
              required
              disabled={isLocked}
            />
          </label>
          <label>
            <span>Datum dospijeća</span>
            <input
              name="due_date"
              type="date"
              defaultValue={editingEntry?.due_date ? inputDate(editingEntry.due_date) : ""}
              disabled={isLocked}
            />
          </label>
          {tape ? null : effectiveType?.managed ? <p className="admin-hint">Šema određuje konto prema stopi i izabranoj vrsti prometa.</p> :
          <label>
            <span>Konto prihoda/osnovice</span>
            <AccountSearchSelect
              name="revenue_account_code"
              defaultValue={formRevenueAccount}
              required={revenueAccountRequired}
              disabled={isLocked}
            >
              <option value="">-</option>
              {revenueAccounts.map((account) => (
                <option key={`${account.source}-${account.id}`} value={account.sifra}>
                  {`${account.sifra} - ${account.naziv}`}
                </option>
              ))}
            </AccountSearchSelect>
          </label>}
          <label className="form-wide">
            <span>Napomena</span>
            <input
              name="note"
              defaultValue={editingEntry?.note ?? ""}
              placeholder="Opis ili interna napomena"
              disabled={isLocked}
            />
          </label>

          {tape ? (
            <label>
              <span>Ukupan iznos računa</span>
              <input name="invoice_total" inputMode="decimal" required disabled={isLocked}
                defaultValue={editingEntry ? decimalInput(editingEntry.total_gross) : ""} placeholder="0,00" />
            </label>
          ) : <KifTaxLinesForm
            disabled={isLocked}
            initialInvoiceTotal={editingEntry ? decimalInput(editingEntry.total_gross) : ""}
            initialLines={
              editingEntry
                ? editingEntry.tax_lines
                    .filter((line) => line.vat_rate_id)
                    .map((line) => ({
                      vatRateId: line.vat_rate_id!,
                      taxBase: decimalInput(line.tax_base)
                    }))
                : []
            }
            rates={vatRates.map((rate) => ({
              id: rate.id,
              naziv: rate.naziv,
              procenat: rate.procenat.toString()
            }))}
          />}

          <div className="kuf-form-actions">
            <button type="submit" disabled={isLocked || (!tape && vatRates.length === 0)}>
              {editingEntry ? "Sačuvaj izmjenu" : "Unesi u KIF"}
            </button>
            {editingEntry ? (
              <Link className="secondary-button" href={bookLink(path, view, {}) + "#zapisi"}>
                Odustani
              </Link>
            ) : null}
          </div>
        </form>
        )}
      </section>

      <section className="metric-grid">
        <div className="metric">
          <span>Zapisa</span>
          <strong>{entryCount}</strong>
          <small>{postingLabel}</small>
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

      <section className="admin-panel">
        <div className="panel-header">
          <div>
            <h3>Knjiženje KIF-a</h3>
            <span>
              {journalId
                ? `${unpostedCount} računa čeka dodavanje na postojeći nalog`
                : `${unpostedCount} računa čeka knjiženje`}
            </span>
          </div>
          <div className="button-row">
            <span className={postingStatusClass(postingLabel)}>{postingLabel}</span>
            {journalId ? (
              <Link className="secondary-button" href={`/agencija/nalozi/${journalId}`}>
                Vidi nalog
              </Link>
            ) : null}
            {unpostedCount > 0 && !isPdvLocked ? (
              <form action={postInvoiceBook}>
                <input type="hidden" name="dokument_tip" value="KIF" />
                <input type="hidden" name="book_id" value={kifBook.id} />
                <input type="hidden" name="return_to" value={`/agencija/racuni/kif/${kifBook.id}`} />
                <button className="primary-button" type="submit">
                  {journalId ? "Dodaj na nalog" : "Proknjiži KIF"}
                </button>
              </form>
            ) : null}
          </div>
        </div>
      </section>

      {!tape && <section className="admin-panel" id="preuzmi-fakture">
        <div className="panel-header">
          <div>
            <h3>Preuzmi fiskalizovane račune</h3>
            <span>{pendingFiscalInvoices.length
              ? `${pendingFiscalInvoices.length} fiskalizovanih računa čeka prenos u ovu KIF knjigu`
              : "Nema fiskalizovanih računa koji čekaju KIF za ovaj mjesec"}</span>
          </div>
        </div>
        {pendingFiscalInvoices.length ? (
          <form action={importFiscalInvoicesToKif}>
            <input type="hidden" name="kif_book_id" value={kifBook.id} />
            <div className="table-wrap"><table>
              <thead><tr><th>Preuzmi</th><th>Račun / datum</th><th>Kupac</th><th className="amount">Osnovica</th><th className="amount">PDV</th><th className="amount">Ukupno</th><th>Knjiženje</th><th>Fiskalizacija</th></tr></thead>
              <tbody>{pendingFiscalInvoices.map((invoice) => (
                <tr key={invoice.id}>
                  <td data-label="Preuzmi"><input aria-label={`Preuzmi ${invoice.broj_racuna}`} defaultChecked disabled={isLocked}
                    name="fiscal_invoice_id" type="checkbox" value={invoice.id} /></td>
                  <td data-label="Račun / datum"><strong>{invoice.broj_racuna}</strong><small>{invoice.interni_broj} · {displayDate(invoice.datum_racuna)}</small></td>
                  <td data-label="Kupac">{invoice.kupac.naziv}<small>{invoice.kupac.pib ?? ""}</small></td>
                  <td className="amount" data-label="Osnovica">{decimalText(invoice.ukupno_osnovica)}</td>
                  <td className="amount" data-label="PDV">{decimalText(invoice.ukupno_izlazni_pdv)}</td>
                  <td className="amount" data-label="Ukupno">{decimalText(invoice.ukupno_sa_pdv)}</td>
                  <td data-label="Knjiženje">{invoice.nalog_id ? "Ima svoj nalog" : "Čeka knjiženje kroz KIF"}</td>
                  <td data-label="Fiskalizacija">
                    {invoice.fiscal_status === "Fiscalized" ? (
                      <><span className="status-pill status-pill--success">Fiskalizovan</span>
                        {invoice.jikr && <small>JIKR: {invoice.jikr}</small>}</>
                    ) : "Drugi sistem / nije potrebna"}
                  </td>
                </tr>
              ))}</tbody>
            </table></div>
            <p className="muted-text">Računi sa svojim nalogom zadržavaju taj nalog. Račune bez naloga nakon prenosa proknjižite kroz zajednički nalog KIF knjige.</p>
            <div className="form-actions"><button className="primary-button" disabled={isLocked} type="submit">Preuzmi označene u KIF</button></div>
          </form>
        ) : (
          <p className="empty-state">Ovdje će se automatski pojaviti izlazni računi čim ih vlasnik firme ili njegova agencija uspješno fiskalizuju.</p>
        )}
      </section>}

      <section id="zapisi" style={{ scrollMarginTop: 120 }} className="admin-panel">
        <div className="panel-header">
          <h3>Zapisi u KIF knjizi</h3>
          <span>{entryCount} redova</span>
        </div>
        <InvoiceBookPager path={path} view={view} />
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>KIF broj</th>
                <th>Kupac</th>
                <th>Račun</th>
                {!tape && <th>Tip prometa</th>}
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
                  <td colSpan={tape ? 7 : 12}>{view.q ? "Nema računa za zadatu pretragu." : "Nema unesenih računa u ovoj KIF knjizi."}</td>
                </tr>
              ) : (
                entries.map((entry) => (
                  <tr key={entry.id}>
                    <td data-label="KIF broj">
                      <strong>{entry.internal_kif_number}</strong>
                    </td>
                    <td data-label="Kupac">
                      {entry.entry_kind === kifEntryKinds.pazar
                        ? "Krajnji potrošači – pazar"
                        : entry.kupac.naziv}
                      <small>
                        {entry.entry_kind === kifEntryKinds.pazar
                          ? entry.pazar_cash_register ?? "Sve kase"
                          : entry.kupac.pib ?? "-"}
                      </small>
                    </td>
                    <td data-label="Račun">
                      {entry.entry_kind === kifEntryKinds.pazar
                        ? entry.pazar_report_number ?? entry.customer_invoice_number
                        : normalizeFiscalInvoiceNumber(entry.customer_invoice_number)}
                      {entry.entry_kind === kifEntryKinds.pazar &&
                      entry.pazar_period_from &&
                      entry.pazar_period_to ? (
                        <small>
                          {entry.pazar_period_type === pazarPeriodTypes.monthly
                            ? "Mjesečni"
                            : entry.pazar_period_type === pazarPeriodTypes.range ? "Period" : "Dnevni"}{" "}
                          · {displayDate(entry.pazar_period_from)}
                          {entry.pazar_period_from.getTime() !==
                          entry.pazar_period_to.getTime()
                            ? ` – ${displayDate(entry.pazar_period_to)}`
                            : ""}
                        </small>
                      ) : null}
                    </td>
                    {!tape && <>
                    <td data-label="Tip prometa">
                      {entry.entry_kind === kifEntryKinds.pazar
                        ? "Pazar"
                        : vatTransactionLabels[
                            entry.vat_transaction_type as keyof typeof vatTransactionLabels
                          ] ?? entry.vat_transaction_type}
                    </td>
                    <td data-label="Konto prihoda">
                      {entry.revenue_account
                        ? `${entry.revenue_account.sifra} - ${entry.revenue_account.naziv}`
                        : "Iz šeme"}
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
                      {entry.entry_kind === kifEntryKinds.pazar
                        ? entry.pazar_payments.map((payment) => (
                            <small key={payment.payment_method}>
                              {pazarPaymentLabel(payment.payment_method)}:{" "}
                              {decimalText(payment.amount)}
                            </small>
                          ))
                        : null}
                    </td>
                    </>}
                    <td data-label="Status">
                      <span
                        className={
                          invoiceEntryPostingLabel(entry, journalStatusesById) === "Knjiženo"
                            ? "status-pill status-pill--success"
                            : "status-pill"
                        }
                      >
                        {invoiceEntryPostingLabel(entry, journalStatusesById)}
                      </span>
                    </td>
                    <td data-label="Akcija">
                      <div className="table-actions">
                        {entry.posting_status === "UNPOSTED" && !isLocked && !entry.fiskalni_izlazni_racun &&
                        entry.source_type !== "POS_KIF_BATCH" ? (
                          <Link
                            className="table-button"
                            href={
                              entry.entry_kind === kifEntryKinds.pazar
                                ? bookLink(path, view, { pazar_edit: entry.id }) + "#kif-pazar-form"
                                : bookLink(path, view, { edit: entry.id }) + "#kif-entry-form"
                            }
                          >
                            Izmijeni
                          </Link>
                        ) : null}
                        <KifEntryDelete entry={entry} bookId={kifBook.id} locked={isLocked} />
                      </div>
                    </td>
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
