/* eslint-disable @typescript-eslint/no-require-imports -- Explicit read-only IRMS diagnostic. */
require('@next/env').loadEnvConfig(process.cwd(),true,{info(){},error(){}});
const {PrismaClient}=require('@prisma/client');
const {sourceLoader}=require('../tests/helpers/source-loader.cjs');
const db=new PrismaClient({log:[]});let credentials;
async function main(){
 const userId=process.argv.find(a=>a.startsWith('--user='))?.slice(7),pib=process.argv.find(a=>a.startsWith('--pib='))?.slice(6);
 if(!userId||!/^\d{8}$/.test(pib??''))throw Error('EXPLICIT_USER_AND_PIB_REQUIRED');
 const user=await db.korisnik.findFirst({where:{id:userId,rola:'admin_agencije',aktivan:true,is_deleted:false,agencija:{aktivan:true,is_deleted:false,is_fiscal_direct_container:false}},select:{id:true,agencija_id:true}});
 if(!user?.agencija_id||!await db.firma.count({where:{agencija_id:user.agencija_id,pib,aktivan:true,is_deleted:false}}))throw Error('ACCESS_DENIED');
 const cert=await db.agencijaSepSertifikat.findFirst({where:{agencija_id:user.agencija_id,korisnik_id:user.id,is_deleted:false},select:{sifrovani_podaci:true}});
 if(!cert?.sifrovani_podaci)throw Error('CERTIFICATE_MISSING');
 const load=sourceLoader();credentials=load('src/lib/sep-secrets.ts').decryptSepCredentials(cert.sifrovani_podaci,`${user.agencija_id}:${user.id}`);
 if(process.argv.includes('--insured')){const data=await load('src/lib/irms-client.ts').downloadIrmsInsured(credentials,pib);console.log(JSON.stringify({total:data.total,active:data.rows.filter(r=>r.active).length,inactive:data.rows.filter(r=>!r.active).length,municipalities:[...new Set(data.rows.map(r=>r.municipality))]}));return;}
 if(process.argv.includes('--debts')){
  const result=await load('src/lib/irms-client.ts').downloadIrmsDebts(credentials,pib,'2026-12-13');
  console.log(JSON.stringify({rows:result.length,first:result[0]}));return;
 }
 if(process.argv.includes('--card')){
  const result=await load('src/lib/irms-client.ts').downloadIrmsAnalyticalCard(credentials,pib,{from:'2026-01-01',to:'2026-12-31',dueTo:'2026-12-13'});
  console.log(JSON.stringify({analyticalCard:true,bytes:result.bytes.length}));return;
 }
 if(process.argv.includes('--pdf-types')){
  for(const type of ['PR-PDV2','IOPPD','FI','PD']){
   const candidates=await db.irmsPrijava.findMany({where:{agencija_id:user.agencija_id,pib,podaci:{path:['type'],equals:type}},take:10000,select:{irms_id:true}});
   const stored=candidates.sort((a,b)=>BigInt(a.irms_id)>BigInt(b.irms_id)?-1:1)[0];
   if(!stored)continue;
   try{const pdf=await load('src/lib/irms-client.ts').downloadIrmsPdf(credentials,pib,stored.irms_id);console.log(JSON.stringify({type,pdf:true,bytes:pdf.bytes.length}));}
   catch(e){console.log(JSON.stringify({type,pdf:false,code:e.code??'FAILED'}));}
  }return;
 }
 const detailId=process.argv.find(a=>a.startsWith('--detail='))?.slice(9);
 if(detailId){
  const stored=await db.irmsPrijava.findFirst({where:{agencija_id:user.agencija_id,pib,irms_id:detailId},select:{id:true}});
  if(!stored)throw Error('RETURN_NOT_AVAILABLE');
  const pdf=await load('src/lib/irms-client.ts').downloadIrmsPdf(credentials,pib,detailId);
  console.log(JSON.stringify({pdf:true,bytes:pdf.bytes.length,idMatches:pdf.row.id===detailId,type:pdf.row.type}));return;
 }
 const result=await load('src/lib/irms-client.ts').downloadIrmsReturns(credentials,pib);
 console.log(JSON.stringify({total:result.total,unique:new Set(result.rows.map(r=>r.id)).size,types:result.rows.reduce((a,r)=>{a[r.type]=(a[r.type]??0)+1;return a;},{})}));
}
main().catch(e=>{console.error(e.code??'IRMS_DIAGNOSTIC_FAILED');process.exitCode=1;}).finally(async()=>{if(credentials){credentials.pfx='';credentials.password='';credentials.jmbg='';}await db.$disconnect();});
