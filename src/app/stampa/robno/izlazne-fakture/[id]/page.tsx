import { invoiceParty, invoicePrintInclude, outgoingInvoiceDocument } from "@/components/OutgoingInvoicePrintDocument";
import { notFound } from "next/navigation";
import Link from "next/link";
import { PrintButton } from "@/components/PrintButton";
import { requireAnyRole } from "@/lib/auth";
import { hasAllPermissions } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export default async function OutgoingInvoicePrintPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const { id } = await params;
  if (!user.agencija_id) notFound();

  const invoice = await prisma.fiskalniIzlazniRacun.findFirst({
    where: {
      id,
      agencija_id: user.agencija_id,
      is_deleted: false,
      ...(user.rola === "admin_agencije" ? {} : { firma: { korisnici: { some: { korisnik_id: user.id, is_deleted: false } } } })
    },
    include: {
      ...invoicePrintInclude,
      firma: { include: { bankovni_racuni: { where: { aktivan: true, is_deleted: false }, orderBy: [{ glavni: "desc" }, { created_at: "asc" }], take: 1 } } },
      kupac: true
    }
  });
  if (!invoice) notFound();
  const permissionModule = invoice.sales_channel === "POS" ? "pos" : "robno";
  if (!(await hasAllPermissions(user, [
    { firmaId: invoice.firma_id, modul: permissionModule, akcija: "view" },
    { firmaId: invoice.firma_id, modul: permissionModule, akcija: "export" }
  ]))) notFound();

  const bank = invoice.firma.bankovni_racuni[0];
  const issuer = invoiceParty(invoice.issuer_snapshot, {
    naziv: invoice.firma.naziv, skraceniNaziv: invoice.firma.skraceni_naziv, pib: invoice.firma.pib,
    pdvBroj: invoice.firma.pdv_broj, adresa: invoice.firma.adresa, grad: invoice.firma.grad,
    drzava: invoice.firma.drzava, telefon: invoice.firma.telefon, email: invoice.firma.email,
    webSajt: invoice.firma.web_sajt, banka: bank?.naziv_banke, ziroRacun: bank?.broj_racuna
  });
  const buyer = invoiceParty(invoice.buyer_snapshot, {
    naziv: invoice.kupac.naziv, pib: invoice.kupac.pib, pdvBroj: invoice.kupac.pdv_broj,
    adresa: invoice.kupac.adresa, grad: invoice.kupac.grad, drzava: invoice.kupac.drzava,
    telefon: invoice.kupac.telefon, email: invoice.kupac.email
  });

  return <main className="print-page invoice-print-page">
    <div className="print-toolbar">
      <Link className="print-button print-back-button" href={invoice.sales_channel === "POS" ? "/agencija/pos/racuni" : `/agencija/robno/izlazne-fakture/${invoice.id}`}>Nazad / Back</Link>
      <PrintButton label="Štampaj fakturu / Print invoice" />
    </div>
    {await outgoingInvoiceDocument(invoice, issuer, buyer)}
  </main>;
}
