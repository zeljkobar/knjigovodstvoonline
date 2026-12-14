/* eslint-disable @typescript-eslint/no-require-imports -- Explicit IRMS VAT read-only protocol inspection. */
require('@next/env').loadEnvConfig(process.cwd(),true,{info(){},error(){}});
const {PrismaClient}=require('@prisma/client'),{sourceLoader}=require('../tests/helpers/source-loader.cjs');
const db=new PrismaClient({log:[]});let credentials;
(async()=>{const userId=process.argv.find(a=>a.startsWith('--user='))?.slice(7),pib=process.argv.find(a=>a.startsWith('--pib='))?.slice(6),periodCode=process.argv.find(a=>a.startsWith('--period='))?.slice(9);
 if(!userId||!/^\d{8}$/.test(pib??'')||!/^\d{4}$/.test(periodCode??''))throw Error('EXPLICIT_CONTEXT_REQUIRED');
 const user=await db.korisnik.findFirst({where:{id:userId,rola:'admin_agencije',aktivan:true,is_deleted:false}});
 if(!user||!await db.firma.count({where:{agencija_id:user.agencija_id,pib,is_deleted:false,aktivan:true}}))throw Error('ACCESS_DENIED');
 const cert=await db.agencijaSepSertifikat.findFirst({where:{agencija_id:user.agencija_id,korisnik_id:user.id,is_deleted:false}});if(!cert)throw Error('CERT_REQUIRED');
 const load=sourceLoader();credentials=load('src/lib/sep-secrets.ts').decryptSepCredentials(cert.sifrovani_podaci,`${user.agencija_id}:${user.id}`);
 await load('src/lib/irms-client.ts').withIrmsCompanySession(credentials,pib,async(request,{taxpayerId,token})=>{
  const base=`https://irms.tax.gov.me/public/api/tp/${taxpayerId}`;
  for(const path of ['/return-sheet/return-sheet-type/PR-PDV2/periods','/reference-data/return-sheet-types']){
   const response=await request(base+path,{token});const data=JSON.parse(response.body);
   console.log(JSON.stringify({path,status:response.status,data:Array.isArray(data)?data.filter(x=>x.code===periodCode||x.periodCode===periodCode||x.code==='PR-PDV2'||x.returnSheetTypeCode==='PR-PDV2').slice(0,3):null}));
  }
  const inspection=await load("src/lib/irms-vat-client.ts").inspectVatSession(request,{taxpayerId,token},pib,periodCode);
  const detail=inspection.detail,sheet=detail?.returnSheet;
  console.log(JSON.stringify({plan:inspection.plan,signed:sheet?.isDigitallySigned??false,returnStatus:sheet?.returnSheetStatusCode,version:detail?.returnSheetVersion?.code}));
 });
})().catch(e=>{console.error(e.code??e.message);process.exitCode=1;}).finally(async()=>{if(credentials){credentials.pfx='';credentials.password='';credentials.jmbg='';}await db.$disconnect();});
