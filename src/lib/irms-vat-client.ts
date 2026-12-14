import "server-only";
import { createHash } from "node:crypto";
import { IrmsError, withIrmsCompanySession, type IrmsTransport } from "./irms-client";
import type { SepCredentials } from "./sep-secrets";

type Obj=Record<string,unknown>;
function object(value:unknown):Obj{if(!value||typeof value!=="object"||Array.isArray(value))throw new IrmsError("FORMAT_CHANGED");return value as Obj;}
function id(value:unknown){const s=String(value??"");if(!/^\d{1,15}$/.test(s))throw new IrmsError("FORMAT_CHANGED");return s;}
export const vatXmlNames=["BezTransakcija",...Array.from({length:11},(_,i)=>`Iznos${i+10}`),"Iznos21A","Iznos21B","Iznos22","Iznos23A","Iznos23B",...Array.from({length:6},(_,i)=>`Iznos${i+24}`),"ZahtjevamPovracaj"];
export function vatXmlValues(xml:string){
  if(xml.length>50000||/<!|&/.test(xml)||!/<(?:PR_PDV_2025|PortalVatReturn2025)(?:\s[^>]*)?>[\s\S]*<\/(?:PR_PDV_2025|PortalVatReturn2025)>\s*$/.test(xml))throw new IrmsError("INVALID_VAT_XML");
  const values:Record<string,number|boolean>={};
  for(const name of vatXmlNames){const matches=[...xml.matchAll(new RegExp(`<${name}>([^<]*)<\\/${name}>`,"g"))];if(matches.length!==1)throw new IrmsError("INVALID_VAT_XML");const value=matches[0][1].trim();
    if(name==="BezTransakcija"||name==="ZahtjevamPovracaj"){if(!/^(true|false|0|1)$/.test(value))throw new IrmsError("INVALID_VAT_XML");values[name]=value==="true"||value==="1";}
    else {if(!/^\d{1,12}(?:\.\d{1,4})?$/.test(value))throw new IrmsError("INVALID_VAT_XML");values[name]=Number(value);}
  }
  return values;
}
function canonical(value:unknown):unknown{return Array.isArray(value)?value.map(canonical):value&&typeof value==="object"?Object.fromEntries(Object.entries(value as Obj).sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>[key,canonical(item)])):value;}
const hash=(value:unknown)=>createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
const editable=new Set(["CREATED","DATAENTRY","SUBMITTEDINVALID","SUBMITTEDVALID"]);
function unsigned(sheet:Obj){if(!editable.has(String(sheet.returnSheetStatusCode))||sheet.isDigitallySigned!=null&&sheet.isDigitallySigned!==false||sheet.signatureDate)throw new IrmsError("VAT_NOT_EDITABLE");}
async function api(request:IrmsTransport,base:string,token:string,path:string,payload?:unknown,method?:"POST"|"PUT"){
  const response=await request(base+path,{token,...(payload?{json:true,body:JSON.stringify(payload),method:method??"POST"}: {})});
  if(response.status<200||response.status>=300)throw new IrmsError(`VAT_PORTAL_ERROR_${response.status}`);
  return JSON.parse(response.body) as unknown;
}
export type IrmsDraftCodec={typeCode:"PR-PDV2"|"IOPPD";values:(xml:string,root?:string)=>Obj;root:(version:Obj,definition:Obj)=>string};
const vatCodec:IrmsDraftCodec={typeCode:"PR-PDV2",values:vatXmlValues,root:(version,definition)=>{if(version.code!=="PR-PDV2v6"||definition.xmlRoot!=="PR_PDV_2025")throw new IrmsError("VAT_VERSION_CHANGED");return "PR_PDV_2025";}};
export type VatPlan={id:string|null;revision:string;number:string;status:string;periodCode:string};
export async function inspectVatSession(request:IrmsTransport,session:{taxpayerId:string;token:string},pib:string,periodCode:string,typeCode:"PR-PDV2"|"IOPPD"="PR-PDV2"){
  if(!/^\d{4}$/.test(periodCode))throw new IrmsError("INVALID_PERIOD");
  const {taxpayerId,token}=session,base=`https://irms.tax.gov.me/public/api/tp/${taxpayerId}`;
  const candidates:Obj[]=[];let total=-1;const seen=new Set<string>();
  for(let page=1;page<=100;page++){
    const data=object(await api(request,base,token,`/return-sheets/taxpayer/${taxpayerId}?taxpayerId=${taxpayerId}&page=${page}&perPage=100`));
    if(!Array.isArray(data.results)||!Number.isSafeInteger(data.total)||Number(data.total)<0||Number(data.total)>10000||Number(data.page)!==page||data.results.length>100)throw new IrmsError("INCOMPLETE_LIST");
    if(total<0)total=Number(data.total);if(data.total!==total)throw new IrmsError("INCOMPLETE_LIST");
    for(const entry of data.results){const row=object(entry),key=id(row.id);if(seen.has(key)||id(row.taxpayerId)!==taxpayerId||row.taxpayerUin!==pib)throw new IrmsError("WRONG_COMPANY");seen.add(key);
      if(row.returnSheetTypeCode===typeCode&&String(row.periodCode)===periodCode&&row.returnSheetStatusCode!=="REJECTED")candidates.push(row);
    }
    if(seen.size===total)break;if(seen.size>total||!data.results.length||page===100)throw new IrmsError("INCOMPLETE_LIST");
  }
  if(candidates.length>1)throw new IrmsError("VAT_MULTIPLE_RETURNS");
  if(!candidates.length)return{plan:{id:null,revision:hash([typeCode,periodCode,"new"]),number:"",status:"Nova prijava",periodCode} satisfies VatPlan,detail:null};
  const key=id(candidates[0].id),detail=object(await api(request,base,token,`/return-sheet-module/${key}/taxpayer/${taxpayerId}`)),sheet=object(detail.returnSheet);
  checkSheet(sheet,key,taxpayerId,pib,periodCode,typeCode);unsigned(sheet);
  return{plan:{id:key,revision:hash(sheet),number:String(sheet.documentNumber??key),status:String(sheet.returnSheetStatusName??sheet.returnSheetStatusCode),periodCode} satisfies VatPlan,detail};
}
function checkSheet(sheet:Obj,key:string,taxpayerId:string,pib:string,periodCode:string,typeCode:"PR-PDV2"|"IOPPD"="PR-PDV2"){if(id(sheet.id)!==key||id(sheet.taxpayerId)!==taxpayerId||sheet.taxpayerUin!==pib||sheet.returnSheetTypeCode!==typeCode||sheet.periodCode!==periodCode||sheet.returnSheetModelCode!=="NORMAL")throw new IrmsError("WRONG_RETURN");}
export async function transferVatSession(request:IrmsTransport,session:{taxpayerId:string;token:string},pib:string,xml:string,expected:VatPlan,beforeWrite:()=>Promise<void>,codec:IrmsDraftCodec=vatCodec){
  const values=codec.values(xml),{taxpayerId,token}=session,base=`https://irms.tax.gov.me/public/api/tp/${taxpayerId}`;
  const current=await inspectVatSession(request,session,pib,expected.periodCode,codec.typeCode);
  if(current.plan.id!==expected.id||current.plan.revision!==expected.revision)throw new IrmsError("VAT_CHANGED");
  let detail=current.detail,key=expected.id;
  if(!key){
    const periods=await api(request,base,token,`/return-sheet/return-sheet-type/${codec.typeCode}/periods`),types=await api(request,base,token,"/reference-data/return-sheet-types");
    if(!Array.isArray(periods)||!Array.isArray(types))throw new IrmsError("FORMAT_CHANGED");
    const period=periods.map(object).filter(p=>p.code===expected.periodCode),type=types.map(object).filter(t=>t.code===codec.typeCode);
    if(period.length!==1||type.length!==1)throw new IrmsError("INVALID_PERIOD");
    await beforeWrite();
    const created=object(await api(request,base,token,"/return-sheet/normal",{taxpayerId:Number(taxpayerId),returnSheetTypeId:Number(id(type[0].id)),returnSheetTypeCode:codec.typeCode,periodId:Number(id(period[0].id))}));
    key=id(created.id);detail=object(await api(request,base,token,`/return-sheet-module/${key}/taxpayer/${taxpayerId}`));
  }
  let sheet=object(detail!.returnSheet);checkSheet(sheet,key,taxpayerId,pib,expected.periodCode,codec.typeCode);unsigned(sheet);
  const version=object(detail!.returnSheetVersion);
  const definition=object(typeof version.formDefinition==="string"?JSON.parse(version.formDefinition):version.formDefinition);
  const xmlRoot=codec.root({...version,code:sheet.returnSheetVersionCode},definition);
  if(sheet.returnSheetStatusCode==="CREATED"){
    await beforeWrite();await api(request,base,token,`/return-sheet/${key}/data-entry`,{returnSheetId:Number(key)},"PUT");
    detail=object(await api(request,base,token,`/return-sheet-module/${key}/taxpayer/${taxpayerId}`));sheet=object(detail.returnSheet);checkSheet(sheet,key,taxpayerId,pib,expected.periodCode,codec.typeCode);unsigned(sheet);
  }
  await beforeWrite();
  const validation=object(await api(request,base,token,`/return-sheet/${key}/validate-xml-schema`,{returnSheetId:Number(key),taxpayerId:Number(taxpayerId),formDataXml:xml}));
  if(validation.isSuccess!==true)throw new IrmsError("VAT_INVALID_XML");
  if(typeof validation.formDataXml!=="string"||hash(codec.values(validation.formDataXml,xmlRoot))!==hash(values))throw new IrmsError("VAT_VALUES_CHANGED");
  const context:Obj={[xmlRoot]:values};
  for(const name of ["periodStartDate","periodEndDate","periodYear","periodMonth"])context[name]=sheet[name];
  context.taxpayer={legalStatusId:sheet.taxpayerLegalStatusId,legalStatusCode:sheet.taxpayerLegalStatusCode,legalStatusForPeriod:sheet.taxpayerLegalStatusForPeriod??[],scheduledTerminationOfActivityDate:null,registrationDate:sheet.taxpayerRegistrationDate,taxpayerStatusCode:sheet.taxpayerStatusCode,taxpayerStatusValidFrom:sheet.taxpayerStatusValidFrom,taxpayerStatusValidTo:sheet.taxpayerStatusValidTo,requestedByActorCode:sheet.requestedByActorCode,businessEntityFormedDate:sheet.businessEntityFormedDate};
  const fresh=object(await api(request,base,token,`/return-sheet-module/${key}/taxpayer/${taxpayerId}`));
  if(hash(fresh.returnSheet)!==hash(sheet))throw new IrmsError("VAT_CHANGED");
  await beforeWrite();
  const saved=object(await api(request,base,token,`/return-sheet/${key}`,{returnSheetId:Number(key),taxpayerId:Number(taxpayerId),xmlRoot,formData:JSON.stringify(values),formContext:JSON.stringify(context)},"PUT"));
  if(saved.isSuccess!==true)throw new IrmsError("VAT_VALIDATION_FAILED");
  const confirmed=object(await api(request,base,token,`/return-sheet-module/${key}/taxpayer/${taxpayerId}`)),result=object(confirmed.returnSheet);
  checkSheet(result,key,taxpayerId,pib,expected.periodCode,codec.typeCode);unsigned(result);
  if(result.returnSheetStatusCode!=="SUBMITTEDVALID"||typeof result.formData!=="string"||hash(codec.values(result.formData,xmlRoot))!==hash(values))throw new IrmsError("VAT_SAVE_UNCONFIRMED");
  return{id:key,number:String(result.documentNumber),status:String(result.returnSheetStatusName),periodCode:expected.periodCode,warnings:Array.isArray(saved.warnings)?saved.warnings.length:0};
}
export async function inspectIrmsVat(credentials:SepCredentials,pib:string,periodCode:string,typeCode:"PR-PDV2"|"IOPPD"="PR-PDV2"){return withIrmsCompanySession(credentials,pib,async(request,session)=>(await inspectVatSession(request,session,pib,periodCode,typeCode)).plan);}
export async function transferIrmsVat(credentials:SepCredentials,pib:string,xml:string,plan:VatPlan,beforeWrite:()=>Promise<void>){return withIrmsCompanySession(credentials,pib,(request,session)=>transferVatSession(request,session,pib,xml,plan,beforeWrite));}
