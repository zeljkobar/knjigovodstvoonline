/* eslint-disable @typescript-eslint/no-require-imports -- Node regression tests. */
const {test}=require('node:test'),assert=require('node:assert/strict');
const {sourceLoader}=require('./helpers/source-loader.cjs');
const {fetchIrmsReturns,fetchIrmsPdf,fetchIrmsAnalyticalCard,fetchIrmsDebts,fetchIrmsInsured}=sourceLoader()('src/lib/irms-client.ts');
const {filterIrmsInsured}=sourceLoader()('src/lib/irms-insured-types.ts');
const {irmsDebtCents,formatIrmsDebt}=sourceLoader()('src/lib/irms-debts-values.ts');
const {validateIrmsCardPeriod}=sourceLoader()('src/lib/irms-card.ts');
const row=(id)=>({id,taxpayerId:20,taxpayerUin:'00000020',documentNumber:'D'+id,returnSheetTypeCode:'PD',periodName:'2026',declaredLiability:-81.6,returnSheetStatusName:'Proknjiženo'});
function portal(change={}){
 const calls=[],cookies=[];let state;
 const request=async(value,options={})=>{
  const u=new URL(value);calls.push(u.pathname);
  const json=(data)=>({status:200,body:JSON.stringify(data)});
  if(u.pathname==='/public/env.js')return{status:200,body:'KEYCLOAK_CLIENT_ID_X509="test"'};
  if(u.pathname.endsWith('/auth')){state=u.searchParams.get('state');assert.equal(u.searchParams.get('code_challenge_method'),'S256');return{status:200,body:'<form action="https://mtls-eam-irms.tax.gov.me/realms/public/login-actions/authenticate"><input name="unique-master-citizen-number" value="0000000000000" readonly><button name="submit" value="ok">Nastavi</button></form>'};}
  if(u.pathname.endsWith('/authenticate')){assert.equal(new URLSearchParams(options.body).get('submit'),'ok');return{status:302,body:'',location:`https://irms.tax.gov.me/public/?code=synthetic&state=${change.badState?'bad':state}`};}
  if(u.pathname.endsWith('/token'))return json({access_token:'x.'+Buffer.from(JSON.stringify({userTaxpayer:{Id:10,Tin:'00000010'}})).toString('base64url')+'.x'});
  if(u.pathname.endsWith('/authorization-token'))return change.denied?{status:404,body:''}:json({authorizationToken:'synthetic'});
  if(u.pathname.endsWith('/authorization'))return json({isSuccessfull:true,relatedTaxpayers:[{id:20,tin:change.foreign?'99999999':'00000020'}]});
  if(u.pathname.endsWith('/employees')){
   assert.equal(u.pathname,'/public/api/tp/20/taxpayer/20/employees');
   const page=Number(u.searchParams.get('page')),total=change.empty?0:101;
   const insured=(id)=>({id,taxpayerId:change.wrongPib?99:20,personIdNumber:'0000000000000',personFullName:'Đorđe Test',hasInsurance:change.badStatus?null:id%2?2:1,municipality:'Bar',insuranceCode:'101',insuranceType:'Zaposleni',educationLevel:'SSS',validFrom:'2026-01-01',validTo:id%2?'2026-02-01':null});
   return json({page,total:change.changedTotal&&page===2?102:total,results:change.empty?[]:page===1?Array.from({length:100},(_,i)=>insured(i+1)):[insured(change.duplicate?1:101)]});
  }
  if(u.pathname.endsWith('/real-time-debits')){
   assert.equal(u.pathname,'/public/api/tp/20/taxpayer/20/real-time-debits');assert.equal(u.searchParams.get('dateTo'),'2026-12-13T00:00:00.000Z');
   const debt={revenueCode:'384211, Fond rada',mainDebit:'12.06',bookedInterest:'4.2',notBookedInterest:'0.63',totalPerRevenueCode:change.badAmount?'bad':'16.89',...(change.wrongPib?{taxpayerUin:'99999999'}:{})};
   return json(change.empty?[]:change.duplicate?[debt,debt]:[debt]);
  }
  if(u.pathname.endsWith('/reports/download-report')){
   assert.equal(u.pathname,'/public/api/tp/20/reports/download-report');assert.equal(options.json,true);
   assert.deepEqual(JSON.parse(options.body),{p_identificationnumber:'00000020',p_revenuecode:'-1',p_datebooked_from:'2026-01-01',p_datebooked_to:'2026-12-31',p_datesettlement_from:null,p_datesettlement_to:null,ReportFormat:'pdf'});
   return{status:200,body:'',contentType:change.html?'text/html':'application/pdf',bytes:Buffer.from(change.badPdf?'not-pdf':'%PDF-1.7\nsynthetic')};
  }
  if(u.pathname.includes('/return-sheet-module/'))return json({returnSheet:{...row(change.wrongReturn?200:100),taxpayerUin:change.wrongPib?'99999999':'00000020'}});
  if(u.pathname.includes('/download-returnsheet-pdf/'))return {status:change.noPdf?404:200,body:'',contentType:change.html?'text/html':'application/pdf',bytes:Buffer.from(change.badPdf?'not-pdf':'%PDF-1.7\nsynthetic')};
  if(u.pathname.includes('return-sheets')){
   const page=Number(u.searchParams.get('page')),total=change.empty?0:101;
   const rows=change.empty?[]:page===1?Array.from({length:100},(_,i)=>row(i+1)):[row(change.duplicate?1:101)];
   if(change.wrongPib&&rows[0])rows[0].taxpayerUin='99999999';
   return json({page,total:change.changedTotal&&page===2?102:total,results:rows});
  }
  throw Error('Unexpected request');
 };
 return{run:()=>fetchIrmsReturns(request,{jmbg:'0000000000000'},'00000020',(k,v)=>cookies.push([k,v])),pdf:()=>fetchIrmsPdf(request,{jmbg:'0000000000000'},'00000020','100',(k,v)=>cookies.push([k,v])),card:()=>fetchIrmsAnalyticalCard(request,{jmbg:'0000000000000'},'00000020',{from:'2026-01-01',to:'2026-12-31',dueTo:''},(k,v)=>cookies.push([k,v])),debts:()=>fetchIrmsDebts(request,{jmbg:'0000000000000'},'00000020','2026-12-13',(k,v)=>cookies.push([k,v])),insured:()=>fetchIrmsInsured(request,{jmbg:'0000000000000'},'00000020',(k,v)=>cookies.push([k,v])),calls,cookies};
}
test('certificate login, authorized company discovery, separate cookie and complete pagination',async()=>{
 const p=portal(),data=await p.run();assert.equal(data.total,101);assert.equal(data.rows.length,101);assert.equal(data.rows[0].amount,'-81.6');assert.equal(p.cookies.length,2);assert.equal(p.cookies[1][0],'taxpayer-authorization-token-10-20');
 assert(p.calls.every(path=>!path.includes('save')&&!path.includes('submit')));
});
for(const [name,change,code] of [['wrong OIDC state',{badState:true},'LOGIN_FAILED'],['revoked authorization',{denied:true},'NOT_AUTHORIZED'],['unavailable company',{foreign:true},'NOT_AUTHORIZED'],['foreign taxpayer data',{wrongPib:true},'WRONG_COMPANY'],['duplicate pagination',{duplicate:true},'INCOMPLETE_LIST'],['changing total',{changedTotal:true},'INCOMPLETE_LIST']])test(name,async()=>{await assert.rejects(portal(change).run(),e=>e.code===code);});
test('confirmed zero list is valid',async()=>{assert.equal((await portal({empty:true}).run()).total,0);});

