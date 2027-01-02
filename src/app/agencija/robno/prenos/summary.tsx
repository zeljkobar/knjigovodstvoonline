import { financialValue, money, transferRates, type FinancialTransfer } from "@/lib/inventory-transfer";
import type { Prisma } from "@prisma/client";
export function SummaryInputs({ data, payer }: { data?: Prisma.JsonValue; payer: boolean }) {
  const form = data as FinancialTransfer | null;
  return (
    <>
      <label>
        Smjer prenosa
        <select name="smjer" defaultValue={form?.smjer}>
          <option value="VP_MP">Veleprodaja → Maloprodaja</option>
          <option value="MP_VP">Maloprodaja → Veleprodaja (crveni storno)</option>
        </select>
      </label>
      <label>
        Ukupna nabavna vrijednost (€)
        <input required name="nabavna" inputMode="decimal" defaultValue={form?.nabavna} />
      </label>
      <p className="admin-hint form-wide">
        Za oba smjera unesite pozitivne iznose. Upišite samo vrijednosti prenesene robe, bez artikala i magacina.
      </p>
      {(payer ? transferRates : [0]).map((r) => (
        <label key={r}>
          {payer ? "MP sa PDV-om · " + r + "% (€)" : "Maloprodajna vrijednost (€)"}
          <input
            inputMode="decimal"
            placeholder="0,00"
            name={"mp_" + r}
            defaultValue={form?.stope.find((s) => s.stopa === r)?.iznos}
          />
        </label>
      ))}
    </>
  );
}
export function SummaryTable({ data }: { data: Prisma.JsonValue }) {
  const form = data as FinancialTransfer;
  const v = financialValue(form),
    forward = form.smjer === "VP_MP";
  const display = (n: bigint) => money(forward ? n : -n).replace(".", ",");
  return (
    <>
      <p>
        <strong>{forward ? "VP → MP" : "MP → VP · crveni storno"}</strong> ·{" "}
        {form.stope.map((r) => r.stopa + "% · " + r.iznos.replace(".", ",") + " €").join(" / ")}
      </p>
      <table className="admin-table calculation-print-table">
        <thead>
          <tr>
            <th>Roba u MP (D)</th>
            <th>Roba u VP (P)</th>
            <th>Razlika u cijeni (P)</th>
            {v.vat !== BigInt(0) && <th>Ukalkulisani PDV (P)</th>}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>{display(v.gross)}</td>
            <td>{display(v.cost)}</td>
            <td>{display(v.margin)}</td>
            {v.vat !== BigInt(0) && <td>{display(v.vat)}</td>}
          </tr>
        </tbody>
      </table>
    </>
  );
}
