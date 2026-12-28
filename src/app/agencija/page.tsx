import { countedFirms, countedUsers } from "@/lib/agency-capacity";
import { podgoricaBusinessDate } from "@/lib/subscription-policy";
import styles from "./dashboard.module.css";
import { DashboardIcon, MetricArt } from "./DashboardGraphics";
import { Suspense } from "react";
import { IncomingCloudCard, StatementCloudCard } from "./CloudDashboard";
import Link from "next/link";
import { agencyProfileSelect, missingAgencyFields } from "@/lib/agency-profile";
import type { Prisma } from "@prisma/client";
import { requireAnyRole } from "@/lib/auth";
import { formatJournalCode, journalStatuses } from "@/lib/journals";
import { hasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";

function formatDate(date: Date) {
  return date.toLocaleDateString("sr-Latn-ME");
}

function money(value: { toString(): string }) {
  return Number(value.toString()).toLocaleString("sr-Latn-ME", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function Metric({ label, count, kind, href }: {
  label: string; count: number; kind: "companies" | "team" | "clients"; href?: string;
}) {
  const content = <>
    <span>{label}</span>
    <strong>{count}</strong>
    <MetricArt kind={kind} />
  </>;
  const className = `${styles.metric} ${styles[kind]}`;
  return href ? <Link className={className} href={href}>{content}</Link> : <div className={className}>{content}</div>;
}

function OperationCard({ allowed, count, title, href, label, tone }: {
  allowed: boolean; count: number; title: string; href: string; label: string; tone: "journal" | "kif" | "kuf";
}) {
  const content = <>
    <span className={styles.symbol}><DashboardIcon name={allowed ? tone : "locked"} /></span>
    <span>{title}<small>{allowed ? label : "Bez prava pregleda"}</small></span>
    <strong>{allowed ? count : "—"}</strong>
    {allowed && <DashboardIcon name="next" />}
  </>;
  return allowed ? (
    <Link className={`${styles.operation} ${styles[tone]}`} href={href}>{content}</Link>
  ) : <div className={styles.operation}>{content}</div>;
}

function EmptyPanel({ allowed, message }: { allowed: boolean; message: string }) {
  return <div className={styles.empty}>
    <span className={allowed ? styles.done : undefined}><DashboardIcon name={allowed ? "done" : "locked"} /></span>
    {allowed ? message : "Nemate pravo pregleda za ovu firmu."}
  </div>;
}

export default async function AgencijaPage() {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const workContext = await readWorkContext();

  if (!user.agencija_id) {
    return null;
  }

  const agencyProfile = user.rola === "admin_agencije"
    ? await prisma.agencija.findFirst({where:{id:user.agencija_id,is_deleted:false},select:agencyProfileSelect}) : null;
  const agencyIncomplete = agencyProfile && missingAgencyFields(agencyProfile).length > 0;

  const [brojFirmi, brojRadnika, brojKlijenata, activeCompany] = await Promise.all([
    prisma.firma.count({ where: { agencija_id: user.agencija_id, ...countedFirms(podgoricaBusinessDate()) } }),
    prisma.korisnik.count({ where: { agencija_id: user.agencija_id, ...countedUsers } }),
    prisma.korisnik.count({
      where: {
        agencija_id: user.agencija_id,
        rola: "klijent",
        is_deleted: false
      }
    }),
    workContext.firmaId
      ? prisma.firma.findFirst({
          where: {
            id: workContext.firmaId,
            agencija_id: user.agencija_id,
            aktivan: true,
            is_deleted: false,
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
            naziv: true
          }
        })
      : Promise.resolve(null)
  ]);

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

  const [canViewJournals, canViewCalculations, canViewKif, canViewStatements, canViewDocuments] =
    activeCompany && activeYear
      ? await Promise.all([
          hasPermission(user, {
            firmaId: activeCompany.id,
            modul: "nalozi",
            akcija: "view"
          }),
          hasPermission(user, {
            firmaId: activeCompany.id,
            modul: "robno",
            akcija: "view"
          }),
          hasPermission(user, {
            firmaId: activeCompany.id,
            modul: "izlazni_racuni",
            akcija: "view"
          }),
          hasPermission(user, { firmaId: activeCompany.id, modul: "izvodi", akcija: "view" }),
          hasPermission(user, { firmaId: activeCompany.id, modul: "dokumentacija", akcija: "view" })
        ])
      : [false, false, false, false, false];

  const cloudScope = activeCompany && activeYear ? {
    agencija_id: user.agencija_id, firma_id: activeCompany.id, poslovna_godina_id: activeYear.id
  } : null;
  const journalWhere: Prisma.NalogWhereInput | null = activeCompany && activeYear
    ? {
        firma_id: activeCompany.id,
        poslovna_godina_id: activeYear.id,
        status: journalStatuses.draft,
        is_deleted: false
      }
    : null;
  const calculationWhere: Prisma.KalkulacijaWhereInput | null = activeCompany && activeYear
    ? {
        agencija_id: user.agencija_id,
        firma_id: activeCompany.id,
        poslovna_godina_id: activeYear.id,
        status: "WAITING_KUF",
        kuf_entry_id: null,
        is_deleted: false
      }
    : null;
  const invoiceWhere: Prisma.FiskalniIzlazniRacunWhereInput | null = activeCompany && activeYear
    ? {
        agencija_id: user.agencija_id,
        firma_id: activeCompany.id,
        poslovna_godina_id: activeYear.id,
        status: "WAITING_KIF",
        kif_status: "WAITING_KIF",
        kif_entry_id: null,
        nalog_id: { not: null },
        is_deleted: false,
        OR: [
          { fiskalizacija_rezim: "SUMMA", fiscal_status: "Fiscalized" },
          { fiskalizacija_rezim: "EXTERNAL_OR_NONE", fiscal_status: "NOT_REQUIRED" }
        ]
      }
    : null;

  const [draftJournals, draftJournalCount] =
    journalWhere && canViewJournals
      ? await Promise.all([
          prisma.nalog.findMany({
            where: journalWhere,
            orderBy: [{ datum: "desc" }, { updated_at: "desc" }],
            take: 6,
            select: {
              id: true,
              broj: true,
              sifra: true,
              datum: true,
              opis: true,
              vrsta_naloga: {
                select: {
                  naziv: true,
                  prefiks: true
                }
              }
            }
          }),
          prisma.nalog.count({ where: journalWhere })
        ])
      : [[], 0];

  const [pendingCalculations, pendingCalculationCount] =
    calculationWhere && canViewCalculations
      ? await Promise.all([
          prisma.kalkulacija.findMany({
            where: calculationWhere,
            orderBy: [{ datum_racuna_dobavljaca: "desc" }, { updated_at: "desc" }],
            take: 6,
            select: {
              id: true,
              interni_broj: true,
              broj_racuna_dobavljaca: true,
              datum_racuna_dobavljaca: true,
              ukupno_racun_sa_pdv: true,
              dobavljac: {
                select: {
                  naziv: true
                }
              }
            }
          }),
          prisma.kalkulacija.count({ where: calculationWhere })
        ])
      : [[], 0];

  const [pendingInvoices, pendingInvoiceCount] =
    invoiceWhere && canViewKif
      ? await Promise.all([
          prisma.fiskalniIzlazniRacun.findMany({
            where: invoiceWhere,
            orderBy: [{ datum_racuna: "desc" }, { updated_at: "desc" }],
            take: 6,
            select: {
              id: true,
              interni_broj: true,
              broj_racuna: true,
              datum_racuna: true,
              ukupno_sa_pdv: true,
              kupac: {
                select: {
                  naziv: true
                }
              }
            }
          }),
          prisma.fiskalniIzlazniRacun.count({ where: invoiceWhere })
        ])
      : [[], 0];

  const pendingDocuments = [
    ...pendingCalculations.map((calculation) => ({
      id: calculation.id,
      type: "Čeka KUF",
      number: calculation.interni_broj,
      sourceNumber: calculation.broj_racuna_dobavljaca,
      party: calculation.dobavljac.naziv,
      date: calculation.datum_racuna_dobavljaca,
      amount: calculation.ukupno_racun_sa_pdv,
      href: `/agencija/robno/kalkulacije/${calculation.id}`
    })),
    ...pendingInvoices.map((invoice) => ({
      id: invoice.id,
      type: "Čeka KIF",
      number: invoice.interni_broj,
      sourceNumber: invoice.broj_racuna,
      party: invoice.kupac.naziv,
      date: invoice.datum_racuna,
      amount: invoice.ukupno_sa_pdv,
      href: `/agencija/robno/izlazne-fakture/${invoice.id}`
    }))
  ]
    .sort((left, right) => right.date.getTime() - left.date.getTime())
    .slice(0, 8);

  const isAdmin = user.rola === "admin_agencije";
  const canViewPending = canViewCalculations || canViewKif;
  return (
    <div className={styles.dashboard}>
      <header className={styles.heading}>
        <h1>Pregled agencije</h1>
        {isAdmin && <Link className={styles.manage} href="/agencija/korisnici">
          <DashboardIcon name="users" /> Korisnici i prava
        </Link>}
      </header>

      {agencyIncomplete && <p className={styles.profile}>
        Dopunite podatke agencije za izradu ugovora. <Link href="/agencija/podesavanja/agencija">Otvori podešavanja agencije</Link>
      </p>}

      <section className={styles.metrics} aria-label="Statistika agencije">
        <Metric kind="companies" label="Aktivne firme" count={brojFirmi} href={isAdmin ? "/agencija/firme" : undefined} />
        <Metric kind="team" label="Admini i radnici" count={brojRadnika} href={isAdmin ? "/agencija/korisnici" : undefined} />
        <Metric kind="clients" label="Klijenti" count={brojKlijenata} href={isAdmin ? "/agencija/korisnici?tip=klijenti" : undefined} />
      </section>

      <div className={styles.context}>
        <h2>Za obradu</h2>
        {activeCompany && activeYear && <span>
          <DashboardIcon name="company" /> {activeCompany.naziv} · {activeYear.godina}
        </span>}
      </div>
      {!activeCompany || !activeYear ? (
        <div className={styles.placeholder}>
          <DashboardIcon name="company" />
          <h3>Izaberite firmu i poslovnu godinu</h3>
          <p>Nakon izbora u gornjoj traci ovdje ćete vidjeti naloge i dokumente koji čekaju obradu.</p>
        </div>
      ) : (
        <>
          <section aria-label="Stavke koje čekaju obradu" className={styles.operations}>
            <OperationCard allowed={canViewJournals} count={draftJournalCount} title="Nalozi"
              href="/agencija/nalozi?status=DRAFT" label="Nacrti za knjiženje" tone="journal" />
            <OperationCard allowed={canViewCalculations} count={pendingCalculationCount} title="KUF"
              href="/agencija/racuni/kuf" label="Kalkulacije za prenos" tone="kuf" />
            <OperationCard allowed={canViewKif} count={pendingInvoiceCount} title="KIF"
              href="/agencija/racuni/kif" label="Računi za prenos" tone="kif" />
          </section>

          <section className={styles.panels} aria-label="Nalozi i dokumenti">
            <article>
              <header>
                <h3>Neproknjiženi nalozi{draftJournalCount > 0 && <span className={styles.total}>{draftJournalCount}</span>}</h3>
                {canViewJournals && <Link href="/agencija/nalozi?status=DRAFT">Svi nacrti <DashboardIcon name="arrow" /></Link>}
              </header>
              {draftJournals.length === 0 ? (
                <EmptyPanel allowed={canViewJournals} message="Nema neproknjiženih naloga." />
              ) : draftJournals.map(journal => (
                <Link className={styles.row} href={`/agencija/nalozi/${journal.id}`} key={journal.id}>
                  <span>
                    <strong>{journal.sifra || formatJournalCode(journal.vrsta_naloga.prefiks, activeYear.godina, journal.broj)}</strong>
                    <small>{journal.opis || journal.vrsta_naloga.naziv}</small>
                  </span>
                  <time>{formatDate(journal.datum)}</time>
                  <DashboardIcon name="next" />
                </Link>
              ))}
            </article>

            <article>
              <header>
                <h3>Dokumenti za KIF/KUF{pendingDocuments.length > 0 && <span className={styles.total}>{pendingCalculationCount + pendingInvoiceCount}</span>}</h3>
                {canViewPending && <Link href="/agencija/racuni">Otvori knjige <DashboardIcon name="arrow" /></Link>}
              </header>
              {pendingDocuments.length === 0 ? (
                <EmptyPanel allowed={canViewPending} message="Nema dokumenata za prenos u KIF ili KUF." />
              ) : pendingDocuments.map(document => (
                  <Link className={styles.row} key={`${document.type}-${document.id}`} href={document.href}>
                    <span>
                      <strong>{document.party}</strong>
                      <small><b className={document.type === "Čeka KIF" ? styles.kif : styles.kuf}>{document.type}</b>{" "}
                        {document.number} · {document.sourceNumber}
                      </small>
                    </span>
                    <span className={styles.amount}>
                      <strong>{money(document.amount)} €</strong>
                      <time>{formatDate(document.date)}</time>
                    </span>
                    <DashboardIcon name="next" />
                  </Link>
              ))}
            </article>
          </section>

          {cloudScope && (canViewStatements || canViewDocuments) && <section className={styles.cloud} aria-label="OneDrive dokumenti za obradu">
            {canViewStatements && <Suspense key={`izvodi:${activeCompany.id}:${activeYear.id}`}
              fallback={<article role="status">Provjera OneDrive izvoda…</article>}>
              <StatementCloudCard scope={cloudScope} year={activeYear.godina} />
            </Suspense>}
            {canViewDocuments && <Suspense key={`primljeno:${activeCompany.id}:${activeYear.id}`}
              fallback={<article role="status">Provjera foldera Primljeno…</article>}>
              <IncomingCloudCard scope={cloudScope} year={activeYear.godina} />
            </Suspense>}
          </section>}
        </>
      )}
    </div>
  );
}
