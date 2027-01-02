import { notFound } from "next/navigation";
import { requireAnyRole } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { PrintButton } from "@/components/PrintButton";
import type { TravelData } from "@/lib/travel-orders";

export default async function CashSlip({ params }: { params: Promise<{ id: string; isplata: string }> }) {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const { id, isplata } = await params;
  if (!user.agencija_id || ![id, isplata].every((x) => /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(x)))
    notFound();
  const r = await prisma.putnaIsplata.findFirst({
    where: {
      id: isplata,
      agencija_id: user.agencija_id,
      putni_nalog_id: id,
      blagajna: true,
      is_deleted: false,
      firma: {
        agencija_id: user.agencija_id,
        aktivan: true,
        is_deleted: false,
        ...(user.rola === "admin_agencije" ? {} : { korisnici: { some: { korisnik_id: user.id, is_deleted: false } } }),
      },
      putni_nalog: { is_deleted: false, agencija_id: user.agencija_id },
      nalog: {
        status: "POSTED",
        is_deleted: false,
        source_module: "PUTNI_NALOZI",
        source_type: "TRAVEL_CASH",
        izvorni_dokument_id: id,
      },
    },
    include: {
      putni_nalog: true,
      nalog: { include: { stavke: { include: { firma_konto: true }, orderBy: { redni_broj: "asc" } } } },
    },
  });
  if (
    !r?.nalog ||
    r.firma_id !== r.nalog.firma_id ||
    r.firma_id !== r.putni_nalog.firma_id ||
    !(await hasPermission(user, { firmaId: r.firma_id, modul: "putni_nalozi", akcija: "view" }))
  )
    notFound();
  const d = r.putni_nalog.podaci as unknown as TravelData;
  const refund = r.iznos.isNegative();
  return (
    <main style={{ maxWidth: "175mm", margin: "12mm auto", fontFamily: "Arial,sans-serif", color: "#111" }}>
      <style>{"@media print { .slip-print {display:none} }"}</style>
      <div className="slip-print">
        <PrintButton />
      </div>
      <p>{d.firma}</p>
      <h1>
        {refund ? "Uplatnica" : "Isplatnica"} · {r.nalog.sifra}
      </h1>
      <p>
        Datum {r.datum.toLocaleDateString("sr-Latn-ME", { timeZone: "UTC" })} · Putni nalog {r.putni_nalog.broj}
      </p>
      <p>
        {refund ? "Uplatilac" : "Primalac"} · <strong>{d.radnik}</strong>
      </p>
      <p>
        {refund
          ? "Povrat viška akontacije"
          : r.vrsta === "AKONTACIJA"
            ? "Akontacija za službeni put"
            : "Isplata po obračunu službenog puta"}{" "}
        · {d.odrediste}
      </p>
      <p>{d.svrha}</p>
      <h2>{r.iznos.abs().toFixed(2).replace(".", ",")} EUR</h2>
      <p>{r.nalog.stavke.map((l) => (l.duguje.gt(0) ? "Duguje " : "Potražuje ") + l.firma_konto.sifra).join(" / ")}</p>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: "23mm" }}>
        {["Odobrio", "Blagajnik", refund ? "Uplatilac" : "Primalac"].map((x) => (
          <span key={x} style={{ borderTop: "1px solid", padding: "5px 20px" }}>
            {x}
          </span>
        ))}
      </div>
    </main>
  );
}
