import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { rawPrisma as db } from "@/lib/prisma";
import { podgoricaBusinessDate } from "@/lib/subscription-policy";
import {
  euros, offersOn, serviceNames, shortDate, standardCodes
} from "@/lib/subscription-catalog";
import { catalogDifferences, previewVersion } from "@/lib/subscription-catalog-service";
import { Overview } from "./Overview";
import { CatalogForm } from "./CatalogForm";
import { PackageEditor } from "./PackageEditor";
import css from "./catalog.module.css";

const path = "/admin/pretplate";
const messages = new Map([
  ["pocetni", "Dodati su početni paketi. Postojeće cijene su sačuvane."],
  ["sacuvano", "Paket je sačuvan. Postojeći ugovori su ostali nepromijenjeni."],
  ["ponuda", "Dostupnost paketa u ponudi je promijenjena."],
  ["vraceno", "Odabrana stavka je vraćena na vrijednost iz paketa."]
]);
type Params = { tab?: string; novi?: string; uredi?: string; poruka?: string; sifra?: string; strana?: string };

async function History({ page }: { page: number }) {
  const rows = await db.auditLog.findMany({
    where: { modul: "admin.pretplate", tip_entiteta: { in: ["PretplataPaket", "PretplataPaketStavka", "AgencijaPretplata", "AgencijaPretplataStavka"] } },
    select: { id: true, korisnik: { select: { korisnicko_ime: true } }, agencija: { select: { naziv: true } },
      created_at: true, akcija: true, stara_vrijednost: true, nova_vrijednost: true },
    orderBy: [{ created_at: "desc" }, { id: "desc" }], skip: (page - 1) * 30, take: 31
  });
  const packages = await db.pretplataPaket.findMany({ select: { id: true, naziv: true } });
  const names = new Map(packages.map(p => [p.id, p.naziv]));
  const keys: Record<string, string> = {
    naziv: "Naziv", aktivan: "U ponudi", primjena_od: "Primjena od", mjesecna_cijena: "Mjesečno",
    godisnja_cijena: "Godišnje", max_firmi: "Firme", max_korisnika: "Korisnici", kvota: "Kvota",
    ukljucena: "Uključeno", cijene_sa_pdv: "Sa PDV-om", ugovorena_cijena: "Ugovoreno", napomena: "Napomena"
  };
  const value = (v: unknown) => typeof v === "boolean" ? v ? "Da" : "Ne" : String(v ?? "—");
  return <section className={css.panel}><h3>Istorija promjena</h3>
    <div className={css.scroll}><table>
      <thead><tr><th>Vrijeme</th><th>Korisnik</th><th>Paket i stavka</th><th>Promjena</th></tr></thead>
      <tbody>{rows.slice(0, 30).map(row => {
        const current = row.nova_vrijednost as Record<string, string>;
        const old = row.stara_vrijednost as Record<string, string> | null;
        return <tr key={row.id}>
          <td>{row.created_at.toLocaleString("sr-Latn-ME", { timeZone: "Europe/Podgorica" })}</td>
          <td>{row.korisnik?.korisnicko_ime}</td>
          <td>{row.agencija?.naziv} {names.get(current.paket_id) ?? current.naziv}
            <small>{serviceNames[current.usluga] ?? current.usluga}</small></td>
          <td>{old ? "Izmjena" : "Dodato"}{Object.keys(keys).filter(k => k in current && current[k] !== old?.[k]).map(k =>
            <small key={k}>{keys[k]} · {old && value(old[k]) + " → "}{value(current[k])}</small>)}</td>
        </tr>;
      })}</tbody>
    </table></div>
    {!rows.length && <p>Još nema evidentiranih promjena.</p>}
    <div className={css.bar}>
      {page > 1 && <Link href={path + "?tab=istorija&strana=" + (page - 1)}>Prethodna</Link>}
      {rows.length > 30 && <Link href={path + "?tab=istorija&strana=" + (page + 1)}>Sljedeća</Link>}
    </div>
  </section>;
}

