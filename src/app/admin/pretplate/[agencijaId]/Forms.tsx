"use client";

import { AdminCode } from "@/components/account-security/AdminCode";
import { startTransition, useActionState, useState, type ReactNode } from "react";
import type { VrstaPretplate } from "@prisma/client";
import { contractServices as serviceNames, extraNames, isAutomation } from "@/lib/automation-policy";
import { dayKey } from "@/lib/subscription-catalog";
import { initialEnd, kinds, shiftDays, trialServices } from "@/lib/agency-subscription-policy";
import { changeSubscription } from "./actions";
import css from "../catalog.module.css";
import styles from "./subscription.module.css";

export type Target = { agency: string; contract?: string; version?: string; overview?: string };
type Firm = { id: string; naziv: string };

export function Decision({ target, operation, label, children }: {
  target: Target; operation: string; label: string; children?: ReactNode
}) {
  const [state, submit, pending] = useActionState(changeSubscription, {});
  const [dirty, setDirty] = useState(false);
  const confirm = state.token && !dirty;
  // Keep edited controls intact between the preview and confirmation requests.
  return <form method="post" className={css.form} inert={pending} onChange={event => { if (event.target.getAttribute("name") !== "admin_otp") setDirty(true); }}
    onSubmit={event => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      values.set("intent", confirm ? "confirm" : "preview");
      setDirty(false);
      startTransition(() => submit(values));
    }}>
    <input type="hidden" name="agency" value={target.agency}/>
    <input type="hidden" name="contract" value={target.contract ?? ""}/>
    <input type="hidden" name="version" value={target.version ?? ""}/>
    {target.overview !== undefined && <input type="hidden" name="overview" value={target.overview}/>}
    <input type="hidden" name="operation" value={operation}/>
    {children}
    {state.error && !dirty && <p role="alert" className={css.error}>{state.error}</p>}
    {confirm && <div className={styles.preview} role="status">
      <strong>Pregled prije potvrde</strong>
      {state.summary?.map((line, index) => <div key={index}>{line}</div>)}
    </div>}
    <div className={css.operations}>
      {confirm && <AdminCode />}
      <button type="submit"
        className={confirm ? css.button : css.secondary} disabled={pending}>
        {pending ? "Provjera…" : confirm ? "Potvrdi promjenu" : label}
      </button>
      {confirm && <button type="button" className={css.secondary} onClick={() => setDirty(true)}>Odustani</button>}
    </div>
  </form>;
}

export function Amount({ label, name = "price", value }: { label: string; name?: string; value: string }) {
  return <label>{label} (€)<input name={name} inputMode="decimal" pattern="[0-9]{1,12}([.,][0-9]{1,2})?"
    title="Iznos sa najviše dvije decimale" defaultValue={value.replace(".", ",")} required/></label>;
}

export function Limits({ firms, users }: { firms: number | null; users: number | null }) {
  return <>
    <label>Aktivne firme<input name="firms" type="number" min="0" defaultValue={firms ?? ""} placeholder="Bez limita"/></label>
    <label>Korisnici agencije<input name="users" type="number" min="0" defaultValue={users ?? ""} placeholder="Bez limita"/></label>
  </>;
}

function Validity({ today, kind, setKind, end, annual, trial, start, setStart }: {
  today: string; kind: VrstaPretplate; setKind: (v: VrstaPretplate) => void; end?: string;
  annual?: boolean; trial?: boolean; start: string; setStart: (v: string) => void;
}) {
  const date = new Date(start || today);
  const last = kind === "PROBNA" ? shiftDays(date, 29) : initialEnd(date, annual ? 12 : 1);
  return <>
    <label>Vrsta<select name="kind" value={kind} onChange={e => setKind(e.target.value as VrstaPretplate)}>
      {Object.entries(kinds).filter(([k]) => k !== "PROBNA" || trial).map(([key, label]) =>
        <option key={key} value={key}>{label}</option>)}
    </select></label>
    <label>Početak<input name="start" type="date" min={today} required value={start} onChange={e => setStart(e.target.value)}/></label>
    {kind === "GRATIS_TRAJNO" ? <label>Posljednji dan<input readOnly value="Trajno"/></label> :
      <label>Posljednji dan, uključivo<input key={start + kind + annual} type="date" name="end" min={start} required
        defaultValue={end && end >= start ? end : dayKey(last)}/></label>}
  </>;
}

