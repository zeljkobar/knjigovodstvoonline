import type { Prisma } from "@prisma/client";
import { countRates, type CountSummary, type countResult, cents } from "@/lib/count-values";
import { money } from "@/lib/inventory-transfer";
export function Exception({ reason }: { reason?: string | null }) {
  return (
    <>
      <label className="form-wide">
        <input type="checkbox" name="bez_pdv" value="1" defaultChecked={!!reason} /> Izuzmi manjak iz obračuna
        izlaznog PDV-a
      </label>
      <label className="form-wide">
        Razlog izuzeća (obavezan kod izuzeća)
        <input name="razlog_pdv" maxLength={300} defaultValue={reason ?? ""} />
      </label>
    </>
  );
}
export function SummaryInputs({
  data,
  payer,
  reason,
}: {
  data?: Prisma.JsonValue;
  payer: boolean;
  reason?: string | null;
}) {
  const form = data as CountSummary | null;
  return (
    <>
      <label>
        Vrsta prodaje
        <select name="tip" defaultValue={form?.mp === false ? "VP" : "MP"}>
          <option value="MP">Maloprodaja</option>
          <option value="VP">Veleprodaja</option>
        </select>
      </label>
      <p className="admin-hint form-wide">
        Unesite samo utvrđenu razliku. Za MP unesite vrijednost po maloprodajnim cijenama sa uključenim PDV-om, za
        VP nabavnu vrijednost. Unesite pozitivne iznose u odgovarajuću kolonu.
      </p>
      <div className="form-wide table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Stopa</th>
              <th>Manjak (€)</th>
              <th>Višak (€)</th>
            </tr>
          </thead>
          <tbody>
            {(payer ? countRates : [0]).map((rate) => (
              <tr key={rate}>
                <td>{payer ? rate + "%" : "Van PDV-a"}</td>
                {[true, false].map((short) => (
                  <td key={String(short)}>
                    <input
                      name={(short ? "manjak_" : "visak_") + rate}
                      aria-label={(short ? "Manjak " : "Višak ") + rate + "%"}
                      inputMode="decimal"
                      placeholder="0,00"
                      defaultValue={form?.amounts.find((a) => a.short === short && a.rate === rate)?.amount}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {payer && <Exception reason={reason} />}
    </>
  );
}
export function Result({ result }: { result: ReturnType<typeof countResult> }) {
  const tax = result.taxes.reduce((s, t) => s + cents(t.pdv), BigInt(0));
  return (
    <>
      <table className="admin-table calculation-print-table">
        <thead>
          <tr>
            {["Razlika", "Nabavna", "MP", "RUC", "Ukalkulisani PDV", "Izlazni PDV", "Trošak / prihod"].map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[result.shortage, result.surplus].map(
            (r, i) =>
              cents(r.cost) !== BigInt(0) && (
                <tr key={i}>
                  <td>{i ? "Višak" : "Manjak"}</td>
                  {[
                    r.cost,
                    r.gross,
                    r.margin,
                    r.included,
                    i ? "0.00" : money(tax),
                    i ? r.cost : money(cents(r.cost) + tax),
                  ].map((v, k) => (
                    <td key={k}>{v.replace(".", ",")}</td>
                  ))}
                </tr>
              ),
          )}
        </tbody>
      </table>
      {result.taxes.map((t) => (
        <p key={t.stopa}>
          KIF · {t.stopa}% · Osnovica {t.osnovica.replace(".", ",")} € · Izlazni PDV {t.pdv.replace(".", ",")} €
        </p>
      ))}
    </>
  );
}
export function SummaryTable({ data }: { data: Prisma.JsonValue }) {
  const c = data as CountSummary;
  return (
    <>
      <p>
        {c.mp ? "Maloprodaja · Prosječna stopa RUC-a " + c.percent.replace(".", ",") : "Veleprodaja"} ·{" "}
        {c.amounts
          .map((a) => (a.short ? "Manjak " : "Višak ") + a.rate + "% · " + a.amount.replace(".", ",") + " €")
          .join(" / ")}
      </p>
      <Result result={c.result} />
    </>
  );
}
