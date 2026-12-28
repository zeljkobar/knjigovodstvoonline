import { amount } from "../format";
import Link from "next/link";
import { getPosContext } from "@/lib/pos";
import { prisma } from "@/lib/prisma";
import { completePosTransferAccounting, retryPosFiscalization } from "../actions";

const paymentLabels: Record<string, string> = { CASH: "Gotovina", CARD: "Kartica", BANK_TRANSFER: "Virman", OTHER: "Ostalo" };
const accountingLabels: Record<string, string> = { SUBSCRIPTION_DEFERRED: "Odloženo zbog pretplate", WAITING_KIF: "Čeka KIF", ACCOUNTING_PENDING: "Čeka knjiženje", WAITING_PAZAR: "Čeka zbirni pazar", NOT_REQUIRED: "Bez integracije", IMPORTED: "U KIF-u" };
const accountingErrors: Record<string, string> = {
  lokalno_uskladjivanje: "Prije knjiženja potrebno je uskladiti lokalne podatke o potvrđenom fiskalnom računu.",
  pretplata: "Fiskalni račun je sačuvan. Knjiženje čeka obnovu pretplate agencije.",
  povezan: "Dokument je već obrađen ili nije predviđen za ovo knjiženje.",
  godina: "Poslovna godina je zaključana.",
  pdv_period: "PDV period računa je zaključan.",
  vrsta_naloga: "Nije pronađena aktivna vrsta naloga za izlazne račune.",
  podesavanja: "Nijesu kompletno podešena konta za knjiženje izlaznih računa.",
  balans: "Šema knjiženja nije u ravnoteži.",
  konto: "Jedno od podešenih konta nije dostupno firmi.",
  racun: "Račun nije fiskalizovan virman račun ove firme.",
  neocekivano: "Došlo je do neočekivane greške pri pripremi knjiženja."
};

