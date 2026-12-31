import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { invoiceParty, outgoingInvoiceDocument, type PrintableInvoice } from "@/components/OutgoingInvoicePrintDocument";
import QRCode from "qrcode";
import { fiscalAdminApi } from "./fiscal-admin-api";
import { htmlEscape as e,htmlPdf,pdfDocument } from "./fiscal-pdf";
import type { FiscalInvoiceDetail } from "./fiscal-review-models";
import { parseScaledInteger } from "./inventory-calculation";

const cents=(value:unknown)=>{const n=typeof value==="number"?value.toString():typeof value==="string"?value:"";if(!/^-?\d+(?:\.\d{1,2})?$/.test(n))throw Error("PDF_IZNOSI");const v=parseScaledInteger(n,2);if(v===null)throw Error("PDF_IZNOSI");return v;};
const money=(v:unknown)=>{const n=cents(v);return `${n<BigInt(0)?"-":""}${(n<BigInt(0)?-n:n)/BigInt(100)},${String((n<BigInt(0)?-n:n)%BigInt(100)).padStart(2,"0")}`;};

type LocalInvoice = PrintableInvoice & {
  firma: { fiscalCompanyLink: { fiscal_api_company_id: string | null } | null };
};

async function officeInvoiceHtml(local: PrintableInvoice, remote: FiscalInvoiceDetail, title: string) {
  if (!remote.buyer || !remote.qrCodeData || local.official_invoice_number !== remote.officialInvoiceNumber ||
      local.qr_code_data !== remote.qrCodeData || !["Fiscalized", "StornoCreated"].includes(local.fiscal_status)) {
    throw Error("PDF_PODACI_NISU_POTVRDJENI");
  }
  if (cents(local.ukupno_osnovica.toString()) !== cents(remote.totalNetAmount) ||
      cents(local.ukupno_izlazni_pdv.toString()) !== cents(remote.totalVatAmount) ||
      cents(local.ukupno_sa_pdv.toString()) !== cents(remote.totalGrossAmount) ||
      !local.stavke.length || local.stavke.length !== remote.items.length ||
      local.stavke.reduce((sum, line) => sum + cents(line.ukupno_sa_pdv.toString()), BigInt(0)) !== cents(remote.totalGrossAmount)) {
    throw Error("PDF_IZNOSI");
  }
  const buyer = invoiceParty(local.buyer_snapshot, {
    naziv: remote.buyer.name, pib: remote.buyer.identificationNumber, adresa: remote.buyer.address,
    grad: remote.buyer.town, drzava: remote.buyer.country
  });
  const document = await outgoingInvoiceDocument(local, invoiceParty(local.issuer_snapshot), buyer);
  // As in accounting-print-pdf, render only the authorized document, without a browser session.
  const nodeRequire = process.getBuiltinModule("module").createRequire(path.join(process.cwd(), "package.json"));
  const { renderToStaticMarkup } = nodeRequire("react-dom/server") as typeof import("react-dom/server");
  const css = await readFile(path.join(process.cwd(), "src/app/globals.css"), "utf8");
  return `<!doctype html><html lang="sr-Latn" data-mode="light"><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
    <title>${e(title)}</title><style>${css}</style></head><body>
    <main class="print-page invoice-print-page">${renderToStaticMarkup(document)}</main></body></html>`;
}

