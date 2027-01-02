"use client";
import { AssetKeys } from "@/components/fixed-assets/AssetKeys";
import { FieldHelp } from "./FieldHelp";
import styles from "./form-help.module.css";
import { useState } from "react";
import { createFixedAsset } from "@/app/agencija/osnovna-sredstva/actions";
import { fixedAssetTypeLabels } from "@/lib/fixed-assets";
import { TaxGroupFields } from "./TaxGroupFields";
import { DepreciationFields } from "./DepreciationFields";
export function NewAssetForm({source,companyId,yearId,cutoff,yearStart,yearEnd,locked,canOpening,categories,units}: {source?:{id:string;date:string;number:string;supplier:string;rows:{code:string;amount:string}[]};companyId:string;yearId:string;cutoff:string;yearStart:string;yearEnd:string;locked:boolean;canOpening:boolean;categories:{id:string;sifra:string;naziv:string;code?:string}[];units:{id:string;sifra:string;naziv:string}[]}) {
  const [mode,setMode]=useState(canOpening&&!source?"OPENING":"NEW"),[type,setType]=useState("MATERIAL"),[gross,setGross]=useState(source?.rows[0].amount??"");
  const eligible=categories.filter(c=>!source||source.rows.some(r=>r.code===c.code));
  return <form action={createFixedAsset} className="admin-panel compact-form asset-new">
    <input type="hidden" name="ocekivana_firma_id" value={companyId}/><input type="hidden" name="ocekivana_godina_id" value={yearId}/>
    {source&&<><input type="hidden" name="kuf" value={source.id}/><p>KUF · {source.number} · {source.supplier}</p>
      <p>Raspoloživo {source.rows.map(r=>r.code+" · "+r.amount+" €").join(", ")}. Za više sredstava unesite iznos jedne kartice i ponovite prenos sa iste fakture.</p></>}
    <fieldset disabled={locked}>
      <h3>Podaci o sredstvu</h3>
      <div className={styles.fields}>
      <label>Način unosa<select name="nacin_unosa" value={mode} onChange={e=>setMode(e.target.value)}>{canOpening&&!source?<option value="OPENING">Preuzeto početno stanje</option>:null}<option value="NEW">{source?"Prenos sa KUF računa":"Nova nabavka – nacrt"}</option></select></label>
      <label>Inventarski broj<input name="inventarski_broj" required /></label><label>Naziv<input name="naziv" required /></label>
      <label>Vrsta imovine<select name="vrsta_imovine" value={type} onChange={e=>setType(e.target.value)}>{Object.entries(fixedAssetTypeLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <label>Kategorija<select name="kategorija_id" required={!!source} defaultValue={source&&eligible.length===1?eligible[0].id:""} onChange={e=>{
        const c=eligible.find(c=>c.id===e.target.value);
        if(c?.sifra==="ZEMLJISTE")setType("LAND");
        if(c?.sifra==="SOFTVER")setType("INTANGIBLE");
        const amount=source?.rows.find(r=>r.code===c?.code)?.amount;if(amount)setGross(amount);
      }}><option value="">{source?"Izaberite kategoriju":"Bez kategorije"}</option>{eligible.map(c=><option key={c.id} value={c.id}>{c.sifra} – {c.naziv}</option>)}</select></label>
      <label>Poslovna jedinica<select name="poslovna_jedinica_id"><option value="">Bez jedinice</option>{units.map(u=><option key={u.id} value={u.id}>{u.sifra} – {u.naziv}</option>)}</select></label>
      </div>
      <h3>Nabavka i vrijednost</h3>
      <div className={styles.fields}>
      <FieldHelp title="Datum nabavke" help={<> Datum računa ili dokumenta nabavke.</>}><input name="datum_nabavke" type="date" defaultValue={source?.date} readOnly={!!source} min={mode==="NEW"?yearStart:undefined} max={mode==="OPENING"?cutoff:yearEnd}/></FieldHelp>
      <FieldHelp title="Spremno za korišćenje od" help={<> Datum kada je sredstvo osposobljeno za namjeravanu upotrebu.</>}><input key={mode} name="datum_raspolozivosti" type="date" defaultValue={source?.date} required max={mode==="OPENING"?cutoff:undefined}/></FieldHelp>
      {mode==="OPENING"?<><FieldHelp title="Početno stanje na dan" help={<> Automatski dan prije aktivne godine. Novi obračun počinje {yearStart}.</>}><input name="datum_presjeka" type="date" value={cutoff} readOnly/></FieldHelp><FieldHelp title="Dosadašnja akumulirana amortizacija (EUR)" help={<> Ukupan raniji otpis do datuma presjeka.</>}><input name="akumulirana_amortizacija" defaultValue="0" inputMode="decimal" required/></FieldHelp></>:null}
      <FieldHelp title="Originalna nabavna vrijednost (EUR)" help={<> Bruto nabavna vrijednost prije bilo kakvog otpisa.</>}><input name="nabavna_vrijednost" inputMode="decimal" value={gross} onChange={e=>setGross(e.target.value)} required/></FieldHelp>
      </div>
      <h3>Amortizacija</h3>
      <DepreciationFields exempt={type==="LAND"} opening={mode==="OPENING"} gross={gross}/>
      <div className="asset-tax-group">
        <TaxGroupFields key={type} assetType={type}/>
      </div>
      <h3>Dokument i lokacija</h3>
      <div className={styles.fields}>
      <label>Broj dokumenta<input name="broj_dokumenta" defaultValue={source?.number} readOnly={!!source}/></label><label>Serijski broj<input name="serijski_broj"/></label><label>Lokacija<input name="lokacija"/></label><label>Zadužena osoba<input name="zaduzena_osoba"/></label>
    </div><label>Opis<textarea name="opis" rows={3}/></label>
    <p className="admin-note">{mode==="OPENING"?"Preuzeto stanje potvrđuje se bez novog naloga glavne knjige.":"Nova nabavka ostaje u pripremi do povezivanja sa knjiženim dokumentom."}</p>
    <div className="asset-actions">
      <button type="submit">Sačuvaj sredstvo</button>
      {!locked && <AssetKeys notes/>}
    </div></fieldset>
  </form>;
}
