import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAnyRole } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { readWorkContext } from "@/lib/work-context";
import { prisma } from "@/lib/prisma";
import { stockYear } from "@/lib/stock-ledger";
import type { CountSummary } from "@/lib/count-values";
import { inventoryCountStatusLabel } from "@/lib/inventory-count";
import { SummaryInputs, SummaryTable } from "@/app/agencija/robno/popis/summary";
import {
  createInventoryCount,
  updateInventoryCountHeader,
  postInventoryCount,
  deleteInventoryCount,
} from "@/app/agencija/robno/popis/actions";

const path = "/agencija/zavrsni-racun/obracun-zaliha/popis";
const messages: Record<string, string> = {
  kreiran: "Provjerite iznose prije knjiženja.",
  proknjizen: "Nalog POP je proknjižen.",
  ponisten: "Popis i nalog su poništeni.",
  obrisan: "Nacrt je obrisan.",
  zaglavlje_sacuvano: "Pregled za knjiženje je osvježen.",
  prava: "Nemate pravo na ovu radnju.",
  datum_van_godine: "Izaberite datum unutar poslovne godine.",
  zakljucana_godina: "Godina je zaključana.",
  nije_nacrt: "Dokument više nije aktivan nacrt.",
  konto: "Provjerite konta popisa.",
  podesavanja: "Provjerite šemu popisa.",
  vrsta_naloga: "Nedostaje aktivna vrsta naloga za popis.",
  smjer: "Provjerite smjerove knjiženja.",
};

