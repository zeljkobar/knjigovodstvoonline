"use client";
import {useState} from "react";
import {prepareIoppdTransfer,saveIoppdTransfer} from "@/app/agencija/plate/obrasci/ioppd/irms-actions";
import type {IoppdTransferInput,prepareIrmsIoppd} from "@/lib/irms-ioppd";

export function IrmsIoppdTransfer({input,disabled}:{input:IoppdTransferInput;disabled:boolean}){
 const [preview,setPreview]=useState<Awaited<ReturnType<typeof prepareIrmsIoppd>>|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const money=(cents:number)=>(cents/100).toLocaleString("sr-Latn-ME",{minimumFractionDigits:2,maximumFractionDigits:2});
 async function prepare(){setBusy(true);setMessage("");setPreview(null);try{const result=await prepareIoppdTransfer(input);if(result.ok)setPreview(result.data);else setMessage(result.message);}catch{setMessage("Provjera nije završena. Pokušajte ponovo.");}finally{setBusy(false);}}
 async function save(){if(!preview)return;setBusy(true);try{const result=await saveIoppdTransfer(input,preview.plan,preview.localHash);setPreview(null);setMessage(result.ok?`IOPPD ${result.data.number} · ${result.data.status}. Sačuvano bez potpisa i podnošenja.${result.data.warnings?` Upozorenja: ${result.data.warnings}; pregledajte prijavu na IRMS-u.`:""}`:result.message);}catch{setPreview(null);setMessage("Veza je prekinuta. Provjerite IRMS prije ponavljanja; prijava je možda sačuvana.");}finally{setBusy(false);}}
 return <div className="admin-stack"><button data-accounting-write="" type="button" className="table-button" disabled={disabled||busy} onClick={prepare}>{busy?"Komunikacija sa IRMS-om…":"Pripremi za IRMS"}</button>
 {preview?<div className="admin-message" role="status"><strong>{preview.firmName} · PIB {preview.pib} · {preview.month}/{preview.year}</strong><p>{preview.calculations} obračuna · {preview.people} lica · {preview.lines} stavki. Osnovica {money(preview.baseCents)} € · Porez {money(preview.taxCents)} €.</p><p>{preview.plan.id?`Biće prepisana postojeća nepotpisana IOPPD prijava ${preview.plan.number} (${preview.plan.status}) podacima svih obrađenih obračuna ovog mjeseca.`:"Biće kreirana nova redovna IOPPD prijava za ovaj period."}</p><button data-accounting-write="" type="button" className="primary-button" disabled={busy} onClick={save}>Prenesi, validiraj i sačuvaj — bez podnošenja</button><button data-accounting-write="" type="button" className="table-button" disabled={busy} onClick={()=>setPreview(null)}>Odustani</button></div>:null}
 {message?<p role="status" className="admin-message">{message}</p>:null}</div>;
}