test('insured full employee register preserves registration history and portal display labels',async()=>{
 const data=await portal().insured();assert.equal(data.total,101);assert.equal(data.rows.length,101);assert.equal(data.rows[0].municipality,'Bar');assert.equal(data.rows[0].insuranceCode,'101');assert.equal(data.rows[0].education,'SSS');assert.equal(data.rows[0].active,false);assert.equal(data.rows[1].active,true);assert.equal(data.rows[0].idNumber,data.rows[1].idNumber);assert.notEqual(data.rows[0].id,data.rows[1].id);
 const filters={name:'djordje',idNumber:'000',municipality:'Bar',basis:'101:Zaposleni'};
 assert.equal(filterIrmsInsured(data.rows,'svi',filters).length,101);assert.equal(filterIrmsInsured(data.rows,'aktivni',filters).length,50);assert.equal(filterIrmsInsured(data.rows,'neaktivni',filters).length,51);assert.equal(filterIrmsInsured(data.rows,'svi',{...filters,municipality:'Budva'}).length,0);
 assert.equal((await portal({empty:true}).insured()).total,0);
});
test('insured fail closed for foreign company, changed total, duplicate record and unknown status',async()=>{
 for(const [change,code] of [[{foreign:true},'NOT_AUTHORIZED'],[{wrongPib:true},'WRONG_COMPANY'],[{changedTotal:true},'INCOMPLETE_LIST'],[{duplicate:true},'INCOMPLETE_LIST'],[{badStatus:true},'FORMAT_CHANGED']])await assert.rejects(portal(change).insured(),e=>e.code===code);
});
test('insured service rejects changed access/certificate and audit failure without logging personal data',async()=>{
 const firm={id:'firm',pib:'00000020'},context={scope:'agency:user',agencyId:'agency',firm,user:{id:'user'}};
 let active=1,failAudit=false,changed=false,audit,calls=0;
 const data={rows:[{id:'1',fullName:'Synthetic personal name',idNumber:'0000000000000',active:true}],total:1};
 const load=sourceLoader({'./irms-context':{getIrmsCompany:async expected=>{assert.equal(expected,firm.id);calls++;return changed&&calls%2===0?{...context,firm:{...firm,pib:'99999999'}}:context;}},'./prisma':{prisma:{agencijaSepSertifikat:{findFirst:async()=>({id:'cert',updated_at:new Date(),sifrovani_podaci:'encrypted'}),count:async()=>active}}},'./sep-secrets':{decryptSepCredentials:()=>({pfx:'synthetic',password:'secret',jmbg:'0000000000000'})},'./irms-client':{IrmsError:class extends Error{constructor(code){super(code);this.code=code;}},downloadIrmsInsured:async()=>data},'./audit':{auditLog:async input=>{if(failAudit)throw Error('AUDIT');audit=input;}}});
 const {readIrmsInsured}=load('src/lib/irms-insured.ts');assert.equal((await readIrmsInsured(firm.id)).total,1);assert(!JSON.stringify(audit).includes('0000000000000'));assert(!JSON.stringify(audit).includes('Synthetic personal name'));
 active=0;await assert.rejects(readIrmsInsured(firm.id),/ACCESS_CHANGED/);active=1;
 changed=true;calls=0;await assert.rejects(readIrmsInsured(firm.id),/ACCESS_CHANGED/);changed=false;
 failAudit=true;await assert.rejects(readIrmsInsured(firm.id),/AUDIT/);failAudit=false;
 failAudit=true;assert.equal((await readIrmsInsured(firm.id,{audit:false})).total,1);failAudit=false;
 assert.equal((await readIrmsInsured(firm.id)).total,1);
});

