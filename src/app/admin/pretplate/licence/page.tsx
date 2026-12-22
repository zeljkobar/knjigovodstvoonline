import { fiscalChecksEnabled } from "@/lib/fiscal-sale-subscription";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { FirmaOfficeLicenca } from "@prisma/client";
import { requireRole } from "@/lib/auth";
import { rawPrisma as db } from "@/lib/prisma";
import { dayKey, euros } from "@/lib/subscription-catalog";
import { periodState, podgoricaBusinessDate } from "@/lib/subscription-policy";
import { rangeText, kinds, periodLabels } from "@/lib/agency-subscription-policy";
import { licenseRate } from "@/lib/fiscal-license-policy";
import { LicenseForm } from "./LicenseForm";
import css from "../catalog.module.css";

const path = "/admin/pretplate/licence";
const valid = (s: string) => /^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(s);
const states = { ACTIVE: "Aktivna", NOT_STARTED: "Zakazana", READ_ONLY: "Samo pregled",
  EXPIRED: "Istekla", INVALID_TERMS: "Provjerite uslove", UNCONFIGURED: "Nema licence" };

export default async function Licenses({ searchParams }: { searchParams: Promise<{
  firma?: string; agencija?: string; q?: string; sacuvano?: string; strana?: string
}> }) {
  await requireRole("admin");
  const params = await searchParams;
  const { firma: id, agencija, q = "" } = params;
  const notice = !fiscalChecksEnabled() && <p className="admin-message">
    Uslovi licenci se čuvaju. Automatsko ograničavanje nove prodaje još nije uključeno.
  </p>;
  if ((id && !valid(id)) || (agencija && !valid(agencija))) notFound();
  if (!id) {
    const page = /^\d{1,6}$/.test(params.strana ?? "") ? Math.max(1,Number(params.strana)) : 1;
    const firms = await db.firma.findMany({
      where: { agencija_id: agencija || undefined, is_deleted: false, agencija: { is_deleted: false },
        OR: [{ naziv: { contains: q.trim(), mode: "insensitive" } }, { pib: { contains: q.trim() } }] },
      select: { id: true, naziv: true, pib: true, agencija: { select: { naziv: true, is_fiscal_direct_container: true } } },
      orderBy: [{ naziv: "asc" }, { id: "asc" }], skip: (page - 1) * 30, take: 31
    });
    const url = (n: number) => path + "?" + new URLSearchParams({ q, agencija: agencija ?? "", strana: String(n) });
    return <div className="admin-stack"><header className="admin-header"><div><p className="eyebrow">Pretplate</p><h2>OFFICE i POS licence</h2></div></header>
      {notice}
      <section className={css.panel}>
        <form className={css.form}><div className={css.fields}>
          {agencija && <input type="hidden" name="agencija" value={agencija}/>}
          <label>Firma ili PIB<input name="q" defaultValue={q}/></label>
          <button className={css.button}>Pretraži</button>
          {agencija && <Link href={path}>Sve agencije</Link>}
        </div></form>
        <div className={css.scroll}><table><thead><tr><th>Firma</th><th>PIB</th><th>Agencija</th><th>Licence</th></tr></thead>
          <tbody>{firms.slice(0,30).map(f => <tr key={f.id}><th>{f.naziv}</th><td>{f.pib}</td>
            <td>{f.agencija.is_fiscal_direct_container ? "Direktan klijent" : f.agencija.naziv}</td>
            <td><Link href={path+"?firma="+f.id}>OFFICE i POS</Link></td></tr>)}</tbody>
        </table></div>
        {!firms.length && <p>Nema firmi za izabranu pretragu.</p>}
        <div className={css.bar}>{page>1 && <Link href={url(page-1)}>Prethodna</Link>}{firms.length>30 && <Link href={url(page+1)}>Sljedeća</Link>}</div>
      </section></div>;
  }
  const firm = await db.firma.findFirst({
    where: { id, is_deleted: false, agencija: { is_deleted: false } },
    select: { naziv: true, agencija_id: true, agencija: { select: { naziv: true, is_fiscal_direct_container: true } } }
  });
  if (!firm) notFound();
  const scope = { agencija_id: firm.agencija_id, firma_id: id };
  const [office, registers] = await Promise.all([
    db.firmaOfficeLicenca.findMany({ where: scope, orderBy: { pocinje_at: "desc" } }),
    db.posRegister.findMany({ where: { ...scope, is_deleted: false }, orderBy: [{created_at:"asc"},{id:"asc"}],
      include: { licence: { where: scope, orderBy: { pocinje_at: "desc" } } } })
  ]);
  const payerIds = new Set([...office, ...registers.flatMap(r => r.licence)].flatMap(l =>
    l.platilac_agencija_id ? [l.platilac_agencija_id] : []));
  const payers = new Map((await db.agencija.findMany({
    where: { id: { in: [...payerIds] } }, select: { id: true, naziv: true }
  })).map(a => [a.id, a.naziv]));
  const day = podgoricaBusinessDate();
  const direct = firm.agencija.is_fiscal_direct_container;
  function card(title: string, rows: FirmaOfficeLicenca[], position: number, register?: string) {
    const periods = rows.filter(row => row.status !== "PONISTENA");
    const recent = periods.find(r => r.pocinje_at <= day);
    const visible = [...(recent ? [recent] : []), ...periods.filter(r => r.pocinje_at > day)];
    const label = (l: FirmaOfficeLicenca) => <div key={l.id}>
      <b>{l.status === "PONISTENA" ? "Poništena" : states[periodState(l, day, register ? "POS" : "OFFICE")]} · {rangeText(l.pocinje_at, l.istice_at)}</b>
      <p>{kinds[l.vrsta]} · {periodLabels[l.period]} · Platilac {l.platilac === "FIRMA" ? firm!.naziv : payers.get(l.platilac_agencija_id!) ?? "agencija"}<br/>
        Redovna {euros(l.redovna_cijena)} · Ugovorena {euros(l.ugovorena_cijena)} · Za naplatu <strong>{euros(l.iznos_za_naplatu!)}</strong> {l.cijene_sa_pdv ? "sa PDV-om" : "bez PDV-a"}
        {l.napomena && <><br/>{l.napomena}</>}</p>
    </div>;
    return <section id={register ?? "office"} key={register ?? "office"} className={css.panel}>
      <h3>{title}</h3>
      <p>Početna ponuda · {licenseRate(position,"MJESECNI").replace(".",",")} € mjesečno · {licenseRate(position,"GODISNJI").replace(".",",")} € godišnje bez PDV-a</p>
      {(visible.length ? visible : [undefined]).map(l => <div key={l ? l.id+l.updated_at.toISOString() : "new"}>
        {l ? label(l) : <p>Licenca nije dodijeljena.</p>}
        <LicenseForm agency={scope.agencija_id} firm={scope.firma_id} register={register} position={position} direct={direct} today={dayKey(day)}
          old={l && { id:l.id, version:l.updated_at.toISOString(), kind:l.vrsta, period:l.period, start:dayKey(l.pocinje_at),
            end:l.istice_at ? dayKey(l.istice_at) : undefined, regular:l.redovna_cijena.toFixed(2), price:l.ugovorena_cijena.toFixed(2),
            vat:l.cijene_sa_pdv, payer:l.platilac, restricted:l.samo_pregled, note:l.napomena ?? "" }}/>
      </div>)}
      {rows.length>0 && <details className={css.group}><summary>Istorija perioda</summary>{rows.map(label)}</details>}
    </section>;
  }
  const units = new Map(registers.map(r => [r.fiscal_business_unit_id, r.fiscal_business_unit_name ?? r.fiscal_business_unit_id]));
  return <div className="admin-stack">
    <header className="admin-header"><div><p className="eyebrow">OFFICE i POS · {direct ? "Direktan klijent" : firm.agencija.naziv}</p><h2>{firm.naziv}</h2></div>
      <Link href={path} className={css.secondary}>Sve firme</Link></header>
    {notice}
    {params.sacuvano && <p role="status" className="admin-message">Licenca je sačuvana. Korisnička prava i fiskalna podešavanja ostaju ista.</p>}
    <div className={css.bar}><Link href={"/admin/fiskalizacija/"+id}>Fiskalna podešavanja</Link>
      <Link className={css.button} href={"/admin/fiskalizacija/"+id+"/pos"}>Dodaj ili podesi kasu</Link></div>
    {card("OFFICE · Bezgotovinske fakture",office,0)}
    {!units.size && <p>Firma još nema POS kasu.</p>}
    {[...units].map(([unit,name]) => <div className="admin-stack" key={unit}>
      <h3>Poslovna jedinica · {name}</h3>
      {registers.map((r,index) => r.fiscal_business_unit_id === unit && card(
        "POS · "+r.sifra+" · "+r.naziv+" · ENU "+(r.fiscal_device_code ?? r.fiscal_device_id)+(r.aktivan ? "" : " · Tehnički neaktivna"),r.licence,index+1,r.id))}
    </div>)}
  </div>;
}
