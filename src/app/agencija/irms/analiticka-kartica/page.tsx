import Link from "next/link";
import { getIrmsCompany } from "@/lib/irms-context";
import { validateIrmsCardPeriod } from "@/lib/irms-card";
import { readWorkContext } from "@/lib/work-context";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function IrmsAnalyticalCard({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const context = await getIrmsCompany().catch(() => null);
  const query = await searchParams;
  const get = (key: string) => typeof query[key] === "string" ? query[key] as string : "";
  if (!context) return <section className="admin-panel"><h1>Analitička kartica</h1><p>Izaberite dostupnu aktivnu firmu sa ispravnim PIB-om i pravom pregleda izvještaja.</p></section>;
  const todayParts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Podgorica", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map(p => [p.type,p.value]));
  const today = `${todayParts.year}-${todayParts.month}-${todayParts.day}`;
  const work = await readWorkContext();
  const year = work.poslovnaGodinaId ? await prisma.poslovnaGodina.findFirst({ where: { id: work.poslovnaGodinaId, firma_id: context.firm.id }, select: { godina: true } }) : null;
  const period = { from: get("od") || `${year?.godina ?? todayParts.year}-01-01`, to: get("do") || `${year?.godina ?? todayParts.year}-12-31`, dueTo: query.prikazi ? get("dospijece_do") : today };
  let error = "", show = get("prikazi") === "1";
  if (show) {
    try { validateIrmsCardPeriod(period); if (get("firma_id") !== context.firm.id) throw new Error("Firma je promijenjena. Ponovo izaberite period za aktivnu firmu."); }
    catch (e) { error = e instanceof Error ? e.message : "Neispravan period."; show = false; }
  }
  const pdfUrl = `/agencija/irms/analiticka-kartica/pdf?${new URLSearchParams({ firma_id: context.firm.id, od: period.from, do: period.to, dospijece_do: period.dueTo })}`;
  return <div className="admin-stack">
    <header className="admin-header"><div><p className="eyebrow">IRMS</p><h1>Analitička kartica</h1><p className="muted-text">{context.firm.naziv} · PIB {context.firm.pib}</p></div></header>
    <section className="admin-panel admin-stack">
      <p>Pregled i originalni PDF analitičke kartice preuzimaju se vašim sačuvanim SEP sertifikatom. Kartica obuhvata sve šifre prihoda izabranog perioda.</p>
      <form action="/agencija/irms/analiticka-kartica" method="get" className="admin-form" key={`${context.firm.id}:${period.from}:${period.to}:${period.dueTo}`}>
        <input type="hidden" name="firma_id" value={context.firm.id} /><input type="hidden" name="prikazi" value="1" />
        <label><span>Datum knjiženja od</span><input type="date" name="od" defaultValue={period.from} required /></label>
        <label><span>Datum knjiženja do</span><input type="date" name="do" defaultValue={period.to} required /></label>
        <label><span>Datum dospijeća do</span><input type="date" name="dospijece_do" defaultValue={period.dueTo} /></label>
        <p className="form-wide muted-text">Prazan datum dospijeća uključuje sva dospijeća. Za knjiženja prije 2026. izaberite datume unutar iste godine.</p>
        <div className="form-wide admin-actions"><button className="primary-button" type="submit">Prikaži karticu</button>{show ? <a className="table-button" href={`${pdfUrl}&download=1`} download={`IRMS-kartica-${context.firm.pib}-${period.from}-${period.to}.pdf`}>Preuzmi PDF</a> : null}</div>
      </form>
      {error ? <p className="admin-message" role="alert">{error}</p> : null}
      {show ? <><p className="muted-text">Originalni IRMS izvještaj. Učitavanje može potrajati; ako portal nije dostupan, pokušajte ponovo. PDF se ne čuva u aplikaciji.</p><iframe title="PDF analitičke kartice" src={pdfUrl} style={{ width: "100%", height: "80vh", minHeight: 500, border: "1px solid var(--border-color, #d4dce8)", borderRadius: 8 }} /></> : <p className="muted-text">Izaberite period i kliknite Prikaži karticu.</p>}
      <Link href="/agencija/podesavanja/sep">Podešavanja sertifikata</Link>
    </section>
  </div>;
}
