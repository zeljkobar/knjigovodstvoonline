import { planIdFor } from "@/lib/chart-period";
import { bankSettlementProposals } from "@/lib/bank-settlements";
import { journalSettlementLinks } from "@/lib/journal-reopen";
import { settlementCents, settlementDate, settlementMethodLabel, settlementTime } from "@/lib/settlements";
import { JournalShortcuts } from "../JournalShortcuts";
import { DokumentaOriginal } from "@/components/DokumentaOriginal";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  postJournal,
  reopenJournal,
  updateDraftJournalLines
} from "../actions";
import { JournalEntryForm } from "@/components/JournalEntryForm";
import {
  JournalLinesEditor,
  type JournalLineInitialValue
} from "@/components/JournalLinesEditor";
import { mergeCompanyAccountPlan } from "@/lib/account-plan";
import { requireAnyRole } from "@/lib/auth";
import { formatJournalCode, journalStatusLabel, journalStatuses } from "@/lib/journals";
import { hasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { manualBankMessages } from "@/lib/bank-manual-journal-input";

type NalogDetailPageProps = {
  params: Promise<{
    id: string;
  }>;
  searchParams?: Promise<{
    detalj?: string;
    poruka?: string;
  }>;
};

const poruke: Record<string, string> = {
  ...manualBankMessages,
  izvod_uredjivanje: "Nalog izvoda se ispravlja i ponovo knjiži kroz modul Izvodi.",
  izvod_nalog_veze: "Nalog ima druge veze ili nije pravilno povezan sa izvodom.",
  izvod_greska: "Izvod nije dostupan za rasknjižavanje.",
  nalog_kreiran: "Nalog je sačuvan kao nacrt.",
  nalog_proknjizen: "Nalog je proknjižen.",
  nalog_nacrt_veze: "Nalog je vraćen u nacrt, a prikazana zatvaranja su poništena. Poslije ponovnog knjiženja povežite uplate u Zatvaranju stavki.",
  veze_promijenjene: "Nalog ili njegove veze su se promijenili. Provjerite osvježeni pregled prije ponovne potvrde.",
  veze_potvrda: "Za vraćanje u nacrt potvrdite poništavanje prikazanih zatvaranja.",
  veze_uskladi: "Postoje starije veze izvoda. U Zatvaranju stavki prvo izaberite „Uskladi veze izvoda“.",
  stavke_prenesene: "Stavke su povezane sa drugom poslovnom godinom. Prvo provjerite prenos otvorenih stavki.",
  kontekst_naloga: "Izaberite firmu i poslovnu godinu ovog naloga.",
  rasknjizavanje_greska: "Vraćanje u nacrt nije potvrđeno. Osvježite nalog i provjerite veze prije novog pokušaja.",
  nalog_nacrt: "Nalog je vraćen u nacrt.",
  stavke_sacuvane: "Stavke naloga su sačuvane.",
  nalog_nije_balansiran: "Nalog nije izbalansiran i ne može biti proknjižen.",
  godina_zakljucena: "Poslovna godina je zaključena.",
  pdv_period_zakljucan: "PDV period je zaključan.",
  nalog_datum: "Datum naloga je van poslovne godine.",
  poslovna_jedinica_obavezna: "Provjerite poslovnu jedinicu na stavkama naloga.",
  nalog_promijenjen: "Nalog je u međuvremenu promijenjen. Ponovo pregledajte stavke.",
  ps_promjena: "Provjerite zaključna knjiženja prethodne godine i datum početnog stanja prije knjiženja.",
  zr_promjena: "Promijenjena su salda ili šema. Obnovite nacrt kroz Zaključna knjiženja.",
  zr_ps: "Već postoji početno stanje naredne godine. Prvo provjerite prenos.",
  nalog_greska: "Akcija nije dozvoljena.",
  nalog_kalkulacija: "Nalog kalkulacije se ne briše odvojeno od robnog dokumenta.",
  stavke_obavezne: "Nalog mora imati bar jednu stavku.",
  stavke_nevalidne: "Provjerite konta i iznose na stavkama.",
  stavka_iznos: "Unesite iznos u samo jedno polje po stavci, „Duguje“ ili „Potražuje“.",
  konto_nevalidno: "Konto ne postoji ili je deaktivirano za firmu.",
  partner_obavezan: "Za analitičko konto morate izabrati partnera.",
  plate_zavisni_obracun: "Drugi proknjiženi obračun istog mjeseca koristi ovaj obračun. Prvo vratite zavisni obračun u nacrt.",
  obracun_stara_verzija: "Obračun je sačuvan u staroj verziji programa. Otvorite obračun plata i izaberite „Obradi ponovo“.",
  obracun_porez_promijenjen: "Promijenili su se ranije knjiženi iznosi za isti mjesec. Otvorite obračun plata i izaberite „Obradi ponovo“.",
  obracun_pregled: "Obračun je ponovo obrađen. Otvorite obračun plata, provjerite iznose i tamo izaberite „Proknjiži“.",
  prirez_nedostaje: "Provjerite opštinu i stopu prireza. Otvorite obračun plata i ponovite obradu.",
  obracun_vec_proknjizen: "Obračun je već proknjižen ili zaključan.",
  obracun_nije_obradjen: "Obračun mora biti obračunat prije knjiženja.",
  knjizenje_vrsta_naloga: "Provjerite vrstu naloga u šemi kontiranja plata; postojeći nalog mora zadržati svoju vrstu.",
  knjizenje_pravila: "Nijesu podešena aktivna pravila kontiranja plata.",
  knjizenje_konta: "Provjerite analitička konta u šemi kontiranja plata.",
  knjizenje_duple_komponente: "Šema kontiranja sadrži i zbirne i pojedinačne komponente.",
  knjizenje_virmani: "Provjerite slaganje obračuna plata, obaveza i virmana.",
  knjizenje_nebalansirano: "Kontiranje plata nije izbalansirano.",
  knjizenje_nema_iznosa: "Obračun nema iznose za knjiženje.",
  knjizenje_greska: "Obračun nije proknjižen. Provjerite šemu kontiranja plata.",
  prava: "Nemate pravo za ovu akciju nad nalogom."
};

const journalDay = new Intl.DateTimeFormat("sr-Latn").format;
function formatDate(date: Date | null) {
  return date ? journalDay(date) : "-";
}

function inputDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

const money = new Intl.NumberFormat("sr-Latn", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
}).format;

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value
  );
}

