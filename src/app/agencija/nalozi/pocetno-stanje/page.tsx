import { openingSource, resultMappingCode } from "@/lib/opening-result";
import { Allocate } from "@/components/chart/Allocate";
import { decimal } from "@/lib/chart-allocation";
import { journalTypeScope } from "@/lib/journal-type-scope";
import Link from "next/link";
import { requireAnyRole } from "@/lib/auth";
import { journalStatusLabel } from "@/lib/journals";
import {
  openingBalanceJournalType,
  openingBalanceTotals
} from "@/lib/opening-balance";
import { hasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";
import { generateOpeningBalance } from "./actions";

type PageProps = {
  searchParams?: Promise<{
    poruka?: string;
  }>;
};

const messages: Record<string, string> = {
  godina_zakljucena: "Izabrana poslovna godina je zaključana.",
  greska: "Nalog početnog stanja nije kreiran.",
  kontekst: "Izaberite firmu i poslovnu godinu u gornjoj traci.",
  nema_salda: "Prethodna godina nema saldo na kontima klasa 0–4.",
  pocetno_postoji: "Za ovu firmu i godinu već postoji nalog početnog stanja.",
  prethodna_godina: "Prethodna poslovna godina nije otvorena za ovu firmu.",
  prava: "Nemate pravo za kreiranje naloga ove firme.",
  pdv_zakljucan:"PDV period početnog stanja je zaključan.",
  drugi_plan: "Provjerite važenje plana, izbor konta, analitiku i zbir raspodjele. Otvorene stavke istog partnera i konta prenose se zajedno.",
  saldo_nebalansiran:
    "Konta klasa 0–4 nijesu izbalansirana. Prvo završite zaključna knjiženja prethodne godine.",
  rezultat_konto: "Provjerite konta dobiti i gubitka, mapiranje i šemu završnog računa za obje godine.",
  zakljucenje_nepotpuno: "Prije prenosa zatvorite sva konta klasa 5, 6 i 7 prethodne godine.",
  vrsta_naloga: "Nedostaje aktivna sistemska vrsta naloga Početno stanje."
};

function money(cents: number) {
  return (cents / 100).toLocaleString("sr-Latn", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

export default async function PocetnoStanjePage({ searchParams }: PageProps) {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const workContext = await readWorkContext();
  const params = await searchParams;
  const message = params?.poruka ? messages[params.poruka] : null;

  if (!user.agencija_id) {
    return null;
  }

  if (!workContext.firmaId || !workContext.poslovnaGodinaId) {
    return (
      <div className="admin-stack">
        <header className="admin-header">
          <div>
            <h1>Početno stanje</h1>
            <p>Izaberite firmu i poslovnu godinu u gornjoj traci.</p>
          </div>
        </header>
      </div>
    );
  }

  const accessFilter =
    user.rola === "admin_agencije"
      ? {}
      : {
          korisnici: {
            some: {
              korisnik_id: user.id,
              is_deleted: false
            }
          }
        };
  const targetYear = await prisma.poslovnaGodina.findFirst({
    where: {
      id: workContext.poslovnaGodinaId,
      firma_id: workContext.firmaId,
      firma: {
        agencija_id: user.agencija_id,
        is_deleted: false,
        aktivan: true,
        ...accessFilter
      }
    },
    select: {
      id: true,
      godina: true,
      datum_od: true,
      zakljucena: true,
      firma: {
        select: {
          id: true,
          naziv: true
        }
      }
    }
  });

  if (!targetYear) {
    return null;
  }

  const [sourceYear, journalType, existingJournal, canCreateOpening] = await Promise.all([
    prisma.poslovnaGodina.findUnique({
      where: {
        firma_id_godina: {
          firma_id: targetYear.firma.id,
          godina: targetYear.godina - 1
        }
      },
      select: {
        id: true,
        godina: true,
        datum_do: true,
        zakljucena: true
      }
    }),
    prisma.vrstaNaloga.findFirst({
      where: {
        sifra: openingBalanceJournalType,
        aktivan: true,
        ...journalTypeScope(user.agencija_id, targetYear.firma.id)
      },
      select: {
        id: true
      }
    }),
    prisma.nalog.findFirst({
      where: {
        firma_id: targetYear.firma.id,
        poslovna_godina_id: targetYear.id,
        is_deleted: false,
        vrsta_naloga: {
          sifra: openingBalanceJournalType
        }
      },
      orderBy: {
        created_at: "desc"
      },
      select: {
        id: true,
        sifra: true,
        status: true
      }
    }),
    hasPermission(user, {
      firmaId: targetYear.firma.id,
      modul: "nalozi",
      akcija: "create"
    })
  ]);
  const source = sourceYear
    ? await openingSource(prisma, user.agencija_id, targetYear.firma.id, sourceYear, targetYear.datum_od, false)
    : null;
  const openingLines = source?.lines ?? [];
  const unclosedResultLines = source?.unclosed ?? [];
  const totals = openingBalanceTotals(openingLines);
  const mapping = source?.mapping;
  const difference = totals.debitCents - totals.creditCents;
  const canGenerate =
    !targetYear.zakljucena &&
    canCreateOpening &&
    Boolean(sourceYear) &&
    Boolean(journalType) &&
    !existingJournal &&
    !source?.invalid &&
    !(source?.enabled && unclosedResultLines.length) &&
    openingLines.length > 0 &&
    totals.debitCents > 0 &&
    difference === 0;

  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <h1>Početno stanje</h1>
          <p>
            {targetYear.firma.naziv} / {targetYear.godina}
          </p>
        </div>
        <Link className="secondary-button" href="/agencija/nalozi/pocetno-stanje/uvoz">
          Uvoz iz drugog programa
        </Link>
      </header>

      {message ? <p className="admin-message">{message}</p> : null}

      <section className="admin-panel">
        <div className="panel-header">
          <div>
            <h2>Automatski prenos</h2>
            <span>
              Prenose se završna salda konta klasa 0, 1, 2, 3 i 4 iz{" "}
              {sourceYear?.godina ?? targetYear.godina - 1}. godine.
            </span>
          </div>
          {sourceYear ? (
            <span
              className={
                sourceYear.zakljucena
                  ? "status-pill status-pill--success"
                  : "status-pill status-pill--warning"
              }
            >
              Prethodna godina {sourceYear.zakljucena ? "zaključana" : "otvorena"}
            </span>
          ) : null}
        </div>

        <div className="stats-grid">
          <article className="stat-card">
            <span>{mapping ? "Izvornih salda" : "Stavki za prenos"}</span>
            <strong>{openingLines.length}</strong>
          </article>
          <article className="stat-card">
            <span>Ukupno duguje</span>
            <strong>{money(totals.debitCents)}</strong>
          </article>
          <article className="stat-card">
            <span>Ukupno potražuje</span>
            <strong>{money(totals.creditCents)}</strong>
          </article>
          <article className="stat-card">
            <span>Razlika</span>
            <strong>{money(Math.abs(difference))}</strong>
          </article>
        </div>

        {!sourceYear ? (
          <p className="admin-message">
            Za firmu nije pronađena poslovna godina {targetYear.godina - 1}.
          </p>
        ) : !sourceYear.zakljucena ? (
          <p className="admin-message">
            Prethodna godina još nije zaključana. Prenos je dozvoljen, ali se nalog mora
            ponovo provjeriti ako se prethodna godina naknadno mijenja.
          </p>
        ) : null}

        {targetYear.zakljucena ? (
          <p className="admin-message">
            Poslovna godina {targetYear.godina} je zaključana i početno stanje se ne može
            kreirati.
          </p>
        ) : null}

        {!journalType ? (
          <p className="admin-message">
            Nedostaje aktivna sistemska vrsta naloga Početno stanje.
          </p>
        ) : null}

        {!canCreateOpening ? (
          <p className="admin-message">
            Nemate pravo za kreiranje naloga ove firme.
          </p>
        ) : null}

        {source?.invalid ? (
          <p className="admin-message">{messages.rezultat_konto}</p>
        ) : source?.transfers.length ? (
          <p className="admin-message">
            Prenos rezultata u početnom stanju za {targetYear.godina}. godinu
            {source.transfers.map(row =>
              ` · ${row.source} → ${row.target} (${money(row.debitCents || row.creditCents)} €)`
            ).join("")}. Iznos se sabira sa saldom ranijih godina na istom kontu.
          </p>
        ) : null}

        {sourceYear && openingLines.length === 0 ? (
          <p className="admin-message">
            U {sourceYear.godina}. godini nema salda na kontima klasa 0–4 za prenos.
          </p>
        ) : null}

        {difference !== 0 ? (
          <p className="admin-message">
            Salda klasa 0–4 nijesu izbalansirana za {money(Math.abs(difference))}. Prvo
            završite zaključna knjiženja u prethodnoj godini.
          </p>
        ) : null}

        {unclosedResultLines.length > 0 ? (
          <p className="admin-message">
            {source?.enabled ? messages.zakljucenje_nepotpuno : "Klase 5 i 6 nijesu zatvorene."} Saldo imaju konta{" "}
            {Array.from(new Set(unclosedResultLines.map((line) => line.accountCode))).join(", ")}.
          </p>
        ) : null}

        {existingJournal ? (
          <div className="admin-message">
            Početno stanje već postoji:{" "}
            <Link href={`/agencija/nalozi/${existingJournal.id}`}>
              {existingJournal.sifra ?? "otvori nalog"}
            </Link>{" "}
            ({journalStatusLabel(existingJournal.status)}).
          </div>
        ) : (
          <form action={generateOpeningBalance}>
            <input name="firma_id" type="hidden" value={targetYear.firma.id} />
            <input name="poslovna_godina_id" type="hidden" value={targetYear.id} />
            {source && mapping && <>
              <h3>Raspodjela prema novom planu</h3>
              <p>Za svako saldo provjerite ciljnu analitiku. Otvorene stavke istog konta i partnera prenose se zajedno.</p>
              <input type="hidden" name="verzija" value={mapping.revision}/>
              <div className="table-wrap"><table><thead><tr><th>Izvor</th><th>Saldo</th><th>Ciljna konta i iznosi</th></tr></thead>
                <tbody>{mapping.rows.map(({line,key,hint,map,single})=>{
                  const route = source.routes.get(line.accountCode);
                  const amount = line.debitCents || line.creditCents;
                  return <tr key={key}>
                  <td>{line.accountCode} · {line.accountName}<br/>{line.partnerName}</td>
                  <td>{money(line.debitCents||line.creditCents)} {line.debitCents?"D":"P"}</td>
                  <td>{route ? <>
                    {route.prior} · {map.usable.get(route.prior)?.name}
                    <input type="hidden" name={key} value={JSON.stringify([{
                      code: resultMappingCode(map, line.accountCode, route), amount: decimal(amount)
                    }])} />
                  </> : <Allocate name={key} total={amount} single={single} hint={hint}
                    accounts={map.accounts.filter(a =>
                      !a.unit && (!a.partner || !!line.partnerId) && (!single || (a.partner && /^[24]/.test(a.code))) &&
                      (!source.enabled || (/^[0-4]/.test(a.code) && a.code !== source.to.profit && a.code !== source.to.loss))
                    )}/>}</td>
                </tr>})}</tbody>
              </table></div>
              <label className="single-checkbox">
                <input type="checkbox" required name="potvrda_plana" value={source.targetPlan} />
                Provjerio/la sam sva ciljna konta, partnere i iznose raspodjele.
              </label>
            </>}
            <button className="primary-button" disabled={!canGenerate} type="submit">
              Kreiraj nalog početnog stanja
            </button>
          </form>
        )}
      </section>

      {openingLines.length > 0 ? (
        <section className="admin-panel">
          <div className="panel-header">
            <div>
              <h2>{mapping ? "Salda prije raspodjele" : "Predlog stavki"}</h2>
              <span>Nalog će biti kreiran kao nacrt za pregled i knjiženje.</span>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Konto</th>
                  <th>Naziv</th>
                  <th>Partner</th>
                  <th className="num-cell">Duguje</th>
                  <th className="num-cell">Potražuje</th>
                </tr>
              </thead>
              <tbody>
                {openingLines.map((line) => (
                  <tr key={`${line.accountId}:${line.partnerId ?? ""}`}>
                    <td>{line.accountCode}</td>
                    <td>{line.accountName}</td>
                    <td>{line.partnerName ?? "-"}</td>
                    <td className="num-cell">
                      {line.debitCents > 0 ? money(line.debitCents) : ""}
                    </td>
                    <td className="num-cell">
                      {line.creditCents > 0 ? money(line.creditCents) : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th colSpan={3}>Ukupno</th>
                  <th className="num-cell">{money(totals.debitCents)}</th>
                  <th className="num-cell">{money(totals.creditCents)}</th>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