export default async function FinancialCounts({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; poruka?: string }>;
}) {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const { firmaId, poslovnaGodinaId } = await readWorkContext();
  if (!firmaId || !poslovnaGodinaId || !user.agencija_id) return <p>Izaberite firmu i godinu.</p>;
  const allowed = (akcija: "view" | "create" | "post" | "update" | "delete") =>
    hasPermission(user, { firmaId, modul: "nalozi", akcija });
  if (
    !(await hasPermission(user, { firmaId, modul: "zavrsni_racun", akcija: "manage" })) ||
    !(await allowed("view"))
  )
    return <p>Nemate pravo na obračun zaliha.</p>;
  const scope = { agencija_id: user.agencija_id, firma_id: firmaId, poslovna_godina_id: poslovnaGodinaId };
  const year = await stockYear(prisma, scope);
  const { id, poruka } = await searchParams;
  const all = await prisma.popisRobe.findMany({
    where: { ...scope, magacin_id: null, is_deleted: false },
    orderBy: [{ datum: "desc" }, { broj: "desc" }],
    select: {
      id: true,
      datum: true,
      updated_at: true,
      interni_broj: true,
      status: true,
      napomena: true,
      zbirni: true,
      bez_pdv_razlog: true,
      nalog: { select: { id: true, sifra: true } },
    },
  });
  const doc = all.find((d) => d.id === id);
  if (id && !doc) notFound();
  const draft = doc?.status === "DRAFT";
  const editable = !year.zakljucena && year.periodicno_razduzenje;
  const today = new Date();
  const date = doc?.datum ?? (today >= year.datum_od && today <= year.datum_do ? today : year.datum_do);
  const identity = (
    <>
      <input type="hidden" name="iz_obracuna" value="1" />
      <input type="hidden" name="firma_id" value={firmaId} />
      <input type="hidden" name="vrsta" value="FINANCIAL" />
      {doc && <input type="hidden" name="verzija" value={doc.updated_at.toISOString()} />}
      {doc && <input type="hidden" name="popis_id" value={doc.id} />}
    </>
  );
  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Završni račun / Obračun zaliha</p>
          <h2>Zbirni finansijski popis</h2>
          <p>
            {year.firma.naziv} · {year.godina}
          </p>
        </div>
        <Link className="secondary-button" href={doc ? path : "/agencija/zavrsni-racun/obracun-zaliha"}>
          {doc ? "Svi popisi" : "Obračun zaliha"}
        </Link>
      </header>
      {poruka && <p className="admin-message">{messages[poruka] ?? poruka}</p>}
      {!editable && (
        <p className="admin-hint">
          {year.zakljucena
            ? "Godina je zaključana."
            : "Za unos uključite periodično razduženje u obračunu zaliha."}
        </p>
      )}
      {doc && (
        <section className="admin-panel">
          <div className="panel-header">
            <h3>
              {doc.interni_broj} · {doc.datum.toLocaleDateString("sr-Latn-ME")} ·{" "}
              {inventoryCountStatusLabel(doc.status)}
            </h3>
            <Link target="_blank" href={"/stampa/zavrsni-racun/popis/" + doc.id}>
              Štampa
            </Link>
          </div>
          <p>{doc.napomena}</p>
          {doc.bez_pdv_razlog && <p>Izuzeće od PDV-a · {doc.bez_pdv_razlog}</p>}
          <div className="table-wrap">
            <SummaryTable data={doc.zbirni} />
          </div>
          <p className="admin-hint">
            POP mijenja salda zaliha bez promjene lagera. Izlazni PDV na manjak ulazi u KIF i prijavu za mjesec
            popisa.
          </p>
          {doc.nalog && (
            <Link className="secondary-link" href={"/agencija/nalozi/" + doc.nalog.id}>
              Otvori nalog {doc.nalog.sifra}
            </Link>
          )}
          {draft && editable && (await allowed("create")) && (await allowed("post")) && (
            <form action={postInventoryCount}>
              {identity}
              <button className="primary-button">Proknjiži prikazane iznose</button>
            </form>
          )}
          {editable && (await allowed("delete")) && (draft || (await allowed("update"))) && (
            <details>
              <summary>{draft ? "Obriši nacrt" : "Poništi popis"}</summary>
              <form className="admin-form" action={deleteInventoryCount}>
                {identity}
                {!draft && (
                  <label>
                    Razlog poništavanja
                    <input name="razlog" maxLength={300} required />
                  </label>
                )}
                <button className="danger-button">{draft ? "Potvrdi brisanje" : "Poništi popis i nalog"}</button>
              </form>
            </details>
          )}
        </section>
      )}
      {editable && (!doc || draft) && (await allowed(doc ? "update" : "create")) && (
        <section className="admin-panel">
          <h3>{doc ? "Izmijeni nacrt" : "Novi popis robe"}</h3>
          <form action={doc ? updateInventoryCountHeader : createInventoryCount} className="admin-form">
            {identity}
            <label>
              Datum
              <input
                type="date"
                name="datum"
                required
                defaultValue={date.toISOString().slice(0, 10)}
                min={year.datum_od.toISOString().slice(0, 10)}
                max={year.datum_do.toISOString().slice(0, 10)}
              />
            </label>
            <label>
              Napomena
              <input name="napomena" defaultValue={doc?.napomena ?? ""} />
            </label>
            <SummaryInputs payer={year.firma.pdv_obveznik} data={doc?.zbirni} reason={doc?.bez_pdv_razlog} />
            <div className="form-actions form-wide">
              <button className="primary-button">
                {doc ? "Sačuvaj i osvježi pregled" : "Pregledaj prije knjiženja"}
              </button>
            </div>
          </form>
        </section>
      )}
      {!doc && (
        <section className="admin-panel">
          <h3>Popisi za {year.godina}.</h3>
          {all.length ? (
            <div className="table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Broj</th>
                    <th>Datum</th>
                    <th>Vrsta</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {all.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <Link className="secondary-link" href={path + "?id=" + row.id}>
                          {row.interni_broj}
                        </Link>
                      </td>
                      <td>{row.datum.toLocaleDateString("sr-Latn-ME")}</td>
                      <td>{(row.zbirni as CountSummary).mp ? "Maloprodaja" : "Veleprodaja"}</td>
                      <td>{inventoryCountStatusLabel(row.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>Nema zbirnih popisa u ovoj godini.</p>
          )}
        </section>
      )}
    </div>
  );
}
