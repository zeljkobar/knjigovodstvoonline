import { moduleCodes, moduleNames, resolveModules, unavailable } from "@/lib/module-policy";
import { agencyLimits, countedUsers } from "@/lib/agency-capacity";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { rawPrisma as db } from "@/lib/prisma";
import { eligibleFirms, trialHistory } from "@/lib/agency-subscription";
import { automationQuota, automations, extraNames, isAutomation, contractServices as serviceNames } from "@/lib/automation-policy";
import { automationOverview } from "@/lib/automation-access";
import { RenewalOptions, states, SubscriptionStatus } from "./SubscriptionStatus";
import { AutomationEditor } from "./AutomationEditor";
import { cents, seatTerms, type Charge } from "@/lib/automation-pricing";
import { AutomationUsage } from "@/components/AutomationQuotas";
import { dayKey, euros, offersOn, shortDate } from "@/lib/subscription-catalog";
import { kinds, periodLabels, rangeText, shiftDays } from "@/lib/agency-subscription-policy";
import { periodState, podgoricaBusinessDate } from "@/lib/subscription-policy";
import { Amount, Assignment, Decision, ItemEditor, Limits, SwitchKind } from "./Forms";
import css from "../catalog.module.css";
import styles from "./subscription.module.css";

const quota = (n: number | null) => n === null ? "Bez limita" : String(n);
const termsText = (row: { ukljucena: boolean; kvota: number | null }) =>
  row.ukljucena ? "Uključeno · " + quota(row.kvota) : "Nije uključeno";

async function History({ agency, page }: { agency: string; page: number }) {
  const rows = await db.auditLog.findMany({
    where: { agencija_id: agency, modul: "admin.pretplate",
      tip_entiteta: { in: ["AgencijaPretplata", "AgencijaPretplataStavka", "FirmaOfficeLicenca", "PosLicenca"] } },
    select: { id: true, tip_entiteta: true, created_at: true, korisnik: { select: { korisnicko_ime: true } },
      firma: { select: { naziv: true } }, stara_vrijednost: true, nova_vrijednost: true },
    orderBy: [{ created_at: "desc" }, { id: "desc" }], skip: (page - 1) * 40, take: 41
  });
  const labels: Record<string,string> = {
    paket: "Paket", vrsta: "Vrsta", pocinje_at: "Početak", istice_at: "Istek", period: "Period",
    status: "Status", samo_pregled: "Samo pregled", max_firmi: "Firme", max_korisnika: "Korisnici",
    ukljucena: "Uključeno", kvota: "Kvota", redovna_cijena: "Redovna cijena",
    ugovorena_cijena: "Ugovorena cijena", iznos_za_naplatu: "Za naplatu", cijene_sa_pdv: "Sa PDV-om",
    napomena: "Napomena", pos_register_id: "Kasa"
  };
  function value(v: unknown) {
    return typeof v === "boolean" ? v ? "Da" : "Ne" : String(v ?? "—");
  }
  return <section className={css.panel} id="istorija">
    <h3>Istorija odluka</h3>
    {!rows.length && <p>Još nema evidentiranih promjena.</p>}
    {rows.slice(0, 40).map(row => {
      const before = row.stara_vrijednost as Record<string, string> | null;
      const after = row.nova_vrijednost as Record<string, string>;
      const title = after.paket ?? serviceNames[after.usluga] ?? after.usluga ?? (row.tip_entiteta === "PosLicenca" ? "POS" : "OFFICE");
      return <details className={styles.history} key={row.id}>
        <summary><time>{row.created_at.toLocaleString("sr-Latn-ME", { timeZone: "Europe/Podgorica" })}</time>
          {title} · {row.firma?.naziv && row.firma.naziv + " · "}{row.korisnik?.korisnicko_ime}
          <small>{before ? "Izmjena" : "Dodjela"} · {after.status} · {after.pocinje_at} – {after.istice_at ?? "Trajno"}</small>
        </summary>
        {Object.entries(labels).filter(([key]) => key in after && before?.[key] !== after[key]).map(([key, label]) =>
          <div key={key}>{label} · {before && value(before[key]) + " → "}{value(after[key])}</div>)}
      </details>;
    })}
    <div className={css.bar}>
      {page > 1 && <Link href={"?strana=" + (page - 1) + "#istorija"}>Prethodna</Link>}
      {rows.length > 40 && <Link href={"?strana=" + (page + 1) + "#istorija"}>Sljedeća</Link>}
    </div>
  </section>;
}