test('real-time debts use authorized company/date and exact cents, including confirmed empty response',async()=>{
 const rows=await portal().debts();assert.deepEqual(rows,[{revenueCode:'384211, Fond rada',mainDebit:1206,bookedInterest:420,notBookedInterest:63,totalPerRevenueCode:1689}]);assert.deepEqual(await portal({empty:true}).debts(),[]);
 assert.equal(irmsDebtCents('-0.01'),-1);assert.equal(formatIrmsDebt(322841),'3.228,41');assert.equal(formatIrmsDebt(-1),'-0,01');
 for(const value of [null,'',NaN,'1.234','1e10','999999999999999999'])assert.throws(()=>irmsDebtCents(value));
});
test('debts fail closed for unknown firm, foreign data, duplicate revenue or invalid money',async()=>{
 for(const [change,code] of [[{foreign:true},'NOT_AUTHORIZED'],[{wrongPib:true},'WRONG_COMPANY'],[{duplicate:true},'FORMAT_CHANGED'],[{badAmount:true},'FORMAT_CHANGED']])await assert.rejects(portal(change).debts(),e=>e.code===code);
});
test('debts service checks fresh company/certificate and audit, clears credentials and releases running slot after failure',async()=>{
 const firm={id:'firm',pib:'00000020'},context={scope:'agency:user',agencyId:'agency',firm,user:{id:'user'}};
 let active=1,failAudit=false,changed=false,changeDuringDownload=false,credentials;
 const load=sourceLoader({'./irms-context':{getIrmsCompany:async expected=>{assert.equal(expected,firm.id);return changed?{...context,firm:{...firm,pib:'99999999'}}:context;}},'./prisma':{prisma:{agencijaSepSertifikat:{findFirst:async()=>({id:'cert',updated_at:new Date(),sifrovani_podaci:'encrypted'}),count:async()=>active}}},'./sep-secrets':{decryptSepCredentials:()=>credentials={pfx:'synthetic',password:'secret',jmbg:'0000000000000'}},'./irms-client':{IrmsError:class extends Error{constructor(code){super(code);this.code=code;}},downloadIrmsDebts:async()=>{changed=changeDuringDownload;return[];}},'./audit':{auditLog:async()=>{if(failAudit)throw Error('AUDIT');}}});
 const {readIrmsDebts}=load('src/lib/irms-debts.ts');assert.deepEqual((await readIrmsDebts(firm.id,'2026-12-13')).rows,[]);assert.equal(credentials.password,'');
 active=0;await assert.rejects(readIrmsDebts(firm.id,'2026-12-13'),/ACCESS_CHANGED/);active=1;
 changeDuringDownload=true;await assert.rejects(readIrmsDebts(firm.id,'2026-12-13'),/ACCESS_CHANGED/);changeDuringDownload=false;changed=false;
 failAudit=true;await assert.rejects(readIrmsDebts(firm.id,'2026-12-13'),/AUDIT/);failAudit=false;
 assert.equal((await readIrmsDebts(firm.id,'2026-12-13')).rows.length,0);
});

