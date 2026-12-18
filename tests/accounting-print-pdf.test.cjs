/* eslint-disable @typescript-eslint/no-require-imports */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const React=require('react');
const {sourceLoader}=require('./helpers/source-loader.cjs');
function loadAccountingPrint(load) {
 const file='src/lib/accounting-print-pdf.tsx';
 if (process.getBuiltinModule) return load(file);
 // Older local Node 20 lacks this lookup. Keep the real createRequire and React renderer.
 process.getBuiltinModule = name => {
  assert.equal(name, 'module');
  return require('node:module');
 };
 try { return load(file); } finally { delete process.getBuiltinModule; }
}
function fixture({allowed=true,ready=true}={}) {
 const calls={audit:[],templates:[],permissions:[],renders:[]};
 const template=kind=>({__esModule:true,default:async props=>{calls.templates.push({kind,props});return React.createElement('main',{'data-pdf-ready':ready},React.createElement('div',{className:'print-toolbar'},React.createElement(()=>{throw Error('Client controls must not render');})),React.createElement('h1',null,'Kupci <test>'));}});
 const load=sourceLoader({
 'next/navigation':{unstable_rethrow:()=>{}},
 '@/lib/auth':{requireAnyRole:async()=>({id:'u',agencija_id:'a',rola:'admin_agencije'})},
 '@/lib/work-context':{readWorkContext:async()=>({firmaId:'f',poslovnaGodinaId:'y'})},
 '@/lib/permissions':{hasAnyPermissionSet:async(...args)=>{calls.permissions.push(args);return allowed;}},
 '@/lib/prisma':{prisma:{nalog:{findFirst:async()=>({firma_id:'f',poslovna_godina_id:'y'})}}},
 '@/lib/audit':{auditLog:async a=>calls.audit.push(a)},
 '@/lib/fiscal-pdf':{htmlPdf:async html=>{calls.renders.push(html);return Buffer.from('%PDF-test');}},
 ...Object.fromEntries(['dnevnik-knjizenja','kartica-konta','kif','kuf','nalozi'].map(kind=>['@/components/accounting-print/'+kind,template(kind)]))
 });return {lib:loadAccountingPrint(load),calls,load};
}
test('all accounting exports preserve filters, require export and audit the scoped document',async()=>{
 for(const kind of ['dnevnik-knjizenja','kartica-konta','kif','kuf','nalozi']) {
 const f=fixture();const r=await f.lib.accountingPdfResponse(new Request('http://localhost/stampa/x/pdf?datum_od=2026-10-01&datum_do=2026-10-31&partner=abc'),kind,'11111111-1111-4111-8111-111111111111');
 assert.equal(r.status,200);assert.equal(r.headers.get('Content-Type'),'application/pdf');assert.match(r.headers.get('Content-Disposition'),/attachment/);
 assert.equal(f.calls.audit[0].firmaId,'f');assert.equal(f.calls.audit[0].novaVrijednost.poslovnaGodinaId,'y');
 assert(f.calls.permissions[0][1].every(set=>set.some(p=>p.akcija==='export'&&p.firmaId==='f')));
 if(kind!=='nalozi')assert.equal((await f.calls.templates[0].props.searchParams).partner,'abc');
 assert.match(f.calls.renders[0],/Kupci &lt;test&gt;/);assert(!f.calls.renders[0].includes('Client controls'));
 }
});
test('denied exports, unavailable print views and invalid dates never reach Chrome',async()=>{
 for(const [opts,url,status] of [[{allowed:false},'',403],[{ready:false},'',404],[{},'?datum_od=2026-02-30',400],[{},'?datum_od=2026-11-01&datum_do=2026-10-01',400]]) {
 const f=fixture(opts);const r=await f.lib.accountingPdfResponse(new Request('http://localhost/pdf'+url),'kif');assert.equal(r.status,status);assert.equal(f.calls.renders.length,0);assert.equal(f.calls.audit.length,0);
 }
});
test('PDF links retain account, partner and date filters',()=>{
 const {accountingPdfHref}=fixture().load('src/lib/accounting-pdf-link.ts');
 const url=new URL(accountingPdfHref('kartica-konta',{konto:'2020',partner:'A&B',datum_od:'2026-10-01',jedinica:'NONE'}),'http://localhost');
 assert.equal(url.pathname,'/stampa/kartica-konta/pdf');assert.equal(url.searchParams.get('partner'),'A&B');assert.equal(url.searchParams.get('jedinica'),'NONE');
});