export async function fiscalInvoicePdf(local: LocalInvoice, actor:{id:string;name:string}) {
  if(!local.fiscal_api_invoice_id)throw Error("PDF_NIJE_POTVRDJEN");
  const remote=(await fiscalAdminApi.getInvoice(local.fiscal_api_invoice_id,actor)).data as unknown as FiscalInvoiceDetail & {advanceAppliedAmount?:number;amountToPayAfterAdvance?:number;originalIic?:string;orderSummary?:{references?:Array<{iic?:string;issueDateTime?:string;amount?:number}>}};
  const issuer=local.issuer_snapshot as Record<string,unknown>|null;
  if(!issuer?.naziv || !issuer.pib || (!remote.buyer && local.sales_channel!=="POS") || remote.id!==local.fiscal_api_invoice_id || remote.companyId!==local.firma.fiscalCompanyLink?.fiscal_api_company_id || remote.environment!==local.fiscal_environment || remote.currency!=="EUR" || !["Fiscalized","StornoCreated"].includes(remote.status) || !remote.officialInvoiceNumber || !remote.iic || !remote.jikr || !remote.qrCodeData || remote.jikr!==local.jikr || remote.iic!==local.iic)throw Error("PDF_PODACI_NISU_POTVRDJENI");
  if(!Array.isArray(remote.items)||!Array.isArray(remote.payments)||remote.items.length>5000)throw Error("PDF_STAVKE");
  const buyer=remote.buyer??{name:"Kupac nije naveden",identificationNumber:"",address:"",town:"",country:""};
  const sum=remote.items.reduce((s,x)=>s+cents(x.grossAmount),BigInt(0)),payments=remote.payments.reduce((s,x)=>s+cents(x.amount),BigInt(0));
  if((!remote.isInformational&&sum!==cents(remote.totalGrossAmount))||payments!==cents(remote.totalGrossAmount)||cents(remote.totalNetAmount)+cents(remote.totalVatAmount)!==cents(remote.totalGrossAmount))throw Error("PDF_IZNOSI");
  if(remote.isInformational && !remote.orderSummary?.references?.length)throw Error("PDF_NEDOSTAJU_REFERENCE");
  const office = local.sales_channel === "OFFICE" && ["INVOICE", "OFFICE_STORNO"].includes(local.document_type)
    && !remote.isInformational && !remote.advanceSettlementFinalInvoiceId && !remote.advanceRestorationStornoInvoiceId;
  const date=(v:string|null|undefined)=>v?e(new Date(v).toLocaleString("sr-Latn-ME",{timeZone:"Europe/Podgorica"})):"";
  let references="";
  const applied = remote.payments.filter(payment => payment.advanceInvoiceId);
  if (office && applied.length !== (local.avansni_racun_id ? 1 : 0)) throw Error("PDF_AVANS");
  for (const payment of applied) {
    const stored = local.avansni_racun;
    if (office && (!stored || stored.agencija_id !== local.agencija_id || stored.firma_id !== local.firma_id ||
        stored.fiscal_api_invoice_id !== payment.advanceInvoiceId || cents(local.iznos_avansa.toString()) !== cents(payment.amount))) {
      throw Error("PDF_AVANS");
    }
    const advance = (await fiscalAdminApi.getInvoice(payment.advanceInvoiceId!, actor)).data;
    if (advance.companyId !== remote.companyId || !advance.iic ||
        (office && (stored?.iic !== advance.iic || stored.official_invoice_number !== advance.officialInvoiceNumber))) {
      throw Error("PDF_AVANS");
    }
    if (!office) references += `<p>Primijenjeni avans: ${e(advance.officialInvoiceNumber)} · IKOF ${e(advance.iic)} · ${money(payment.amount)} EUR</p>`;
  }
  if(remote.orderSummary?.references?.some(x=>!x.iic||!x.issueDateTime||x.amount===undefined))throw Error("PDF_NEDOSTAJU_REFERENCE");
  const originalInvoice = local.original_invoice;
  if (office && local.document_type === "OFFICE_STORNO" &&
      (!originalInvoice?.iic || originalInvoice.firma_id !== local.firma_id || originalInvoice.agencija_id !== local.agencija_id)) {
    throw Error("PDF_ORIGINAL");
  }
  if (remote.originalInvoiceId) {
    const original = (await fiscalAdminApi.getInvoice(remote.originalInvoiceId, actor)).data;
    if (original.companyId !== remote.companyId || !original.officialInvoiceNumber ||
        (office && (originalInvoice?.broj_racuna !== original.officialInvoiceNumber || originalInvoice.iic !== original.iic))) {
      throw Error("PDF_ORIGINAL");
    }
    if (!office) references += `<p>Original: ${e(original.officialInvoiceNumber)} · IKOF ${e(original.iic)}</p>`;
  }
  if(remote.advanceSettlementFinalInvoiceId){const final=(await fiscalAdminApi.getInvoice(remote.advanceSettlementFinalInvoiceId,actor)).data;if(final.companyId!==remote.companyId)throw Error("PDF_ORIGINAL");references+=`<p>Konačni račun: ${e(final.officialInvoiceNumber)}</p>`;}
  if(remote.advanceRestorationStornoInvoiceId){const storno=(await fiscalAdminApi.getInvoice(remote.advanceRestorationStornoInvoiceId,actor)).data;if(storno.companyId!==remote.companyId)throw Error("PDF_ORIGINAL");references+=`<p>Poništenje umanjenja avansa / obnova avansa. Storno konačnog računa: ${e(storno.officialInvoiceNumber)}. Nije nova uplata.</p>`;}
  const paymentLabels:Record<string,string>={Cash:"Gotovina",Card:"Kartica",Account:"Virman",Order:"Nalog - nenaplaćeni promet",Advance:"Avans",Other:"Drugo",Company:"Kompanija",BusinessCard:"Poslovna kartica",Factoring:"Faktoring"};
  const title=remote.isInformational?"Informativni sumarni dokument":remote.invoiceType==="Advance"?"Avansni račun":remote.invoiceType==="Corrective"?"Korektivni račun":local.sales_channel==="POS"?"Fiskalni račun":"Faktura";
  if (office) {
    const heading = `${title} ${remote.officialInvoiceNumber}`;
    const html = await officeInvoiceHtml(local, remote, heading);
    return { bytes: await htmlPdf(html, false), title: heading, html };
  }
  const qr=await QRCode.toDataURL(remote.qrCodeData,{width:220,margin:1});
  const html=pdfDocument(title,`<h1>${e(title)} ${e(remote.officialInvoiceNumber)}</h1>${remote.environment==="Test"?'<p class="test">TESTNI RAČUN</p>':""}<p>Lokalni broj: ${e(local.interni_broj)} · Izdato: ${date(remote.issueDateTime)} · Rok plaćanja: ${date(remote.paymentDeadline)}</p><p>Period prometa: ${date(remote.supplyPeriodStart)} - ${date(remote.supplyPeriodEnd)}</p><table><tr><td><h2>Izdavalac</h2><strong>${e(issuer.naziv)}</strong><p>PIB ${e(issuer.pib)} · PDV ${e(issuer.pdvBroj)}</p><p>${e(issuer.adresa)} ${e(issuer.grad)}</p><p>Račun za uplatu: ${e(issuer.ziroRacun)}</p></td><td><h2>Kupac</h2><strong>${e(buyer.name)}</strong><p>${e(buyer.identificationNumber)}</p><p>${e(buyer.address)} ${e(buyer.town)} ${e(buyer.country)}</p></td></tr></table>${references}<p>${e(remote.correctionReason)}</p><table><thead><tr>${["Artikal / usluga","Količina / JM","Cijena","Popust","PDV %","Osnovica EUR","PDV EUR","Ukupno EUR"].map(x=>`<th>${x}</th>`).join("")}</tr></thead><tbody>${remote.items.map(x=>`<tr><td>${e(x.name)}<br>${e(x.itemCode)}</td><td>${e(x.quantity)} ${e(x.unitOfMeasure)}</td><td>${typeof x.unitPrice==="number"?x.unitPrice.toLocaleString("sr-Latn-ME",{minimumFractionDigits:2,maximumFractionDigits:4}):""}</td><td>${money(x.discountAmount)}</td><td>${e(x.vatRate)}</td><td>${money(x.netAmount)}</td><td>${money(x.vatAmount)}</td><td>${money(x.grossAmount)}</td></tr>`).join("")}</tbody></table>${remote.orderSummary?.references?`<h2>Informativno objedinjavanje - izvori</h2><table>${remote.orderSummary.references.map(x=>`<tr><td>${e(x.iic)}</td><td>${date(x.issueDateTime)}</td><td>${money(x.amount)}</td></tr>`).join("")}</table><p>Nije novi promet.</p>`:""}<h2>Osnovica ${money(remote.totalNetAmount)} EUR · PDV ${money(remote.totalVatAmount)} EUR · Ukupno ${money(remote.totalGrossAmount)} EUR</h2><p>Plaćanje: ${remote.payments.map(x=>`${e(paymentLabels[x.paymentType]??x.paymentType)} ${money(x.amount)} EUR${x.reference?` (${e(x.reference)})`:""}`).join("; ")}</p>${remote.advanceAppliedAmount!==undefined?`<p>Primijenjeni avans: ${money(remote.advanceAppliedAmount)} EUR · Preostaje: ${money(remote.amountToPayAfterAdvance)} EUR</p>`:""}<div class="record"><img class="qr" src="${qr}" alt="QR kod"><p>IKOF: ${e(remote.iic)}<br>JIKR: ${e(remote.jikr)}</p><p>${e(remote.qrCodeData)}</p></div>`);
  return {bytes:await htmlPdf(html),title:`${title} ${remote.officialInvoiceNumber}`,html};
}