test('analytical card binds report PIB and authenticated taxpayer, all revenues and original PDF',async()=>{assert.equal((await portal().card()).bytes.toString(),'%PDF-1.7\nsynthetic');});
test('analytical card rejects unauthorized firm and invalid PDF',async()=>{await assert.rejects(portal({foreign:true}).card(),e=>e.code==='NOT_AUTHORIZED');await assert.rejects(portal({html:true}).card(),e=>e.code==='INVALID_PDF');await assert.rejects(portal({badPdf:true}).card(),e=>e.code==='INVALID_PDF');});
test('card period validates calendar, order, legacy year and optional due date',()=>{
 for(const value of [{from:'2026-02-30',to:'2026-12-31',dueTo:''},{from:'2026-12-31',to:'2026-01-01',dueTo:''},{from:'2025-01-01',to:'2026-01-01',dueTo:''},{from:'2026-01-01',to:'2026-12-31',dueTo:'bad'}])assert.throws(()=>validateIrmsCardPeriod(value));
 assert.equal(validateIrmsCardPeriod({from:'2024-02-29',to:'2024-12-31',dueTo:'2026-12-13'}).from,'2024-02-29');
});

test('card endpoint enforces period, expected firm, export right, certificate revision and audit before delivery',async()=>{
 const {NextRequest}=require('next/server'),firm={id:'00000000-0000-0000-0000-000000000020',pib:'00000020'};
 let active=1,allowed=true,auditFail=false,downloads=0;
 const context={scope:'agency:user',agencyId:'agency',firm,user:{id:'user'}};
 const load=sourceLoader({'@/lib/irms-context':{getIrmsCompany:async expected=>{assert.equal(expected,firm.id);return context;}},'@/lib/permissions':{hasPermission:async()=>allowed},'@/lib/sep-secrets':{decryptSepCredentials:()=>({pfx:'synthetic',password:'secret',jmbg:'0000000000000'})},'@/lib/prisma':{prisma:{agencijaSepSertifikat:{findFirst:async()=>({id:'cert',sifrovani_podaci:'encrypted',updated_at:new Date()}),count:async()=>active}}},'@/lib/irms-client':{IrmsError:class extends Error{},downloadIrmsAnalyticalCard:async(c,pib,period)=>{assert.equal(pib,firm.pib);assert.equal(period.from,'2026-01-01');downloads++;return{bytes:Buffer.from('%PDF-1.7\nsynthetic')};}},'@/lib/audit':{auditLog:async()=>{if(auditFail)throw Error('SECRET');}}});
 const {GET}=load('src/app/agencija/irms/analiticka-kartica/pdf/route.ts');
 const request=(extra='',site='same-origin')=>new NextRequest(`http://localhost:3000/agencija/irms/analiticka-kartica/pdf?firma_id=${firm.id}&od=2026-01-01&do=2026-12-31${extra}`,{headers:{'sec-fetch-site':site}});
 let res=await GET(request('&download=1'));assert.equal(res.status,200);assert.match(res.headers.get('content-disposition'),/^attachment;/);assert.match(res.headers.get('cache-control'),/no-store/);
 res=await GET(request());assert.match(res.headers.get('content-disposition'),/^inline;/);
 allowed=false;const before=downloads;assert.equal((await GET(request())).status,403);assert.equal(downloads,before);allowed=true;
 active=0;assert.equal((await GET(request())).status,409);active=1;
 auditFail=true;res=await GET(request());assert.equal(res.status,502);assert(!(await res.text()).includes('SECRET'));
 assert.equal((await GET(request('','cross-site'))).status,403);
 const invalid=new NextRequest(`http://localhost:3000/agencija/irms/analiticka-kartica/pdf?firma_id=${firm.id}&od=2026-02-30&do=2026-12-31`);assert.equal((await GET(invalid)).status,400);
});

