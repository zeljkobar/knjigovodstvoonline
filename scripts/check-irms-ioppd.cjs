/* eslint-disable @typescript-eslint/no-require-imports -- Explicit read-only protocol inspection; never prints individual payroll data. */
require('@next/env').loadEnvConfig(process.cwd(),true,{info(){},error(){}});
const {PrismaClient}=require('@prisma/client'),{sourceLoader}=require('../tests/helpers/source-loader.cjs');
const db=new PrismaClient({log:[]});let credentials;
(async()=>{
 const userId=process.argv.find(a=>a.startsWith('--user='))?.slice(7),pib=process.argv.find(a=>a.startsWith('--pib='))?.slice(6);
 if(!userId||!/^\d{8}$/.test(pib??''))throw Error('EXPLICIT_CONTEXT_REQUIRED');
 const user=await db.korisnik.findFirst({where:{id:userId,rola:'admin_agencije',aktivan:true,is_deleted:false,agencija:{aktivan:true,is_deleted:false,is_fiscal_direct_container:false}}});
 const firm=user?await db.firma.findFirst({where:{agencija_id:user.agencija_id,pib,aktivan:true,is_deleted:false}}):null;
 if(!firm)throw Error('ACCESS_DENIED');
 const local=await db.plateObracun.groupBy({by:['godina','mjesec','status'],where:{agencija_id:user.agencija_id,firma_id:firm.id,is_deleted:false},_count:{_all:true}});
 console.log(JSON.stringify({localMonths:local}));
 const cert=await db.agencijaSepSertifikat.findFirst({where:{agencija_id:user.agencija_id,korisnik_id:user.id,is_deleted:false}});if(!cert?.sifrovani_podaci)throw Error('CERT_REQUIRED');
 const load=sourceLoader();credentials=load('src/lib/sep-secrets.ts').decryptSepCredentials(cert.sifrovani_podaci,`${user.agencija_id}:${user.id}`);
 const client=load('src/lib/irms-client.ts');
 const returns=await client.downloadIrmsReturns(credentials,pib),existing=returns.rows.find(r=>r.type==='IOPPD');
 console.log(JSON.stringify({ioppdCount:returns.rows.filter(r=>r.type==='IOPPD').length,example:existing?{id:existing.id,period:existing.period,status:existing.status}:null}));
 await client.withIrmsCompanySession(credentials,pib,async(request,{taxpayerId,token})=>{
  const base=`https://irms.tax.gov.me/public/api/tp/${taxpayerId}`;
  const periods=await request(`${base}/return-sheet/return-sheet-type/IOPPD/periods`,{token});
  const periodData=JSON.parse(periods.body);console.log(JSON.stringify({periodStatus:periods.status,currentPeriods:Array.isArray(periodData)?periodData.filter(p=>/^26(?:10|11|12)$/.test(p.code)):null}));
  if(!existing)return;
  const response=await request(`${base}/return-sheet-module/${existing.id}/taxpayer/${taxpayerId}`,{token});const detail=JSON.parse(response.body),version=detail.returnSheetVersion;
  const definition=typeof version?.formDefinition==='string'?JSON.parse(version.formDefinition):version?.formDefinition;
  const tags=[...new Set([...String(detail.returnSheet?.formData??'').matchAll(/<([A-Za-z][\w.-]*)(?:\s|>)/g)].map(m=>m[1]))];
  console.log(JSON.stringify({detailStatus:response.status,version:version?.code,xmlRoot:definition?.xmlRoot,tags,calcRegistries:definition?.calcRegistry,fieldNodes:(definition?.nodes??[]).length}));
 });
})().catch(e=>{console.error(e.code??'IOPPD_CHECK_FAILED');process.exitCode=1;}).finally(async()=>{if(credentials){credentials.pfx='';credentials.password='';credentials.jmbg='';}await db.$disconnect();});
