"use client";

import { useState, type ReactNode } from "react";
import type { PeriodPretplate, VrstaPretplate } from "@prisma/client";
import { kinds, periodLabels } from "@/lib/agency-subscription-policy";
import { licenseEnd, licenseRate } from "@/lib/fiscal-license-policy";
import { dayKey } from "@/lib/subscription-catalog";
import { Amount, Decision } from "../[agencijaId]/Forms";
import css from "../catalog.module.css";

export type LicenseView = {
  id: string; version: string; kind: VrstaPretplate; period: PeriodPretplate; start: string; end?: string;
  regular: string; price: string; vat: boolean; payer: string; restricted: boolean; note: string;
};

export function LicenseForm({ agency, firm, register, position, direct, old, today }: {
  agency: string; firm: string; register?: string; position: number; direct: boolean; old?: LicenseView; today: string
}) {
  const [period, setPeriod] = useState<PeriodPretplate>(old?.period ?? "MJESECNI");
  const [kind, setKind] = useState<VrstaPretplate>(old?.kind ?? "REDOVNA");
  const first = old && old.start > today ? old.start : today;
  const [start, setStart] = useState(first);
  const rate = licenseRate(position, period);
  const same = old?.period === period;
  const action = (name: string, label: string, children?: ReactNode) =>
    <Decision operation="license" label={label} target={{ agency, version: old?.version }}>
      <input type="hidden" name="action" value={name}/>
      <input type="hidden" name="channel" value={register ? "POS" : "OFFICE"}/>
      <input type="hidden" name="register" value={register ?? ""}/>
      <input type="hidden" name="firm" value={firm}/>
      <input type="hidden" name="license" value={old?.id ?? ""}/>
      {children}
    </Decision>;
  return <>
    {old && <div className={css.operations}>
      {old.end && action("month", "Produži mjesec")}
      {old.end && action("year", "Produži godinu")}
      {(!old.end || old.end >= today) && action("review", old.restricted ? "Ukloni ograničenje" : "Samo pregled")}
    </div>}
    <details className={css.group}><summary>{old ? "Promijeni uslove, platioca ili GRATIS" : "Aktiviraj licencu"}</summary>
      {action("save", "Pregledaj uslove", <>
        <div className={css.fields}>
          <label>Vrsta<select name="kind" value={kind} onChange={e => setKind(e.target.value as VrstaPretplate)}>
            {Object.entries(kinds).filter(([k]) => k !== "PROBNA").map(([k,v]) => <option key={k} value={k}>{v}</option>)}
          </select></label>
          <label>Platilac<select name="payer" defaultValue={direct ? "FIRMA" : old?.payer ?? "FIRMA"}>
            <option value="FIRMA">Firma direktno</option>{!direct && <option value="AGENCIJA">Agencija firme</option>}
          </select></label>
          <label>Period<select name="period" value={period} onChange={e => setPeriod(e.target.value as PeriodPretplate)}>
            {Object.entries(periodLabels).map(([k,v]) => <option key={k} value={k}>{v}</option>)}
          </select></label>
          <label>Primjena od<input type="date" name="start" min={first} required value={start} onChange={e=>setStart(e.target.value)}/></label>
          {kind === "GRATIS_TRAJNO" ? <label>Trajanje<input value="Trajno" readOnly/></label> :
            <label>Posljednji dan<input key={period + start} name="end" type="date" required min={start}
              defaultValue={same && old?.end && old.end >= start ? old.end : dayKey(licenseEnd(new Date(start || today), period))}/></label>}
          <Amount key={"rate"+period} name="regular" label="Redovna cijena" value={same ? old.regular : rate}/>
          <Amount key={"price"+period} label="Ugovorena cijena" value={same ? old.price : rate}/>
          <label className={css.check}><input type="checkbox" name="vat" defaultChecked={old?.vat}/>Sa PDV-om</label>
          <label>Napomena<input name="note" maxLength={1000} defaultValue={old?.note}/></label>
        </div>
        {period === "SEZONSKI" && <p>Unesite tačan datum završetka i ukupan dogovoreni iznos za sezonu. Prijedlog odgovara jednom mjesecu.</p>}
        {kind !== "REDOVNA" && <b>Za naplatu 0,00 €</b>}
      </>)}
    </details>
  </>;
}