test('PDF uses verified company/detail and preserves original binary',async()=>{const p=portal(),pdf=await p.pdf();assert.equal(pdf.bytes.toString(),'%PDF-1.7\nsynthetic');assert.equal(pdf.row.id,'100');assert(p.calls.includes('/public/api/tp/20/return-sheet/download-returnsheet-pdf/100'));});
for(const [name,change,code] of [['wrong document',{wrongReturn:true},'WRONG_RETURN'],['foreign document',{wrongPib:true},'WRONG_COMPANY'],['no PDF',{noPdf:true},'PDF_UNAVAILABLE'],['HTML returned as PDF',{html:true},'INVALID_PDF'],['invalid PDF signature',{badPdf:true},'INVALID_PDF']])test(name,async()=>{const p=portal(change);await assert.rejects(p.pdf(),e=>e.code===code);if(change.wrongReturn||change.wrongPib)assert(!p.calls.some(c=>c.includes('download-returnsheet-pdf')));});

test('document lookup is bound to agency, active firm, PIB and export rights',async()=>{
 let allowed=true,captured;const firm={id:'00000000-0000-0000-0000-000000000020',pib:'00000020'};
 const load=sourceLoader({'./irms-context':{getIrmsCompany:async expected=>{assert.equal(expected,firm.id);return{agencyId:'agency',firm,user:{id:'user'}};}},'./permissions':{hasPermission:async()=>allowed},'./prisma':{prisma:{irmsPrijava:{findFirst:async args=>{captured=args.where;return{podaci:{id:'100'}};}}}}});
 const {getIrmsDocument}=load('src/lib/irms-document.ts');await getIrmsDocument('100',firm.id,true);assert.deepEqual(captured,{agencija_id:'agency',firma_id:firm.id,pib:'00000020',irms_id:'100'});
 allowed=false;await assert.rejects(getIrmsDocument('100',firm.id,true),/ACCESS_DENIED/);await assert.rejects(getIrmsDocument('../100',firm.id),/NOT_FOUND/);
});

