import { notFound } from "next/navigation";
import { requireAnyRole } from "@/lib/auth";
import { requirePermissionForUser } from "@/lib/permissions";
import { readWorkContext } from "@/lib/work-context";
import { prisma } from "@/lib/prisma";
import { fixedAssetCentsMoney as money } from "@/lib/fixed-assets";
import { PrintButton } from "@/components/PrintButton";
import type { DisposalRecord } from "@/lib/fixed-assets-disposal";
export default async function RecordPrint({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]),
    ctx = await readWorkContext(),
    { id } = await params;
  if (!user.agencija_id || !ctx.firmaId || !ctx.poslovnaGodinaId) notFound();
  await requirePermissionForUser(user, { firmaId: ctx.firmaId, modul: "osnovna_sredstva", akcija: "view" });
  const d = await prisma.osIsknjizenje.findFirst({
    where: { id, agencija_id: user.agencija_id, firma_id: ctx.firmaId, poslovna_godina_id: ctx.poslovnaGodinaId },
    select: {
      datum: true,
      snapshot: true,
      ponisteno_at: true,
      nalog: { select: { sifra: true } },
      firma: { select: { naziv: true, pib: true } },
      storno: { select: { sifra: true } },
    },
  });
  if (!d) notFound();
  const r = d.snapshot as unknown as DisposalRecord;
  return (
    <main className="print-page">
      <PrintButton />
      <h1>Zapisnik o {r.invoice ? "prodaji i isknjiženju" : "rashodovanju"} osnovnih sredstava</h1>
      {d.ponisteno_at && <h2>PONIŠTENO · {d.storno?.sifra}</h2>}
      <h2>
        {d.firma.naziv} · PIB {d.firma.pib}
      </h2>
      <p>
        {d.datum.toLocaleDateString("sr-Latn-ME", { timeZone: "UTC" })} · Nalog {d.nalog.sifra}
      </p>
      {r.invoice ? (
        <p>
          Faktura {r.invoice} · Kupac {r.customer}
        </p>
      ) : (
        <p>Razlog rashodovanja · {r.reason}</p>
      )}
      <table>
        <thead>
          <tr>
            <th>Inventarski broj i naziv</th>
            <th>Nabavna</th>
            <th>Ispravka</th>
            <th>Neotpisano</th>
            <th>Prodajna bez PDV-a</th>
            <th>Dobitak / gubitak</th>
          </tr>
        </thead>
        <tbody>
          {r.cards.map((c) => (
            <tr key={c.id}>
              <td>{c.label}</td>
              {[c.gross, c.correction, c.gross - c.correction, c.price, c.result].map((v, i) => (
                <td key={i}>{money(v)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Ukupno dobitak {money(r.cards.reduce((s, c) => s + Math.max(0, c.result), 0))} € · Ukupno gubitak{" "}
        {money(r.cards.reduce((s, c) => s + Math.max(0, -c.result), 0))} €
      </p>
      {r.hasFile && <a href={"/stampa/osnovna-sredstva/isknjizenje/" + id + "/ugovor"}>Preuzmi ugovor</a>}
      {r.committee && (
        <>
          <h3>Članovi komisije</h3>
          {r.committee
            .split("\n")
            .filter((x) => x.trim())
            .map((x, i) => (
              <p key={i}>
                {i + 1}. {x} ____________________
              </p>
            ))}
        </>
      )}
      <p style={{ marginTop: 48 }}>Odgovorno lice ___________________________</p>
    </main>
  );
}