async function Catalog({ params, day }: { params: Params; day: Date }) {
  const packages = await db.pretplataPaket.findMany({
    include: { stavke: true, agencija: { select: { naziv: true } } },
    orderBy: [{ primjena_od: "asc" }, { sifra: "asc" }]
  });
  const current = offersOn(packages, day);
  const upcoming = packages.filter(p => p.primjena_od > day);
  const contracts = await db.agencijaPretplata.findMany({
    where: {
      paket_id: { not: null }, agencija: { is_deleted: false, is_fiscal_direct_container: false },
      status: { not: "PONISTENA" }, pocinje_at: { lte: day }, OR: [{ istice_at: null }, { istice_at: { gte: day } }]
    },
    include: { katalog: { select: { sifra: true } }, agencija: { select: { naziv: true } }, stavke: true },
    orderBy: { agencija: { naziv: "asc" } }
  });
  const agreements = contracts.map(contract => {
    const offer = current.get(contract.katalog!.sifra);
    const changes = offer ? catalogDifferences(contract, offer, day) : [];
    return { contract, offer, changes };
  });
  if (params.tab === "agencije") {
    const filtered = agreements.filter(row => !params.sifra || row.offer?.sifra === params.sifra);
    const firms = filtered.flatMap(({ contract }) => contract.stavke.flatMap(item =>
      item.firma_id ? [{ id: item.firma_id, agencija_id: contract.agencija_id }] : []));
    const names = new Map((firms.length ? await db.firma.findMany({
      where: { OR: firms, is_deleted: false }, select: { id: true, naziv: true }
    }) : []).map(row => [row.id, row.naziv]));
    return <section className={css.panel}>
      <div className={css.bar}><h3>Agencije i izuzeci</h3>
        <Link className={css.secondary} href="/admin/agencije">Sve agencije · Dodjela pretplate</Link>
        {params.sifra && <Link href={path + "?tab=agencije"}>Svi paketi</Link>}</div>
      <p>Ugovori koji važe danas {params.sifra && "· " + params.sifra}. Razlike mogu nastati i nakon izmjene cjenovnika.</p>
      {!filtered.length && <p>Za ovaj izbor još nema ugovora sa povezanim paketom.</p>}
      {filtered.map(({ contract, offer, changes }) =>
        <article className={css.agreement} key={contract.id}>
          <h4><Link href={path + "/" + contract.agencija_id}>{contract.agencija.naziv}</Link> · {contract.paket}</h4>
          <p>{shortDate(contract.pocinje_at)} – {contract.istice_at ? shortDate(contract.istice_at) : "Trajno"}
            {" · "}{contract.vrsta} · Firme {contract.max_firmi ?? "bez limita"} · Korisnici {contract.max_korisnika ?? "bez limita"}
            {contract.ugovorena_cijena && " · " + euros(contract.ugovorena_cijena)}</p>
          {!changes.length && <p>Bez odstupanja u upoređenim stavkama.</p>}
          {offer && changes.map(change => {
            const item = contract.stavke.find(row => row.id === change.key);
            return <details key={change.key} className={css.group}>
              <summary>{change.label}{item?.firma_id && " · " + (names.get(item.firma_id) ?? "Ranija firma")} · Pregled razlike</summary>
              <p>Ugovoreno · <b>{change.before}</b></p>
              <p>Vrijednost iz paketa · <b>{change.after}</b></p>
              {offer.aktivan && (!item?.firma_id || names.has(item.firma_id)) ? <CatalogForm operation="restore" label="Potvrdi vraćanje ove stavke" compact>
                <input type="hidden" name="contract" value={contract.id}/>
                <input type="hidden" name="agency" value={contract.agencija_id}/>
                <input type="hidden" name="key" value={change.key}/>
                <input type="hidden" name="preview" value={previewVersion(contract, offer, change)}/>
                <p>Potvrda odmah mijenja samo ovu stavku ugovora. Datumi, vrsta pretplate i ručna ograničenja ostaju isti.</p>
              </CatalogForm> : <p>Vraćanje nije dostupno za povučeni paket ili firmu izvan agencije.</p>}
            </details>;
          })}
        </article>)}
    </section>;
  }
  const order = (code: string) => ["START", "PRO", "PREMIUM", code].indexOf(code);
  const rows = [...current.values()].sort((a, b) => order(a.sifra) - order(b.sifra));
  return <>
    {standardCodes.some(code => !packages.some(p => p.sifra === code)) &&
      <CatalogForm operation="initialize" label="Dodaj početne pakete" compact>
        <p>Dopunite ponudu paketima START, PRO i PREMIUM. Postojeće cijene ostaju sačuvane.</p>
      </CatalogForm>}
    <section className={css.panel}>
      <div className={css.bar}><h3>Cjenovnik za nove ugovore</h3><span>Na dan {shortDate(day)}</span></div>
      <p>Izmjene važe samo za nove ugovore. Povlačenje se odnosi na izabranu verziju cjenovnika.</p>
      <div className={css.scroll}><table>
        <thead><tr><th>Paket</th><th>Mjesečno</th><th>Godišnje</th><th>Firme</th><th>Korisnici</th><th>Noćni SEP</th><th>Agencije</th><th>Radnje</th></tr></thead>
        <tbody>{[...rows, ...upcoming].map(p => {
          const scheduled = p.primjena_od > day;
          const users = agreements.filter(row => row.offer?.sifra === p.sifra);
          const exceptions = users.filter(row => row.changes.length).length;
          const sep = p.stavke.find(item => item.usluga === "SEP_NOCNI");
          return <tr key={p.id}>
            <th scope="row">{p.naziv}<small>{p.agencija?.naziv ?? (p.naziv !== p.sifra ? p.sifra : "")}</small>
              <small className={p.aktivan ? css.active : css.inactive}>{p.aktivan ? "U ponudi" : "Povučen"}{scheduled && " od " + shortDate(p.primjena_od)}</small>
              <small>{p.cijene_sa_pdv ? "Sa PDV-om" : "Bez PDV-a"}</small></th>
            <td><b>{euros(p.mjesecna_cijena)}</b></td><td>{euros(p.godisnja_cijena)}</td>
            <td>{p.max_firmi ?? "∞"}</td><td>{p.max_korisnika ?? "∞"}</td><td>{sep?.ukljucena ? sep.kvota ?? "∞" : 0}</td>
            <td>{scheduled ? "—" : <Link href={path + "?tab=agencije&sifra=" + encodeURIComponent(p.sifra)}>
              {users.length} ukupno<small>{exceptions} sa razlikama</small></Link>}</td>
            <td><div className={css.operations}>
              <Link href={path + "?uredi=" + p.id}>Uredi</Link>
              <CatalogForm operation="availability" compact label={p.aktivan ? "Povuci" : "Vrati u ponudu"}>
                <input type="hidden" name="id" value={p.id}/>
                <input type="hidden" name="version" value={p.updated_at.toISOString()}/>
              </CatalogForm></div></td>
          </tr>;
        })}</tbody>
      </table></div>
    </section>
    <section className={css.panel}><div className={css.bar}>
      <div><h3>ENTERPRISE</h3><p>Pojedinačna ponuda sa posebnim cijenama i kvotama za jednu agenciju.</p></div>
      <Link className={css.secondary} href={path + "?novi=enterprise"}>Nova ENTERPRISE ponuda</Link>
    </div></section>
  </>;
}

