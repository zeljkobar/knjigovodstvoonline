import "server-only";
import { withIrmsCompanySession } from "./irms-client";
import { inspectVatSession, transferVatSession, type VatPlan, type IrmsDraftCodec } from "./irms-vat-client";
import { assertIoppdDefinition, ioppdXmlValues } from "./irms-ioppd-xml";
import type { SepCredentials } from "./sep-secrets";

export const ioppdCodec:IrmsDraftCodec={typeCode:"IOPPD",values:ioppdXmlValues,root:assertIoppdDefinition};
export async function inspectIrmsIoppd(credentials:SepCredentials,pib:string,periodCode:string){
 return withIrmsCompanySession(credentials,pib,async(request,session)=>(await inspectVatSession(request,session,pib,periodCode,"IOPPD")).plan);
}
export async function transferIrmsIoppd(credentials:SepCredentials,pib:string,xml:string,plan:VatPlan,beforeWrite:()=>Promise<void>){
 return withIrmsCompanySession(credentials,pib,(request,session)=>transferVatSession(request,session,pib,xml,plan,beforeWrite,ioppdCodec));
}
