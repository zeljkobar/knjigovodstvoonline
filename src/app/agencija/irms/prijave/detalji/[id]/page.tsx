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
  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <p className="eyebrow">IRMS · Poreske prijave</p>
          <h1>{row.number}</h1>
          <p>{firm.naziv} · PIB {firm.pib}</p>
        </div>
        <div className="header-actions">
          <Link className="table-button" href={category.href}>Nazad na {category.label}</Link>
          <a className="primary-button" href={`${pdfUrl}&download=1`} download={`IRMS-${firm.pib}-${row.id}.pdf`}>Preuzmi PDF</a>
        </div>
      </header>
      <dl className="admin-card irms-details">
        <div><dt>Vrsta prijave</dt><dd>{row.type}</dd></div>
        <div><dt>Period</dt><dd>{row.period || "—"}</dd></div>
        <div><dt>Tip</dt><dd>{row.model || "—"}</dd></div>
        <div><dt>Status pri posljednjem preuzimanju</dt><dd>{row.status}</dd></div>
      </dl>
      <section className="admin-card">
        <h2>Originalna prijava</h2>
        <p>PDF se učitava iz IRMS-a vašim sertifikatom. Ako portal nije dostupan ili prijava nema PDF, u pregledu će se prikazati poruka.</p>
        <iframe title={`PDF prijave ${row.number}`} src={pdfUrl} />
      </section>
    </div>
  );
}
