import {snapshotOf} from "@/lib/import-calculation";
import { KufImportCreditor } from "@/components/KufImportCreditor";
import { KufCostSplit } from "@/components/KufCostSplit";
import { validKufCosts } from "@/lib/kuf-costs";
import { activeScheme } from "@/lib/posting-schemes";
import { planIdFor } from "@/lib/chart-period";
import { bookFilter, bookWindow, bookSearch, bookSummary, type BookQuery } from "@/lib/invoice-book-page";
import { InvoiceBookPager, bookLink } from "@/components/InvoiceBookPager";
import { bookAmount, localDate } from "@/lib/report-format";
import { uuidPattern } from "@/lib/dokumentacija";
import { DokumentaOriginal } from "@/components/DokumentaOriginal";
import { AccountSearchSelect } from "@/components/AccountSearchSelect";
import { invoiceEntryPostingLabel } from "@/lib/invoice-posting-status";
import { InvoiceDeleteButton } from "../../InvoiceDeleteButton";
import Link from "next/link";
import {
  createKufEntry,
  importCalculationsToKuf,
  postInvoiceBook,
  updateKufEntry
} from "../../actions";
import { FiskalniLinkInput } from "@/components/FiskalniLinkInput";
import { FiskalniUcitajButton } from "@/components/FiskalniUcitajButton";
import { InvoiceQrUpload } from "@/components/InvoiceQrUpload";
import { KufEntryFormShortcuts } from "@/components/KufEntryFormShortcuts";
import { KufTaxLinesForm } from "@/components/KufTaxLinesForm";
import { PartnerSearchInput } from "@/components/PartnerSearchInput";
import { VatTransactionFields } from "@/components/VatTransactionFields";
import { VatTransactionTypeSelect } from "@/components/VatTransactionTypeSelect";
import { mergeCompanyAccountPlan } from "@/lib/account-plan";
import { requireAnyRole } from "@/lib/auth";
import { normalizeFiscalInvoiceNumber } from "@/lib/invoice-number";
import { hasPermission, requirePermissionForUser } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { vatTransactionLabels } from "@/lib/vat-transaction";
import { readWorkContext } from "@/lib/work-context";

type KufBookPageProps = {
  params: Promise<{
    id: string;
  }>;
  searchParams?: Promise<BookQuery & {
    edit?: string;
    dokument?: string;
    poruka?: string;
    detalj?: string;
  }>;
};