export default async function NalogDetailPage({
  params,
  searchParams
}: NalogDetailPageProps) {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const { id } = await params;
  const query = await searchParams;
  const message =
    query?.poruka === "partner_obavezan" && query.detalj
      ? `Analitika za konto ${query.detalj} je obavezna.`
      : query?.poruka
        ? poruke[query.poruka]
        : null;

  if (!user.agencija_id) {
    return null;
  }

  if (!isUuid(id)) {
    notFound();
  }

  const nalog = await prisma.nalog.findFirst({
    where: {
      id,
      agencija_id: user.agencija_id,
      is_deleted: false,
      ...(user.rola === "admin_agencije"
        ? {}
        : {
            firma: {
              korisnici: {
                some: {
                  korisnik_id: user.id,
                  is_deleted: false
                }
              }
            }
          })
    },
    select: {
      id: true,
      firma_id: true,
      poslovna_godina_id: true,
      sifra: true,
      broj: true,
      datum: true,
      datum_knjizenja: true,
      opis: true,
      status: true,
      source_type: true,
      bankStatements: { where: { is_deleted: false }, select: { id: true, journal_mode: true, updated_at: true } },
      source_module: true,
      source_sync_status: true,
      izvorni_dokument_id: true,
      poslovna_jedinica: {
        select: { sifra: true, naziv: true }
      },
      created_at: true,
      updated_at: true,
      proknjizen_at: true,
      firma: {
        select: {
          naziv: true,
          pib: true
        }
      },
      poslovna_godina: {
        select: {
          godina: true,
          zakljucena: true
        }
      },
      vrsta_naloga: {
        select: {
          naziv: true,
          prefiks: true
        }
      },
      kreirao_korisnik: {
        select: {
          korisnicko_ime: true
        }
      },
      stavke: {
        orderBy: {
          redni_broj: "asc"
        },
        select: {
          id: true,
          redni_broj: true,
          duguje: true,
          potrazuje: true,
          opis: true,
          broj_dokumenta: true,
          kuf_entry: { select: { id: true, is_deleted: true, primljeniDokumenti: {
            select: { id: true, item_id: true, qr_link: true, naziv: true }
          } } },
          datum_dokumenta: true,
          datum_valute: true,
          firma_konto: {
            select: {
              sifra: true,
              naziv: true
            }
          },
          komitent: {
            select: {
              id: true,
              naziv: true,
              pib: true
            }
          }
        }
      }
    }
  });

  if (!nalog) {
    notFound();
  }

  const [canView, canUpdate, canPost, canPostPayroll] = await Promise.all([
    hasPermission(user, { firmaId: nalog.firma_id, modul: "nalozi", akcija: "view" }),
    hasPermission(user, { firmaId: nalog.firma_id, modul: "nalozi", akcija: "update" }),
    hasPermission(user, { firmaId: nalog.firma_id, modul: "nalozi", akcija: "post" }),
    hasPermission(user, { firmaId: nalog.firma_id, modul: "plate", akcija: "post" })
  ]);

  if (!canView) {
    redirect("/agencija?greska=prava");
  }

  const totalDebit = nalog.stavke.reduce(
    (sum, line) => sum + Number(line.duguje),
    0
  );
  const totalCredit = nalog.stavke.reduce(
    (sum, line) => sum + Number(line.potrazuje),
    0
  );
  const balanced = Math.round(totalDebit * 100) === Math.round(totalCredit * 100);
  const isAdvanceJournal = nalog.source_module === "agencija.robno.avansni-racuni";
  const isBankJournal = nalog.source_module === "IZVODI" || nalog.source_type === "BANK_STATEMENT" || Boolean(nalog.bankStatements?.length);
  const manualBank = isBankJournal && nalog.bankStatements?.[0]?.journal_mode === "MANUAL";
  const canEditBank = isBankJournal && canUpdate && await hasPermission(user, { firmaId: nalog.firma_id, modul: "izvodi", akcija: "update" });
  const canPostBank = manualBank && canPost && await hasPermission(user, { firmaId: nalog.firma_id, modul: "izvodi", akcija: "post" });
  const isPayrollJournal = nalog.source_module === "PLATE" || nalog.source_type === "PAYROLL";
  const payrollReview = isPayrollJournal && nalog.status === "DRAFT" && nalog.source_sync_status === "PAYROLL_REVIEW";
  const payrollHref = isPayrollJournal && nalog.izvorni_dokument_id
    ? `/agencija/kontekst?${new URLSearchParams({ firma_id: nalog.firma_id, poslovna_godina_id: nalog.poslovna_godina_id, returnTo: `/agencija/plate/obracun?obracun=${nalog.izvorni_dokument_id}` })}` : null;
  const canReopenBank = !isBankJournal || await hasPermission(user, { firmaId: nalog.firma_id, modul: "izvodi", akcija: "post" }) && await hasPermission(user, { firmaId: nalog.firma_id, modul: "izvodi", akcija: "update" });
  const isTravelJournal = nalog.source_module === "PUTNI_NALOZI";
  const isStock = nalog.source_module === "STOCK_SETTLEMENT";
  const isProtectedSourceJournal = isStock || nalog.source_type==="WRITE_OFF" || nalog.source_type==="STOCK_COUNT" || nalog.source_type==="WAREHOUSE_TRANSFER" || nalog.source_type === "PRICE_ADJUSTMENT" || ["OSNOVNA_SREDSTVA", "SUPPLIER_RETURN"].includes(nalog.source_module ?? "") || isTravelJournal;
  const scope = { agencyId: user.agencija_id, companyId: nalog.firma_id, yearId: nalog.poslovna_godina_id, userId: user.id };
  const { links, revision } = nalog.status === journalStatuses.posted && !isBankJournal && !isPayrollJournal && !isProtectedSourceJournal
    ? await journalSettlementLinks(prisma, scope, nalog.id) : { links: [], revision: "" };
  const proposals = canPostBank && nalog.status === "DRAFT"
    ? await bankSettlementProposals(prisma, scope, nalog.bankStatements[0].id) : [];
  const depreciationBatchHref =
    nalog.source_type === "DEPRECIATION" && nalog.izvorni_dokument_id
      ? `/agencija/osnovna-sredstva/obracuni/${nalog.izvorni_dokument_id}`
      : null;
  const code =
    nalog.sifra ||
    formatJournalCode(nalog.vrsta_naloga.prefiks, nalog.poslovna_godina.godina, nalog.broj);
  const autoClosing = nalog.source_type === "FINAL_ACCOUNT" && nalog.source_sync_status === "ZR_AUTO";
  const canEditLines = !autoClosing && canUpdate && nalog.status === journalStatuses.draft &&
    !nalog.poslovna_godina.zakljucena && !isProtectedSourceJournal && !isAdvanceJournal && !isPayrollJournal && !isBankJournal;
  const [baseAccounts, companyOverrides] = canEditLines
      ? await Promise.all([
          prisma.konto.findMany({
            where: { plan_id: await planIdFor(prisma, nalog.datum),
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
            where: { plan_id: await planIdFor(prisma, nalog.datum),
              firma_id: nalog.firma_id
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
          })
        ])
      : [[], []];
  const accounts = mergeCompanyAccountPlan(baseAccounts, companyOverrides).filter(
    (account) => account.aktivan && account.tip_konta === "analiticko"
  );
  const requiredAnalyticsAccounts = accounts
    .filter((account) => account.analitika_obavezna)
    .map((account) => account.sifra);
  const initialLines: JournalLineInitialValue[] = !canEditLines ? [] : nalog.stavke.map((stavka) => ({
    accountCode: stavka.firma_konto.sifra,
    credit: Number(stavka.potrazuje) > 0 ? Number(stavka.potrazuje).toFixed(2) : "",
    debit: Number(stavka.duguje) > 0 ? Number(stavka.duguje).toFixed(2) : "",
    description: stavka.opis ?? "",
    documentDate: stavka.datum_dokumenta ? inputDate(stavka.datum_dokumenta) : "",
    documentDueDate: stavka.datum_valute ? inputDate(stavka.datum_valute) : "",
    documentNumber: stavka.broj_dokumenta ?? "",
    partnerId: stavka.komitent?.id ?? "",
    partnerNaziv: stavka.komitent?.naziv ?? "",
    partnerPib: stavka.komitent?.pib ?? null
  }));

  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <h2>{code}</h2>
        </div>
        <div className="button-row">
          <Link className="secondary-button" href={`/stampa/nalozi/${nalog.id}`} target="_blank">
            Štampa
          </Link>
          <Link className="table-link" href="/agencija/nalozi">
            Pregled naloga
          </Link>
        </div>
      </header>

      {message || payrollReview ? <p className="admin-message">
        {payrollReview ? "Nacrt prikazuje prethodne stavke. Pregledajte ponovo obrađene iznose i proknjižite ih iz obračuna plata." : message}
        {payrollHref && <> <Link className="table-link" href={payrollHref}>Otvori obračun plata</Link></>}
      </p> : null}

      <section className="metric-grid">
        <div className="metric">
          <span>Status</span>
          <strong className="metric-text">{journalStatusLabel(nalog.status)}</strong>
        </div>
        <div className="metric">
          <span>Duguje</span>
          <strong className="metric-text">{money(totalDebit)}</strong>
        </div>
        <div className="metric">
          <span>Potražuje</span>
          <strong className="metric-text">{money(totalCredit)}</strong>
        </div>
      </section>

      <section className="admin-panel">
        <div className="panel-header">
          <h3>Zaglavlje</h3>
          <span>{balanced ? "Izbalansiran" : "Nije izbalansiran"}</span>
        </div>
        <div className="journal-detail-grid">
          <div>
            <span>Firma</span>
            <strong>{nalog.firma.naziv}</strong>
            <small>{nalog.firma.pib ?? "Bez PIB-a"}</small>
          </div>
          <div>
            <span>Godina</span>
            <strong>{nalog.poslovna_godina.godina}</strong>
            <small>{nalog.poslovna_godina.zakljucena ? "Zakljucena" : "Otvorena"}</small>
          </div>
          <div>
            <span>Vrsta</span>
            <strong>{nalog.vrsta_naloga.naziv}</strong>
            <small>{nalog.vrsta_naloga.prefiks ?? "-"}</small>
          </div>
          <div>
            <span>Datum</span>
            <strong>{formatDate(nalog.datum)}</strong>
            <small>Knjiženje: {formatDate(nalog.datum_knjizenja)}</small>
          </div>
          {nalog.poslovna_jedinica ? <div>
            <span>Poslovna jedinica</span>
            <strong>{nalog.poslovna_jedinica.sifra} · {nalog.poslovna_jedinica.naziv}</strong>
            <small>Organizaciona pripadnost naloga</small>
          </div> : null}
          <div>
            <span>Kreirao</span>
            <strong>{nalog.kreirao_korisnik?.korisnicko_ime ?? "-"}</strong>
            <small>{formatDate(nalog.created_at)}</small>
          </div>
          <div>
            <span>Opis</span>
            <strong>{nalog.opis ?? "-"}</strong>
            <small>Proknjižen: {formatDate(nalog.proknjizen_at)}</small>
          </div>
        </div>
      </section>

      <section className="admin-panel">
        <div className="panel-header">
          <h3>Stavke naloga</h3>
          <span>{nalog.stavke.length} stavki</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Konto</th>
                <th>Partner</th>
                <th>Opis</th>
                <th>Dokument</th>
                <th>Datum dok.</th>
                <th>Valuta</th>
                <th>Duguje</th>
                <th>Potražuje</th>
              </tr>
            </thead>
            <tbody>
              {nalog.stavke.map((stavka) => (
                <tr key={stavka.id}>
                  <td>{stavka.redni_broj}</td>
                  <td>
                    <strong>{stavka.firma_konto.sifra}</strong>
                    <small>{stavka.firma_konto.naziv}</small>
                  </td>
                  <td>
                    {stavka.komitent?.naziv ?? "-"}
                    <small>{stavka.komitent?.pib ?? ""}</small>
                  </td>
                  <td>{stavka.opis ?? "-"}</td>
                  <td>{stavka.broj_dokumenta ?? "-"}
                    {stavka.kuf_entry && !stavka.kuf_entry.is_deleted && <DokumentaOriginal
                      entryId={stavka.kuf_entry.id} documents={stavka.kuf_entry.primljeniDokumenti} />}
                  </td>
                  <td>{formatDate(stavka.datum_dokumenta)}</td>
                  <td>{formatDate(stavka.datum_valute)}</td>
                  <td>{money(Number(stavka.duguje))}</td>
                  <td>{money(Number(stavka.potrazuje))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {canEditLines ? (
        <section className="admin-panel">
          <div className="panel-header">
            <h3>Izmijeni stavke</h3>
            <JournalShortcuts canPost={canPost} editing />
          </div>
          <JournalEntryForm
            action={updateDraftJournalLines}
            requiredAnalyticsAccounts={requiredAnalyticsAccounts}
          >
            <input name="nalog_id" type="hidden" value={nalog.id} />
            <input name="verzija_naloga" type="hidden" value={nalog.updated_at.toISOString()} />
            <JournalLinesEditor
              accounts={accounts}
              datalistId="konto-options"
              initialLines={initialLines}
            />
            {proposals.length > 0 && <div className="status-banner">
            <strong>Predložena zatvaranja pri knjiženju izvoda</strong>
            {proposals.map(p => <p key={p.lineId}>{p.partnerName} · račun {p.document} · {money(p.cents / 100)} € · {p.reason}</p>)}
          </div>}
          <div className="journal-actions">
              <button type="submit">Sačuvaj stavke</button>
            </div>
          </JournalEntryForm>
        </section>
      ) : null}

      {isAdvanceJournal && nalog.izvorni_dokument_id ? <section className="admin-panel"><p>Stavke su preuzete iz šeme avansa i zaštićene od direktnih izmjena.</p><Link className="secondary-button" href={`/agencija/robno/izlazne-fakture/${nalog.izvorni_dokument_id}`}>Otvori avansni dokument</Link></section> : null}
      {isBankJournal && (nalog.bankStatements?.[0]?.id || nalog.izvorni_dokument_id) ? (
        <section className="admin-panel">
          <p>{manualBank ? "Ručno uređen nalog. Parser ne prepisuje njegove stavke; knjiženje koristi sačuvan nalog." : "Edituj nalog otvara puni editor. Poslije čuvanja parser više ne mijenja njegove stavke."} Vraćanje u nacrt privremeno otvara povezane fakture.</p>
          <Link className="secondary-button" href={`/agencija/kontekst?${new URLSearchParams({ firma_id: nalog.firma_id, poslovna_godina_id: nalog.poslovna_godina_id, returnTo: `/agencija/izvodi?izvod=${nalog.bankStatements?.[0]?.id ?? nalog.izvorni_dokument_id}&tab=nalog` })}`}>Otvori izvod</Link>
          {canEditBank && nalog.status === "DRAFT" && !nalog.poslovna_godina.zakljucena ? <Link className="primary-button" href={`/agencija/kontekst?${new URLSearchParams({ firma_id: nalog.firma_id, poslovna_godina_id: nalog.poslovna_godina_id, returnTo: `/agencija/izvodi/${nalog.bankStatements?.[0]?.id ?? nalog.izvorni_dokument_id}/nalog` })}`}>Edituj nalog</Link> : null}
        </section>
      ) : null}
      {payrollHref && !message && !payrollReview ? (
        <section className="admin-panel">
          <p>Vraćanje naloga u nacrt vraća obračun u status „Obračunat“. Ponovno knjiženje koristi isti nalog i broj.</p>
          <Link className="secondary-button" href={payrollHref}>Otvori obračun plata</Link>
        </section>
      ) : null}
      {links.length > 0 && (
        <section className="admin-panel">
          <div className="panel-header">
            <h3>Povezane uplate i zatvaranja</h3>
            <span>{links.length} veza · {money(links.reduce((sum, link) => sum + settlementCents(link.iznos), 0) / 100)} €</span>
          </div>
          <div className="table-wrap">
            <table className="admin-table">
              <thead><tr><th>Partner</th><th>Dokument</th><th>Povezani nalog</th><th>Datum veze</th><th>Iznos</th><th>Način</th><th>Vrijeme povezivanja</th><th>Pregled</th></tr></thead>
              <tbody>{links.map(({ id, own, other, iznos, datum, nacin, created_at }) => {
                const params = new URLSearchParams({ partner: own.komitent_id ?? "", konto: own.konto_id, datum: settlementDate(datum) });
                const returnTo = `/agencija/nalozi/zatvaranje-stavki?${params}`;
                return <tr key={id}>
                  <td>{own.komitent?.naziv}</td><td>{own.broj_dokumenta ?? "–"}</td>
                  <td><Link className="table-link" href={`/agencija/nalozi/${other.nalog_id}`}>{other.nalog.sifra || other.broj_dokumenta || "Nalog"}</Link> · {formatDate(other.nalog.datum)}</td>
                  <td>{formatDate(datum)}</td><td>{money(settlementCents(iznos) / 100)} €</td>
                  <td>{settlementMethodLabel(nacin)}</td>
                  <td>{settlementTime(created_at)}</td>
                  <td><Link className="table-link" href={`/agencija/kontekst?${new URLSearchParams({ firma_id: nalog.firma_id, poslovna_godina_id: nalog.poslovna_godina_id, returnTo })}`}>Zatvaranje stavki</Link></td>
                </tr>;
              })}</tbody>
            </table>
          </div>
        </section>
      )}
      {!nalog.poslovna_godina.zakljucena ? (
        <section className="admin-panel">
          <div className="panel-header">
            <h3>Akcije</h3>
            <span>
              {isProtectedSourceJournal
                ? isStock ? "Obračun zaliha" : isTravelJournal ? "Nalog kontroliše modul putnih naloga" : "Nalog kontroliše modul osnovnih sredstava"
                : "Izmjene su dostupne dok je godina otvorena"}
            </span>
          </div>
          <div className="journal-actions">
            {isProtectedSourceJournal ? (
              <>
                <p className="admin-hint">
                  {nalog.source_type==="WRITE_OFF"?"Nalog se poništava kroz otpis robe.":nalog.source_type==="STOCK_COUNT"?"Nalog se poništava kroz popis robe.":nalog.source_type==="WAREHOUSE_TRANSFER"?"Nalog se poništava kroz prenos robe.":nalog.source_type==="PRICE_ADJUSTMENT"?"Nalog se poništava kroz nivelaciju.":isStock ? "Poništavanje se radi kroz obračun zaliha." : isTravelJournal ? "Nalog je vezan za proknjiženi putni nalog i zaštićen je od direktnih izmjena." : "Nalog amortizacije se ne vraća direktno u nacrt jer je vezan za proknjiženi obračun i pokriće perioda."}
                </p>
                {isStock && <Link className="secondary-button" href="/agencija/zavrsni-racun/obracun-zaliha">Otvori obračun</Link>}
                {isTravelJournal && nalog.izvorni_dokument_id ? <Link className="secondary-button" href={`/agencija/blagajna/putni-nalozi?id=${nalog.izvorni_dokument_id}`}>Otvori putni nalog</Link> : null}
                {depreciationBatchHref ? (
                  <Link className="secondary-button" href={depreciationBatchHref}>
                    Otvori obračun amortizacije
                  </Link>
                ) : null}
              </>
            ) : null}
            {autoClosing && nalog.status === "DRAFT" && (
              <Link className="secondary-button" href="/agencija/zavrsni-racun/zakljucna-knjizenja">Obnovi obračun ZR</Link>
            )}
            {canPost && !payrollReview && (!isPayrollJournal || canPostPayroll) && nalog.status === journalStatuses.draft && (!isProtectedSourceJournal || nalog.source_type==="WRITE_OFF" || nalog.source_type==="PRICE_ADJUSTMENT" || nalog.source_type==="WAREHOUSE_TRANSFER" || nalog.source_type==="STOCK_COUNT") && (!isBankJournal || canPostBank) ? (
              <form action={postJournal} data-journal-post-form="true">
                <input name="nalog_id" type="hidden" value={nalog.id} />
                {!isBankJournal && !isPayrollJournal && <input name="verzija_naloga" type="hidden" value={nalog.updated_at.toISOString()} />}
                {manualBank ? <>
                  <input name="statement_id" type="hidden" value={nalog.bankStatements[0].id} />
                  <input name="statement_version" type="hidden" value={nalog.bankStatements[0].updated_at.toISOString()} />
                  <input name="journal_id" type="hidden" value={nalog.id} />
                  <input name="journal_version" type="hidden" value={nalog.updated_at.toISOString()} />
                </> : null}
                <button type="submit">Proknjiži nalog (F9)</button>
              </form>
            ) : null}
            {canUpdate && (!isPayrollJournal || canPostPayroll) && nalog.status === journalStatuses.posted && !isProtectedSourceJournal && canReopenBank ? (
              <form action={reopenJournal}>
                <input name="nalog_id" type="hidden" value={nalog.id} />
                {!isBankJournal && !isPayrollJournal && <input name="verzija_naloga" type="hidden" value={nalog.updated_at.toISOString()} />}
                {links.length > 0 && <>
                  <input name="veze_verzija" type="hidden" value={revision} />
                  <p>Izvodi ostaju proknjiženi. Poslije ponovnog knjiženja naloga ponovo povežite uplate u Zatvaranju stavki.</p>
                  <label><input type="checkbox" name="ponisti_zatvaranja" value="DA" required /> Potvrđujem poništavanje svih prikazanih veza ({links.length}).</label>
                </>}
                <button className="secondary-button" type="submit">
                  {links.length ? "Poništi zatvaranja i vrati u nacrt" : "Vrati u nacrt"}
                </button>
              </form>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  );
}