type Offer = { code: string; id: string; name: string; from: string; active: boolean; month: string; year: string;
  vat: boolean; firms: number | null; users: number | null };

export function Assignment({ target, today, offers, firms, repeated }: {
  target: Target; today: string; offers: Offer[]; firms: Firm[]; repeated: boolean
}) {
  const [start, setStart] = useState(today);
  const [kind, setKind] = useState<VrstaPretplate>("REDOVNA");
  const [annual, setAnnual] = useState(false);
  const [selected, select] = useState("");
  const active = new Map<string, Offer>();
  for (const row of offers) if (row.from <= (start || today)) active.set(row.code, row);
  const available = [...active.values()].filter(row => row.active);
  const offer = available.find(row => row.code === selected) ?? available[0];
  const trial = kind === "PROBNA";
  return <Decision target={target} operation="assign" label={trial ? "Odobri probni rad" : kind === "REDOVNA" ? "Aktiviraj" : "Dodijeli GRATIS"}>
    <div className={css.fields}>
      <Validity {...{ today, start, setStart, kind, setKind, annual }} trial/>
      <label>Paket<select name="package" required value={offer?.code ?? ""} onChange={e => select(e.target.value)}>
        {available.map(p => <option key={p.id} value={p.code}>{p.name} · {p.code}</option>)}
      </select></label>
      <label>Obračunski period<select name="period" value={annual ? "GODISNJI" : "MJESECNI"} onChange={e => setAnnual(e.target.value === "GODISNJI")}>
        <option value="MJESECNI">Mjesečno</option><option value="GODISNJI">Godišnje</option>
      </select></label>
      {offer && <label>Redovna cijena<input readOnly value={(annual ? offer.year : offer.month).replace(".", ",") + " €"}/></label>}
    </div>
    {offer ? <div className={css.fields} key={offer.id + annual + trial}>
      <input type="hidden" name="offer" value={offer.id}/>
      <Amount label="Ugovorena cijena" value={annual ? offer.year : offer.month}/>
      <Limits firms={trial ? 5 : offer.firms} users={trial ? 3 : offer.users}/>
      <label className={css.check}><input type="checkbox" name="vat" defaultChecked={offer.vat}/>Sa PDV-om</label>
    </div> : <p>Nema paketa u ponudi za odabrani datum.</p>}
    {trial && <>
      <p>Probni rad uključuje robno poslovanje. Odabrane automatizacije traže i operativna podešavanja firme.</p>
      <div className={css.fields}>
        {firms.length ? <label>Firma za probni rad<select name="trialFirm" required>
          {firms.map(f => <option key={f.id} value={f.id}>{f.naziv}</option>)}
        </select></label> : <p>Još nema aktivne firme. Automatizacije dodijelite naknadno.</p>}
        {firms.length > 0 && trialServices.map(key => <label key={key} className={css.check}>
          <input type="checkbox" name={key} defaultChecked/>{serviceNames[key]}</label>)}
      </div>
    </>}
    {kind !== "REDOVNA" && <strong>Za naplatu 0,00 €</strong>}
    <div className={css.fields}><label>{trial && repeated ? "Razlog ponovljenog probnog rada" : "Interna napomena"}
      <input name="note" maxLength={1000} required={trial && repeated}/></label></div>
  </Decision>;
}

export function SwitchKind({ target, today, end, license, pos, firm, returning }: {
  target: Target; today: string; end?: string; license?: string; firm?: string; pos?: boolean; returning: boolean
}) {
  const [kind, setKind] = useState<VrstaPretplate>(returning ? "REDOVNA" : "GRATIS_TRAJNO");
  const [start, setStart] = useState(today);
  return <Decision target={target} operation={license ? pos ? "pos" : "office" : "switch"}
    label={kind === "REDOVNA" ? "Pređi na redovnu pretplatu" : "Dodijeli GRATIS"}>
    {license && <><input type="hidden" name="license" value={license}/><input type="hidden" name="firm" value={firm}/></>}
    <div className={css.fields}>
      <Validity {...{ today, start, setStart, kind, setKind, end }}/>
      <label>Interna napomena<input name="note" maxLength={1000}/></label>
    </div>
  </Decision>;
}

