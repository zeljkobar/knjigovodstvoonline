"use client";
import { useState } from "react";
import { countRates } from "@/lib/count-values";
import { treatments, type WriteSummary } from "@/lib/write-off-values";
type Props = {
  payer: boolean;
  mode?: string | null;
  basis?: string | null;
  members?: string[];
  number?: string | null;
  financial?: boolean;
  summary?: WriteSummary;
};
export function Fields({ payer, mode, basis, members, number, financial, summary }: Props) {
  const [choice, setChoice] = useState(payer ? (mode ?? "") : "NONE");
  const [type, setType] = useState(summary?.mp === false ? "VP" : "MP");
  const partial = choice === "PARTIAL";
  return (
    <>
      <label>
        Broj zapisnika
        <input
          name="broj_zapisnika"
          maxLength={80}
          placeholder="Podrazumijeva se broj OTP"
          defaultValue={number ?? ""}
        />
      </label>
      <label className="form-wide">
        Članovi komisije
        <textarea
          rows={3}
          name="komisija"
          placeholder="Svaki član u posebnom redu, prvo predsjednik komisije"
          defaultValue={members?.join("\n") ?? ""}
        />
      </label>
      {payer ? (
        <label>
          PDV tretman
          <select required name="pdv_tretman" value={choice} onChange={(e) => setChoice(e.target.value)}>
            <option value="">Izaberite tretman</option>
            {Object.entries(treatments).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p>Firma je van sistema PDV-a.</p>
      )}
      {payer && (choice === "NONE" || partial) && (
        <label>
          Osnov za neoporezivi dio
          <input
            name="osnov_izuzeca"
            required
            minLength={5}
            maxLength={300}
            defaultValue={basis ?? ""}
            placeholder="Normativ ili druga isprava"
          />
        </label>
      )}
      {mode && choice !== mode && !financial && (
        <p className="admin-hint form-wide">
          Promjena tretmana briše prethodne oporezive količine. Poslije čuvanja provjerite i osvježite stavke.
        </p>
      )}
      {financial && (
        <>
          <label>
            Vrsta zaliha
            <select name="tip" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="MP">Maloprodaja</option>
              <option value="VP">Veleprodaja</option>
            </select>
          </label>
          <p className="admin-hint form-wide">
            {type === "MP"
              ? "Unesite maloprodajne vrijednosti. Program izdvaja ukalkulisani PDV i prosječni RUC."
              : "Unesite nabavne vrijednosti."}{" "}
            {partial && "Oporezivi dio je uključen u ukupan iznos. Za potpuno neoporezivu stavku unesite 0."}
          </p>
          <div className="form-wide table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Stopa robe</th>
                  <th>Ukupan otpis (€)</th>
                  {partial && <th>Od toga oporezivo (€)</th>}
                </tr>
              </thead>
              <tbody>
                {(payer ? countRates : [0]).map((rate) => {
                  const row = summary?.amounts.find((r) => r.rate === rate);
                  return (
                    <tr key={rate}>
                      <td>{rate}%</td>
                      <td>
                        <input
                          name={"iznos_" + rate}
                          aria-label={"Ukupan otpis " + rate + "%"}
                          inputMode="decimal"
                          defaultValue={row?.amount}
                        />
                      </td>
                      {partial && (
                        <td>
                          {rate ? (
                            <input
                              name={"oporezivo_" + rate}
                              aria-label={"Oporezivi dio " + rate + "%"}
                              inputMode="decimal"
                              defaultValue={row?.taxable}
                            />
                          ) : (
                            "—"
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
