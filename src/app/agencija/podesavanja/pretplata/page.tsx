import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { podgoricaBusinessDate } from "@/lib/subscription-policy";
import { agencySummary, renewalEmail } from "@/lib/subscription-notices";

export default async function MySubscription() {
  const user = await requireRole("admin_agencije");
  const { details } = await agencySummary(prisma, user.agencija_id!, +podgoricaBusinessDate());
  const { name, status, start, end, remaining, active, kind, usage, quotas } = details;
  return <div className="admin-stack subscription-summary">
    <header className="admin-header">
      <div><p className="eyebrow">Podešavanja agencije</p><h1>Moja pretplata</h1></div>
      <a className="secondary-button" href={"mailto:" + renewalEmail}>Kontakt za produženje</a>
    </header>
    <section className="admin-panel">
      <div className="subscription-heading">
        <h2>{name || "Knjigovodstvo"}</h2>
        <strong className={active ? "subscription-active" : "subscription-inactive"}>{status}</strong>
      </div>
      {name ? <dl className="subscription-grid">
        <div><dt>Vrsta</dt><dd>{kind}</dd></div>
        <div><dt>Početak</dt><dd>{start}</dd></div>
        <div><dt>Važi do</dt><dd>{end ?? "Bez isteka"}</dd></div>
        {end && <div><dt>Preostalo</dt><dd>{remaining}</dd></div>}
      </dl> : <p>Za potvrdu paketa obratite se administratoru platforme.</p>}
      {!details.enforced && <p>Prikaz je informativan. Ograničenja pretplate još nijesu uključena.</p>}
    </section>
    <section className="admin-panel">
      <h2>Firme i korisnici</h2>
      <div className="subscription-grid">
        {usage.map(({ label, used, limit, href }) => <div key={href}>
          <Link href={href}>{label}</Link>
          <strong>{used}{limit === undefined ? "" : limit === null ? " · bez limita" : " / " + limit}</strong>
          {limit != null && <small>{used > limit ? "Prekoračenje za " + (used - limit) :
            used === limit ? "Dostignut limit" : "Slobodnih mjesta · " + (limit - used)}</small>}
        </div>)}
      </div>
      <p>Demo i arhivirane firme, klijenti i korisnici koji rade samo na kasi ne zauzimaju mjesta.</p>
    </section>
    {name && <section className="admin-panel">
      <div className="subscription-heading"><h2>Automatizacije</h2>
        <Link href="/agencija/podesavanja/automatizacije">Pregled dodjela</Link>
      </div>
      <p>{active ? "Dodijeljena mjesta u odnosu na ugovorenu kvotu." :
        "Prikazane su sačuvane dodjele i ugovorene kvote. Pretplata trenutno nije aktivna."}</p>
      <div className="subscription-grid">
        {quotas.map(q => <div key={q.label}>
          <span>{q.label}</span>
          <strong>{q.total === 0 ? "Bez mjesta" : q.total === null ? q.used + " · bez limita" : q.used + " / " + q.total}</strong>
          {q.free !== null && q.total !== 0 && <small>Slobodna zajednička mjesta · {q.free}</small>}
          {q.dedicated > 0 && <small>Rezervisano za određene firme · {q.dedicated}</small>}
          {q.waiting > 0 && <small>Dodjele bez mjesta · {q.waiting}</small>}
        </div>)}
      </div>
    </section>}
  </div>;
}
