import { notFound } from "next/navigation";
import { PrintButton } from "@/components/PrintButton";
import { SummaryTable } from "@/app/agencija/robno/popis/summary";
import { requireAnyRole } from "@/lib/auth";
import { hasAllPermissions } from "@/lib/permissions";
import { readWorkContext } from "@/lib/work-context";
import { prisma } from "@/lib/prisma";
import { inventoryCountStatusLabel } from "@/lib/inventory-count";
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const { firmaId, poslovnaGodinaId } = await readWorkContext();
  if (
    !firmaId ||
    !poslovnaGodinaId ||
    !user.agencija_id ||
    !(await hasAllPermissions(user, [
      { firmaId, modul: "zavrsni_racun", akcija: "manage" },
      { firmaId, modul: "nalozi", akcija: "view" },
      { firmaId, modul: "nalozi", akcija: "export" },
    ]))
  )
    notFound();
  const doc = await prisma.popisRobe.findFirst({
    where: {
      id: (await params).id,
      agencija_id: user.agencija_id,
      firma_id: firmaId,
      poslovna_godina_id: poslovnaGodinaId,
      is_deleted: false,
      magacin_id: null,
    },
    include: { firma: { select: { naziv: true, pib: true } }, nalog: { select: { sifra: true } } },
  });
  if (!doc?.zbirni) notFound();
  return (
    <main className="print-page">
      <div className="print-toolbar">
        <PrintButton label="Štampaj popis" />
      </div>
      <article className="calculation-print">
        <header>
          <strong>
            {doc.firma.naziv} · PIB {doc.firma.pib}
          </strong>
          <h2>Zbirni finansijski popis {doc.interni_broj}</h2>
          <p>
            {doc.datum.toLocaleDateString("sr-Latn-ME")} · {inventoryCountStatusLabel(doc.status)} ·{" "}
            {doc.nalog?.sifra}
          </p>
        </header>
        <SummaryTable data={doc.zbirni} />
        <p>{doc.napomena}</p>
        {doc.bez_pdv_razlog && <p>Izuzeće od PDV-a · {doc.bez_pdv_razlog}</p>}
      </article>
    </main>
  );
}