export default async function CatalogPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireRole("admin");
  const params = await searchParams;
  const day = podgoricaBusinessDate();
  if (params.uredi || params.novi) {
    if (params.uredi && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(params.uredi)) notFound();
    const previous = params.uredi ? await db.pretplataPaket.findUnique({
      where: { id: params.uredi }, include: { stavke: true }
    }) : null;
    if (params.uredi && !previous) notFound();
    return <div className="admin-stack"><PackageEditor previous={previous ?? undefined}
      enterprise={previous ? !!previous.agencija_id : params.novi === "enterprise"} day={day}/></div>;
  }
  if (!params.tab && !params.poruka) return <Overview params={params} day={day}/>;
  const tab = params.tab ?? "paketi";
  return <div className="admin-stack">
    <header className="admin-header"><div><p className="eyebrow">Pretplate</p><h2>Paketi i cjenovnik</h2></div>
      <Link className={css.button} href={path + "?novi=paket"}>+ Novi paket</Link></header>
    <nav className={css.tabs} aria-label="Pretplate">
      {[["", "Pregled i isteci"], ["paketi", "Paketi i cijene"], ["agencije", "Agencije i izuzeci"], ["istorija", "Istorija promjena"]].map(([key, label]) =>
        <Link key={key} href={key ? path + "?tab=" + key : path} aria-current={tab === key ? "page" : undefined}>{label}</Link>)}
    </nav>
    {messages.has(params.poruka ?? "") && <div className="admin-message" role="status">{messages.get(params.poruka!)}</div>}
    {tab === "istorija" ? <History page={/^\d{1,6}$/.test(params.strana ?? "") ? Math.max(1, Number(params.strana)) : 1}/>
      : <Catalog params={params} day={day}/>}
  </div>;
}
