import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAnyRole } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { readWorkContext } from "@/lib/work-context";
import { prisma } from "@/lib/prisma";
import { stockYear } from "@/lib/stock-ledger";
import {
  financialRows,
  changeTotals,
  money,
  inventoryPriceAdjustmentStatusLabel,
} from "@/lib/inventory-price-adjustment";
import { SummaryInputs, SummaryTable } from "@/app/agencija/robno/nivelacija/summary";
import {
  createInventoryPriceAdjustment,
  updateInventoryPriceAdjustmentHeader,
  postInventoryPriceAdjustment,
  deleteInventoryPriceAdjustment,
} from "@/app/agencija/robno/nivelacija/actions";

const path = "/agencija/zavrsni-racun/obracun-zaliha/nivelacija";
const messages: Record<string, string> = {
  zbirna: "Provjerite iznose prije knjiženja.",
  proknjizena: "Nalog NIV je proknjižen.",
  ponistena: "Nivelacija i nalog su poništeni.",
  obrisana: "Nacrt je obrisan.",
  zaglavlje_sacuvano: "Pregled za knjiženje je osvježen.",
  prava: "Nemate pravo na ovu radnju.",
  datum_van_godine: "Izaberite datum unutar poslovne godine.",
  zakljucana_godina: "Godina je zaključana.",
  nije_nacrt: "Dokument više nije aktivan nacrt.",
  konto: "Provjerite konta nivelacije.",
  podesavanja: "Provjerite šemu nivelacije.",
  vrsta_naloga: "Nedostaje aktivna vrsta naloga za nivelaciju.",
  smjer: "Provjerite smjerove knjiženja.",
};

export default async function FinancialAdjustments({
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
  const all = await prisma.nivelacijaCijena.findMany({
    where: { ...scope, vrsta: "FINANCIAL", is_deleted: false },
    orderBy: [{ datum: "desc" }, { broj: "desc" }],
    select: {
      id: true,
      datum: true,
      interni_broj: true,
      status: true,
      napomena: true,
      zbirna: true,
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
      {doc && <input type="hidden" name="nivelacija_id" value={doc.id} />}
    </>
  );
  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Završni račun / Obračun zaliha</p>
          <h2>Zbirna finansijska nivelacija</h2>
          <p>
            {year.firma.naziv} · {year.godina}
          </p>
        </div>
        <Link className="secondary-button" href={doc ? path : "/agencija/zavrsni-racun/obracun-zaliha"}>
          {doc ? "Sve nivelacije" : "Obračun zaliha"}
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
              {inventoryPriceAdjustmentStatusLabel(doc.status)}
            </h3>
            <Link target="_blank" href={"/stampa/zavrsni-racun/nivelacija/" + doc.id}>
              Štampa
            </Link>
          </div>
          <p>{doc.napomena}</p>
          <div className="table-wrap">
            <SummaryTable data={doc.zbirna} />
          </div>
          <p className="admin-hint">
            NIV mijenja salda za obračun zaliha. Lager, cjenovnik, KIF, KUF i PDV prijava ostaju isti.
          </p>
          {doc.nalog && (
            <Link className="secondary-link" href={"/agencija/nalozi/" + doc.nalog.id}>
              Otvori nalog {doc.nalog.sifra}
            </Link>
          )}
          {draft && editable && (await allowed("create")) && (await allowed("post")) && (
            <form action={postInventoryPriceAdjustment}>
              {identity}
              <button className="primary-button">Proknjiži prikazane iznose</button>
            </form>
          )}
          {editable && (await allowed("delete")) && (draft || (await allowed("update"))) && (
            <details>
              <summary>{draft ? "Obriši nacrt" : "Poništi nivelaciju"}</summary>
              <form className="admin-form" action={deleteInventoryPriceAdjustment}>
                {identity}
                {!draft && (
                  <label>
                    Razlog poništavanja
                    <input name="razlog" maxLength={300} required />
                  </label>
                )}
                <button className="danger-button">
                  {draft ? "Potvrdi brisanje" : "Poništi nivelaciju i nalog"}
                </button>
              </form>
            </details>
          )}
        </section>
      )}
      {editable && (!doc || draft) && (await allowed(doc ? "update" : "create")) && (
        <section className="admin-panel">
          <h3>{doc ? "Izmijeni nacrt" : "Nova nivelacija maloprodaje"}</h3>
          <form
            action={doc ? updateInventoryPriceAdjustmentHeader : createInventoryPriceAdjustment}
            className="admin-form"
          >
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
            <SummaryInputs payer={year.firma.pdv_obveznik} data={doc?.zbirna} />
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
          <h3>Nivelacije za {year.godina}.</h3>
          {all.length ? (
            <div className="table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Broj</th>
                    <th>Datum</th>
                    <th>Promjena MP (€)</th>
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
                      <td>{money(changeTotals(financialRows(row.zbirna)).retail).replace(".", ",")}</td>
                      <td>{inventoryPriceAdjustmentStatusLabel(row.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>Nema zbirnih nivelacija u ovoj godini.</p>
          )}
        </section>
      )}
    </div>
  );
}
