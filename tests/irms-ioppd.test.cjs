/* eslint-disable @typescript-eslint/no-require-imports -- IOPPD protocol tests use synthetic employee data only. */
const {test}=require('node:test'),assert=require('node:assert/strict');
const {sourceLoader}=require('./helpers/source-loader.cjs');
const load=sourceLoader({'./prisma':{prisma:{}}});
const {buildIoppdXml}=load('src/lib/payroll-ioppd-xml.ts'),{ioppdXmlValues}=load('src/lib/irms-ioppd-xml.ts'),{ioppdCodec}=load('src/lib/irms-ioppd-client.ts'),core=load('src/lib/irms-vat-client.ts');
const zero={osnovicaCent:0,porezCent:0,zaposleniPioCent:0,zaposleniZdravstvoCent:0,zaposleniNezaposleniCent:0,poslodavacPioCent:0,poslodavacZdravstvoCent:0,poslodavacNezaposleniCent:0,fondRadaCent:0};
function monthData(count=1){return{godina:2026,mjesec:11,calculations:[],employeeCount:count,invalidEmployeeCount:0,totals:zero,lines:Array.from({length:count},(_,index)=>({...zero,redniBroj:index+1,jmbg:index?'0201990123456':'0101990123456',imePrezime:index?'QA DRUGI':'QA & RADNIK <TEST>',sifra:'001',nazivPrimanja:'Zarada',periodOd:new Date('2026-11-01'),periodDo:new Date('2026-11-30'),brutoCent:100000,osnovicaCent:100000,porezCent:1000,zaposleniPioCent:10000,poslodavacNezaposleniCent:500,fondRadaCent:200}))};}
test('existing XML builder parses into numeric nested payload; leading-zero JMB and escaped names preserved; tax 097 and arrays retained',()=>{
 const xml=buildIoppdXml(monthData()),parsed=ioppdXmlValues(xml),rows=parsed.PojedinacniObracun.Unos;
 assert.equal(rows.length,2);assert.equal(rows[0]['Unos-PIB'],'0101990123456');assert.equal(rows[0]['Unos-PrezimeIIme'],'QA & RADNIK <TEST>');assert.equal(rows[1]['Unos-OsnovID'],97);assert.equal(rows[1]['Unos-TeretOsiguranikaPorez'],10);assert.equal(rows[0]['Unos-TeretOsiguranikaPIO'],100);
 assert.deepEqual(ioppdXmlValues(xml.replaceAll('Izvjestaj','IOPPD_2026'),'IOPPD_2026'),parsed);
 const single=monthData();single.lines[0].porezCent=0;assert.equal(ioppdXmlValues(buildIoppdXml(single)).PojedinacniObracun.Unos.length,1);
});
test('malformed XML, entity declarations, invalid JMB and unsupported fields fail closed',()=>{
 const xml=buildIoppdXml(monthData());
 for(const invalid of [xml.replace('0101990123456','partial'),xml.replace('<Unos-PIB>','<Unos-PIB>&unknown;'),xml.replace('</Izvjestaj>','<Unknown>1</Unknown></Izvjestaj>'),xml.replace('<Ukupno>','<!DOCTYPE x><Ukupno>'),xml.replace('</Unos>','</Wrong>')])assert.throws(()=>ioppdXmlValues(invalid),/IOPPD_XML_UNSUPPORTED/);
});
function fixture(){
 const xml=buildIoppdXml(monthData()),state={sheet:null,created:0,writes:[],mutateValues:false,failValidation:false,failSave:false};
 const sheet=()=>({id:5,taxpayerId:9,taxpayerUin:'00000020',returnSheetTypeCode:'IOPPD',returnSheetVersionCode:'IOPPDv1',returnSheetModelCode:'NORMAL',periodCode:'2611',returnSheetStatusCode:'DATAENTRY',returnSheetStatusName:'Nacrt',isDigitallySigned:false,signatureDate:null,documentNumber:'IOPPD QA',formData:xml});
 const request=async(url,options={})=>{
  assert(!/\/submit|signature|reject|\/clear/.test(url));assert(url.startsWith('https://irms.tax.gov.me/public/api/tp/9/'));const payload=options.body?JSON.parse(options.body):null;let result;
  if(payload)state.writes.push({url,payload});
  if(url.includes('/return-sheets/taxpayer/'))result={page:1,total:state.sheet?1:0,results:state.sheet?[state.sheet]:[]};
  else if(url.endsWith('/IOPPD/periods'))result=[{id:623,code:'2611'}];
  else if(url.endsWith('/return-sheet-types'))result=[{id:2,code:'IOPPD'}];
  else if(url.endsWith('/normal')){assert.equal(payload.returnSheetTypeCode,'IOPPD');state.created++;state.sheet=sheet();result={id:5};}
  else if(url.includes('/return-sheet-module/'))result={returnSheet:state.sheet,returnSheetVersion:{formDefinition:JSON.stringify({xmlRoot:'Izvjestaj',calcRegistry:[]})}};
  else if(url.endsWith('/validate-xml-schema'))result={isSuccess:!state.failValidation,formDataXml:state.mutateValues?xml.replace('1000.00','1001.00'):xml};
  else if(url.endsWith('/return-sheet/5')){
   assert.equal(options.method,'PUT');assert.equal(payload.xmlRoot,'Izvjestaj');const data=JSON.parse(payload.formData);assert.equal(data.PojedinacniObracun.Unos.length,2);assert.equal(data.PojedinacniObracun.Unos[0]['Unos-PIB'],'0101990123456');result={isSuccess:!state.failSave};if(!state.failSave)state.sheet={...state.sheet,returnSheetStatusCode:'SUBMITTEDVALID',returnSheetStatusName:'Sačuvano bez greške'};
  }else throw Error('UNEXPECTED_PATH');
  return{status:200,body:JSON.stringify(result)};
 };
 const session={taxpayerId:'9',token:'token'},inspect=()=>core.inspectVatSession(request,session,'00000020','2611','IOPPD');
 return{state,sheet,inspect,run:async()=>core.transferVatSession(request,session,'00000020',xml,(await inspect()).plan,async()=>{},ioppdCodec)};
}
test('IOPPD creates and saves unsigned through shared transport; repeated prepare/update reuses same return',async()=>{
 const f=fixture();const result=await f.run();assert.equal(result.id,'5');assert.equal(result.status,'Sačuvano bez greške');assert.equal(f.state.created,1);await f.run();assert.equal(f.state.created,1);assert(f.state.writes.some(w=>w.url.endsWith('/validate-xml-schema')));
});
test('changed XML, server validation rejection and signed return never produce successful save',async()=>{
 const f=fixture();f.state.mutateValues=true;await assert.rejects(f.run(),/VAT_VALUES_CHANGED/);assert(!f.state.writes.some(w=>w.url.endsWith('/return-sheet/5')));
 f.state.mutateValues=false;f.state.failValidation=true;await assert.rejects(f.run(),/VAT_INVALID_XML/);f.state.failValidation=false;f.state.sheet={...f.sheet(),isDigitallySigned:true};await assert.rejects(f.inspect(),/VAT_NOT_EDITABLE/);
});
test('IOPPD service rejects missing calculations, wrong context, closed year and stale month before remote changes',async()=>{
 let noData=true,locked=false,allowed=true,changedCert=false,remoteWrites=0;const credentials={pfx:'secret',password:'secret',jmbg:'secret'},cert={id:'cert',sifrovani_podaci:'cipher',updated_at:new Date('2026-01-01')};
 const mocks={
  '@/app/agencija/plate/_shared':{getPlateContext:async action=>{assert.equal(action,'export');return{allowed,user:{id:'user',agencija_id:'agency'},firma:{id:'firm'},godina:{id:'year',godina:2026,zakljucena:locked}};}},
  './irms-context':{getIrmsCompany:async()=>({scope:'scope',agencyId:'agency',user:{id:'user'},firm:{id:'firm',pib:'00000020'}})},
  './permissions':{hasPermission:async()=>allowed},'./payroll-ioppd':{buildIoppdReportLines:load('src/lib/payroll-ioppd.ts').buildIoppdReportLines,getIoppdCalculationsForMonth:async()=>[],buildIoppdMonthData:()=>monthData(noData?0:1)},
  './prisma':{prisma:{agencijaSepSertifikat:{findFirst:async()=>({...cert,updated_at:changedCert?new Date('2026-02-01'):cert.updated_at})},$transaction:async fn=>fn({$queryRaw:async()=>[{locked:true}],poslovnaGodina:{findFirst:async()=>({})}})}},
  './sep-secrets':{decryptSepCredentials:()=>{Object.assign(credentials,{pfx:'secret',password:'secret',jmbg:'secret'});return credentials;}},'./audit':{auditLog:async()=>{},auditLogInTransaction:async()=>{}},
  './irms-ioppd-client':{inspectIrmsIoppd:async()=>({id:null,revision:'a'.repeat(64),periodCode:'2611'}),transferIrmsIoppd:async(_c,_p,_x,_plan,guard)=>{changedCert=true;await guard();remoteWrites++;}}
 };
 const service=sourceLoader(mocks)('src/lib/irms-ioppd.ts'),input={firmId:'firm',yearId:'year',month:11};
 await assert.rejects(service.prepareIrmsIoppd(input),/IOPPD_NO_DATA/);noData=false;
 const prepared=await service.prepareIrmsIoppd(input);assert.equal(credentials.pfx,'');
 await assert.rejects(service.saveIrmsIoppd(input,prepared.plan,'stale'),/VAT_CHANGED/);assert.equal(remoteWrites,0);
 await assert.rejects(service.saveIrmsIoppd(input,prepared.plan,prepared.localHash),/ACCESS_CHANGED/);assert.equal(credentials.password,'');assert.equal(remoteWrites,0);
 locked=true;await assert.rejects(service.prepareIrmsIoppd(input),/ACCESS_CHANGED/);locked=false;allowed=false;await assert.rejects(service.prepareIrmsIoppd(input),/ACCESS_CHANGED/);
});
