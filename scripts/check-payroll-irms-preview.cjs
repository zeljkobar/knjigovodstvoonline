/* eslint-disable @typescript-eslint/no-require-imports -- Read-only live preview verification. */
require('@next/env').loadEnvConfig(process.cwd(),true,{info(){},error(){}});
const {PrismaClient}=require('@prisma/client'),assert=require('node:assert/strict');
const {sourceLoader}=require('../tests/helpers/source-loader.cjs');
const db=new PrismaClient({log:[]});
async function main(){
 const userId=process.argv.find(a=>a.startsWith('--user='))?.slice(7),pib=process.argv.find(a=>a.startsWith('--pib='))?.slice(6);
 if(!userId||!/^\d{8}$/.test(pib??''))throw Error('EXPLICIT_USER_AND_PIB_REQUIRED');
 async function user(){const value=await db.korisnik.findFirst({where:{id:userId,rola:'admin_agencije',aktivan:true,is_deleted:false,agencija:{aktivan:true,is_deleted:false,is_fiscal_direct_container:false}},include:{agencija:true}});if(!value)throw Error('ACCESS_DENIED');return value;}
 const owner=await user(),firm=await db.firma.findFirst({where:{agencija_id:owner.agencija_id,pib,aktivan:true,is_deleted:false},select:{id:true}});
 if(!firm)throw Error('COMPANY_NOT_FOUND');
 const year=await db.poslovnaGodina.findFirst({where:{firma_id:firm.id},orderBy:{godina:'desc'},select:{id:true}});if(!year)throw Error('YEAR_REQUIRED');
 const auth={getCurrentUser:user,requireAnyRole:async roles=>{const value=await user();if(!roles.includes(value.rola))throw Error('ACCESS_DENIED');return value;}},work={readWorkContext:async()=>({firmaId:firm.id,poslovnaGodinaId:year.id})};
 const load=sourceLoader({'./prisma':{prisma:db},'@/lib/prisma':{prisma:db},'./auth':auth,'@/lib/auth':auth,'./work-context':work,'@/lib/work-context':work,'./audit':{auditLog:async()=>{throw Error('UNEXPECTED_AUDIT_WRITE');}}});
 async function snapshot(){return{workers:JSON.stringify(await db.plateRadnik.findMany({where:{firma_id:firm.id,agencija_id:owner.agencija_id},orderBy:{id:'asc'}})),calculations:await db.plateObracun.count({where:{firma_id:firm.id}}),audit:await db.auditLog.count({where:{firma_id:firm.id,modul:'irms'}})};}
 const before=await snapshot();
 const data=await load('src/lib/payroll-irms-preview.ts').readPayrollIrmsPreview(firm.id);
 const after=await snapshot();assert.deepEqual(after,before);
 console.log(JSON.stringify({localWorkers:data.localCount,irmsRecords:data.remoteCount,personGroups:data.rows.length,matched:data.rows.filter(r=>r.matched).length,categories:data.rows.reduce((sum,r)=>{sum[r.kind]=(sum[r.kind]??0)+1;return sum;},{}),workersAndDatabaseCountsUnchanged:true}));
}
main().catch(e=>{console.error(e.code??'PREVIEW_CHECK_FAILED');process.exitCode=1;}).finally(()=>db.$disconnect());
