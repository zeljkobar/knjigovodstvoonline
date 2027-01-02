import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";
import { hasPermission } from "@/lib/permissions";
import { inventoryModule } from "@/lib/inventory";
import { calculationStatusLabel } from "@/lib/inventory-calculation";
import { snapshotOf } from "@/lib/import-calculation";
import { getInventoryContext, InventoryAccessDenied, MissingInventoryContext } from "../_shared";
import { deleteCalculation } from "../kalkulacije/actions";
import ImportForm from "./ImportForm";
import "./import.css";
const path = "/agencija/robno/uvozne-kalkulacije";
const messages: Record<string, string> = {
  sacuvana: "Nacrt je sačuvan. Provjerite obračun prije završavanja.",
  obrisana: "Kalkulacija je obrisana.",
  prava: "Nemate pravo na ovu akciju.",
  zakljucana_godina: "Provjerite aktivnu firmu i godinu.",
  nije_nacrt: "Kalkulacija više nije u nacrtu.",
  dupli_racun: "Račun već postoji u KUF-u.",
  pdv_period: "PDV period je zaključan.",
  knjizenje_konto: "Provjerite dostupnost konta za uvoz u izabranom kontnom planu.",
  knjizenje_vrsta_naloga: "Nedostaje aktivna vrsta naloga UK.",
  knjizenje_nije_balansiran: "Nalog nije balansiran. Provjerite šemu.",
};
export default async function Imports({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; nova?: string; poruka?: string }>;
}) {
  const [{ id, nova, poruka }, ctx, work] = await Promise.all([
    searchParams,
    getInventoryContext("view"),
    readWorkContext(),
  ]);
  const title = "Uvozne kalkulacije";
  if (!ctx.firma || !work.poslovnaGodinaId) return <MissingInventoryContext title={title} />;
  if (!ctx.allowed) return <InventoryAccessDenied title={title} />;
  const scope = {
    agencija_id: ctx.user.agencija_id!,
    firma_id: ctx.firma.id,
    poslovna_godina_id: work.poslovnaGodinaId,
  };
  const where = { ...scope, is_deleted: false, tip: "IMPORT" };
  const year = await prisma.poslovnaGodina.findFirst({
    where: { id: scope.poslovna_godina_id, firma_id: scope.firma_id },
  });
  if (!year) return <MissingInventoryContext title={title} />;
  const can = (akcija: "create" | "update" | "post" | "delete" | "export") =>
    hasPermission(ctx.user, { firmaId: scope.firma_id, modul: inventoryModule, akcija });
  const open = !year.zakljucena;
  const msg = poruka?.startsWith("zavrsena:")
    ? "Lager je zadužen. Pripremljen je nacrt naloga " +
      poruka.slice(9) +
      ". Preuzmite kalkulaciju u KUF za mjesec JCI."
    : poruka && (messages[poruka] ?? poruka);
  const notice = msg ? (
    <p className="admin-message" role="status">
      {msg}
    </p>
  ) : null;
  if (!id && !nova) {
    const rows = await prisma.kalkulacija.findMany({
      where,
      select: {
        id: true,
        interni_broj: true,
        datum_kalkulacije: true,
        uvoz: true,
        magacin: { select: { naziv: true } },
        ukupno_nabavna_vrijednost: true,
        status: true,
      },
      orderBy: { broj: "desc" },
    });
    return (
      <div className="admin-stack">
        <header className="admin-header">
          <div>
            <p className="eyebrow">Robno / Nabavka</p>
            <h2>{title}</h2>
          </div>
          {open && (await can("create")) ? (
            <Link href={path + "?nova=1"} className="primary-button">
              Nova uvozna kalkulacija
            </Link>
          ) : null}
        </header>
        {notice}
        <section className="admin-panel">
          <div className="panel-header">
            <h3>Carinske deklaracije · {year.godina}</h3>
            <span>{rows.length}</span>
          </div>
          {!rows.length ? (
            <p className="empty-state">
              Ovdje možete objediniti više ino faktura na jednoj JCI i rasporediti carinu po artiklima.
            </p>
          ) : (
            <div className="uk-scroll">
              <table className="admin-table">
                <thead>
                  <tr>
                    {[
                      "Broj",
                      "Datum",
                      "JCI",
                      "Dobavljači i fakture",
                      "Magacin",
                      "Nabavna vrijednost",
                      "Status",
                    ].map((s) => (
                      <th key={s}>{s}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <Link href={path + "?id=" + r.id}>{r.interni_broj}</Link>
                      </td>
                      <td>{r.datum_kalkulacije.toISOString().slice(0, 10)}</td>
                      <td>{snapshotOf(r.uvoz)?.jci}</td>
                      <td>
                        {snapshotOf(r.uvoz)?.invoices.map((b, i) => (
                          <div key={i}>
                            {b.supplierName} · {snapshotOf(r.uvoz).form.bills[i].number}
                          </div>
                        ))}
                      </td>
                      <td>{r.magacin.naziv}</td>
                      <td>{r.ukupno_nabavna_vrijednost.toFixed(2)} €</td>
                      <td>{calculationStatusLabel(r.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    );
  }
  if (id && !/^[\da-f-]{36}$/i.test(id)) notFound();
  const doc = id
    ? await prisma.kalkulacija.findFirst({ where: { ...where, id }, include: { magacin: true } })
    : null;
  if (id && !doc?.uvoz) notFound();
  const edit = open && (!id || doc?.status === "DRAFT") && (await can(id ? "update" : "create"));
  if (!id && !edit) return <InventoryAccessDenied title={title} />;
  const data = doc ? snapshotOf(doc.uvoz) : null;
  const [warehouses, items] = await Promise.all([
    prisma.magacin.findMany({
      where: { firma_id: scope.firma_id, agencija_id: scope.agencija_id, aktivan: true, is_deleted: false },
      select: { id: true, naziv: true, tip_prodaje: true },
      orderBy: { naziv: "asc" },
    }),
    edit
      ? prisma.artikal.findMany({
          where: {
            firma_id: scope.firma_id,
            agencija_id: scope.agencija_id,
            aktivan: true,
            is_deleted: false,
            usluga: false,
          },
          select: { id: true, naziv: true, sifra: true, pdv_stopa: { select: { procenat: true } } },
          orderBy: { sifra: "asc" },
        })
      : [],
  ]);
  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Robno / Uvoz · {year.godina}</p>
          <h2>{doc ? doc.interni_broj : "Nova uvozna kalkulacija"}</h2>
          {doc ? <p>{calculationStatusLabel(doc.status)}</p> : null}
        </div>
        <div className="form-actions">
          {doc && (await can("export")) ? (
            <Link className="secondary-link" target="_blank" href={"/stampa/robno/kalkulacije/" + doc.id}>
              Štampa
            </Link>
          ) : null}
          <Link className="secondary-link" href={path}>
            Nazad
          </Link>
        </div>
      </header>
      {notice}
      {doc?.kuf_book_id ? (
        <Link href={"/agencija/racuni/kuf/" + doc.kuf_book_id}>Otvori povezanu KUF knjigu</Link>
      ) : null}
      <ImportForm
        key={doc?.updated_at.toISOString() ?? "new"}
        data={data}
        company={scope.firma_id}
        year={scope.poslovna_godina_id}
        id={doc?.id}
        version={doc?.updated_at.toISOString()}
        payer={edit ? ctx.firma.pdv_obveznik : data!.payer}
        editable={!!edit}
        canPost={!!(doc && doc.status === "DRAFT" && open && (await can("post")))}
        warehouses={
          doc && !edit
            ? [{ id: doc.magacin_id, naziv: doc.magacin.naziv, tip_prodaje: doc.tip_prodaje }]
            : warehouses
        }
        items={
          edit
            ? items.map((i) => ({
                id: i.id,
                label: i.sifra + " · " + i.naziv,
                rate: i.pdv_stopa?.procenat.toString() ?? "0",
              }))
            : data!.items
        }
      />
      {doc && open && (await can("delete")) ? (
        <details className="admin-panel">
          <summary>Obriši uvoznu kalkulaciju</summary>
          <form className="admin-form" action={deleteCalculation}>
            <input type="hidden" name="kalkulacija_id" value={doc.id} />
            <input type="hidden" name="firma_id" value={scope.firma_id} />
            <label>
              Razlog brisanja
              <input name="delete_reason" required />
            </label>
            <label>
              <input type="checkbox" name="potvrda_brisanja" required /> Potvrđujem brisanje kalkulacije i
              svih povezanih stavki KUF-a, naloga i lagera.
            </label>
            <button className="secondary-button" type="submit">
              Obriši kalkulaciju
            </button>
          </form>
        </details>
      ) : null}
    </div>
  );
}
