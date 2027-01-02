/* eslint-disable @typescript-eslint/no-require-imports -- VAT protocol regression: no live external writes. */
const {test}=require('node:test'),assert=require('node:assert/strict');
const {sourceLoader}=require('./helpers/source-loader.cjs');
const client=sourceLoader()('src/lib/irms-vat-client.ts');
const names=client.vatXmlNames;
function xml(){return`<?xml version="1.0"?><PR_PDV_2025>${names.map(n=>`<${n}>${n==='BezTransakcija'||n==='ZahtjevamPovracaj'?'false':n==='Iznos10'?'5178.8000':['Iznos16','Iznos24','Iznos28'].includes(n)?'898.8000':'0.0000'}</${n}>`).join('')}</PR_PDV_2025>`;}
function fixture(){
 const state={sheet:null,duplicate:false,failValidation:false,failSave:false,timeout:false,calls:[],guard:0,create:0};
 const sheet=(status='DATAENTRY')=>({id:123,taxpayerId:9,taxpayerUin:'00000020',returnSheetTypeCode:'PR-PDV2',returnSheetVersionCode:'PR-PDV2v6',returnSheetModelCode:'NORMAL',periodCode:'2611',returnSheetStatusCode:status,returnSheetStatusName:status,documentNumber:'QA123',isDigitallySigned:false,signatureDate:null,formData:xml(),periodYear:2026,periodMonth:11});
 const request=async(url,options={})=>{
  assert(url.startsWith('https://irms.tax.gov.me/public/api/tp/9/'));assert.equal(options.token,'token');assert(!/\/submit|signature|\/reject|\/clear/.test(url));
  state.calls.push({url,options});const payload=options.body?JSON.parse(options.body):null;
  let result;
  if(url.includes('/return-sheets/taxpayer/')){const rows=state.sheet?[state.sheet]:[];if(state.duplicate)rows.push({...state.sheet,id:124});result={total:rows.length,page:1,results:rows};}
  else if(url.endsWith('/periods'))result=[{id:623,code:'2611'}];
  else if(url.endsWith('/return-sheet-types'))result=[{id:1,code:'PR-PDV2'}];
  else if(url.endsWith('/normal')){assert.equal(options.method,'POST');assert.deepEqual(payload,{taxpayerId:9,returnSheetTypeId:1,returnSheetTypeCode:"PR-PDV2",periodId:623});state.create++;state.sheet=sheet('CREATED');result={id:123};}
  else if(url.includes('/return-sheet-module/'))result={returnSheet:state.sheet,returnSheetVersion:{formDefinition:JSON.stringify({xmlRoot:'PR_PDV_2025'})}};
  else if(url.endsWith('/data-entry')){assert.equal(options.method,'PUT');state.sheet={...state.sheet,returnSheetStatusCode:'DATAENTRY'};result={};}
  else if(url.endsWith('/validate-xml-schema'))result={isSuccess:!state.failValidation,formDataXml:payload.formDataXml};
  else if(url.endsWith('/return-sheet/123')){
   assert.equal(options.method,'PUT');assert.equal(payload.xmlRoot,'PR_PDV_2025');assert.deepEqual(JSON.parse(payload.formData),client.vatXmlValues(xml()));assert.deepEqual(JSON.parse(payload.formContext).PR_PDV_2025,JSON.parse(payload.formData));
   if(state.timeout)throw Error('timeout');result={isSuccess:!state.failSave,warnings:[]};if(!state.failSave)state.sheet={...state.sheet,returnSheetStatusCode:'SUBMITTEDVALID',returnSheetStatusName:'SUBMITTEDVALID'};
  }else throw Error('UNEXPECTED_PATH');
  return{status:200,body:JSON.stringify(result)};
 };
 const session={taxpayerId:'9',token:'token'},inspect=()=>client.inspectVatSession(request,session,'00000020','2611');
 return{state,sheet,inspect,save:plan=>client.transferVatSession(request,session,'00000020',xml(),plan,async()=>{state.guard++;})};
}
test('creates, schema validates, saves unsigned and confirms values; repeated prepare reuses same return',async()=>{
 const f=fixture();const {plan}=await f.inspect();assert.equal(plan.id,null);const result=await f.save(plan);assert.equal(result.id,'123');assert.equal(f.state.create,1);assert.equal(result.status,'SUBMITTEDVALID');assert(f.state.guard>=3);
 const next=await f.inspect();assert.equal(next.plan.id,'123');await f.save(next.plan);assert.equal(f.state.create,1);
});
test('blocks signed or processed or multiple active returns without writes',async()=>{
 for(const status of ['BOOKED','READYFORPROCESSING','READYFORBOOKING']){const f=fixture();f.state.sheet=f.sheet(status);await assert.rejects(f.inspect(),/VAT_NOT_EDITABLE/);assert(f.state.calls.every(c=>!c.options.body));}
 const f=fixture();f.state.sheet={...f.sheet(),isDigitallySigned:true};await assert.rejects(f.inspect(),/VAT_NOT_EDITABLE/);f.state.sheet=f.sheet();f.state.duplicate=true;await assert.rejects(f.inspect(),/MULTIPLE/);
});
test('changed draft and foreign taxpayer fail before writing',async()=>{
 const f=fixture();f.state.sheet=f.sheet();const {plan}=await f.inspect();f.state.sheet.formData=xml().replace('5178.8000','6000.0000');await assert.rejects(f.save(plan),/VAT_CHANGED/);assert(f.state.calls.every(c=>!c.options.body));
 f.state.sheet={...f.sheet(),taxpayerId:10};await assert.rejects(f.inspect(),/WRONG_COMPANY/);
});
test('schema rejection prevents save; invalid save and timeout are never submitted or retried',async()=>{
 const f=fixture();f.state.sheet=f.sheet();f.state.failValidation=true;await assert.rejects(f.save((await f.inspect()).plan),/VAT_INVALID_XML/);assert(!f.state.calls.some(c=>c.url.endsWith('/return-sheet/123')));
 f.state.failValidation=false;f.state.failSave=true;await assert.rejects(f.save((await f.inspect()).plan),/VAT_VALIDATION_FAILED/);
 f.state.failSave=false;f.state.timeout=true;const before=f.state.calls.length;await assert.rejects(f.save((await f.inspect()).plan),/timeout/);assert.equal(f.state.calls.slice(before).filter(c=>c.url.endsWith('/return-sheet/123')).length,1);
});
test('XML parser requires exact known values, no entities, duplicates or missing fields',()=>{
 assert.equal(client.vatXmlValues(xml()).Iznos28,898.8);
 for(const bad of [xml().replace('<Iznos10>','<Iznos10>&xx;'),xml().replace('</PR_PDV_2025>','<Iznos10>1</Iznos10></PR_PDV_2025>'),xml().replace(/<Iznos20>.*?<\/Iznos20>/,''),xml().replace('5178.8000','NaN')])assert.throws(()=>client.vatXmlValues(bad),/INVALID_VAT_XML/);
});
test('same XML builder serves export and direct transfer with manual corrections and split defaults',()=>{
 const {buildPdvXml}=sourceLoader()('src/lib/pdv-xml.ts');
 const rows=[{sifra:'10',sistemska_vrijednost:'5178.80',rucna_vrijednost:'6000.00'},{sifra:'16',sistemska_vrijednost:'1041.32',rucna_vrijednost:null},{sifra:'24',sistemska_vrijednost:'1041.32',rucna_vrijednost:null},{sifra:'28',sistemska_vrijednost:'1041.32',rucna_vrijednost:null}];
 const values=client.vatXmlValues(buildPdvXml(rows));assert.equal(values.Iznos10,6000);assert.equal(values.Iznos28,1041.32);assert.equal(values.Iznos21B,0);assert.equal(values.BezTransakcija,false);
});
test('service rejects stale local XML and certificate changes before any external write; clears credentials',async()=>{
 const data={id:'return',pdv_period_id:'period',pdv_period:{status:'OPEN'},stavke:[]},cert={id:'cert',sifrovani_podaci:'encrypted',updated_at:new Date('2026-01-01')};
 let allow=true,changed=false,transfers=0;const credentials={pfx:'secret',password:'secret',jmbg:'secret'};
 const irms={agencyId:'agency',user:{id:'user'},firm:{id:'firm',pib:'00000020'},scope:'scope'};
 const load=sourceLoader({'./prisma':{prisma:{pdvPrijava:{findFirst:async()=>data},agencijaSepSertifikat:{findFirst:async()=>({...cert,updated_at:changed?new Date('2026-02-01'):cert.updated_at})},$transaction:async fn=>fn({$queryRaw:async()=>[{locked:true}],poslovnaGodina:{findFirst:async()=>({})},pdvPeriod:{findFirst:async()=>({})}})}},'./pdv-service':{advanceExportIssue:async()=>data.issue,requirePdvContext:async()=>({agencijaId:'agency',user:{id:'user'},firma:{id:'firm'},poslovnaGodina:{id:'year',godina:2026,zakljucena:false}})},'./irms-context':{getIrmsCompany:async()=>irms},'./permissions':{hasPermission:async()=>allow},'./sep-secrets':{decryptSepCredentials:()=>{Object.assign(credentials,{pfx:'secret',password:'secret',jmbg:'secret'});return credentials;}},'./audit':{auditLog:async()=>{},auditLogInTransaction:async()=>{}},'./irms-vat-client':{vatXmlValues:()=>({}),inspectIrmsVat:async()=>({id:null,revision:'a'.repeat(64),periodCode:'2611'}),transferIrmsVat:async(_credentials,_pib,_xml,_plan,beforeWrite)=>{changed=true;await beforeWrite();transfers++;return{};}}});
 const service=load('src/lib/irms-vat.ts'),input={firmId:'firm',yearId:'year',returnId:'return',month:11};
 data.stavke=[['20','43'],['25','43'],['26','0'],['27','86']].map(([sifra,sistemska_vrijednost])=>({sifra,sistemska_vrijednost,rucna_vrijednost:null}));
 await assert.rejects(service.prepareIrmsVat(input),/VAT_IMPORT_DEDUCTION/);
 assert.equal(transfers,0);
 data.stavke=[];
 data.issue="Nedostaje umanjenje";
 await assert.rejects(service.prepareIrmsVat(input),/VAT_ADVANCE/);
 assert.equal(transfers,0);
 data.issue=null;
 const prepared=await service.prepareIrmsVat(input);assert.equal(credentials.pfx,'');
 await assert.rejects(service.saveIrmsVat(input,prepared.plan,'bad'),/VAT_CHANGED/);assert.equal(transfers,0);
 await assert.rejects(service.saveIrmsVat(input,prepared.plan,prepared.localHash),/ACCESS_CHANGED/);assert.equal(transfers,0);assert.equal(credentials.password,'');
 allow=false;await assert.rejects(service.prepareIrmsVat(input),/ACCESS_CHANGED/);
});

test('field 21 in both totals exports both amounts, archived single-sided XML stays unchanged', () => {
  const {buildPdvXml} = sourceLoader()('src/lib/pdv-xml.ts');
  const xmlFor = output => buildPdvXml([['16','21.01'],['21','3.22'],['24',output]].map(([sifra,sistemska_vrijednost]) =>
    ({sifra,sistemska_vrijednost,rucna_vrijednost:null})));
  assert.match(xmlFor('24.23'), /<Iznos21B>3.2200/);
  assert.match(xmlFor('21.01'), /<Iznos21B>0.0000/);
});