test('PDF endpoint exports only after fresh access/certificate checks and successful audit',async()=>{
 const {NextRequest}=require('next/server');
 const firm={id:'00000000-0000-0000-0000-000000000020',pib:'00000020'};
 const context={scope:'agency:user',agencyId:'agency',firm,user:{id:'user'},row:{id:'100'}};
 let active=1,failAudit=false,audits=0,downloads=0;
 const load=sourceLoader({'@/lib/irms-document':{getIrmsDocument:async()=>context},'@/lib/irms-context':{getIrmsCompany:async()=>context},'@/lib/sep-secrets':{decryptSepCredentials:()=>({pfx:'synthetic',password:'secret',jmbg:'0000000000000'})},'@/lib/prisma':{prisma:{agencijaSepSertifikat:{findFirst:async()=>({id:'cert',sifrovani_podaci:'encrypted',updated_at:new Date()}),count:async()=>active}}},'@/lib/irms-client':{IrmsError:class extends Error{},downloadIrmsPdf:async()=>{downloads++;return{bytes:Buffer.from('%PDF-1.7\nsynthetic'),row:{type:'PD'}};}},'@/lib/audit':{auditLog:async()=>{if(failAudit)throw Error('SECRET INTERNAL ERROR');audits++;}}});
 const {GET}=load('src/app/agencija/irms/prijave/detalji/[id]/pdf/route.ts');
 const request=(download=false,site='same-origin')=>new NextRequest(`http://localhost:3000/agencija/irms/prijave/detalji/100/pdf?firma_id=${firm.id}${download?'&download=1':''}`,{headers:{'sec-fetch-site':site}});
 const params={params:Promise.resolve({id:'100'})};
 let res=await GET(request(true),params);assert.equal(res.status,200);assert.equal(res.headers.get('content-type'),'application/pdf');assert.match(res.headers.get('content-disposition'),/^attachment;/);assert.match(res.headers.get('cache-control'),/no-store/);assert.equal(await res.text(),'%PDF-1.7\nsynthetic');assert.equal(audits,1);
 res=await GET(request(),params);assert.match(res.headers.get('content-disposition'),/^inline;/);
 active=0;res=await GET(request(),params);assert.equal(res.status,409);active=1;
 failAudit=true;res=await GET(request(),params);assert.equal(res.status,502);assert(!(await res.text()).includes('SECRET'));
 const before=downloads;res=await GET(request(false,'cross-site'),params);assert.equal(res.status,403);assert.equal(downloads,before);
});

test('import endpoint rejects cross-origin and stale company before reading certificate',async()=>{
 const {NextRequest}=require('next/server');let contexts=0;
 const load=sourceLoader({'@/lib/irms-context':{getIrmsCompany:async()=>{contexts++;throw Error('changed');}},'@/lib/prisma':{prisma:{}},'@/lib/irms-store':{},'@/lib/app-url':{getPublicAppUrl:()=> 'http://localhost:3000'}});
 const {POST}=load('src/app/agencija/irms/prijave/preuzmi/route.ts');
 let res=await POST(new NextRequest('http://localhost:3000/agencija/irms/prijave/preuzmi',{method:'POST',headers:{origin:'https://other.invalid'}}));assert.equal(res.status,403);assert.equal(contexts,0);
 res=await POST(new NextRequest('http://localhost:3000/agencija/irms/prijave/preuzmi',{method:'POST',headers:{origin:'http://localhost:3000','x-firma-id':'00000000-0000-0000-0000-000000000000'}}));assert.equal(res.status,403);assert.equal(contexts,1);
});
