import { financialRates, financialRows, money, changeTotals } from "@/lib/inventory-price-adjustment";

export function SummaryInputs({ payer, data }: { payer: boolean; data?: unknown }) {
  const rows = financialRows(data);
  return (
    <div className="form-wide table-wrap">
      <p className="muted-text">
        {payer
          ? "Unesite ukupnu promjenu maloprodajne vrijednosti sa ukalkulisanim PDV-om po stopi."
          : "Unesite ukupnu promjenu maloprodajne vrijednosti bez PDV-a."}{" "}
        Oba iznosa unosite bez predznaka. Sniženje se knjiži u minusu.
      </p>
      <table className="admin-table">
        <thead>
          <tr>
            <th>Stopa</th>
            <th>Povećanje (€)</th>
            <th>Sniženje (€)</th>
          </tr>
        </thead>
        <tbody>
          {(payer ? financialRates : [0]).map((rate) => (
            <tr key={rate}>
              <th>{payer ? rate + " %" : "Bez PDV-a"}</th>
              {["plus", "minus"].map((side) => {
                const value = rows.find(
                  (r) => r.rate === rate && r.retail < BigInt(0) === (side === "minus"),
                )?.retail;
                return (
                  <td key={side}>
                    <input
                      aria-label={(side === "plus" ? "Povećanje " : "Sniženje ") + rate + " %"}
                      name={side + "_" + rate}
                      inputMode="decimal"
                      placeholder="0,00"
                      defaultValue={value ? money(value).replace("-", "").replace(".", ",") : ""}
                    />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function SummaryTable({ data, print = false }: { data: unknown; print?: boolean }) {
  const rows = financialRows(data);
  const totals = changeTotals(rows);
  const format = (n: bigint) => money(n).replace(".", ",");
  return (
    <table className={print ? "calculation-print-table" : "admin-table"}>
      <thead>
        <tr>
          <th>Stopa</th>
          <th>Promjena MP (€)</th>
          <th>RUC (€)</th>
          <th>Ukalkulisani PDV (€)</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i}>
            <td>{row.rate} %</td>
            <td>{format(row.retail)}</td>
            <td>{format(row.margin)}</td>
            <td>{format(row.vat)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th>Ukupno</th>
          <td>{format(totals.retail)}</td>
          <td>{format(totals.margin)}</td>
          <td>{format(totals.vat)}</td>
        </tr>
      </tfoot>
    </table>
  );
}