type Item = { service: string; firm: string; enabled: boolean; quota: number | null; price: string; regular: string;
  vat: boolean; annual: boolean; kind: VrstaPretplate; note: string; end?: string; start: string };

export function ItemEditor({ target, today, firms, items, trial, end }: {
  target: Target; today: string; firms: Firm[]; items: Item[]; trial: boolean; end?: string
}) {
  const [service, setService] = useState("ROBNO");
  const [firm, setFirm] = useState("");
  const [start, setStart] = useState(today);
  const matching = items.filter(item => item.service === service && item.start <= start && (!item.end || item.end >= start));
  const source = matching.find(item => item.firm === firm) ?? matching.find(item => !item.firm);
  const extra = Object.hasOwn(extraNames, service);
  const baseRate = extra && items.find(item => item.service === service.slice("DODATNO_".length) && !item.firm &&
    item.start <= start && (!item.end || item.end >= start));
  const specific = !!firm && isAutomation(service);
  return <Decision target={target} operation="item" label="Pregledaj izmjenu stavke">
    <div className={css.fields}>
      <label>Stavka<select name="service" value={service} onChange={e => { setService(e.target.value); if (Object.hasOwn(extraNames, e.target.value)) setFirm(""); }}>
        {Object.entries(serviceNames).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select></label>
      <label>Važi za<select name="firm" disabled={extra} value={firm} onChange={e => setFirm(e.target.value)}>
        <option value="">Cijelu agenciju</option>
        {firms.map(f => <option key={f.id} value={f.id}>{f.naziv}</option>)}
      </select></label>
    </div>
    {extra && <p>Kvota je broj dodatnih mjesta iznad osnovnog paketa. Cijenu unesite po mjestu. Prazna kvota znači neograničeno korišćenje uz jednu paušalnu cijenu.</p>}
    {specific && <p>Ova stavka važi samo za izabranu firmu. Uključena stavka joj daje zasebno mjesto izvan zajedničke kvote.</p>}
    <ItemFields specific={specific} rate={baseRate ? baseRate.regular : undefined} key={service + firm + source?.start} {...{ today, start, setStart, source, trial, end }}/>
  </Decision>;
}

function ItemFields({ today, start, setStart, source, trial, end, specific, rate }: {
  specific: boolean; rate?: string;
  today: string; start: string; setStart: (v: string) => void; source?: Item; trial: boolean; end?: string
}) {
  const [kind, setKind] = useState<VrstaPretplate>(source?.kind ?? "REDOVNA");
  const [enabled, setEnabled] = useState(source?.enabled ?? false);
  return <div className={css.fields}>
    <Validity {...{ today, start, setStart, trial, kind, end: source?.end ?? end }} setKind={v => {
      setKind(v);
      if (v !== "REDOVNA") setEnabled(true);
    }}/>
    <label className={css.check}><input type="checkbox" name="enabled" checked={enabled}
      onChange={e => setEnabled(e.target.checked)}/>Uključena stavka</label>
    {!specific && <label>Kvota<input type="number" name="quota" min="0" disabled={!enabled}
      defaultValue={source?.enabled ? source.quota ?? "" : 1} placeholder="Bez limita"/></label>}
    <label>Period<select name="period" defaultValue={source?.annual ? "GODISNJI" : "MJESECNI"}>
      <option value="MJESECNI">Mjesečno</option><option value="GODISNJI">Godišnje</option>
    </select></label>
    <Amount name="regular" label="Redovna cijena" value={source?.regular ?? rate ?? "0"}/>
    <Amount label="Ugovorena cijena" value={source?.price ?? rate ?? "0"}/>
    <label className={css.check}><input type="checkbox" name="vat" defaultChecked={source?.vat}/>Sa PDV-om</label>
    <label>Interna napomena<input name="note" defaultValue={source?.note} maxLength={1000}/></label>
  </div>;
}