type Props = {
  params: Promise<{ agencijaId: string }>;
  searchParams: Promise<{ limit?: string; sacuvano?: string; period?: string; strana?: string }>;
};

export default async function AgencySubscriptionPage({ params, searchParams }: Props) {
  await requireRole("admin");
  const { agencijaId: agency } = await params;
  const query = await searchParams;
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(agency)) notFound();
  const owner = await db.agencija.findFirst({
    where: { id: agency, is_deleted: false, is_fiscal_direct_container: false },
    select: { naziv: true, aktivan: true, pib: true }
  });
  if (!owner) notFound();
  const day = podgoricaBusinessDate();
  const today = dayKey(day);
  const scope = { agencija_id: agency, status: { not: "PONISTENA" } };
  const licenseScope = { ...scope, firma: { agencija_id: agency, is_deleted: false },
    pocinje_at: { lte: day }, OR: [{ istice_at: null }, { istice_at: { gte: day } }] };
  const [periods, offers, firms, staff, limits, trials, office, registers] = await Promise.all([
    db.agencijaPretplata.findMany({ where: scope, orderBy: { pocinje_at: "desc" },
      select: { id: true, pocinje_at: true, istice_at: true, paket: true } }),
    db.pretplataPaket.findMany({ where: { OR: [{ agencija_id: null }, { agencija_id: agency }] },
      orderBy: [{ primjena_od: "asc" }, { mjesecna_cijena: "asc" }], include: { stavke: true } }),
    eligibleFirms(db, agency, day),
    db.korisnik.count({ where: { agencija_id: agency, ...countedUsers } }),
    agencyLimits(db, agency, day),
    trialHistory(db, agency, owner.pib),
    db.firmaOfficeLicenca.findMany({ where: licenseScope, include: { firma: { select: { naziv: true } } } }),
    db.posLicenca.findMany({ where: { ...licenseScope, kasa: { agencija_id: agency, is_deleted: false } },
      include: { firma: { select: { naziv: true } }, kasa: { select: { naziv: true, sifra: true } } } })
  ]);
  const latest = periods.find(p => p.pocinje_at <= day);
  const upcoming = periods.filter(p => p.pocinje_at > day);
  const chosen = upcoming.find(p => p.id === query.period) ?? latest ?? upcoming.at(-1);
  const contract = chosen ? await db.agencijaPretplata.findFirst({
    where: { ...scope, id: chosen.id }, include: { katalog: { include: { stavke: true } },
      stavke: { where: { status: { not: "PONISTENA" } }, orderBy: [{ usluga: "asc" }, { pocinje_at: "desc" }] } }
  }) : null;
  const target = { agency, contract: contract?.id, version: contract?.updated_at.toISOString() };
  const start = contract && contract.pocinje_at > day ? dayKey(contract.pocinje_at) : today;
  const end = contract?.istice_at ? dayKey(contract.istice_at) : undefined;
  const expired = !!end && end < today;
  const offer = contract?.katalog && offersOn(offers, new Date(start)).get(contract.katalog.sifra);
  const annual = contract?.period === "GODISNJI";
  const trial = contract?.vrsta === "PROBNA";
  const options = firms.map(({ id, naziv }) => ({ id, naziv }));
  const names = new Map(options.map(f => [f.id, f.naziv]));
  const blocked = contract && periodState(contract, day, "ACCOUNTING") === "ACTIVE"
    ? resolveModules(contract.stavke, null, day) : moduleCodes;
  const validItems = contract?.stavke.filter(row => !row.istice_at || dayKey(row.istice_at) >= start) ?? [];
  const overview = await automationOverview(db, agency, day);
  const quotas = overview.contractId === contract?.id ? overview.quotas : [];
  const effective = new Date(start);
  const activeItems = validItems.filter(i => i.pocinje_at <= effective && (!i.firma_id || names.has(i.firma_id)));
  const fixed: Charge[] = [];
  if (contract?.period && contract.iznos_za_naplatu) {
    fixed.push({ period: contract.period, vat: !!contract.cijene_sa_pdv, amount: cents(contract.iznos_za_naplatu.toFixed(2)) });
  }
  for (const item of activeItems) {
    if (isAutomation(item.usluga) && !item.iznos_za_naplatu.isZero()) {
      fixed.push({ period: item.period, vat: item.cijene_sa_pdv, amount: cents(item.iznos_za_naplatu.toFixed(2)) });
    }
  }
  const rows = !contract?.paket_id || expired ? [] : automations.map(code => {
    const current = overview.active && quotas.find(q => q.code === code);
    const q = current || automationQuota(code, activeItems, [], effective);
    const terms = seatTerms(contract, code, effective);
    return {
      code, included: q.included, dedicated: q.dedicated.length,
      usage: current ? <AutomationUsage q={current} names={names}/> : "—",
      sharedUsed: current ? current.sharedUsed : null,
      sharedSelected: current ? current.sharedSelected : null,
      previous: terms?.prior?.id ?? "", quantity: terms ? terms.quantity : 0,
      editable: !!terms?.editable, period: terms?.source.period ?? "MJESECNI" as const,
      kind: terms?.kind ?? "REDOVNA" as const, vat: !!terms?.source.cijene_sa_pdv,
      unit: terms ? cents(terms.price.toFixed(2)) : 0
    };
  });
  function usage(service: string, firmId: string | null) {
    const quota = quotas.find(q => q.code === service);
    if (!quota) return "—";
    return firmId ? Number(quota.used.has(firmId)) : quota.sharedUsed;
  }
  const licenses = [
    ...office.map(row => ({ ...row, title: row.firma.naziv + " · OFFICE", pos: false })),
    ...registers.map(row => ({ ...row, title: row.firma.naziv + " · POS " + row.kasa.naziv + " / " + row.kasa.sifra, pos: true }))
  ];
  const revision = [contract?.id, contract?.updated_at.toISOString(), ...validItems.map(i => i.id)].join("-");
  return <div key={revision} className="admin-stack">
    <header className="admin-header"><div><p className="eyebrow">Pretplate · {owner.aktivan ? "Aktivna agencija" : "Deaktivirana agencija"}</p>
      <h2>{owner.naziv}</h2></div><Link className={css.secondary} href="/admin/agencije">Sve agencije</Link></header>
    <nav className={css.tabs} aria-label="Uslovi agencije">
      <Link href="#pretplata">Pretplata</Link><Link href="#dodjela">Dodjela paketa</Link>
      {contract && <><Link href="#moduli">Moduli</Link><Link href="#automatizacije">Automatizacije</Link><Link href="#stavke">Stavke i kvote</Link></>}<Link href="#istorija">Istorija</Link>
      <Link href="/admin/pretplate?tab=paketi">Cjenovnik</Link>
    </nav>
    {query.limit && <p className="admin-message" role="alert">
      {query.limit === "inactive" ? "Za aktivaciju je potrebna važeća pretplata." :
        "Nema slobodnog mjesta za " + (query.limit === "firms" ? "novu firmu." : "dodatnog korisnika.")} Promjena nije sačuvana.
    </p>}
    {query.sacuvano === "1" && <div className="admin-message" role="status">Promjena je sačuvana i evidentirana u istoriji.</div>}
    <section className={css.panel} id="pretplata">
      {upcoming.length > 0 && <div className={css.operations}>
        {latest && <Link href={"/admin/pretplate/" + agency}>Tekući ili posljednji period</Link>}
        {upcoming.map(p => <Link key={p.id} href={"?period=" + p.id}>{p.paket} od {shortDate(p.pocinje_at)}</Link>)}
      </div>}
      <div className={css.bar}><h3>{contract?.paket ?? "Nema evidentirane pretplate"}</h3>
        <SubscriptionStatus contract={contract} day={day} target={target} agencyActive={owner.aktivan}/>
      </div>
      <p><strong>Današnje stanje</strong> · Aktivne firme {firms.length}{limits && " / " + quota(limits.firms)}
        {" · "}Administratori i radnici {staff}{limits && " / " + quota(limits.users)}</p>
      {limits && <p>Ukupan limit uključuje važeća dodatna mjesta. Nema automatske doplate.
        {chosen?.pocinje_at && chosen.pocinje_at <= day && <> <a href="#limiti">Uredi limite</a></>}</p>}
      {limits && ((limits.firms !== null && firms.length >= limits.firms) ||
        (limits.users !== null && staff >= limits.users)) && <p className="admin-message">
        {limits.firms !== null && firms.length >= limits.firms && "Popunjena su mjesta za firme. "}
        {limits.users !== null && staff >= limits.users && "Popunjena su mjesta za korisnike. "}
        Postojeći nalozi i firme ostaju dostupni.
      </p>}
      {contract && <>
        <dl className={styles.stats}>
          <div><dt>Vrsta</dt><dd>{contract.vrsta ? kinds[contract.vrsta] : "Nepotvrđena"}</dd></div>
          <div><dt>Početak</dt><dd>{shortDate(contract.pocinje_at)}</dd></div>
          <div><dt>Posljednji dan</dt><dd>{contract.istice_at ? shortDate(contract.istice_at) : "Trajno"}</dd></div>
          <div><dt>Period</dt><dd>{contract.period ? periodLabels[contract.period] : "—"}</dd></div>
          <div><dt>Redovna cijena</dt><dd>{contract.redovna_cijena ? euros(contract.redovna_cijena) : "—"}</dd></div>
          <div><dt>Ugovorena cijena</dt><dd>{contract.ugovorena_cijena ? euros(contract.ugovorena_cijena) : "—"}</dd></div>
          <div><dt>Za naplatu · {contract.cijene_sa_pdv ? "sa PDV-om" : "bez PDV-a"}</dt>
            <dd className={styles.total}>{contract.iznos_za_naplatu ? euros(contract.iznos_za_naplatu) : "—"}</dd></div>
          <div><dt>Ručno ograničenje</dt><dd>{contract.samo_pregled ? "Samo pregled" : "Nema"}</dd></div>
        </dl>
        <p>Interna napomena · {contract.napomena ?? "—"}</p>
        {contract.vrsta && <>
          {end && !expired && <RenewalOptions target={target}/>}
          {(contract.pocinje_at > day || (expired && contract.samo_pregled)) && <div className={styles.actions}>
            <Decision target={target} operation="review" label={contract.samo_pregled ? "Ukloni ograničenje" : "Ograniči pristup"}/>
          </div>}
          {end && <details className={css.group}><summary>Promijeni datum</summary>
            <Decision target={target} operation="date" label="Pregledaj novi datum">
              <div className={css.fields}>
                <label>Posljednji dan<input type="date" name="end" required min={expired ? today : dayKey(shiftDays(day,-1))} defaultValue={expired ? today : end}/></label>
                <label>Napomena<input name="note" maxLength={1000}/></label>
              </div>
            </Decision>
          </details>}
          {trial ? <details className={css.group}><summary>Produži probni rad</summary>
            <Decision target={target} operation="trialDays" label="Pregledaj produženje">
              <div className={css.fields}><label>Broj dana<select name="days">{[7, 15, 30].map(d => <option key={d}>{d}</option>)}</select></label></div>
            </Decision><p>Za prelazak sa probe na redovni paket ili GRATIS potvrdite uslove u dodjeli paketa.</p>
          </details> : <details className={css.group}><summary>Dodijeli GRATIS ili vrati redovnu pretplatu</summary>
            <SwitchKind target={target} today={start} end={end} returning={contract.vrsta !== "REDOVNA"}/>
          </details>}
          {!expired && <details id="limiti" className={css.group} open={!!query.limit}><summary>Uredi cijenu, limite i napomenu</summary>
            <Decision target={target} operation="terms" label="Pregledaj uslove">
              <div className={css.fields}>
                <Amount label="Ugovorena cijena" value={contract.ugovorena_cijena!.toFixed(2)}/>
                <Limits firms={contract.max_firmi} users={contract.max_korisnika}/>
                <label className={css.check}><input type="checkbox" name="vat" defaultChecked={!!contract.cijene_sa_pdv}/>Sa PDV-om</label>
                <label>Interna napomena<input name="note" maxLength={1000} defaultValue={contract.napomena ?? ""}/></label>
              </div>
            </Decision>
          </details>}
        </>}
      </>}
    </section>
    <section className={css.panel} id="dodjela">
      <details open={!contract} className={css.group}><summary>{contract ? "Dodijeli novi paket ili odobri probni rad" : "Aktiviraj paket, probni rad ili GRATIS"}</summary>
        <p>Prazan limit znači neograničeno. Prvo pregledajte uslove, zatim potvrdite dodjelu.</p>
        <Assignment target={target} today={start} repeated={!!trials} firms={options} offers={offers.map(p => ({
          id: p.id, code: p.sifra, name: p.naziv, from: dayKey(p.primjena_od), active: p.aktivan,
          month: p.mjesecna_cijena.toFixed(2), year: p.godisnja_cijena.toFixed(2), vat: p.cijene_sa_pdv,
          firms: p.max_firmi, users: p.max_korisnika
        }))}/>
      </details>
    </section>
    {contract && <section className={css.panel} id="moduli">
      <div className={css.bar}><h3>Dostupnost modula</h3>
        {contract.vrsta && !expired && <a href="#stavke">Uredi stavke</a>}</div>
      <p>Za rad važe ugovorene stavke. Posebna stavka firme ima prednost dok traje, a zatim za firmu ponovo važe uslovi agencije. Za knjiženje su potrebni i Nalozi. OFFICE i POS imaju zasebne licence.</p>
      <div className={css.scroll}><table>
        <thead><tr><th>Modul</th><th>Paket · {contract.paket}</th><th>Agencija danas</th><th>Ugovorene stavke po agenciji i firmama</th></tr></thead>
        <tbody>{moduleCodes.map(code => {
          const original = contract.katalog?.stavke.find(row => row.usluga === code);
          const disabled = unavailable(blocked, code);
          const items = contract.stavke.filter(row => row.usluga === code);
          return <tr key={code}>
            <th className={styles.wrap}>{moduleNames[code]}</th>
            <td>{original ? termsText(original) : "—"}</td>
            <td>{disabled ? "Samo pregled" : "Uključen"}
              {disabled && disabled !== code && <small>Potreban je {moduleNames[disabled]}</small>}</td>
            <td className={styles.wrap}>{!items.length ? "—" : items.map(row =>
              <div key={row.id}><strong>{row.firma_id ? names.get(row.firma_id) ?? "Ranija firma" : "Sve firme"}</strong>
                {" · "}{row.ukljucena ? kinds[row.vrsta] + " · " + euros(row.iznos_za_naplatu ?? row.ugovorena_cijena) : "Isključeno"}
                <small>{rangeText(row.pocinje_at, row.istice_at)} · {!row.ukljucena && periodState(row, day, "ACCOUNTING") === "ACTIVE" ? "Važi isključenje" : states[periodState(row, day, "ACCOUNTING")]}</small></div>)}</td>
          </tr>;
        })}</tbody>
      </table></div>
    </section>}
    {contract && <section className={css.panel} id="automatizacije">
      <div className={css.bar}><h3>Automatizacije i kvote</h3><a href="#stavke">Uredi stavke</a></div>
      {rows.length ? <>
        {(!overview.active || !quotas.length) && <p className="admin-message">
          Ugovor danas nije aktivan. Prikazane su ugovorene količine od {shortDate(effective)} Izmjena mjesta ne aktivira pretplatu.
        </p>}
        <AutomationEditor rows={rows} target={target} fixed={fixed}/>
        <p>Zbir prikazuje ugovorene iznose po periodu, prije eventualnog popusta za komplet po firmi. Dodjelu firmama uređuje administrator agencije.</p>
      </> : <p>Za izmjenu mjesta prvo aktivirajte ili obnovite paket. Ugovorene količine su prikazane u stavkama.</p>}
    </section>}
    {contract && <section className={css.panel} id="stavke">
      <h3>Stavke i iskorišćene kvote</h3>
      <p>Broj dodatnih mjesta možete mijenjati i u tabeli automatizacija. Administrator agencije dodjeljuje mjesta firmama u Podešavanjima. Dodjela sama ne pokreće obradu.</p>
      {contract.vrsta && !expired && <details className={css.group}>
        <summary>Izmijeni stavku ili dodijeli GRATIS za dodatak</summary>
        <p>Za dodatne firme i korisnike upišite broj dodatnih mjesta u kvotu. Mjesta vezana za određenu firmu važe dok se ta firma broji u limit agencije.</p>
        <ItemEditor target={target} today={start} end={end} trial={trial} firms={options}
          items={validItems.map(item => ({
            service: item.usluga, firm: item.firma_id ?? "", enabled: item.ukljucena, quota: item.kvota,
            price: item.ugovorena_cijena.toFixed(2), regular: item.redovna_cijena.toFixed(2),
            annual: item.period === "GODISNJI", vat: item.cijene_sa_pdv, kind: item.vrsta, note: item.napomena ?? "",
            start: dayKey(item.pocinje_at), end: item.istice_at ? dayKey(item.istice_at) : undefined
          }))}/>
      </details>}
      <div className={css.scroll}><table>
        <thead><tr><th>Stavka</th><th>Paket</th><th>Za agenciju</th><th>Iskorišćeno</th><th>Za naplatu</th></tr></thead>
        <tbody>
          <tr><th>Cijena paketa</th><td>{offer ? euros(annual ? offer.godisnja_cijena : offer.mjesecna_cijena) : "—"}</td>
            <td>{contract.ugovorena_cijena ? euros(contract.ugovorena_cijena) : "—"}</td><td>—</td>
            <td>{contract.iznos_za_naplatu ? euros(contract.iznos_za_naplatu) : "—"}</td></tr>
          <tr><th>Aktivne firme</th><td>{offer ? quota(offer.max_firmi) : "—"}</td><td>{quota(contract.max_firmi)}</td><td>{firms.length}</td><td>—</td></tr>
          <tr><th>Korisnici</th><td>{offer ? quota(offer.max_korisnika) : "—"}</td><td>{quota(contract.max_korisnika)}</td><td>{staff}</td><td>—</td></tr>
          {validItems.map(item => {
            const original = offer?.stavke.find(s => s.usluga === item.usluga);
            return <tr key={item.id}>
              <th className={styles.wrap}>{serviceNames[item.usluga] ?? item.usluga}
                {item.firma_id && <small>{names.get(item.firma_id) ?? "Ranija firma"}</small>}</th>
              <td>{original ? termsText(original) : "—"}
                {original && <small>{euros(annual && original.godisnja_cijena ? original.godisnja_cijena : original.mjesecna_cijena)}</small>}</td>
              <td>{termsText(item)}<small>{item.prati_pretplatu ? "Prati paket" : "Poseban period"}</small><small>{kinds[item.vrsta]} · {rangeText(item.pocinje_at, item.istice_at)}</small>
                <small>Redovna {euros(item.redovna_cijena)} · Ugovorena {euros(item.ugovorena_cijena)}{Object.hasOwn(extraNames, item.usluga) && (item.kvota === null ? " paušalno" : " po mjestu × " + item.kvota)}</small></td>
              <td>{usage(item.usluga, item.firma_id)}</td>
              <td>{item.iznos_za_naplatu ? euros(item.iznos_za_naplatu) : "—"}
                <small>{periodLabels[item.period]} · {item.cijene_sa_pdv ? "sa PDV-om" : "bez PDV-a"}</small></td>
            </tr>;
          })}
        </tbody>
      </table></div>
    </section>}
    {!!licenses.length && <section className={css.panel}>
      <h3>GRATIS na postojećim licencama</h3>
      <p>Izmjena važi samo za odabranu licencu. Platilac i tehnička podešavanja ostaju isti.</p>
      {licenses.map(row => <details key={row.id} className={css.group}>
        <summary>{row.title} · {kinds[row.vrsta]}</summary>
        <p>{rangeText(row.pocinje_at, row.istice_at)} · Redovna {euros(row.redovna_cijena)} · Ugovorena {euros(row.ugovorena_cijena)}
          {row.iznos_za_naplatu && " · Za naplatu " + euros(row.iznos_za_naplatu)}</p>
        <SwitchKind target={{ agency, version: row.updated_at.toISOString() }} license={row.id} pos={row.pos}
          firm={row.firma_id} today={today} end={row.istice_at ? dayKey(row.istice_at) : undefined} returning={row.vrsta !== "REDOVNA"}/>
      </details>)}
    </section>}
    <History agency={agency} page={/^\d{1,6}$/.test(query.strana ?? "") ? Math.max(1, Number(query.strana)) : 1}/>
  </div>;
}
