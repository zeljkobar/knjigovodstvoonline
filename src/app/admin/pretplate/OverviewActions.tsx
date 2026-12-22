import Link from "next/link";
import type { ReactNode } from "react";
import { rawPrisma as db } from "@/lib/prisma";
import { subscriptionHistory, type OverviewRow } from "@/lib/subscription-overview";
import { dayKey, euros, shortDate } from "@/lib/subscription-catalog";
import { initialEnd, kinds, periodLabels, rangeText } from "@/lib/agency-subscription-policy";
import { Decision } from "./[agencijaId]/Forms";
import css from "./catalog.module.css";
import styles from "./overview.module.css";

export function serviceTitle(row: OverviewRow) {
  const pos = row.register;
  return row.label + (pos ? " · " + pos.sifra + " · " + pos.naziv : row.packageName ? " · " + row.packageName : "");
}

function Actions({ row, day, query }: { row: OverviewRow; day: Date; query: string }) {
  const r = row.record, fiscal = !!row.firm && !row.contract;
  const target = { agency: row.agency.id, contract: row.contract?.id,
    version: (row.contract ?? r).updated_at.toISOString(), overview: query };
  const first = r.pocinje_at > day ? r.pocinje_at : day;
  const end = r.istice_at && r.istice_at >= first ? r.istice_at : initialEnd(first, 1);
  if (!r.vrsta || row.state === "UNCONFIGURED" || row.state === "INVALID_TERMS") return <p>Provjerite uslove na kartici.</p>;
  if (row.channel === "ITEM" && row.contract?.istice_at && row.contract.istice_at < day) return <p>Prvo obnovite paket agencije.</p>;
  if (fiscal && !row.agency.aktivan) return <p>Agencija je deaktivirana.</p>;
  const action = (op: string, label: string, children?: ReactNode) =>
    <Decision operation={fiscal ? "license" : row.channel === "ITEM" ? "addon" : op} target={target} label={label}>
      <input type="hidden" name="action" value={op}/>
      {fiscal && <>
        <input type="hidden" name="firm" value={row.firm!.id}/>
        <input type="hidden" name="channel" value={row.channel}/>
        <input type="hidden" name="register" value={row.register?.id ?? ""}/>
        <input type="hidden" name="license" value={r.id}/>
      </>}
      {row.channel === "ITEM" && <>
        <input type="hidden" name="item" value={r.id}/>
        <input type="hidden" name="itemVersion" value={r.updated_at.toISOString()}/>
      </>}
      {children}
    </Decision>;
  const trial = row.channel === "ACCOUNTING" && r.vrsta === "PROBNA";
  return <>
    <div className={styles.actions}>
      {r.istice_at && <>
        {action("month", "Produži mjesec")}
        {action("year", "Produži godinu")}
      </>}
      {row.state !== "EXPIRED" && action("review", r.samo_pregled ? "Ukloni ograničenje" : "Samo pregled")}
    </div>
    {r.istice_at && <details className={css.group}><summary>Promijeni datum isteka</summary>
      {action("date", "Pregledaj datum", <div className={css.fields}>
        <label>Posljednji dan, uključivo<input type="date" name="end" min={dayKey(first)} defaultValue={dayKey(end)} required/></label>
      </div>)}
    </details>}
    {trial ? <p>Za GRATIS nakon probnog rada potvrdite dodjelu paketa na kartici agencije.</p> :
      <details className={css.group}><summary>Dodijeli GRATIS ili vrati redovnu pretplatu</summary>
        <p>Primjena od {shortDate(first)} Cijena i platilac ostaju ugovoreni. Za GRATIS se obračunava 0,00 €.</p>
        {(["GRATIS_PRIVREMENO","GRATIS_TRAJNO","REDOVNA"] as const).filter(k => k !== r.vrsta).map(kind =>
          <div key={kind} className={styles.kind}>{action("switch", "Pregledaj · " + kinds[kind], <>
            <input type="hidden" name="kind" value={kind}/>
            <input type="hidden" name="start" value={dayKey(first)}/>
            {kind !== "GRATIS_TRAJNO" && <div className={css.fields}>
              <label>{kinds[kind]} do<input name="end" type="date" min={dayKey(first)} defaultValue={dayKey(end)} required/></label>
            </div>}
          </>)}</div>)}
      </details>}
  </>;
}