export default async function PosReceiptsPage({ searchParams }: { searchParams: Promise<{ ceka?: string; poruka?: string; uspjeh?: string; greska?: string; obrada?: string; knjizenje?: string; storno?: string; storno_greska?: string }> }) {
  const params = await searchParams;
  const ctx = await getPosContext("view");
  if (!ctx.firma || !ctx.year || !ctx.allowed) return <section className="admin-panel"><p>Nemate pravo pregleda POS računa.</p></section>;
  const pending = params.ceka === "1";
  const invoices = await prisma.fiskalniIzlazniRacun.findMany({ where: {
    agencija_id: ctx.user.agencija_id!,
    ...(pending ? { kif_status: { in: ["ACCOUNTING_PENDING", "SUBSCRIPTION_DEFERRED", "WAITING_PAZAR"] },
      fiscal_status: "Fiscalized", nalog_id: null, kif_entry_id: null, pos_kif_membership: null } : {}),
    firma_id: ctx.firma.id, poslovna_godina_id: ctx.year.id, sales_channel: "POS", is_deleted: false }, include: { pos_register: true, placanja: true, corrective_invoices: { where: { is_deleted: false }, select: { id: true } } }, orderBy: { issued_at: "desc" }, take: pending ? undefined : 200 });

  return <div className="admin-stack">
    <header className="admin-header"><div><p className="eyebrow">POS</p><h2>Fiskalni računi</h2><p className="muted-text">{pending ? "Računi koji čekaju knjiženje ili zbirni pazar." : "Posljednjih 200 računa aktivne firme."}</p></div><div className="header-actions"><Link className="secondary-button" href={pending ? "/agencija/pos/racuni" : "/agencija/pos/racuni?ceka=1"}>{pending ? "Posljednji računi" : "Čekaju obradu"}</Link><Link className="secondary-button" href="/agencija/pos/izvjestaji">Izvještaji</Link><Link className="secondary-button" href="/agencija/pos/smjene">Smjene</Link><Link className="secondary-button" href="/agencija/pos/obrada">Zbirna obrada</Link><Link className="primary-button" href="/agencija/pos">Nova prodaja</Link></div></header>
    {params.uspjeh ? <p className="status-banner success">Neuspjeli račun je uspješno fiskalizovan bez kreiranja novog dokumenta ili broja.</p> : null}
    {params.knjizenje ? <p className="status-banner success">Virman račun je pripremljen za KIF i kreiran je nalog po šemi izlaznih računa.</p> : null}
    {params.greska ? <p className="status-banner error">Ponovna fiskalizacija nije uspjela. Račun je ostao sačuvan i može se ponovo pokušati.</p> : null}
    {params.storno ? <p className="status-banner success">Potpuni storno je uspješno fiskalizovan. Korektivni dokument je sačuvan, a roba je vraćena na lager.</p> : null}
    {params.storno_greska ? <p className="status-banner error">Storno dokument je sačuvan, ali fiskalizacija nije uspjela.</p> : null}
    {params.poruka ? <p className="status-banner error">Ponovna fiskalizacija nije moguća za izabrani račun ili fiskalna kasa nije spremna.</p> : null}
    {params.obrada ? <p className="status-banner error">Račun je fiskalizovan, ali računovodstvena obrada nije završena: {accountingErrors[params.obrada] ?? accountingErrors.neocekivano}</p> : null}
    <section className="admin-panel"><div className="table-wrap pos-receipts"><table><thead><tr><th>Vrijeme</th><th>Broj</th><th>Kasa</th><th>Plaćanje</th><th>Ukupno</th><th>Fiskalni status</th><th>Računovodstvo</th><th>Akcije</th></tr></thead><tbody>
      {!invoices.length && <tr><td colSpan={8}>{pending ? "Nema računa koji čekaju obradu." : "Nema POS računa u izabranoj godini."}</td></tr>}
      {invoices.map((invoice) => <tr key={invoice.id}>
        <td>{invoice.issued_at?.toLocaleString("sr-Latn-ME")}</td><td>{invoice.broj_racuna}</td><td>{invoice.pos_register?.naziv}</td>
        <td>{invoice.placanja.map((payment) => paymentLabels[payment.payment_method] ?? payment.payment_method).join(", ")}</td><td>{amount(invoice.ukupno_sa_pdv)} €</td>
        <td><span className="status-pill" data-status={invoice.fiscal_status}>{invoice.fiscal_status === "Fiscalized" ? "Fiskalizovan" : invoice.fiscal_status === "FiscalizationFailed" ? "Neuspjela fiskalizacija" : invoice.fiscal_status}</span></td><td>{accountingLabels[invoice.kif_status] ?? invoice.kif_status}</td>
        <td><div className="table-actions"><Link className="table-button" href={`/stampa/pos/racuni/${invoice.id}`}>POS štampa</Link><Link className="table-button" href={`/stampa/robno/izlazne-fakture/${invoice.id}`}>A4</Link>
          {invoice.fiscal_status === "FiscalizationFailed" ? <form data-review-allowed="" action={retryPosFiscalization}><input name="invoice_id" type="hidden" value={invoice.id}/><button className="table-button" type="submit">Ponovi fiskalizaciju</button></form> : null}
          {invoice.fiscal_status === "Fiscalized" && invoice.nacin_placanja === "BANK_TRANSFER" && ["ACCOUNTING_PENDING", "SUBSCRIPTION_DEFERRED"].includes(invoice.kif_status) ? <form action={completePosTransferAccounting}><input name="invoice_id" type="hidden" value={invoice.id}/><button className="table-button" type="submit">Završi knjiženje</button></form> : null}
          {invoice.document_type === "POS_RECEIPT" && invoice.fiscal_status === "Fiscalized" && invoice.corrective_invoices.length === 0 ? <Link className="table-button table-button-danger" href={`/agencija/pos/racuni/${invoice.id}/storno`}>Storniraj</Link> : null}
        </div></td>
      </tr>)}
    </tbody></table></div></section>
  </div>;
}
