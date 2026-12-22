"use client";
import {useState} from "react";
import {prepareVatTransfer,saveVatTransfer} from "@/app/agencija/pdv/prijava/irms-actions";
import type {VatTransferInput,prepareIrmsVat} from "@/lib/irms-vat";

export function IrmsVatTransfer({input,disabled}:{input:VatTransferInput;disabled:boolean}){
 const [preview,setPreview]=useState<Awaited<ReturnType<typeof prepareIrmsVat>>|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 async function prepare(){setBusy(true);setMessage("");setPreview(null);try{const result=await prepareVatTransfer(input);if(result.ok)setPreview(result.data);else setMessage(result.message);}catch{setMessage("Provjera nije završena. Pokušajte ponovo.");}finally{setBusy(false);}}
 async function save(){if(!preview)return;setBusy(true);try{const result=await saveVatTransfer(input,preview.plan,preview.localHash);setPreview(null);setMessage(result.ok?`Sačuvano i validirano na IRMS-u: ${result.data.number} · ${result.data.status}. Prijava nije potpisana niti podnesena.${result.data.warnings?` Upozorenja: ${result.data.warnings}; pregledajte prijavu na IRMS-u.`:""}`:result.message);}catch{setPreview(null);setMessage("Veza je prekinuta. Prvo provjerite IRMS stanje prije ponavljanja; prijava je možda sačuvana.");}finally{setBusy(false);}}
 const money=(s:string)=>Number(s).toLocaleString("sr-Latn-ME",{minimumFractionDigits:2,maximumFractionDigits:2});
 return <section className="admin-panel admin-stack"><h3>Pripremi prijavu na IRMS-u</h3><p>Prenosi posljednju sačuvanu verziju ovog PDV obrasca direktno na IRMS. Prvo sačuvajte izmjene dugmetom „Sačuvaj nacrt“. Nema preuzimanja XML fajla, potpisivanja ili podnošenja prijave.</p>
 <button data-accounting-write="" className="secondary-button" type="button" disabled={disabled||busy} onClick={prepare}>{busy?"Komunikacija sa IRMS-om…":"Provjeri i pripremi za IRMS"}</button>
 {preview?<div role="status"><p><strong>{preview.firmName} · PIB {preview.pib} · {preview.month}/{preview.year}</strong></p><p>Izlazni PDV {money(preview.output)} € · Ulazni PDV {money(preview.input)} € · Za uplatu {money(preview.payable)} € · Kredit {money(preview.credit)} €</p><p>{preview.plan.id?`Biće ažurirana postojeća nepotpisana prijava ${preview.plan.number} (${preview.plan.status}). Njeni iznosi biće zamijenjeni ovim obrascem.`:"Biće kreirana nova redovna PR-PDV2 prijava za ovaj period."}</p><button data-accounting-write="" className="primary-button" type="button" disabled={busy} onClick={save}>Prenesi, validiraj i sačuvaj — bez podnošenja</button><button data-accounting-write="" className="table-button" type="button" disabled={busy} onClick={()=>setPreview(null)}>Odustani</button></div>:null}
 {message?<p className="admin-message" role="status">{message}</p>:null}</section>;
}
