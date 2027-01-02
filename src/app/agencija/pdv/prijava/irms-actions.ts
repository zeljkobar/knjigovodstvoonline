"use server";

import { requireAccountingWrite } from "@/lib/accounting-write";
import { prepareIrmsVat, saveIrmsVat, type VatTransferInput } from "@/lib/irms-vat";
import type { VatPlan } from "@/lib/irms-vat-client";
import { importDeductionWarning } from "@/lib/pdv";
import { IrmsError } from "@/lib/irms-client";
function message(error:unknown){
 if(error instanceof IrmsError && error.code === "VAT_ADVANCE") return "Provjerite avanse i umanjenja u PDV kontrolama i osvježite prijavu prije prenosa.";
 if(error instanceof IrmsError && error.code === "VAT_IMPORT_DEDUCTION") return importDeductionWarning;
 console.error("IRMS VAT transfer:",error instanceof IrmsError?error.code:"LOCAL_ACCESS_OR_DATABASE_ERROR");
 const messages:Record<string,string>={CERTIFICATE_MISSING:"Prvo sačuvajte svoj SEP sertifikat.",VAT_NOT_EDITABLE:"Za ovaj period postoji prijava koja se ne smije prepisati (potpisana, predata ili proknjižena).",VAT_MULTIPLE_RETURNS:"Postoji više aktivnih PR-PDV2 prijava za ovaj period. Provjerite ih na IRMS-u.",VAT_CHANGED:"Prijava se promijenila. Ponovo provjerite pripremu prije prenosa.",VAT_LOCAL_LOCKED:"Poslovna godina ili PDV period su zaključani.",VAT_VALIDATION_FAILED:"IRMS validacija nije uspjela. Provjerite sačuvanu prijavu na IRMS-u prije ponovnog pokušaja.",VAT_SAVE_UNCONFIRMED:"Ishod čuvanja nije potvrđen. Prvo provjerite stanje prijave na IRMS-u; ne pravite novu prijavu.",VAT_INVALID_XML:"IRMS nije prihvatio XML šemu. Provjerite prijavu.",VAT_VERSION_CHANGED:"IRMS koristi nepodržanu verziju PR-PDV2 obrasca.",VAT_VALUES_CHANGED:"IRMS je izmijenio XML vrijednosti. Prenos je zaustavljen radi provjere.",BUSY:"Prenos za ovaj period je već u toku."};
 return error instanceof IrmsError?messages[error.code]??"IRMS nije omogućio završetak. Ako je prijava kreirana, prvo provjerite njeno stanje pa osvježite pripremu.":"Provjerite prava, firmu, godinu i sertifikat. Ako je prenos počeo, provjerite IRMS prije ponavljanja.";
}
export async function prepareVatTransfer(input:VatTransferInput){
  await requireAccountingWrite("PDV", "IRMS");
  try{return{ok:true as const,data:await prepareIrmsVat(input)};}catch(e){return{ok:false as const,message:message(e)};}}
export async function saveVatTransfer(input:VatTransferInput,plan:VatPlan,localHash:string){
  await requireAccountingWrite("PDV", "IRMS");
  try{return{ok:true as const,data:await saveIrmsVat(input,plan,localHash)};}catch(e){return{ok:false as const,message:message(e)};}}
