import type { OtpisRobe, StavkaOtpisaRobe } from "@prisma/client";
import { cents } from "@/lib/count-values";
import { decimalToScaled } from "@/lib/inventory-calculation";
import {
  writeResult,
  treatments,
  type Treatment,
  type WriteResult,
  type WriteSummary,
} from "@/lib/write-off-values";
import { inventoryWriteOffReasonLabel } from "@/lib/inventory-write-off";
const fmt = (v: string) => v.replace(".", ",");
export function Result({ doc }: { doc: OtpisRobe & { stavke?: StavkaOtpisaRobe[] } }) {
  const summary = doc.zbirni as WriteSummary | null;
  const mode = doc.pdv_tretman as Treatment | null;
  let result = (doc.snimak as { result: WriteResult } | null)?.result ?? summary?.result;
  let issue = "";
  if (!result && mode && doc.status === "DRAFT" && doc.stavke?.length) {
    try {
      result = writeResult(
        doc.stavke.map((l) => {
          const snap = l.snimak as { rate: number; mode: Treatment } | null;
          if (!snap || snap.mode !== mode) throw Error("Osvježite stavke i provjerite oporezive količine.");
          const total = decimalToScaled(l.kolicina, 3);
          return {
            short: true,
            rate: snap.rate,
            total,
            taxable:
              mode === "PARTIAL"
                ? decimalToScaled(l.oporeziva_kolicina ?? 0, 3)
                : mode === "FULL" && snap.rate
                  ? total
                  : BigInt(0),
            cost: cents(l.nabavna_vrijednost),
            gross: cents(l.maloprodajna_vrijednost),
            margin: cents(l.razlika_u_cijeni),
            included: cents(l.ukalkulisani_pdv),
          };
        }),
        mode,
      );
    } catch (e) {
      issue = (e as Error).message;
    }
  }
  return (
    <>
      <p>
        Zapisnik {doc.broj_zapisnika || doc.interni_broj} · {inventoryWriteOffReasonLabel(doc.razlog)}{" "}
        {doc.opis_razloga} {mode && " · " + treatments[mode]}
      </p>
      {doc.osnov_izuzeca && <p>Osnov izuzeća · {doc.osnov_izuzeca}</p>}
      {summary && (
        <p>
          {summary.mp ? "Maloprodaja · Prosječna stopa RUC-a " + fmt(summary.percent!) + "%" : "Veleprodaja"} ·{" "}
          {summary.amounts
            .map(
              (a) =>
                a.rate +
                "% · " +
                fmt(a.amount) +
                " €" +
                (mode === "PARTIAL" ? " (oporezivo " + fmt(a.taxable) + " €)" : ""),
            )
            .join(" / ")}
        </p>
      )}
      {issue && <p className="admin-message">{issue}</p>}
      {result && (
        <>
          <table className="admin-table calculation-print-table">
            <thead>
              <tr>
                {["Nabavna", "Neoporezivo", "Osnovica PDV-a", "Izlazni PDV", "Trošak firme"].map((x) => (
                  <th key={x}>{x} (€)</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                {[result.cost, result.excluded, result.taxable, result.tax, result.expense].map((x, i) => (
                  <td key={i}>{fmt(x)}</td>
                ))}
              </tr>
            </tbody>
          </table>
          {!!cents(result.gross) && (
            <p>
              MP vrijednost {fmt(result.gross)} € · RUC {fmt(result.margin)} € · Ukalkulisani PDV{" "}
              {fmt(result.included)} €
            </p>
          )}
          {result.taxes.map((t) => (
            <p key={t.stopa}>
              KIF · {t.stopa}% · Osnovica {fmt(t.osnovica)} € · Izlazni PDV {fmt(t.pdv)} €
            </p>
          ))}
        </>
      )}
    </>
  );
}
export function Commission({ members }: { members: string[] }) {
  return (
    <section style={{ marginTop: "7mm" }}>
      <h3>Članovi komisije i potpisi</h3>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: "6mm" }}>
        {(members.length ? members : ["", "", ""]).map((name, i) => (
          <div key={i} style={{ breakInside: "avoid", paddingTop: "11mm", overflowWrap: "anywhere" }}>
            <div style={{ borderTop: "1px solid", paddingTop: "2mm" }}>
              {i === 0 ? "Predsjednik komisije" : "Član komisije"}
            </div>
            <strong>{name}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}
