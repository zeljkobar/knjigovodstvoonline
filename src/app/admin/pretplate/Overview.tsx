import Link from "next/link";
import { rawPrisma as db } from "@/lib/prisma";
import { filterParams, overviewResult, overviewRows, states, type Filters } from "@/lib/subscription-overview";
import { accountingChecksEnabled } from "@/lib/accounting-restriction";
import { fiscalChecksEnabled } from "@/lib/fiscal-sale-subscription";
import { euros, shortDate } from "@/lib/subscription-catalog";
import { kinds, periodLabels } from "@/lib/agency-subscription-policy";
import { OverviewActions, serviceTitle } from "./OverviewActions";
import css from "./catalog.module.css";
import styles from "./overview.module.css";

const path = "/admin/pretplate";
type Option = [string, string];
function unique(entries: Option[]) {
  return [...new Map(entries)].sort((a,b) => a[1].localeCompare(b[1], "sr-Latn"));
}
const party = (p: { naziv: string; pib: string | null; id: string }): Option => [p.id, p.naziv + (p.pib ? " · " + p.pib : "")];

export async function Overview({ params, day }: { params: Record<string, unknown>; day: Date }) {
  const filters = filterParams(params);
  const all = await overviewRows(db, day);
  const result = overviewResult(all, filters, day);
  const selected = result.rows.find(r => r.record.id === params.red);
  const query = new URLSearchParams(filters).toString();
  const url = (patch: Filters & { red?: string }, anchor = "lista") => {
    const search = new URLSearchParams({ ...filters, strana: "", ...patch });
    for (const k of [...search.keys()]) if (!search.get(k)) search.delete(k);
    return path + "?" + search + "#" + anchor;
  };
  const select = (name: keyof Filters, title: string, options: Option[]) =>
    <label>{title}<select name={name} defaultValue={filters[name] ?? ""}>
      <option value="">Sve</option>{options.map(([k,v]) => <option key={k} value={k}>{v}</option>)}
    </select></label>;
  const reset = { stanje: "", rok: "", vrsta: "" };
  const cards: [string, number, Filters][] = [
    ["Aktivni ugovori", result.active, { stanje: "ACTIVE" }], ["Ističu do 30 dana", result.soon, { rok: "30" }],
    ["Istekle", result.expired, { stanje: "EXPIRED" }], ["Ručno ograničene", result.manual, { stanje: "MANUAL" }],
    ["GRATIS", result.gratis, { vrsta: "GRATIS" }]
  ];
  return <div className="admin-stack">
    <header className="admin-header"><div><p className="eyebrow">Pretplate · {shortDate(day)}</p><h2>Pregled pretplata i isteka</h2></div>
      <div className={css.operations}><Link className={css.secondary} href={path + "?tab=paketi"}>Paketi i cjenovnik</Link>
        <Link className={css.secondary} href={path + "/licence"}>OFFICE i POS licence</Link></div>
    </header>
    {params.sacuvano === "1" && <p className="admin-message" role="status">Promjena je sačuvana u istoriji. Lista je osvježena uz izabrane filtere.</p>}
    <div className={styles.metrics}>{cards.map(([title, value, patch]) =>
      <Link key={title} href={url({ ...reset, ...patch }, "filteri")}><span>{title}</span><strong>{value}</strong></Link>)}</div>
    <section className={css.panel} id="filteri">
      <p>GRATIS je vrsta pretplate i može biti aktivan. Svaka zasebno ugovorena usluga računa se jednom po periodu.</p>
      <form key={query} action={path} className={css.form}>
        <div className={css.fields}>
          <label>Naziv ili PIB<input type="search" name="q" maxLength={150} defaultValue={filters.q} placeholder="Agencija ili firma"/></label>
          {select("agencija","Agencija",unique(all.map(r => r.agency.is_fiscal_direct_container ? [r.agency.id,"Direktni klijenti"] : party(r.agency))))}
          {select("firma","Firma",unique(all.flatMap(r => r.firm ? [party(r.firm)] : [])))}
          {select("platilac","Platilac",[["AGENCIJA","Plaća agencija"],["FIRMA","Plaća firma"],...unique(all.flatMap(r => r.payer ? [party(r.payer)] : []))])}
          {select("usluga","Usluga",[["ACCOUNTING","Knjigovodstvo"],["OFFICE","OFFICE"],["POS","POS"],["ITEM","Svi dodaci"],
            ...unique(all.filter(r => r.channel === "ITEM").map(r => [r.service,r.label]))])}
          {select("paket","Paket",unique(all.flatMap(r => r.packageName ? [[r.packageName,r.packageName] as Option] : [])))}
          {select("vrsta","Vrsta",[["GRATIS","Sve GRATIS"],...Object.entries(kinds)])}
          {select("stanje","Status",[...Object.entries(states),["MANUAL","Ručno ograničene"],["BLOCKED","Ograničenje zbog paketa ili podešavanja"]])}
          {select("rok","Istek",[["7","Do 7 dana"],["15","Do 15 dana"],["30","Do 30 dana"]])}
        </div>
        <div className={css.operations}>
          <button className={css.button}>Pretraži</button><Link href={path}>Očisti filtere</Link>
        </div>
      </form>
    </section>
    {selected && <OverviewActions key={selected.record.id + selected.record.updated_at.toISOString()} row={selected} query={query} day={day}/>}
    <section id="lista" className={css.panel}>
      <div className={css.bar}><h3>Usluge ({result.count})</h3>
        <nav className={css.operations + " " + styles.shortcuts} aria-label="Brzi pregled isteka">
          {([["Svi rokovi",{}],["7 dana",{rok:"7"}],["15 dana",{rok:"15"}],["30 dana",{rok:"30"}],
            ["Istekle",{stanje:"EXPIRED"}],["Ručno ograničene",{stanje:"MANUAL"}]] as [string,Filters][]).map(([title,patch]) =>
            <Link key={title} href={url({ stanje:"", rok:"", ...patch })} className={css.secondary}
              aria-current={filters.rok === patch.rok && filters.stanje === patch.stanje ? "page" : undefined}>{title}</Link>)}
        </nav>
      </div>
      <p>Rok uključuje današnji i posljednji dan. Trajni GRATIS nema rok isteka.
        {(!accountingChecksEnabled() || !fiscalChecksEnabled()) && " Prikazani su ugovoreni uslovi. Automatske provjere još nijesu sve uključene."}</p>
      <div className={css.scroll}><table className={styles.table}>
        <thead><tr><th>Agencija ili firma</th><th>Usluga</th><th>Platilac</th><th>Vrsta i iznos za naplatu</th><th>Istek</th><th>Status i pristup</th><th>Radnje</th></tr></thead>
        <tbody>{result.rows.map(row => {
          const r = row.record, subject = row.firm ?? row.agency;
          const days = r.istice_at ? (+r.istice_at - +day) / 86400000 : null;
          return <tr key={r.id} aria-selected={selected?.record.id === r.id}>
            <th scope="row">{subject.naziv}<small>PIB {subject.pib ?? "—"}</small>
              {row.firm && <small>{row.agency.is_fiscal_direct_container ? "Direktan klijent" : row.agency.naziv}</small>}</th>
            <td>{serviceTitle(row)}{row.register && <small>{[row.register.fiscal_business_unit_name, row.register.fiscal_device_code].filter(Boolean).join(" · ")}</small>}</td>
            <td>{row.payer?.naziv ?? "—"}<small>{row.payerKind === "FIRMA" ? "Firma" : "Agencija"}</small></td>
            <td>{r.vrsta && kinds[r.vrsta]}<br/><b>{r.iznos_za_naplatu ? euros(r.iznos_za_naplatu) : "—"}</b>
              <small>{r.period && periodLabels[r.period]} {r.cijene_sa_pdv ? "sa PDV-om" : "bez PDV-a"}</small>
              {r.vrsta !== "REDOVNA" && r.redovna_cijena && <small>Redovna {euros(r.redovna_cijena)}</small>}</td>
            <td>{r.istice_at ? shortDate(r.istice_at) : r.vrsta === "GRATIS_TRAJNO" ? "Trajno" : "—"}
              {days !== null && days >= 0 && days <= 30 && <small>{days === 0 ? "Danas" : days === 1 ? "Sjutra" : "Za " + days + " dana"}</small>}
              {row.state === "NOT_STARTED" && <small>Od {shortDate(r.pocinje_at)}</small>}</td>
            <td><b className={row.state === "EXPIRED" ? styles.expired : undefined}>
                {row.state === "ACTIVE" && row.block ? "Ugovor važi" : states[row.state]}</b>
              {row.state === "EXPIRED" && <small>Samo pregled</small>}
              {row.manual && <small>Ručno ograničena</small>}
              {row.block && <small className={styles.block}>{row.block}</small>}</td>
            <td><Link prefetch={false} href={url({red:r.id,strana:String(result.page)}, "usluga")}>Uredi i produži<small>Detalji i istorija</small></Link></td>
          </tr>;
        })}</tbody>
      </table></div>
      {!result.count && <p>Nema pretplata za izabrane filtere. <Link href={path}>Prikaži sve</Link></p>}
      {result.pages > 1 && <div className={css.bar}>
        {result.page > 1 && <Link href={url({ strana:String(result.page-1) })}>Prethodna</Link>}
        <span>Strana {result.page} od {result.pages}</span>
        {result.page < result.pages && <Link href={url({ strana:String(result.page+1) })}>Sljedeća</Link>}
      </div>}
    </section>
  </div>;
}