const poruke: Record<string, string> = {
  kuf_knjiga_sacuvana: "KUF knjiga je otvorena.",
  kuf_dokument_nedostupan: "Dokument je već povezan ili više nije dostupan.",
  kuf_sacuvan: "Račun je dodat u KUF.",
  kuf_izmijenjen: "Račun je izmijenjen.",
  kuf_obrisan: "Račun je obrisan iz KUF-a.",
  kuf_kontekst: "Izaberite aktivnu firmu i poslovnu godinu.",
  pdv_razrada:"Provjerite stopu i iznose carinskog PDV-a. Zbir razrade ne smije preći ukupni PDV.",
  kuf_obavezno: "Dobavljač, konto troška, ukupan iznos, broj računa, datum računa i datum prijema su obavezni.",
  kuf_iznosi: "Provjerite osnovice i PDV iznose.",
  kuf_carinska_obaveza: "Izaberite Upravu carina ili dostupnog špeditera koji se razlikuje od dobavljača. Provjerite da li je šema aktivna.",
  kuf_vezan: "Račun je izmijenjen, knjižen ili ima povezanu uplatu. Osvježite knjigu i provjerite veze.",
  kuf_razrada: "Za razradu unesite različita konta i pozitivne iznose. Zbir mora odgovarati ukupnom iznosu računa umanjenom za odbitni PDV.",
  kuf_ukupno: "Ukupno računa se ne slaže sa zbirom osnovica i PDV-a.",
  kuf_konto: "Konto mora biti aktivno analitičko konto iz kontnog plana.",
  kuf_knjiga: "KUF knjiga nije otvorena za unos.",
  kuf_dupli_broj: "Račun sa istim dobavljačem, brojem i datumom već postoji u KUF-u.",
  kuf_dupli_fiskalni: "Ovaj fiskalni račun je već unesen u KUF za aktivnu firmu.",
  kuf_kalkulacije_preuzete: "Izabrane kalkulacije su preuzete u KUF.",
  kuf_kalkulacije_izbor: "Izaberite najmanje jednu kalkulaciju za preuzimanje.",
  kuf_kalkulacije_mjesec: "Kalkulacija mora pripadati istom mjesecu i poslovnoj godini kao KUF knjiga.",
  kuf_kalkulacije_pdv: "PDV stopa iz kalkulacije više nije aktivna.",
  kuf_kalkulacije_duplikat: "Račun ili JCI već postoji u KUF-u ili uvoznoj kalkulaciji.",
  kuf_kalkulacije_period: "PDV period ove KUF knjige je zaključan.",
  kuf_kalkulacije_greska: "Kalkulacije nijesu preuzete. Osvježite stranicu i provjerite njihov status.",
  prava: "Nemate pravo za ovu akciju nad ulaznim računima.",
  knjizenje_kreiran: "Nalog je kreiran.",
  knjizenje_dodato: "Novi računi su dodati na postojeći nalog.",
  knjizenje_vrsta_naloga: "Za ovu vrstu KUF knjige prvo izaberite vrstu naloga u podešavanjima.",
  knjizenje_ino_konto: "Nije podešeno konto za ino partnera. Dopunite šemu u Računi / Podešavanja.",
  knjizenje_sema: "Šema kontiranja nije kompletna za ovu vrstu knjige.",
  knjizenje_konto: "Neko konto iz šeme nije aktivno analitičko konto.",
  knjizenje_nalog_zakljucan: "Povezani nalog nije dostupan ili ne pripada ovoj KUF knjizi.",
  knjizenje_nema: "Nema neproknjiženih računa za ovu knjigu.",
  knjizenje_razlika_racuna: "KUF nije proknjižen jer jedan račun ima nedozvoljenu razliku.",
  knjizenje_nije_balansiran: "Šema knjiženja ne daje izbalansiran nalog.",
  kuf_greska: "Račun nije sačuvan. Provjerite podatke."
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

function inputDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function decimalInput(value: { toString(): string } | number) {
  const numeric = typeof value === "number" ? value : Number(value.toString());

  if (!Number.isFinite(numeric) || numeric === 0) {
    return "";
  }

  return numeric.toFixed(2);
}

function displayDate(date: Date) {
  return localDate(date);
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

export default async function KufBookPage({ params, searchParams }: KufBookPageProps) {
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
        <Link className="secondary-button" href="/agencija/racuni/kuf">
          Nazad na KUF
        </Link>
      </div>
    );
  }
  const plan_id = await planIdFor(prisma, kufBook.kuf_date);
  const [vatRates, baseAccounts, companyOverrides, businessUnits] = await Promise.all([
    prisma.pdvStopa.findMany({
      where: {
        agencija_id: user.agencija_id,
        aktivna: true
      },
      orderBy: [
        {
          redosljed: "asc"
        },
        {
          procenat: "desc"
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
        aktivan: true,
        tip_konta: "analiticko"
      },
      orderBy: {
        sifra: "asc"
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
      orderBy: {
        sifra: "asc"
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
  const rowScope = { ...scope, kuf_book_id: id, is_deleted: false };
  const path = "/agencija/racuni/kuf/" + id;
  const filter = bookFilter(query);
  const editIds = [query?.edit].filter(
    (value): value is string => typeof value === "string" && uuidPattern.test(value)
  );
  const monthStart = new Date(Date.UTC(activeYear.godina, kufBook.mjesec - 1, 1));
  const monthEnd = new Date(Date.UTC(activeYear.godina, kufBook.mjesec, 1));
  const [pageData, pendingCalculations, lockedPdvPeriods] = await Promise.all([
    prisma.$transaction(async tx => {
      const summary = await bookSummary(tx, scope, id, "KUF");
      const where = { ...rowScope, ...bookSearch(filter.q).kuf };
      const matched = filter.q ? await tx.kufEntry.count({ where }) : summary.count;
      const view = bookWindow(filter, matched);
      const entries = await tx.kufEntry.findMany({
        where,
        orderBy: [{ redni_broj: "desc" }, { id: "desc" }],
        skip: view.skip,
        take: view.take,
        select: {
          id: true,
          internal_kuf_number: true,
          primljeniDokumenti: { select: { id: true, item_id: true, qr_link: true, naziv: true } },
          supplier_invoice_number: true,
          invoice_date: true,
          receipt_date: true,
          vat_transaction_type: true,
          total_base: true,
          total_input_vat: true,
          non_deductible_vat: true,
          total_gross: true,
          posting_status: true,
          source_type: true,
          source_id: true,
          posting_mode: true,
          journal_id: true,
          note: true,
          razrada_troskova: true, automatski_placen: true,
          carinska_obaveza: true,
          spediter: { select: { komitent: { select: { naziv: true } } } },
          expense_account: {
            select: {
              sifra: true,
              naziv: true
            }
          },
          dobavljac: {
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
              input_vat_amount: true,
              non_deductible_vat_amount: true
            }
          }
        }
      });
      const editable = editIds.length ? await tx.kufEntry.findMany({
        where: { ...rowScope, id: { in: editIds } },
        include: {
          dobavljac: { select: { id: true, naziv: true, pib: true, is_foreign: true } },
          expense_account: { select: { sifra: true, naziv: true } },
          spediter: { select: { komitent: { select: { id: true, naziv: true, pib: true, scope: true } } } },
          tax_lines: { orderBy: { vat_rate_percent: "desc" } }
        }
      }) : [];
      return { ...summary, view, entries, editable };
    }, { isolationLevel: "RepeatableRead" }),
    prisma.kalkulacija.findMany({
      where: {
        agencija_id: user.agencija_id,
        firma_id: activeCompany.id,
        poslovna_godina_id: activeYear.id,
        status: "WAITING_KUF",
        kuf_entry_id: null,
        is_deleted: false,
        OR:[{tip:"DOMESTIC",datum_racuna_dobavljaca:{gte:monthStart,lt:monthEnd}},
          {tip:"IMPORT",datum_kalkulacije:{gte:monthStart,lt:monthEnd}}]
      },
      orderBy: [
        {
          datum_racuna_dobavljaca: "asc"
        },
        {
          broj: "asc"
        }
      ],
      select: {
        id: true,
        interni_broj: true,
        uvoz:true,
        broj_racuna_dobavljaca: true,
        datum_racuna_dobavljaca: true,
        ukupno_neto_fakturno: true,
        ukupno_ulazni_pdv: true,
        ukupno_racun_sa_pdv: true,
        nalog_id: true,
        dobavljac: {
          select: {
            naziv: true,
            pib: true
          }
        }
      }
    }),
    prisma.pdvPeriod.findMany({
      where: { agencija_id: user.agencija_id!, firma_id: activeCompany.id, status: "LOCKED" },
      select: { datum_od: true, datum_do: true }
    })
  ]);
  const { entries, view, editable, count: entryCount, unpostedCount, journalId, journalStatusesById, postingLabel, totals } = pageData;
  const expenseAccounts = mergeCompanyAccountPlan(baseAccounts, companyOverrides).filter(
    (account) =>
      account.aktivan &&
      account.tip_konta === "analiticko"
  );

  const isPdvLocked = lockedPdvPeriods.some(period =>
    kufBook.kuf_date >= period.datum_od && kufBook.kuf_date <= period.datum_do
  );
  const canTransferAsset=await hasPermission(user,{firmaId:activeCompany.id,modul:"osnovna_sredstva",akcija:"create"}) &&
    await hasPermission(user,{firmaId:activeCompany.id,modul:"osnovna_sredstva",akcija:"post"});
  const transferable = new Set(canTransferAsset && !activeYear.zakljucena && !isPdvLocked
    ? (await prisma.stavkaNaloga.findMany({
        where: {
          nalog: { ...scope, status: "POSTED", is_deleted: false, source_type: "KUF" },
          kuf_entry_id: { in: entries.filter(e => e.posting_status === "POSTED" && e.journal_id).map(e => e.id) },
          firma_konto: { firma_id: activeCompany.id, sifra: { startsWith: "0" } },
          duguje: { gt: 0 }
        },
        select: { kuf_entry_id: true }
      })).map(s => s.kuf_entry_id)
    : []);
  const isLocked = activeYear.zakljucena || kufBook.status !== "OPEN" || isPdvLocked;
  const scheme=await activeScheme(prisma,activeCompany.id,plan_id);
  const editingEntry = query?.edit
    ? editable.find(
        (entry) => entry.id === query.edit && entry.posting_mode === "KUF_RULES"
      )
    : null;
  const sourceDocument = !editingEntry && query?.dokument && uuidPattern.test(query.dokument) &&
    await hasPermission(user, { firmaId: activeCompany.id, modul: "dokumentacija", akcija: "update" })
    ? await prisma.primljeniDokument.findFirst({ where: {
        id: query.dokument, firma_id: activeCompany.id, agencija_id: user.agencija_id!,
        poslovna_godina_id: activeYear.id, status: "PRIMLJENO", kuf_entry_id: null
      }, select: { id: true, naziv: true } }) : null;
  const formAction = editingEntry ? updateKufEntry : createKufEntry;
  const forwarder = editingEntry?.spediter?.komitent;
  const editingSupplier = editingEntry
    ? {
        id: editingEntry.dobavljac.id,
        naziv: editingEntry.dobavljac.naziv,
        pib: editingEntry.dobavljac.pib,
        scope: "RECORDED",
        isForeign: editingEntry.dobavljac.is_foreign,
        label: `${editingEntry.dobavljac.naziv}${editingEntry.dobavljac.pib ? ` (${editingEntry.dobavljac.pib})` : ""}`
      }
    : null;

  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <h2>{kufBook.internal_kuf_number}</h2>
          <p>
            {mjeseci[kufBook.mjesec - 1] ?? kufBook.mjesec} {activeYear.godina} · datum KUF-a{" "}
            {displayDate(kufBook.kuf_date)} · {kufBook.racun_vrsta.naziv}
          </p>
        </div>
        <Link className="secondary-button" href="/agencija/racuni/pregled-kuf">
          Pregled KUF
        </Link>
      </header>

      {message ? <p className="admin-message">{message}</p> : null}

      {isPdvLocked ? <p className="admin-message">PDV period je zaključan. Za dodavanje računa prvo ga otključajte.</p> : null}

      <section
        className="admin-form-section"
        key={editingEntry?.id ?? `new-kuf-entry-${entryCount}`}
      >
        <div className="panel-header">
          <h3>{editingEntry ? "Izmjena ulaznog računa" : "Unos ulaznog računa"}</h3>
          <span>
            {editingEntry ? editingEntry.internal_kuf_number : activeCompany.pdv_obveznik ? "Firma je PDV obveznik" : "Firma nije PDV obveznik"}
          </span>
        </div>

        {isLocked && !isPdvLocked ? (
          <p className="admin-message">KUF knjiga ili poslovna godina su zaključani za unos.</p>
        ) : null}

        {vatRates.length === 0 ? (
          <p className="admin-message">
            Nema aktivnih PDV stopa. Prvo ih podesite u podešavanjima.
          </p>
        ) : null}

        <form
          id="kuf-entry-form"
          className="admin-form kuf-entry-form"
          action={formAction}
        >
          <KufEntryFormShortcuts formId="kuf-entry-form" focusAfterSave={!editingEntry && !isLocked && query?.poruka === "kuf_sacuvan"} />
          <input name="kuf_book_id" type="hidden" value={kufBook.id} />
          {sourceDocument && <>
            <input name="primljeni_dokument_id" type="hidden" value={sourceDocument.id} />
            <a href={`/api/dokumentacija/original?id=${sourceDocument.id}`} target="_blank" rel="noreferrer">{sourceDocument.naziv}</a>
          </>}
          {editingEntry ? <input name="kuf_entry_id" type="hidden" value={editingEntry.id} /> : null}
          <input name="fiscal_iic" type="hidden" defaultValue={editingEntry?.fiscal_iic ?? ""} />
          <input name="fiscal_fic" type="hidden" defaultValue={editingEntry?.fiscal_fic ?? ""} />
          <input
            name="fiscal_seller_tin"
            type="hidden"
            defaultValue={editingEntry?.fiscal_seller_tin ?? ""}
          />
          <input
            name="fiscal_datetime"
            type="hidden"
            defaultValue={editingEntry?.fiscal_datetime?.toISOString() ?? ""}
          />
          <input
            name="fiscal_source_url"
            type="hidden"
            defaultValue={editingEntry?.fiscal_source_url ?? ""}
          />

          {!isLocked ? <FiskalniLinkInput formId="kuf-entry-form" /> : null}

          <PartnerSearchInput
            disabled={isLocked}
            initialPartner={editingSupplier}
            label="Dobavljač"
            name="dobavljac_id"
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
          <VatTransactionTypeSelect
            disabled={isLocked}
            documentType="KUF"
            initialValue={editingEntry?.vat_transaction_type}
          />
          <VatTransactionFields
            documentType="KUF"
            showFor="IMPORT"
            initialValue={editingEntry?.vat_transaction_type}
          >
            <p className="form-wide admin-hint">
              Uvoz: unesi jedan dokument za cijeli uvoz (faktura dobavljača + carinska
              deklaracija). Program automatski knjiži robu, carinu i carinski PDV.
            </p>
            {scheme && <KufImportCreditor
              disabled={isLocked}
              initialChoice={editingEntry?.carinska_obaveza ?? null}
              initialForwarder={forwarder ? { ...forwarder, label: forwarder.naziv + (forwarder.pib ? " (" + forwarder.pib + ")" : "") } : null}
              directAccount={scheme.get("IMPORT.IMPORT_DIRECT_CUSTOMS_ACCOUNT")}
              forwarderAccount={scheme.get("IMPORT.IMPORT_CUSTOMS_PAYABLE_ACCOUNT")}
            />}
            <label>
              <span>Broj carinske deklaracije</span>
              <input
                name="customs_declaration_number"
                defaultValue={editingEntry?.customs_declaration_number ?? ""}
                disabled={isLocked}
              />
            </label>
            <label>
              <span>Datum carinske deklaracije</span>
              <input
                name="customs_declaration_date"
                type="date"
                defaultValue={
                  editingEntry?.customs_declaration_date
                    ? inputDate(editingEntry.customs_declaration_date)
                    : ""
                }
                disabled={isLocked}
              />
            </label>
            <label>
              <span>Vrijednost robe (faktura dobavljača)</span>
              <input
                name="goods_value"
                inputMode="decimal"
                defaultValue={decimalInput(editingEntry?.goods_value ?? 0)}
                disabled={isLocked}
              />
            </label>
            <label>
              <span>Carinska osnovica</span>
              <input
                name="customs_base_amount"
                inputMode="decimal"
                defaultValue={decimalInput(editingEntry?.customs_base_amount ?? 0)}
                disabled={isLocked}
              />
            </label>
            <label>
              <span>Carina (uvozne dažbine)</span>
              <input
                name="customs_duty_amount"
                inputMode="decimal"
                defaultValue={decimalInput(editingEntry?.customs_duty_amount ?? 0)}
                disabled={isLocked}
              />
            </label>
            <label>
              <span>Stopa carinskog PDV-a (%)</span>
              <input
                name="customs_vat_rate_percent"
                inputMode="decimal"
                defaultValue={decimalInput(editingEntry?.customs_vat_rate_percent ?? 0)}
                disabled={isLocked}
              />
            </label>
            <label>
              <span>Carinski PDV (iznos)</span>
              <input
                name="customs_vat_amount"
                inputMode="decimal"
                defaultValue={decimalInput(editingEntry?.customs_vat_amount ?? 0)}
                disabled={isLocked}
              />
            </label>
            {scheme&&<>
              <label><span>Od ukupnog PDV-a po 7%</span><input name="carinski_pdv_7" inputMode="decimal" disabled={isLocked} defaultValue={decimalInput(editingEntry?.carinski_pdv_7??0)}/></label>
              <label><span>Od ukupnog PDV-a po 15%</span><input name="carinski_pdv_15" inputMode="decimal" disabled={isLocked} defaultValue={decimalInput(editingEntry?.carinski_pdv_15??0)}/></label>
              <p>Za više stopa upišite iznose PDV-a po 7% i 15%. Ostatak se knjiži po 21%. Za jednu stopu dovoljno je upisati procenat i ukupni iznos.</p>
            </>}
          </VatTransactionFields>
          <label>
            <span>Broj računa dobavljača</span>
            <input
              name="supplier_invoice_number"
              defaultValue={normalizeFiscalInvoiceNumber(editingEntry?.supplier_invoice_number)}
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
            <span>Datum prijema</span>
            <input
              name="receipt_date"
              type="date"
              defaultValue={editingEntry ? inputDate(editingEntry.receipt_date) : inputDate()}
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
          <label>
            <span>Konto knjiženja</span>
            <AccountSearchSelect
              name="expense_account_code"
              defaultValue={editingEntry?.expense_account?.sifra ?? ""}
              required
              disabled={isLocked}
            >
              <option value="">Izaberite konto</option>
              {expenseAccounts.map((account) => (
                <option key={`${account.source}-${account.id}`} value={account.sifra}>
                  {`${account.sifra} - ${account.naziv}`}
                </option>
              ))}
            </AccountSearchSelect>
          </label>
          <label className="checkbox-card">
            <input type="hidden" name="izbor_pamcenja" value="1" />
            <input type="checkbox" name="zapamti_konto" defaultChecked disabled={isLocked} />
            <span>Zapamti glavni konto i stopu za ovog dobavljača</span>
          </label>
          <label className="form-wide">
            <span>Napomena</span>
            <input
              name="note"
              defaultValue={editingEntry?.note ?? ""}
              placeholder="Opis ili interna napomena"
              disabled={isLocked}
            />
          </label>

          <VatTransactionFields
            documentType="KUF"
            hideFor="IMPORT"
            initialValue={editingEntry?.vat_transaction_type}
          >
            <KufCostSplit disabled={isLocked} initial={validKufCosts(editingEntry?.razrada_troskova) ? editingEntry.razrada_troskova : []}>
              {expenseAccounts.map(account => <option key={account.sifra} value={account.sifra}>
                {`${account.sifra} - ${account.naziv}`}
              </option>)}
            </KufCostSplit>
            <KufTaxLinesForm
              vatPayer={activeCompany.pdv_obveznik}
              disabled={isLocked}
              initialInvoiceTotal={editingEntry ? decimalInput(editingEntry.total_gross) : ""}
              initialLines={
                editingEntry
                  ? editingEntry.tax_lines
                      .filter((line) => line.vat_rate_id)
                      .map((line) => ({
                        vatRateId: line.vat_rate_id!,
                        taxBase: decimalInput(line.tax_base),
                        nonDeductibleVat: decimalInput(line.non_deductible_vat_amount)
                      }))
                  : []
              }
              rates={vatRates.map((rate) => ({
                id: rate.id,
                sifra: rate.sifra,
                naziv: rate.naziv,
                procenat: rate.procenat.toString()
              }))}
            />
          </VatTransactionFields>

          <div className="kuf-form-actions">
            {!isLocked ? <FiskalniUcitajButton formId="kuf-entry-form" /> : null}
            <button type="submit" disabled={isLocked || vatRates.length === 0}>
              {editingEntry ? "Sačuvaj izmjenu" : "Unesi u KUF"} F9
            </button>
            {editingEntry ? (
              <Link className="secondary-button" href={bookLink(path, view, {}) + "#zapisi"}>
                Odustani
              </Link>
            ) : null}
          </div>
        </form>
        {!isLocked ? <InvoiceQrUpload /> : null}
      </section>

      <section className="metric-grid">
        <div className="metric">
          <span>Računa</span>
          <strong>{entryCount}</strong>
          <small>{postingLabel}</small>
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

      <section className="admin-panel">
        <div className="panel-header">
          <div>
            <h3>Knjiženje KUF-a</h3>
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
                <input type="hidden" name="dokument_tip" value="KUF" />
                <input type="hidden" name="book_id" value={kufBook.id} />
                <input type="hidden" name="return_to" value={`/agencija/racuni/kuf/${kufBook.id}`} />
                <button className="primary-button" type="submit">
                  {journalId ? "Dodaj na nalog" : "Proknjiži KUF"}
                </button>
              </form>
            ) : null}
          </div>
        </div>
      </section>

      <section className="admin-panel">
        <div className="panel-header">
          <div>
            <h3>Preuzmi kalkulacije</h3>
            {pendingCalculations.some(c => c.uvoz) && (
              <p>Za UK preuzimate sve fakture jedne JCI. Osnovica je sa deklaracije, a ukupno uključuje robu, carinu i carinski PDV.</p>
            )}
            <span>
              {pendingCalculations.length
                ? `${pendingCalculations.length} završenih kalkulacija čeka prenos u ovu KUF knjigu`
                : "Nema završenih kalkulacija za ovaj mjesec"}
            </span>
          </div>
        </div>

        {pendingCalculations.length ? (
          <form action={importCalculationsToKuf}>
            <input type="hidden" name="kuf_book_id" value={kufBook.id} />
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Preuzmi</th>
                    <th>Kalkulacija</th>
                    <th>Dobavljač</th>
                    <th>Račun / datum</th>
                    <th className="amount">Osnovica</th>
                    <th className="amount">PDV</th>
                    <th className="amount">Ukupno</th>
                    <th>Nalog</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingCalculations.map((calculation) => (
                    <tr key={calculation.id}>
                      <td data-label="Preuzmi">
                        <input
                          aria-label={`Preuzmi ${calculation.interni_broj}`}
                          defaultChecked
                          disabled={isLocked}
                          name="calculation_id"
                          type="checkbox"
                          value={calculation.id}
                        />
                      </td>
                      <td data-label="Kalkulacija">
                        <Link href={`/agencija/robno/kalkulacije/${calculation.id}`}>
                          <strong>{calculation.interni_broj}</strong>
                        </Link>
                      </td>
                      <td data-label="Dobavljač">
                        {calculation.uvoz ? "JCI "+snapshotOf(calculation.uvoz).jci+" · faktura "+snapshotOf(calculation.uvoz).invoices.length : calculation.dobavljac.naziv}
                        <small>{calculation.uvoz ? snapshotOf(calculation.uvoz).form.jciDate : calculation.dobavljac.pib ?? ""}</small>
                      </td>
                      <td data-label="Račun / datum">
                        {calculation.uvoz ? snapshotOf(calculation.uvoz).form.bills.map(b=><small key={b.supplier+b.number}>{b.number} · {b.date}</small>) :
                          <>{normalizeFiscalInvoiceNumber(calculation.broj_racuna_dobavljaca)}<small>{displayDate(calculation.datum_racuna_dobavljaca)}</small></>}
                      </td>
                      <td className="amount" data-label="Osnovica">{calculation.uvoz ? snapshotOf(calculation.uvoz).form.base.replace(".", ",") : decimalText(calculation.ukupno_neto_fakturno)}</td>
                      <td className="amount" data-label="PDV">{decimalText(calculation.ukupno_ulazni_pdv)}</td>
                      <td className="amount" data-label="Ukupno">{decimalText(calculation.ukupno_racun_sa_pdv)}</td>
                      <td data-label="Nalog">{calculation.nalog_id ? "Kreiran kroz kalkulaciju" : "Nedostaje"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="form-actions">
              <button className="primary-button" disabled={isLocked} type="submit">
                Preuzmi označene kalkulacije
              </button>
            </div>
          </form>
        ) : (
          <p className="empty-state">
            Završene kalkulacije se ovdje pojavljuju automatski prema mjesecu računa
            dobavljača.
          </p>
        )}
      </section>

      <section id="zapisi" style={{ scrollMarginTop: 120 }} className="admin-panel">
        <div className="panel-header">
          <h3>Računi u KUF knjizi</h3>
          <span>{entryCount} redova</span>
        </div>
        <InvoiceBookPager path={path} view={view} />
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>KUF broj</th>
                <th>Dobavljač</th>
                <th>Račun</th>
                <th>Tip prometa</th>
                <th>Konto knjiženja</th>
                <th>Datumi</th>
                <th className="amount">Osnovica</th>
                <th className="amount">PDV</th>
                <th className="amount">Ukupno</th>
                <th>Razrada</th>
                <th>Status</th>
                <th>Akcija</th>
              </tr>
            </thead>
            <tbody>
              {entries.length === 0 ? (
                <tr>
                  <td colSpan={12}>{view.q ? "Nema računa za zadatu pretragu." : "Nema unesenih računa u ovoj KUF knjizi."}</td>
                </tr>
              ) : (
                entries.map((entry) => (
                  <tr key={entry.id}>
                    <td data-label="KUF broj">
                      <strong>{entry.internal_kuf_number}</strong>
                      {entry.note ? <small>{entry.note}</small> : null}
                    </td>
                    <td data-label="Dobavljač">
                      {entry.dobavljac.naziv}
                      <small>{entry.dobavljac.pib ?? ""}</small>
                    </td>
                    <td data-label="Račun">{normalizeFiscalInvoiceNumber(entry.supplier_invoice_number)}</td>
                    <td data-label="Tip prometa">
                      {vatTransactionLabels[
                        entry.vat_transaction_type as keyof typeof vatTransactionLabels
                      ] ?? entry.vat_transaction_type}
                      {entry.carinska_obaveza === "CARINA" && <small>Uprava carina</small>}
                      {entry.carinska_obaveza === "SPEDITER" && <small>Špediter · {entry.spediter?.komitent.naziv}</small>}
                      {entry.automatski_placen && <small>Plaćeno · automatski</small>}
                    </td>
                    <td data-label="Konto knjiženja">
                      {validKufCosts(entry.razrada_troskova)
                        ? entry.razrada_troskova.map(row => <div key={row.sifra}>{row.sifra} · {decimalText(row.centi / 100)}</div>)
                        : entry.expense_account
                        ? `${entry.expense_account.sifra} - ${entry.expense_account.naziv}`
                        : entry.posting_mode === "SOURCE_DOCUMENT"
                          ? "Šema kalkulacije"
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
                      <span
                        className={
                          invoiceEntryPostingLabel(entry, journalStatusesById) === "Knjiženo"
                            ? "status-pill status-pill--success"
                            : "status-pill"
                        }
                      >
                        {entry.posting_mode === "SOURCE_DOCUMENT" && invoiceEntryPostingLabel(entry, journalStatusesById) === "Knjiženo"
                          ? (entry.source_type === "SUPPLIER_RETURN" ? "Knjiženo kroz povrat" : "Knjiženo kroz kalkulaciju")
                          : invoiceEntryPostingLabel(entry, journalStatusesById)}
                      </span>
                      {entry.source_type === "SUPPLIER_RETURN" && entry.source_id ? <small><Link href={`/agencija/robno/povrat-dobavljacu/${entry.source_id}`}>Otvori povrat</Link></small> : null}
                      {entry.source_type === "CALCULATION" && entry.source_id ? (
                        <small>
                          <Link href={`/agencija/robno/kalkulacije/${entry.source_id}`}>
                            Otvori kalkulaciju
                          </Link>
                        </small>
                      ) : null}
                    </td>
                    <td data-label="Akcija">
                      {entry.posting_mode === "KUF_RULES" &&
                      entry.posting_status === "UNPOSTED" &&
                      !isLocked ? (
                        <div className="table-actions">
                          <Link className="table-button" href={bookLink(path, view, { edit: entry.id }) + "#kuf-entry-form"}>
                            Izmijeni
                          </Link>

                        </div>
                      ) : null}
                      {transferable.has(entry.id) &&
                        <Link className="table-button" href={"/agencija/osnovna-sredstva/novo?kuf="+entry.id}>Prenesi u osnovna sredstva</Link>}
                      <DokumentaOriginal entryId={entry.id} documents={entry.primljeniDokumenti} />
                      <InvoiceDeleteButton kind="kuf" id={entry.id} bookId={kufBook.id}
                        label={`${entry.internal_kuf_number} · ${entry.dobavljac.naziv} · ${entry.supplier_invoice_number}`}
                        posted={entry.posting_status === "POSTED" || !!entry.journal_id}
                        blockedReason={activeYear.zakljucena
                          ? "Poslovna godina je zaključana. Brisanje je moguće tek nakon otključavanja godine."
                          : lockedPdvPeriods.some(period => [kufBook.kuf_date, entry.invoice_date, entry.receipt_date].some(date => date >= period.datum_od && date <= period.datum_do))
                            ? "PDV mjesec je zaključan. Administrator agencije prvo mora otključati odgovarajući period u PDV prijavi, uz razlog."
                            : kufBook.status !== "OPEN" ? "KUF knjiga je zaključana. Prvo je otvorite za izmjene."
                              : entry.posting_mode !== "KUF_RULES" ? "Račun potiče iz robnog dokumenta. Otvorite izvorni dokument; direktno brisanje nije dozvoljeno."
                                : undefined}/>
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