function snapshot(value: unknown) {
  if (!value || typeof value !== "object") return "—";
  const info = value as Record<string, string>;
  const kind = kinds[info.vrsta as keyof typeof kinds];
  return [info.paket, kind, info.pocinje_at && shortDate(new Date(info.pocinje_at)),
    info.istice_at ? "do " + shortDate(new Date(info.istice_at)) : info.vrsta === "GRATIS_TRAJNO" ? "Trajno" : "",
    info.status === "PONISTENA" ? "Poništena" : info.samo_pregled ? "Samo pregled" : "",
    info.iznos_za_naplatu != null ? euros(Number(info.iznos_za_naplatu)) : "",
    info.kvota != null ? "Kvota " + info.kvota : "", info.platilac].filter(Boolean).join(" · ");
}

export async function OverviewActions({ row, day, query }: { row: OverviewRow; day: Date; query: string }) {
  const events = await subscriptionHistory(db, row);
  const r = row.record;
  const card = row.contract ? "/admin/pretplate/" + row.agency.id + "?period=" + row.contract.id +
    (row.channel === "ITEM" ? "#stavke" : "#pretplata") :
    "/admin/pretplate/licence?firma=" + row.firm!.id + "#" + (row.register?.id ?? "office");
  return <section id="usluga" className={css.panel}>
    <div className={css.bar}>
      <h3>{(row.firm ?? row.agency).naziv} · {serviceTitle(row)}</h3>
      <div className={css.operations}><Link href={card}>Otvori karticu</Link>
        <Link className={css.secondary} href={"/admin/pretplate?" + query + "#lista"}>Zatvori</Link></div>
    </div>
    <p>{rangeText(r.pocinje_at, r.istice_at)} · {r.vrsta && kinds[r.vrsta]} · Platilac {row.payer?.naziv} {row.payer?.pib}
      {row.register && <> · {row.register.fiscal_business_unit_name} · ENU {row.register.fiscal_device_code ?? "—"}</>}
      {row.quantity !== undefined && <> · Kvota {row.quantity ?? "bez limita"}</>}<br/>
      Redovna {r.redovna_cijena && euros(r.redovna_cijena)} · Ugovorena {r.ugovorena_cijena && euros(r.ugovorena_cijena)}
      {" · Za naplatu "}<strong>{r.iznos_za_naplatu && euros(r.iznos_za_naplatu)}</strong> {r.cijene_sa_pdv ? "sa PDV-om" : "bez PDV-a"}
      {" · "}{r.period && periodLabels[r.period]}{r.napomena && <><br/>{r.napomena}</>}</p>
    {row.block && <p className="admin-message">Ograničenje pristupa · {row.block}. Izmjena roka ne uklanja ovo ograničenje.</p>}
    {row.state === "EXPIRED" && <p>Obnova počinje danas. Raniji period ostaje u istoriji.</p>}
    <Actions row={row} day={day} query={query}/>
    <details className={css.group}><summary>Istorija ove usluge</summary>
      <p>Posljednjih 20 odluka za izabranu uslugu.</p>
      {!events.length && <p>Nema evidentiranih promjena.</p>}
      {events.map(event => <div key={event.id} className={styles.event}>
        <b>{event.created_at.toLocaleString("sr-Latn-ME", { timeZone: "Europe/Podgorica" })} · {event.korisnik?.korisnicko_ime}</b>
        {event.stara_vrijednost !== null && <small>Ranije · {snapshot(event.stara_vrijednost)}</small>}
        <div>Novo · {snapshot(event.nova_vrijednost)}</div>
      </div>)}
    </details>
    <details className={css.group}><summary>Ručna naplata</summary>
      {r.iznos_za_naplatu?.isPositive() && !r.iznos_za_naplatu.isZero() ? <ol>
        <li>U firmi izdavaoca otvorite Izlazne fakture. Za ugovoreni period unesite uslugu „{serviceTitle(row)}“ i platioca {row.payer?.naziv} (PIB {row.payer?.pib ?? "nije unesen"}).</li>
        <li>Provjerite iznos i PDV, izdajte račun i provjerite njegov unos u KIF.</li>
        <li>U Izvodima povežite uplatu sa računom. Poslije knjiženja provjerite da je račun plaćen.</li>
        <li>Vratite se na ovaj red, pregledajte novi rok i potvrdite produženje. Produženje samo po sebi ne evidentira uplatu.</li>
      </ol> : <p>Za ovaj period nema iznosa za naplatu.</p>}
    </details>
  </section>;
}
