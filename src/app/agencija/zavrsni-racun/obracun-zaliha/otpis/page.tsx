import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAnyRole } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { readWorkContext } from "@/lib/work-context";
import { prisma } from "@/lib/prisma";
import { stockYear } from "@/lib/stock-ledger";
import type { WriteSummary } from "@/lib/write-off-values";
import { inventoryWriteOffStatusLabel } from "@/lib/inventory-write-off";
import { Fields } from "@/app/agencija/robno/otpis/Fields";
import { Result } from "@/app/agencija/robno/otpis/summary";
import { inventoryWriteOffReasons } from "@/lib/inventory-write-off";
import {
  createInventoryWriteOff,
  updateInventoryWriteOffHeader,
  postInventoryWriteOff,
  deleteInventoryWriteOff,
} from "@/app/agencija/robno/otpis/actions";

const path = "/agencija/zavrsni-racun/obracun-zaliha/otpis";
const messages: Record<string, string> = {
  kreiran: "Provjerite iznose prije knjiženja.",
  proknjizen: "Nalog OTP je proknjižen.",
  ponisten: "Otpis i nalog su poništeni.",
  obrisan: "Nacrt je obrisan.",
  zaglavlje_sacuvano: "Pregled za knjiženje je osvježen.",
  prava: "Nemate pravo na ovu radnju.",
  datum_van_godine: "Izaberite datum unutar poslovne godine.",
  zakljucana_godina: "Godina je zaključana.",
  nije_nacrt: "Dokument više nije aktivan nacrt.",
  konto: "Provjerite konta otpisa.",
  podesavanja: "Provjerite šemu otpisa.",
  vrsta_naloga: "Nedostaje aktivna vrsta naloga za otpis.",
  smjer: "Provjerite smjerove knjiženja.",
};

export default async function FinancialWriteOffs({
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
  const all = await prisma.otpisRobe.findMany({
    where: { ...scope, magacin_id: null, is_deleted: false },
    orderBy: [{ datum: "desc" }, { broj: "desc" }],
    include: { nalog: { select: { id: true, sifra: true } } },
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
      {doc && <input type="hidden" name="otpis_id" value={doc.id} />}
    </>
  );
  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Završni račun / Obračun zaliha</p>
          <h2>Zbirni finansijski otpis</h2>
          <p>
            {year.firma.naziv} · {year.godina}
          </p>
        </div>
        <Link className="secondary-button" href={doc ? path : "/agencija/zavrsni-racun/obracun-zaliha"}>
          {doc ? "Svi otpisi" : "Obračun zaliha"}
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
              {inventoryWriteOffStatusLabel(doc.status)}
            </h3>
            <Link target="_blank" href={"/stampa/zavrsni-racun/otpis/" + doc.id}>
              Štampa zapisnika
            </Link>
          </div>
          <p>{doc.napomena}</p>
          <p>Komisija · {doc.komisija.join(", ") || "—"}</p>
          <div className="table-wrap">
            <Result doc={doc} />
          </div>
          <p className="admin-hint">
            OTP mijenja finansijska salda zaliha bez promjene količina. Izlazni PDV ulazi u KIF i prijavu za mjesec
            otpisa.
          </p>
          {doc.nalog && (
            <Link className="secondary-link" href={"/agencija/nalozi/" + doc.nalog.id}>
              Otvori nalog {doc.nalog.sifra}
            </Link>
          )}
          {draft && editable && (await allowed("create")) && (await allowed("post")) && (
            <form action={postInventoryWriteOff}>
              {identity}
              <button className="primary-button">Proknjiži prikazane iznose</button>
            </form>
          )}
          {editable && (await allowed("delete")) && (draft || (await allowed("update"))) && (
            <details>
              <summary>{draft ? "Obriši nacrt" : "Poništi otpis"}</summary>
              <form className="admin-form" action={deleteInventoryWriteOff}>
                {identity}
                {!draft && (
                  <label>
                    Razlog poništavanja
                    <input name="ponistenje" maxLength={300} required />
                  </label>
                )}
                <button className="danger-button">{draft ? "Potvrdi brisanje" : "Poništi otpis i nalog"}</button>
              </form>
            </details>
          )}
        </section>
      )}
      {editable && (!doc || draft) && (await allowed(doc ? "update" : "create")) && (
        <section className="admin-panel">
          <h3>{doc ? "Izmijeni nacrt" : "Novi otpis robe"}</h3>
          <form action={doc ? updateInventoryWriteOffHeader : createInventoryWriteOff} className="admin-form">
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
            <label>
              Razlog
              <select name="razlog" defaultValue={doc?.razlog} required>
                {inventoryWriteOffReasons.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Opis razloga
              <input name="opis_razloga" defaultValue={doc?.opis_razloga ?? ""} />
            </label>
            <Fields
              key={doc?.updated_at.toISOString()}
              financial
              payer={year.firma.pdv_obveznik}
              mode={doc?.pdv_tretman}
              number={doc?.broj_zapisnika}
              members={doc?.komisija}
              summary={doc?.zbirni as WriteSummary | undefined}
              basis={doc?.osnov_izuzeca}
            />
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
          <h3>Otpisi za {year.godina}.</h3>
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
                      <td>{(row.zbirni as WriteSummary).mp ? "Maloprodaja" : "Veleprodaja"}</td>
                      <td>{inventoryWriteOffStatusLabel(row.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>Nema zbirnih otpisa u ovoj godini.</p>
          )}
        </section>
      )}
    </div>
  );
}
