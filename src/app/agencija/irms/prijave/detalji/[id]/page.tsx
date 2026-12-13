import Link from "next/link";
import { notFound } from "next/navigation";
import { getIrmsDocument } from "@/lib/irms-document";
import { irmsCategories, irmsCategoryForType } from "@/lib/irms-categories";

export const dynamic = "force-dynamic";

export default async function IrmsReturnDetail({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ firma_id?: string }>;
}) {
  const { id } = await params, query = await searchParams;
  const context = await getIrmsDocument(id, query.firma_id ?? "").catch(() => null);
  if (!context) notFound();
  const { row, firm } = context;
  const category = irmsCategories.find(c => c.key === irmsCategoryForType(row.type))!;
  const pdfUrl = `/agencija/irms/prijave/detalji/${row.id}/pdf?firma_id=${firm.id}`;
  return <div className="admin-stack">
    <header className="admin-header"><div><p className="eyebrow">IRMS · Poreske prijave</p><h1>{row.number}</h1><p className="muted-text">{firm.naziv} · PIB {firm.pib}</p></div></header>
    <section className="admin-panel admin-stack">
      <div className="admin-actions"><Link className="table-button" href={category.href}>Nazad na {category.label}</Link><a className="primary-button" href={`${pdfUrl}&download=1`} download={`IRMS-${firm.pib}-${row.id}.pdf`}>Preuzmi PDF</a></div>
      <dl><dt>Vrsta prijave</dt><dd>{row.type}</dd><dt>Period</dt><dd>{row.period || "—"}</dd><dt>Tip</dt><dd>{row.model || "—"}</dd><dt>Status pri posljednjem preuzimanju</dt><dd>{row.status}</dd></dl>
      <p className="muted-text">Originalni PDF se učitava direktno iz IRMS-a vašim sačuvanim sertifikatom. Ako portal nije dostupan ili prijava nema PDF, pregled će prikazati poruku.</p>
      <iframe title={`PDF prijave ${row.number}`} src={pdfUrl} style={{ width: "100%", height: "80vh", minHeight: 500, border: "1px solid var(--border-color, #d4dce8)", borderRadius: 8 }} />
    </section>
  </div>;
}
