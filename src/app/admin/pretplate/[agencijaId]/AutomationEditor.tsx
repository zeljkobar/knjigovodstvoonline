"use client";

import { Fragment, useState, type ReactNode } from "react";
import type { VrstaPretplate } from "@prisma/client";
import type { Automation } from "@/lib/automation-policy";
import { chargeTotals, euroCents, seatAmount, type Charge } from "@/lib/automation-pricing";
import { serviceNames } from "@/lib/subscription-catalog";
import { kinds, periodLabels } from "@/lib/agency-subscription-policy";
import { Decision, type Target } from "./Forms";
import css from "../catalog.module.css";
import styles from "./subscription.module.css";

type Row = {
  code: Automation; included: number | null; dedicated: number; usage: ReactNode;
  sharedUsed: number | null; sharedSelected: number | null; quantity: number | null; previous: string;
  editable: boolean; kind: VrstaPretplate; unit: number;
} & Pick<Charge, "period" | "vat">;

export function AutomationEditor({ rows, target, fixed }: { rows: Row[]; target: Target; fixed: Charge[] }) {
  const [draft, setDraft] = useState<Partial<Record<Automation, number>>>({});
  const lines = rows.map(row => {
    const qty = draft[row.code] ?? row.quantity;
    const shared = qty === null || row.included === null ? null : row.included + qty;
    const amount = seatAmount(row.unit, qty, row.kind);
    return { ...row, qty, shared, amount };
  });
  const changed = lines.filter(row => row.qty !== row.quantity);
  const charges = lines.filter(row => row.qty !== 0);
  return <>
    <p>Dugmad − i + mijenjaju samo dodatna mjesta. Jedno mjesto pokriva jednu firmu. Za cijenu, period ili GRATIS otvorite <a href="#stavke">stavke</a>.</p>
    <div className={css.scroll}><table className={styles.quotas}>
      <thead><tr><th>Automatizacija</th><th>Osnovna<br/>kvota</th><th>Dodatna mjesta</th>
        <th>Za pojedine<br/>firme</th><th>Ukupno<br/>mjesta</th><th>Iskorišćeno<br/>sada</th>
        <th>Po mjestu</th><th>Doplata</th></tr></thead>
      <tbody>{lines.map(row => {
        const { code, qty, shared, sharedUsed, unit, kind } = row;
        const label = serviceNames[code];
        const max = kind === "REDOVNA" && unit ? Math.min(2147483647, Math.floor(99999999999999 / unit)) : 2147483647;
        const step = (by: number) => setDraft(prev => ({ ...prev, [code]: (prev[code] ?? row.quantity ?? 0) + by }));
        return <tr key={code}>
          <th scope="row">{label}{row.quantity !== qty && <small>Ranije dodatnih mjesta · {row.quantity}</small>}</th>
          <td>{row.included ?? "Bez limita"}</td>
          <td>{row.editable && qty !== null ? <div className={styles.stepper}>
            <button className={css.secondary} type="button" aria-label={"Oduzmi mjesto · " + label}
              disabled={qty === 0} onClick={() => step(-1)}>−</button>
            <output aria-label={"Dodatna mjesta · " + label}>{qty}</output>
            <button className={css.secondary} type="button" aria-label={"Dodaj mjesto · " + label}
              disabled={qty >= max || row.included === null} onClick={() => step(1)}>+</button>
          </div> : <>{qty ?? "Bez limita"}<small><a href="#stavke">Uredi u stavkama</a></small></>}</td>
          <td>{row.dedicated}</td>
          <td><b>{shared === null ? "Bez limita" : shared + row.dedicated}</b>
            {shared !== null && sharedUsed !== null && <small>{shared < sharedUsed
              ? "Na čekanje · " + (sharedUsed - shared) : "Slobodno · " + Math.max(0, shared - (row.sharedSelected ?? 0))}</small>}</td>
          <td>{row.usage}</td>
          <td>{euroCents(unit)}<small>{qty === null ? "Paušalno" : periodLabels[row.period]}</small></td>
          <td><strong>{euroCents(row.amount)}</strong>
            {kind !== "REDOVNA" && <small>{kinds[kind]}</small>}
            <small>{row.vat ? "sa PDV-om" : "bez PDV-a"}</small></td>
        </tr>;
      })}</tbody>
    </table></div>
    <div className={styles.totals} aria-live="polite">
      <div>Dodatna mjesta{(charges.length ? chargeTotals(charges) : ["0,00 €"]).map(text => <strong key={text}>{text}</strong>)}</div>
      <div>Paket i automatizacije{chargeTotals([...fixed, ...charges]).map(text => <strong key={text}>{text}</strong>)}</div>
    </div>
    {changed.length > 0 && <>
      <p>Pri smanjenju kvote prednost imaju ranije dodjele. Postavke firmi ostaju sačuvane.</p>
      <Decision key={changed.map(r => r.code + r.qty).join("-")} target={target} operation="seats" label="Pregledaj izmjene mjesta">
        {changed.map(row => <Fragment key={row.code}>
          <input type="hidden" name={row.code} value={row.qty!}/>
          <input type="hidden" name={row.code + "_previous"} value={row.previous}/>
        </Fragment>)}
        <div><button className={css.secondary} type="button" onClick={() => setDraft({})}>Vrati početne količine</button></div>
      </Decision>
    </>}
  </>;
}
