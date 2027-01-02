import Link from "next/link";
import { requireAnyRole } from "@/lib/auth";
import { readWorkContext } from "@/lib/work-context";
import { hasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { stockPreview, stockYear, StockError } from "@/lib/stock-ledger";
import { settlementKinds, type Kind } from "@/lib/stock-settlement";
import { Proposal } from "./Proposal";
import { saveStock } from "./actions";

const messages: Record<string, string> = {
  mode: "Režim je sačuvan.",
  post: "Razduženje je proknjiženo.",
  cancel: "Obračun je poništen.",
  kontekst: "Promijenjena je firma ili godina. Provjerite izbor.",
  sukob: "Drugi korisnik je promijenio podatke. Ponovite pregled.",
};
const months = Array.from({ length: 12 }, (_, i) => (
  <option key={i} value={i + 1}>
    {i + 1}.
  </option>
));
const date = (d: Date) => d.toLocaleDateString("sr-Latn-ME", { timeZone: "UTC" });

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const { firmaId, poslovnaGodinaId } = await readWorkContext();
  if (!firmaId || !user.agencija_id || !poslovnaGodinaId) return <p>Izaberite firmu i godinu.</p>;
  const allowed = (akcija: "view" | "create" | "post" | "update" | "delete") =>
    hasPermission(user, { firmaId, modul: "nalozi", akcija });
  if (
    !(await hasPermission(user, { firmaId, modul: "zavrsni_racun", akcija: "manage" })) ||
    !(await allowed("view"))
  )
    return <p>Nemate pravo na obračun zaliha.</p>;
  const scope = { agencija_id: user.agencija_id, firma_id: firmaId, poslovna_godina_id: poslovnaGodinaId };
  const year = await stockYear(prisma, scope);
  const params = await searchParams;
  const kind: Kind = params.kind === "STOCK_WHOLESALE" ? "STOCK_WHOLESALE" : "STOCK_RETAIL";
  const start = Number(params.start || year.datum_od.getUTCMonth() + 1);
  const end = Number(params.end || year.datum_do.getUTCMonth() + 1);
  const hidden = (
    <>
      <input type="hidden" name="firm" value={firmaId} />
      <input type="hidden" name="year" value={poslovnaGodinaId} />
    </>
  );
  const periodic = year.periodicno_razduzenje;
  const journals = await prisma.nalog.findMany({
    where: { ...scope, is_deleted: false, razduzenje_od: { not: null } },
    select: { id: true, sifra: true, datum: true, source_type: true, razduzenje_od: true },
    orderBy: { datum: "desc" },
  });
  const canCancel = !year.zakljucena && (await allowed("update")) && (await allowed("delete"));
  let preview, error;
  if (periodic && !year.zakljucena) {
    try {
      preview = await stockPreview(prisma, scope, kind, start, end);
    } catch (e) {
      if (e instanceof StockError) error = e.message;
      else throw e;
    }
  }
  return (
    <div className="admin-stack journals">
      <header className="admin-header">
        <div>
          <h2>Obračun zaliha</h2>
          <p>
            {year.firma.naziv} · {year.godina}
          </p>
        </div>
        <Link href="/agencija/zavrsni-racun/bruto-bilans" className="secondary-button">
          Bruto bilans
        </Link>
      </header>
      {params.greska || messages[params.poruka] ? (
        <p className="admin-message">{params.greska || messages[params.poruka]}</p>
      ) : null}
      <section className="admin-panel">
        <h3>{periodic ? "Periodično razduženje" : "Razduženje po artiklima"}</h3>
        <p className="admin-hint">
          Za firme bez robnog knjigovodstva izaberite periodično razduženje. Tada fakture ne skidaju robu sa
          lagera. Cijela traka iz KIF-a duguje na 2419. Režim važi za ovu firmu i godinu.
        </p>
        {periodic&&<p><Link className="secondary-link" href="/agencija/zavrsni-racun/obracun-zaliha/popis">Zbirni popis</Link> · <Link className="secondary-link" href="/agencija/zavrsni-racun/obracun-zaliha/otpis">Zbirni otpis</Link> · Knjižite utvrđene razlike prije razduženja prodate robe.</p>}
        {periodic&&<p><Link className="secondary-link" href="/agencija/zavrsni-racun/obracun-zaliha/prenos">Zbirni finansijski prenos robe</Link></p>}
        {periodic&&<Link className="secondary-link" href="/agencija/zavrsni-racun/obracun-zaliha/nivelacija">Zbirna finansijska nivelacija</Link>}
        {year.zakljucena ? (
          <p>Godina je zaključana.</p>
        ) : (
          <form action={saveStock}>
            {hidden}
            <input type="hidden" name="mode" value={periodic ? "automatic" : "periodic"} />
            <button className="secondary-button" name="action" value="mode">
              {periodic ? "Pređi na razduženje po artiklima" : "Uključi periodično razduženje"}
            </button>
          </form>
        )}
      </section>
      {periodic && !year.zakljucena && (
        <>
          <form className="admin-panel">
            <div className="admin-form journal-header-form">
              <label>
                Vrsta
                <select name="kind" defaultValue={kind}>
                  <option value="STOCK_RETAIL">Maloprodaja</option>
                  <option value="STOCK_WHOLESALE">Veleprodaja</option>
                </select>
              </label>
              <label>
                Od mjeseca
                <select name="start" defaultValue={start}>
                  {months}
                </select>
              </label>
              <label>
                Do mjeseca
                <select name="end" defaultValue={end}>
                  {months}
                </select>
              </label>
              <button className="secondary-button">Prikaži obračun</button>
            </div>
          </form>
          <h3>
            {settlementKinds[kind]} · {start}–{end}/{year.godina}
          </h3>
          {error && <p className="admin-message">{error}</p>}
          {preview && (
            <Proposal
              key={preview.revision}
              source={preview.source}
              allowed={(await allowed("create")) && (await allowed("post"))}
              fields={{
                firm: firmaId,
                year: poslovnaGodinaId,
                kind,
                start: String(start),
                end: String(end),
                revision: preview.revision,
              }}
            />
          )}
        </>
      )}
      {journals.length > 0 && (
        <section className="admin-panel">
          <h3>Proknjiženi obračuni</h3>
          {journals.map((j) => (
            <div key={j.id}>
              <p>
                <Link href={"/agencija/nalozi/" + j.id}>{j.sifra}</Link> ·{" "}
                {settlementKinds[j.source_type as Kind]} · {date(j.razduzenje_od!)} – {date(j.datum)}
              </p>
              {canCancel && journals.find((i) => i.source_type === j.source_type)?.id === j.id && (
                <details>
                  <summary>Poništi obračun</summary>
                  <form className="admin-form journal-header-form" action={saveStock}>
                    {hidden}
                    <input type="hidden" name="kind" value={j.source_type} />
                    <input type="hidden" name="id" value={j.id} />
                    <label>
                      Razlog poništavanja
                      <input name="reason" required maxLength={300} />
                    </label>
                    <button name="action" value="cancel" className="secondary-button">
                      Potvrdi poništavanje
                    </button>
                  </form>
                </details>
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
