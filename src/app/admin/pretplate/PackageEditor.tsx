import Link from "next/link";
import { rawPrisma } from "@/lib/prisma";
import {
  dayKey, priceOnly, serviceGroups, standardPackage, type CatalogPackage
} from "@/lib/subscription-catalog";
import { CatalogForm, IncludedFields } from "./CatalogForm";
import css from "./catalog.module.css";

const moneyPattern = "[0-9]{1,12}([.,][0-9]{1,2})?";
const decimal = (value: string | { toFixed: (n: number) => string } | null) =>
  (typeof value === "string" ? value : value?.toFixed(2) ?? "").replace(".", ",");

export async function PackageEditor({ previous, enterprise, day }: {
  previous?: CatalogPackage; enterprise: boolean; day: Date;
}) {
  const agencies = enterprise && !previous ? await rawPrisma.agencija.findMany({
    where: { is_deleted: false, is_fiscal_direct_container: false },
    select: { id: true, naziv: true, pib: true }, orderBy: { naziv: "asc" }
  }) : [];
  const template = standardPackage("START");
  const current = previous ?? template;
  const scheduled = previous && previous.primjena_od > day;
  return <>
    <header className="admin-header">
      <div><p className="eyebrow">Pretplate · Cjenovnik</p>
        <h2>{previous ? previous.naziv : enterprise ? "ENTERPRISE ponuda" : "Novi paket"}</h2></div>
      <Link className={css.secondary} href="/admin/pretplate?tab=paketi">Odustani</Link>
    </header>
    <CatalogForm operation="save" label="Sačuvaj paket">
      {previous && <>
        <input type="hidden" name="id" value={previous.id}/>
        <input type="hidden" name="version" value={previous.updated_at.toISOString()}/>
      </>}
      <section className={css.panel}>
        <h3>Uslovi za nove ugovore</h3>
        <p>{enterprise ? "Ponuda važi samo za odabranu agenciju. " : ""}Čuvanje cijena ne mijenja postojeće ugovore.</p>
        <div className={css.fields}>
          {enterprise && !previous ? <label>Agencija<select name="agencija_id" required defaultValue="">
            <option value="">Izaberite agenciju</option>
            {agencies.map(a => <option key={a.id} value={a.id}>{a.naziv} {a.pib}</option>)}
          </select></label> : <label>Šifra<input name="sifra" readOnly={!!previous} required maxLength={30}
            defaultValue={previous?.sifra} placeholder="Npr. PLUS"/></label>}
          <label>Naziv paketa<input name="naziv" maxLength={100} required defaultValue={previous?.naziv ?? (enterprise ? "ENTERPRISE" : "")}/></label>
          <label>Primjena od<input type="date" name="primjena_od" min={dayKey(day)} required
            readOnly={!!scheduled} defaultValue={dayKey(scheduled ? previous.primjena_od : day)}/></label>
          <label>Mjesečno (€)<input name="mj" inputMode="decimal" pattern={moneyPattern} title="Iznos sa najviše dvije decimale" required defaultValue={previous ? decimal(previous.mjesecna_cijena) : ""}/></label>
          <label>Godišnje (€)<input name="god" inputMode="decimal" pattern={moneyPattern} title="Iznos sa najviše dvije decimale" required defaultValue={previous ? decimal(previous.godisnja_cijena) : ""}/></label>
          <label className={css.check}><input type="checkbox" name="pdv" defaultChecked={current.cijene_sa_pdv}/>Cijene paketa sa PDV-om</label>
          <label>Aktivne firme<input type="number" name="max_firmi" min="0" max="2147483647" placeholder="Bez limita" defaultValue={previous?.max_firmi ?? ""}/></label>
          <label>Korisnici agencije<input type="number" name="max_korisnika" min="0" max="2147483647" placeholder="Bez limita" defaultValue={previous?.max_korisnika ?? ""}/></label>
          <label>Interna napomena<input name="napomena" maxLength={1000} defaultValue={current.napomena ?? ""}/></label>
        </div>
      </section>
      <section className={css.panel}>
        <h3>Uključene usluge i doplate</h3>
        <p>Prazna kvota znači bez limita, a nula znači da nema uključenih jedinica. Cijena je doplata po jedinici izvan kvote. Prazna godišnja cijena ostavlja mjesečnu doplatu.</p>
        {!previous && <p>Početne stavke su preuzete iz standardne ponude START.</p>}
        {Object.entries(serviceGroups).map(([group, services], index) =>
          <details className={css.group} key={group} open={index !== 0}>
            <summary>{group}</summary>
            <div className={css.scroll}><table>
              <thead><tr><th>Usluga</th><th>Uključeno</th><th>Kvota</th><th>Mjesečno (€)</th><th>Godišnje (€)</th><th>Sa PDV-om</th></tr></thead>
              <tbody>{Object.entries(services).map(([code, label]) => {
                const item = current.stavke.find(row => row.usluga === code) ?? template.stavke.find(row => row.usluga === code)!;
                return <tr key={code}><th scope="row">{label}</th>
                  {priceOnly.has(code) ? <td colSpan={2}>Doplata</td> :
                    <IncludedFields code={code} label={label} included={item.ukljucena} quota={item.kvota}/>}
                  <td><input name={code + "_mj"} aria-label={label + " mjesečno"} inputMode="decimal" pattern={moneyPattern} title="Iznos sa najviše dvije decimale" required defaultValue={decimal(item.mjesecna_cijena)}/></td>
                  <td><input name={code + "_god"} aria-label={label + " godišnje"} inputMode="decimal" pattern={moneyPattern} title="Iznos sa najviše dvije decimale" defaultValue={decimal(item.godisnja_cijena)}/></td>
                  <td><input name={code + "_pdv"} aria-label={label + " sa PDV-om"} type="checkbox" defaultChecked={item.cijene_sa_pdv}/></td>
                </tr>;
              })}</tbody>
            </table></div>
          </details>)}
      </section>
    </CatalogForm>
  </>;
}
