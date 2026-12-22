"use server";

import { requireAccountingWrite } from "@/lib/accounting-write";
import { prepareIrmsIoppd,saveIrmsIoppd,type IoppdTransferInput } from "@/lib/irms-ioppd";
import type { VatPlan } from "@/lib/irms-vat-client";
import { IrmsError } from "@/lib/irms-client";
function message(error:unknown){
 const messages:Record<string,string>={IOPPD_NO_DATA:"Za ovaj mjesec nema obrađenih obračuna za IOPPD.",IOPPD_XML_UNSUPPORTED:"Provjerite potpune JMB-ove i podatke XML-a. Ako IRMS koristi drugačiju strukturu, direktni prenos je zaustavljen.",IOPPD_VERSION_UNSUPPORTED:"IRMS koristi IOPPD strukturu koja još nije podržana za direktni prenos.",IOPPD_INVALID_DISABILITY_DATA:"Obračun obuhvata zaposlene sa invaliditetom. Potrebna je provjera podataka u posebnom dijelu IOPPD-a prije direktnog prenosa.",IOPPD_YEAR_LOCKED:"Poslovna godina je zaključana.",CERTIFICATE_MISSING:"Prvo sačuvajte svoj SEP sertifikat.",VAT_NOT_EDITABLE:"Za ovaj period postoji potpisana, predata ili proknjižena IOPPD prijava. Neće biti prepisana.",VAT_MULTIPLE_RETURNS:"Postoji više aktivnih IOPPD prijava za ovaj period. Provjerite IRMS prije prenosa.",VAT_CHANGED:"Promijenjeni su podaci od pripreme. Pokrenite novu provjeru.",ACCESS_CHANGED:"Promijenjeni su obračuni, firma, prava ili sertifikat. Ponovo provjerite pripremu.",VAT_INVALID_XML:"IRMS nije prihvatio XML šemu. Prenos je zaustavljen.",VAT_VALUES_CHANGED:"Podaci koje je IRMS vratio razlikuju se od našeg XML-a. Čuvanje je zaustavljeno radi provjere.",VAT_VALIDATION_FAILED:"IOPPD nije prošao IRMS validaciju. Provjerite prijavu na IRMS-u prije ponavljanja.",VAT_SAVE_UNCONFIRMED:"Ishod nije potvrđen. Prije ponavljanja provjerite IRMS; prijava je možda sačuvana.",BUSY:"IOPPD prenos za ovaj period je već u toku."};
 console.error("IRMS IOPPD transfer:",error instanceof IrmsError?error.code:"LOCAL_ACCESS_OR_DATABASE_ERROR");
 return error instanceof IrmsError?messages[error.code]??"IRMS trenutno nije omogućio završetak. Prije ponovnog pokušaja provjerite stanje eventualno kreirane prijave.":"Provjerite prava, firmu, otvorenu godinu i sertifikat. Ako je prenos započeo, prvo provjerite IRMS stanje.";
}
export async function prepareIoppdTransfer(input:IoppdTransferInput){
  await requireAccountingWrite("PLATE", "IRMS");
  try{return{ok:true as const,data:await prepareIrmsIoppd(input)};}catch(e){return{ok:false as const,message:message(e)};}}
export async function saveIoppdTransfer(input:IoppdTransferInput,plan:VatPlan,localHash:string){
  await requireAccountingWrite("PLATE", "IRMS");
  try{return{ok:true as const,data:await saveIrmsIoppd(input,plan,localHash)};}catch(e){return{ok:false as const,message:message(e)};}}
