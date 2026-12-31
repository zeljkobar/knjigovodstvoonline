import { localDate } from "@/lib/report-format";
import type { Prisma } from "@prisma/client";
import QRCode from "qrcode";
import { decimalToScaled, scaledToDecimal } from "@/lib/inventory-calculation";

export const invoicePrintInclude = {
  original_invoice: { select: { broj_racuna: true, datum_racuna: true, iic: true, firma_id: true, agencija_id: true } },
  avansni_racun: { select: { official_invoice_number: true, iic: true, firma_id: true, agencija_id: true, fiscal_api_invoice_id: true } },
  stavke: { orderBy: { redni_broj: "asc" } },
  poreske_stavke: { orderBy: { vat_rate_percent: "desc" } }
} satisfies Prisma.FiskalniIzlazniRacunInclude;

export type PrintableInvoice = Prisma.FiskalniIzlazniRacunGetPayload<{ include: typeof invoicePrintInclude }>;

type Snapshot = Record<string, string | null | undefined>;

export function invoiceParty(value: unknown, fallback: Snapshot = {}): Snapshot {
  if (!value || typeof value !== "object" || Array.isArray(value)) return fallback;
  const party = Object.fromEntries(Object.entries(value).filter(([, v]) => v === null || typeof v === "string"));
  return Object.keys(party).length ? party : fallback;
}

const amounts = [2, 3, 4].map(digits => new Intl.NumberFormat("sr-Latn-ME", {
  minimumFractionDigits: digits, maximumFractionDigits: digits
}));
function money(value: { toString(): string }, digits = 2) {
  return amounts[digits - 2].format(Number(value.toString()));
}

function date(value: Date | null) {
  return value ? localDate(value) : "-";
}

const paymentLabels: Record<string, string> = {
  BANK_TRANSFER: "Virman / Bank transfer",
  CASH: "Gotovina / Cash",
  CARD: "Kartica / Card",
  OTHER: "Drugo / Other"
};

