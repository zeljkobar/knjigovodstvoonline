import { localDate, bookAmount } from "@/lib/report-format";
import { hasAllPermissions } from "@/lib/permissions";
import { inventoryModule } from "@/lib/inventory";
import { officeWithoutJournal } from "@/lib/office-kif";
import Link from "next/link";
import { agencyInvoiceLabel } from "@/lib/outgoing-invoice";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";
import { getInventoryContext, InventoryAccessDenied, MissingInventoryContext } from "../_shared";

function money(value: { toString(): string }) { return bookAmount(Number(value.toString())); }
export async function SalesInvoiceList({ searchParams, advances = false }: { searchParams: Promise<{ poruka?: string }>; advances?: boolean }) {
  const [{ poruka }, context, work] = await Promise.all([searchParams, getInventoryContext("view"), readWorkContext()]);
  if (!context.firma || !work.poslovnaGodinaId) return <MissingInventoryContext title={advances ? "Avansni računi" : "Izlazne fakture"} />;
  if (!context.allowed) return <InventoryAccessDenied title={advances ? "Avansni računi" : "Izlazne fakture"} />;
  const [canDelete, invoices, waiting] = await Promise.all([
    hasAllPermissions(context.user, [{ firmaId: context.firma.id, modul: inventoryModule, sale: false, akcija: "delete" }]),
    prisma.fiskalniIzlazniRacun.findMany({ where: { agencija_id: context.user.agencija_id!, firma_id: context.firma.id, poslovna_godina_id: work.poslovnaGodinaId, sales_channel: { not: "POS" }, vrsta_racuna: advances ? "ADVANCE" : { not: "ADVANCE" }, is_deleted: false }, select: {
      id: true, broj_racuna: true, interni_broj: true, datum_racuna: true, document_type: true,
      fiskalizacija_rezim: true, fiscal_status: true, status: true, jikr: true, ukupno_sa_pdv: true,
      nalog_id: true, kif_entry_id: true, kif_status: true,
      corrective_invoices: { where: { is_deleted: false, fiscal_status: "Fiscalized", document_type: "OFFICE_STORNO" }, select: { id: true } }, kupac: { select: { naziv: true, pib: true } }, _count: { select: { stavke: true } } }, orderBy: [{ datum_racuna: "desc" }, { broj: "desc" }] }),
    prisma.fiskalniIzlazniRacun.findMany({
    where: { ...officeWithoutJournal({ agencija_id: context.user.agencija_id!, firma_id: context.firma.id }),
      poslovna_godina_id: work.poslovnaGodinaId },
    select: { id: true }
    })
  ]);
  const waitingIds = new Set(waiting.map(row => row.id));
  const pending = invoices.filter(i => !waitingIds.has(i.id) && i.fiscal_status === "Fiscalized" && !i.nalog_id && !i.kif_entry_id &&
    ["SUBSCRIPTION_DEFERRED", "ACCOUNTING_PENDING"].includes(i.kif_status));
  return <div className="admin-stack"><header className="admin-header"><div><p className="eyebrow">Robno / Prodaja</p><h2>{advances ? "Avansni računi" : "Izlazne fakture"}</h2><p className="muted-text">{advances ? "Avansni računi aktivne firme i poslovne godine." : "Nacrti, završene i fiskalizovane fakture aktivne firme."}</p></div><div className="header-actions"><Link className="secondary-button" href="/agencija/pos/promet">Fiskalni promet firme</Link><Link className="primary-button" href={advances ? "/agencija/robno/nova-izlazna-faktura?tip=avans" : "/agencija/robno/nova-izlazna-faktura"}>{advances ? "Novi avansni račun" : "Nova faktura"}</Link></div></header>

    {pending.length > 0 && <section className="admin-panel">
      <h3>Čekaju knjiženje ({pending.length})</h3>
      <p>Računi su već fiskalizovani. Otvorite račun za nastavak obrade.</p>
      <ul>{pending.map(i => <li key={i.id}>
        <Link href={`/agencija/robno/izlazne-fakture/${i.id}`}>{i.broj_racuna} · {i.kupac.naziv}</Link>
        {i.kif_status === "SUBSCRIPTION_DEFERRED" && " · Odloženo zbog pretplate"}
      </li>)}</ul>
    </section>}
    {poruka ? <p className="admin-message">{poruka === "obrisana" ? "Nacrt fakture je obrisan." : poruka === "zakljucana" ? "Poslovna godina je zaključana." : poruka === "prava" ? "Nemate pravo brisanja fakture." : poruka}</p> : null}<section className="admin-panel"><div className="panel-header"><h3>{advances ? "Avansni računi" : "Fakture"}</h3><span>{invoices.length} ukupno</span></div><div className="table-wrap"><table><thead><tr><th>Broj</th><th>Datum</th><th>Kupac</th><th>Stavke</th><th>Ukupno</th><th>Fiskalizacija</th><th>Status</th><th></th></tr></thead><tbody>{invoices.length ? invoices.map((invoice) => <tr key={invoice.id}><td><strong>{invoice.interni_broj}</strong></td><td>{localDate(invoice.datum_racuna)}</td><td>{invoice.kupac.naziv}<small>{invoice.kupac.pib ?? ""}</small></td><td>{invoice._count.stavke}</td><td>{money(invoice.ukupno_sa_pdv)} €</td><td>{invoice.fiskalizacija_rezim === "SUMMA" ? invoice.fiscal_status : "Drugi sistem / nije potrebna"}</td><td><span className={`status-pill${invoice.status === "DRAFT" ? " status-pill--muted" : " status-pill--success"}`}>{invoice.corrective_invoices.length ? "Stornirana" : invoice.document_type === "ADVANCE_SETTLEMENT" ? `Umanjenje · ${agencyInvoiceLabel(invoice, waitingIds.has(invoice.id))}` : invoice.document_type === "OFFICE_STORNO" ? `Storno · ${agencyInvoiceLabel(invoice, waitingIds.has(invoice.id))}` : agencyInvoiceLabel(invoice, waitingIds.has(invoice.id))}</span></td><td><Link className="table-button" href={`/agencija/robno/izlazne-fakture/${invoice.id}`}>Otvori</Link>{canDelete && invoice.document_type === "INVOICE" && invoice.status === "DRAFT" && !invoice.nalog_id && !invoice.kif_entry_id && !invoice.jikr && ["DRAFT","NOT_REQUIRED","FiscalizationFailed"].includes(invoice.fiscal_status) ? <Link className="table-button table-button-danger" href={`/agencija/robno/izlazne-fakture/${invoice.id}#brisanje-nacrta`}>Obriši nacrt</Link> : null}</td></tr>) : <tr><td colSpan={8} className="empty-state">{advances ? "Još nema avansnih računa." : "Još nema izlaznih faktura."}</td></tr>}</tbody></table></div></section></div>;
}