// The HTML page and the PDF render this same document after their own access checks.
export async function outgoingInvoiceDocument(invoice: PrintableInvoice, issuer: Snapshot, buyer: Snapshot) {
  const advance = invoice.avansni_racun;
  const applied = decimalToScaled(invoice.iznos_avansa, 2);
  const fiscalized = ["Fiscalized", "StornoCreated"].includes(invoice.fiscal_status) && Boolean(invoice.iic && invoice.jikr && invoice.qr_code_data);
  const qrDataUrl = fiscalized && invoice.qr_code_data
    ? await QRCode.toDataURL(invoice.qr_code_data, { errorCorrectionLevel: "M", margin: 1, width: 240 })
    : null;
  const invoiceNumber = fiscalized ? invoice.official_invoice_number ?? invoice.broj_racuna : invoice.broj_racuna;
  const taxRows = invoice.poreske_stavke.length ? invoice.poreske_stavke : groupedTaxes(invoice.stavke);

  return <article className="invoice-print-document">
      {invoice.fiscal_environment === "Test" ? <div className="invoice-print-watermark invoice-print-watermark--test">TESTNI RAČUN / TEST</div> : null}
      {invoice.status === "DRAFT" && !fiscalized ? <div className="invoice-print-watermark">NACRT / DRAFT</div> : null}
      <header className="invoice-print-header">
        <div className="invoice-print-brand"><div className="invoice-print-monogram">{(issuer.skraceniNaziv ?? issuer.naziv ?? "SS").slice(0, 2).toUpperCase()}</div><div><h1>{issuer.naziv}</h1><p>{[issuer.adresa, issuer.grad, issuer.drzava].filter(Boolean).join(", ")}</p><p>PIB / Tax ID: {issuer.pib ?? "-"}{issuer.pdvBroj ? ` · PDV / VAT: ${issuer.pdvBroj}` : ""}</p></div></div>
        <div className="invoice-print-title"><span>{invoice.document_type === "ADVANCE_SETTLEMENT" ? "UMANJENJE AVANSA / ADVANCE SETTLEMENT" : invoice.vrsta_racuna === "ADVANCE" ? "AVANSNI RAČUN / ADVANCE INVOICE" : invoice.document_type === "OFFICE_STORNO" ? "STORNO FAKTURA / CREDIT NOTE" : "IZLAZNA FAKTURA / SALES INVOICE"}</span><strong>{invoiceNumber}</strong><small>Poslovna oznaka / Internal reference: {invoice.interni_broj}</small></div>
      </header>

      {invoice.document_type === "OFFICE_STORNO" && invoice.original_invoice?.firma_id === invoice.firma_id && invoice.original_invoice.agencija_id === invoice.agencija_id ? <section className="invoice-print-note"><strong>Storno originala: {invoice.original_invoice.broj_racuna} · {date(invoice.original_invoice.datum_racuna)}</strong><p>IKOF originala: {invoice.original_invoice.iic}</p><p>Razlog: {invoice.correction_reason}</p></section> : null}
      <section className="invoice-print-parties">
        <div><span>IZDAVALAC / SUPPLIER</span><h2>{issuer.naziv}</h2><p>{[issuer.adresa, issuer.grad].filter(Boolean).join(", ")}</p><p>PIB / Tax ID: {issuer.pib ?? "-"}</p>{issuer.telefon || issuer.email ? <p>{[issuer.telefon, issuer.email].filter(Boolean).join(" · ")}</p> : null}</div>
        <div><span>KUPAC / CUSTOMER</span><h2>{buyer.naziv}</h2><p>{[buyer.adresa, buyer.grad, buyer.drzava].filter(Boolean).join(", ")}</p><p>PIB / Tax ID: {buyer.pib ?? "-"}{buyer.pdvBroj ? ` · PDV / VAT: ${buyer.pdvBroj}` : ""}</p>{buyer.email ? <p>{buyer.email}</p> : null}</div>
      </section>

      <section className="invoice-print-meta">
        <div><span>Datum računa / Invoice date</span><strong>{date(invoice.datum_racuna)}</strong></div>
        <div><span>Datum prometa / Supply date</span><strong>{date(invoice.datum_prometa)}</strong></div>
        <div><span>Rok plaćanja / Due date</span><strong>{date(invoice.datum_valute)}</strong></div>
        <div><span>Način plaćanja / Payment</span><strong>{paymentLabels[invoice.nacin_placanja] ?? invoice.nacin_placanja}</strong></div>
      </section>

      <table className="invoice-print-table"><thead><tr><th>#</th><th>Šifra<br />Code</th><th>Opis robe / usluge<br />Description</th><th>JM<br />Unit</th><th>Količina<br />Qty</th><th>Cijena bez PDV<br />Price excl. VAT</th><th>Rabat<br />Discount</th><th>PDV<br />VAT</th><th>Ukupno<br />Total</th></tr></thead><tbody>
        {invoice.stavke.map((line) => <tr key={line.id}><td>{line.redni_broj}</td><td>{line.sifra_artikla}</td><td><strong>{line.naziv_artikla}</strong>{line.napomena ? <small>{line.napomena}</small> : null}</td><td>{line.jedinica_mjere}</td><td>{money(line.kolicina, 3)}</td><td>{money(line.jedinicna_cijena_bez_pdv, 4)}</td><td>{money(line.rabat_procenat)}%</td><td>{money(line.pdv_stopa_procenat)}%</td><td><strong>{money(line.ukupno_sa_pdv)}</strong></td></tr>)}
      </tbody></table>

      <section className="invoice-print-bottom">
        <div className="invoice-print-payment"><h3>Podaci za plaćanje / Payment details</h3><p><span>Banka / Bank</span><strong>{issuer.banka ?? "-"}</strong></p><p><span>Žiro račun / Bank account</span><strong>{issuer.ziroRacun ?? "-"}</strong></p><p><span>Poziv / opis / Reference</span><strong>{invoiceNumber}</strong></p>{invoice.napomena ? <div className="invoice-print-note"><span>Napomena / Note</span><p>{invoice.napomena}</p></div> : null}</div>
        <div className="invoice-print-totals"><p><span>Osnovica / Net</span><strong>{money(invoice.ukupno_osnovica)} €</strong></p><p><span>Rabat / Discount</span><strong>{money(invoice.ukupno_rabat)} €</strong></p><p><span>PDV / VAT</span><strong>{money(invoice.ukupno_izlazni_pdv)} €</strong></p><p className="invoice-print-grand-total"><span>{invoice.avansni_racun_id ? "UKUPNA VRIJEDNOST / TOTAL" : invoice.vrsta_racuna === "ADVANCE" ? "AVANSNA UPLATA / ADVANCE" : "ZA PLAĆANJE / AMOUNT DUE"}</span><strong>{money(invoice.ukupno_sa_pdv)} €</strong></p></div>
      </section>

      {invoice.avansni_racun_id && advance && advance.firma_id === invoice.firma_id && advance.agencija_id === invoice.agencija_id ?
        <section className="invoice-print-note">
          <p>Avansni račun: {advance.official_invoice_number} · IKOF: {advance.iic}</p>
          <p>Primijenjeni avans: {money(invoice.iznos_avansa)} EUR</p>
          <p>Preostali dio računa: {money(scaledToDecimal(decimalToScaled(invoice.ukupno_sa_pdv, 2) - applied, 2))} EUR</p>
        </section> : null}

      <section className="invoice-print-tax"><h3>Rekapitulacija PDV-a / VAT summary</h3><table><thead><tr><th>Stopa / Rate</th><th>Osnovica / Tax base</th><th>PDV / VAT</th><th>Ukupno / Total</th></tr></thead><tbody>{taxRows.map((tax) => <tr key={tax.id}><td>{money(tax.vat_rate_percent)}%</td><td>{money(tax.tax_base)} €</td><td>{money(tax.output_vat_amount)} €</td><td>{money(tax.total_with_vat)} €</td></tr>)}</tbody></table></section>

      <section className={`invoice-print-fiscal ${fiscalized ? "is-fiscalized" : ""}`}>
        {qrDataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- Local QR data URI, also rendered outside Next in the PDF.
          <img width={240} height={240} src={qrDataUrl} alt="QR kod za provjeru fiskalnog računa" />
        ) : null}
        <div><span>FISKALNI STATUS / FISCAL STATUS</span><h3>{fiscalized ? "Fiskalizovan račun / Fiscalized invoice" : invoice.fiskalizacija_rezim === "SUMMA" ? "Račun još nije fiskalizovan / Invoice not yet fiscalized" : "Fiskalizacija se ne vrši kroz Summa sistem / Fiscalization is handled externally"}</h3>{fiscalized ? <><p><strong>IKOF:</strong> {invoice.iic}</p><p><strong>JIKR:</strong> {invoice.jikr}</p><p className="invoice-print-qr-url">QR vodi na zvaničnu provjeru Poreske uprave. / The QR code opens the official Tax Administration verification.</p></> : <p>Fiskalni QR se prikazuje tek nakon uspješne fiskalizacije. / The fiscal QR code is shown after successful fiscalization.</p>}</div>
      </section>

      <footer className="invoice-print-footer"><span>Dokument je generisan elektronski. / This document was generated electronically.</span><span>{issuer.webSajt ?? issuer.email ?? ""}</span></footer>

    </article>;
}

function groupedTaxes(lines: PrintableInvoice["stavke"]) {
  const groups = new Map<string, { id: string; vat_rate_percent: Prisma.Decimal; base: bigint; vat: bigint; total: bigint }>();
  for (const line of lines) {
    const id = line.pdv_stopa_sifra;
    const group = groups.get(id) ?? { id, vat_rate_percent: line.pdv_stopa_procenat, base: BigInt(0), vat: BigInt(0), total: BigInt(0) };
    group.base += decimalToScaled(line.osnovica, 2);
    group.vat += decimalToScaled(line.pdv_iznos, 2);
    group.total += decimalToScaled(line.ukupno_sa_pdv, 2);
    groups.set(id, group);
  }
  return Array.from(groups.values(), row => ({
    id: row.id, vat_rate_percent: row.vat_rate_percent, tax_base: scaledToDecimal(row.base, 2),
    output_vat_amount: scaledToDecimal(row.vat, 2), total_with_vat: scaledToDecimal(row.total, 2)
  }));
}
