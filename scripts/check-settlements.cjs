/* eslint-disable @typescript-eslint/no-require-imports -- PostgreSQL rollback regression. */
require('@next/env').loadEnvConfig(process.cwd(),false,{info(){},error(){}});
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto'),{PrismaClient}=require('@prisma/client');
const {sourceLoader,transactionProxy}=require('../tests/helpers/source-loader.cjs');
const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const db=new PrismaClient({log:[{emit:'event',level:'query'}]}),rollback=Error('ROLLBACK_SETTLEMENTS');const date=s=>new Date(s+'T00:00:00Z');
let queryCount=0;
db.$on('query',()=>queryCount++);
(async()=>{try{await db.$transaction(async tx=>{
 const agency=await tx.agencija.create({data:{naziv:'Settlement QA'}}),other=await tx.agencija.create({data:{naziv:'Settlement foreign QA'}});
 const company=await tx.firma.create({data:{agencija_id:agency.id,naziv:'Settlement fixture'}});
 const year=await tx.poslovnaGodina.create({data:{firma_id:company.id,godina:2026,datum_od:date('2026-01-01'),datum_do:date('2026-12-31'),zakljucena:true}});
 const next=await tx.poslovnaGodina.create({data:{firma_id:company.id,godina:2027,datum_od:date('2027-01-01'),datum_do:date('2027-12-31')}});
 const admin=await tx.korisnik.create({data:{agencija_id:agency.id,korisnicko_ime:randomUUID(),lozinka_hash:'disabled',rola:'admin_agencije'}});
 await require('../tests/helpers/accounting-subscription.cjs').accountingSubscription(tx,agency,admin);
 const worker=await tx.korisnik.create({data:{agencija_id:agency.id,korisnicko_ime:randomUUID(),lozinka_hash:'disabled',rola:'korisnik_agencije'}});
 const partner=await tx.komitent.create({data:{agencija_id:agency.id,scope:'AGENCY',naziv:'Settlement partner'}});
 let account=await tx.firmaKonto.create({data:{firma_id:company.id,sifra:'2020',naziv:'Kupci',tip_konta:'analiticko',analitika_obavezna:true,override_type:'CUSTOM'}});
 let bank=await tx.firmaKonto.create({data:{firma_id:company.id,sifra:'2410',naziv:'Banka',tip_konta:'analiticko',override_type:'CUSTOM'}});
 const type=await tx.vrstaNaloga.findFirst()||await tx.vrstaNaloga.create({data:{sistemska: true, sifra:'QA',naziv:'QA',prefiks:'QA'}});
 let num=800000;async function journal(amount,doc,yearId=year.id,day='2026-03-01',source_type='MANUAL'){return tx.nalog.create({data:{agencija_id:agency.id,firma_id:company.id,poslovna_godina_id:yearId,vrsta_naloga_id:type.id,broj:++num,datum:date(day),status:'POSTED',source_type,kreirao_korisnik_id:admin.id,stavke:{create:[{konto_id:account.id,komitent_id:partner.id,duguje:amount>0?String(amount):'0',potrazuje:amount<0?String(-amount):'0',broj_dokumenta:doc,redni_broj:1},{konto_id:bank.id,duguje:amount<0?String(-amount):'0',potrazuje:amount>0?String(amount):'0',redni_broj:2}]}},include:{stavke:true}});}
 const inv=await journal(100,'A'),inv2=await journal(200,'B'),pay=await journal(-250,'PAY');
 const scope={agencyId:agency.id,companyId:company.id,yearId:year.id,userId:admin.id};
 const base={'@/lib/prisma':{prisma:transactionProxy(tx)},'@/lib/auth':{getCurrentUser:async()=>admin,isDirectFiscalTenantUser:()=>false,requireAnyRole:async()=>admin},'@/lib/work-context':{readWorkContext:async()=>({firmaId:company.id,poslovnaGodinaId:year.id})},'next/headers':{headers:async()=>new Map()},'next/link':{__esModule:true,default:({children,...props})=>React.createElement('a',props,children)},'next/navigation':{useRouter:()=>({replace(){},refresh(){}}),redirect:u=>{throw Error('REDIRECT:'+u)}}};
 const load=sourceLoader(base),s=load('src/lib/settlements.ts'),plan=load('src/lib/settlement-plan.ts');
 let ledger=await s.loadSettlementLedger(tx,scope,'2026-12-31');assert.equal(ledger.items.length,3);assert.equal(ledger.items.reduce((sum,i)=>sum+i.remainingCents,0),5000);
 await assert.rejects(()=>s.loadSettlementLedger(tx,{...scope,agencyId:other.id},'2026-12-31'),/Kontekst/);
 await assert.rejects(()=>s.settleInTransaction(tx,{...scope,userId:worker.id},{date:'2026-12-31',partnerIds:[partner.id],mode:'EXACT'}),/dodijeljena/);
 const a=inv.stavke.find(l=>l.komitent_id),b=inv2.stavke.find(l=>l.komitent_id),p=pay.stavke.find(l=>l.komitent_id);
 await s.settleInTransaction(tx,scope,{date:'2026-12-31',partnerIds:[partner.id],mode:'MANUAL',pairs:[{debitId:a.id,creditId:p.id,cents:10000},{debitId:b.id,creditId:p.id,cents:15000}]});
 ledger=await s.loadSettlementLedger(tx,scope,'2026-12-31');assert.deepEqual(ledger.items.map(i=>i.remainingCents).sort((a,b)=>a-b),[0,0,5000]);
 // Use projected rows against real GL entries. Never pair by document alone,
 // even if both types of invoice happen to share the same UUID.
 const fields={agencija_id:agency.id,firma_id:company.id};
 const sale={...fields,id:randomUUID(),kupac_id:partner.id,customer_invoice_number:'A',journal_id:inv.id,total_gross:'100'};
 const partial={...sale,id:randomUUID(),customer_invoice_number:'B',journal_id:inv2.id,total_gross:'200'};
 const purchase={...fields,id:sale.id,dobavljac_id:partner.id,supplier_invoice_number:'PAY',journal_id:pay.id,total_gross:'250'};
 const batch=[sale,partial,purchase,
   {...purchase,id:randomUUID(),supplier_invoice_number:'B',journal_id:inv2.id,total_gross:'-200'},
   {...sale,id:randomUUID(),journal_id:inv2.id},
   {...sale,id:randomUUID(),kupac_id:randomUUID()},
   {...sale,id:randomUUID(),journal_id:null},
   {...sale,id:randomUUID(),total_gross:'-100'}];
 const project=async list=>{
   const totals=await s.invoiceSettlementTotals(tx,list);
   return list.map(row=>totals.get(row));
 };
 assert.deepEqual(await project(batch),[10000,15000,25000,15000,0,0,0,0]);
 await assert.rejects(()=>project([sale,{...purchase,firma_id:randomUUID()}]),/istoj firmi/);
 await assert.rejects(()=>project([sale,{...purchase,agencija_id:other.id}]),/istoj firmi/);
 for(const n of [0,1,100,500,501]){
   const entries=Array.from({length:n},(_,idx)=>({...partial,id:randomUUID(),customer_invoice_number:idx===n-1?'B':'Other-'+idx}));
   const start=queryCount;
   const paid=await project(entries);
   assert.ok(queryCount-start<=4*Math.ceil(n/500),'Unexpected query per invoice');
   assert.equal(paid.reduce((a,b)=>a+b,0),n?15000:0);
 }
 await assert.rejects(()=>s.settleInTransaction(tx,scope,{date:'2026-12-31',partnerIds:[partner.id],mode:'MANUAL',pairs:[{debitId:a.id,creditId:p.id,cents:1}]}),/prelazi/);
 // A future settlement is excluded from a historical cut-off.
 assert.equal((await s.loadSettlementLedger(tx,scope,'2026-06-01')).items.find(i=>i.id===a.id).remainingCents,10000);
 const oldAccount=account;
 account=await tx.firmaKonto.create({data:{firma_id:company.id,plan_id:2,sifra:'2020',naziv:'Kupci 2027',tip_konta:'analiticko',analitika_obavezna:true}});
 bank=await tx.firmaKonto.create({data:{firma_id:company.id,plan_id:2,sifra:'2410',naziv:'Banka 2027',tip_konta:'analiticko'}});
 const opening=await journal(50,null,next.id,'2027-01-01','OPENING_BALANCE');
 await s.carrySettlementDetails(tx,{...scope,yearId:next.id},year.id,opening.id);

 await assert.rejects(()=>transactionProxy(tx).$transaction(t=>t.nalog.update({where:{id:inv.id},data:{status:'DRAFT'}})),/Prvo poništite/);
 await assert.rejects(()=>transactionProxy(tx).$transaction(t=>t.stavkaNaloga.update({where:{id:a.id},data:{duguje:'101'}})),/istoriju zatvaranja|prenos razrade/);
 let carried=await s.loadSettlementLedger(tx,{...scope,yearId:next.id},'2027-12-31');assert.equal(carried.items.length,3);assert.equal(carried.items.reduce((n,i)=>n+i.remainingCents,0),5000);assert(!carried.items.some(i=>i.journalId===opening.id));
 // Undo previous year's matches in the current year, without changing GL.
 await s.cancelSettlements(tx,{...scope,yearId:next.id},{date:'2027-12-31',accountId:account.id,partnerId:partner.id,all:true});
 carried=await s.loadSettlementLedger(tx,{...scope,yearId:next.id},'2027-12-31');assert.equal(carried.items.find(i=>i.id===a.id).remainingCents,10000);assert.equal(carried.items.reduce((n,i)=>n+i.remainingCents,0),5000);
 const oldPlan=plan.oldestSettlementPlan(carried.items);assert.equal(oldPlan.length,2);
 await assert.rejects(()=>s.settleInTransaction(tx,{...scope,yearId:next.id},{date:'2027-12-31',partnerIds:[partner.id],mode:'OLDEST',fingerprint:'stale'}),/zastario/);
 await s.settleInTransaction(tx,{...scope,yearId:next.id},{date:'2027-12-31',partnerIds:[partner.id],mode:'OLDEST',fingerprint:s.settlementFingerprint(carried.items)});
 const payment2=await journal(-50,'PAY2',next.id,'2027-02-01');assert(payment2);
 assert.equal(await s.settleInTransaction(tx,{...scope,yearId:next.id},{date:'2027-12-31',partnerIds:[partner.id],mode:'EXACT'}),1);
 assert((await s.loadSettlementLedger(tx,{...scope,yearId:next.id},'2027-12-31')).items.every(i=>i.remainingCents===0));
 const html=renderToStaticMarkup(await load('src/app/agencija/nalozi/zatvaranje-stavki/page.tsx').default({searchParams:Promise.resolve({konto:oldAccount.id,partner:partner.id,datum:'2026-12-31'})}));assert.match(html,/Zatvori po tačnom iznosu/);assert.match(html,/Poništi sva prikazana/);
 assert.doesNotMatch(html,/Partneri i automatsko zatvaranje|Prikaži cijelu karticu/);
 const noSelection=sourceLoader({...base,'@/lib/settlements':{...s,loadSettlementLedger:async()=>{throw Error('Must not load all partners');}}})('src/app/agencija/nalozi/zatvaranje-stavki/page.tsx').default;
 const emptyHtml=renderToStaticMarkup(await noSelection({searchParams:Promise.resolve({konto:oldAccount.id,datum:'2026-12-31'})}));
 assert.match(emptyHtml,/Izaberite kupca ili dobavljača/);assert.doesNotMatch(emptyHtml,/<table|Zatvori po tačnom iznosu/);assert.match(emptyHtml,/<select[^>]*name="partner"/);assert.match(emptyHtml,/Settlement partner/);

 assert.equal(plan.exactSettlementPlan([{id:'1',accountId:'a',partnerId:'p',document:'1',date:'2026-01-01',signedCents:10,remainingCents:10},{id:'2',accountId:'a',partnerId:'p',document:'2',date:'2026-01-01',signedCents:10,remainingCents:10},{id:'3',accountId:'a',partnerId:'p',document:'3',date:'2026-01-01',signedCents:-10,remainingCents:-10}]).length,0);
 const counts=await tx.zatvaranjeStavki.count({where:{firma_id:company.id}});assert.equal(counts,5);

 // Bank suggestion + posting + invoice status + reversal, all on fixture rows.
 const bankLogic=load('src/lib/bank-settlements.ts');
 const inv75=await journal(75,'INV-75',next.id,'2027-03-01');
 const invoice75=await tx.kifEntry.create({data:{agencija_id:agency.id,firma_id:company.id,poslovna_godina_id:next.id,kupac_id:partner.id,redni_broj:1,internal_kif_number:'QA-75',customer_invoice_number:'INV-75',invoice_date:date('2027-03-01'),total_gross:'75',journal_id:inv75.id,posting_status:'POSTED'}});
 const pay75=await journal(-75,'STMT',next.id,'2027-03-02');
 const bankAccount=await tx.firmaBankovniRacun.create({data:{agencija_id:agency.id,firma_id:company.id,naziv_banke:'QA bank',broj_racuna:'530-1111-11'}});
 const stmt=await tx.bankStatement.create({data:{agencija_id:agency.id,firma_id:company.id,poslovna_godina_id:next.id,company_bank_account_id:bankAccount.id,bank_account_konto_id:bank.id,journal_id:pay75.id,statement_number:'75',statement_date:date('2027-03-02'),status:'POSTED',total_inflow:'75',closing_balance:'75',lines:{create:{line_number:1,posting_date:date('2027-03-02'),direction:'INFLOW',inflow_amount:'75',description:'Customer payment',partner_id:partner.id,credit_account_id:account.id,posting_status:'READY'}}}});
 const scopeNext={...scope,yearId:next.id};
 const reopen=load('src/lib/journal-reopen.ts');
 const settingsLoad=sourceLoader({...base,'@/lib/auth':{...base['@/lib/auth'],requireRole:async()=>admin},
   '@/lib/work-context':{readWorkContext:async()=>({firmaId:company.id,poslovnaGodinaId:next.id})},'next/cache':{revalidatePath(){}}});
 const settings=settingsLoad('src/lib/bank-statement-service.ts');
 const settingForm=new FormData();
 settingForm.set('firma_id',company.id);settingForm.set('godina_id',next.id);settingForm.set('prethodno','true');
 assert.equal(company.automatsko_zatvaranje_izvoda,true);
 await assert.rejects(()=>settings.saveAutomaticSettlements(settingForm),/zatvaranje_sacuvano/);
 await assert.rejects(()=>settings.saveAutomaticSettlements(settingForm),/zatvaranje_promijenjeno/);
 assert.deepEqual(await bankLogic.bankSettlementProposals(tx,scopeNext,stmt.id),[]);
 await bankLogic.postBankSettlements(tx,scopeNext,stmt.id);
 assert.equal(await s.invoiceSettlementPaid(tx,'KIF',invoice75.id),0);
 settingForm.set('prethodno','false');settingForm.set('ukljuceno','da');
 await assert.rejects(()=>settings.saveAutomaticSettlements(settingForm),/zatvaranje_sacuvano/);
 assert.equal(await tx.auditLog.count({where:{entitet_id:company.id,akcija:'automatsko_zatvaranje_izvoda'}}),2);
 let proposals=await bankLogic.bankSettlementProposals(tx,scopeNext,stmt.id);assert.equal(proposals.length,1);assert.equal(proposals[0].document,'INV-75');assert.match(proposals[0].reason,/tačan/);
 await bankLogic.postBankSettlements(tx,scopeNext,stmt.id);assert.equal(await s.invoiceSettlementPaid(tx,'KIF',invoice75.id),7500);assert.equal((await tx.kifEntry.findUnique({where:{id:invoice75.id}})).payment_status,'PAID');
 await bankLogic.postBankSettlements(tx,scopeNext,stmt.id);assert.equal(await s.invoiceSettlementPaid(tx,'KIF',invoice75.id),7500);
 const proxy=transactionProxy(tx);
 const preview=await reopen.journalSettlementLinks(tx,scopeNext,inv75.id);
 assert.equal(preview.links.length,1);assert.equal(preview.links[0].nacin,'AUTO_BANK');
 assert.equal(preview.links[0].other.nalog_id,pay75.id);
 const request={journalId:inv75.id,version:inv75.updated_at.toISOString(),confirmed:true,revision:preview.revision};
 const run=(data={},ctx=scopeNext,service=reopen)=>proxy.$transaction(t=>service.reopenJournalInTransaction(t,ctx,{...request,...data}));
 assert.equal(await run({confirmed:false}),'veze_potvrda');
 assert.equal(await run({version:'expired'}),'veze_promijenjene');
 assert.equal(await run({revision:'obsolete'}),'veze_promijenjene');
 assert.equal(await run({},scope),'godina_zakljucena');
 assert.equal(await run({journalId:pay75.id}),'nalog_greska');
 await assert.rejects(()=>run({},{...scopeNext,userId:worker.id}),/dodijeljena/);
 await assert.rejects(()=>run({},{...scopeNext,agencyId:other.id}),/Kontekst/);
 const failing=sourceLoader({...base,'@/lib/audit':{auditLogInTransaction:async(t,input)=>{
   if(input.akcija==='reopen')throw Error('audit failure');
   return load('src/lib/audit.ts').auditLogInTransaction(t,input);
 }}})('src/lib/journal-reopen.ts');
 await assert.rejects(()=>run({},scopeNext,failing),/audit failure/);
 assert.equal((await tx.nalog.findUnique({where:{id:inv75.id}})).status,'POSTED');
 assert.equal(await s.invoiceSettlementPaid(tx,'KIF',invoice75.id),7500);
 assert.equal((await tx.kifEntry.findUnique({where:{id:invoice75.id}})).payment_status,'PAID');
 assert.equal(await tx.auditLog.count({where:{entitet_id:preview.links[0].id,akcija:'ponisti_zatvaranje_rasknjizavanje'}}),0);
 await tx.$executeRawUnsafe('SAVEPOINT reopen_qa');
 const journalPage=settingsLoad('src/app/agencija/nalozi/[id]/page.tsx').default;
 const journalHtml=renderToStaticMarkup(await journalPage({params:Promise.resolve({id:inv75.id})}));
 assert.match(journalHtml,/Poništi zatvaranja i vrati u nacrt/);assert.match(journalHtml,/Automatski pri knjiženju izvoda/);
 assert(journalHtml.includes(preview.revision));assert(journalHtml.includes(pay75.id));
 assert.equal(await run(),'nalog_nacrt_veze');
 assert.equal((await tx.nalog.findUnique({where:{id:inv75.id}})).status,'DRAFT');
 assert.equal((await tx.nalog.findUnique({where:{id:pay75.id}})).status,'POSTED');
 assert.equal(await s.invoiceSettlementPaid(tx,'KIF',invoice75.id),0);
 assert.equal((await tx.kifEntry.findUnique({where:{id:invoice75.id}})).payment_status,'UNPAID');
 assert.equal(await tx.auditLog.count({where:{entitet_id:preview.links[0].id,akcija:'ponisti_zatvaranje_rasknjizavanje'}}),1);
 assert.equal((await tx.zatvaranjeStavki.findUnique({where:{id:preview.links[0].id}})).deleted_by,admin.id);
 assert.equal(await run(),'nalog_greska');
 await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT reopen_qa');
 console.log('PASS automatic bank setting, journal preview SSR, confirmation, scope, stale/duplicate submit, atomic rollback, payment status and audit.');
 await s.cancelSettlements(tx,scopeNext,{date:'2027-03-02',accountId:account.id,partnerId:partner.id,all:true});await s.refreshSettlementInvoices(tx,scopeNext);assert.equal((await tx.kifEntry.findUnique({where:{id:invoice75.id}})).payment_status,'UNPAID');
 // Historical preslices still include a closure undone in the following year.
 assert.equal((await s.loadSettlementLedger(tx,scope,'2026-12-31')).items.find(i=>i.id===a.id).remainingCents,0);
 // Legacy allocation projection is not counted twice after explicit import.
 const line75=await tx.bankStatementLine.findFirst({where:{bank_statement_id:stmt.id}});
 const legacy75=await tx.bankStatementLineAllocation.create({data:{agencija_id:agency.id,firma_id:company.id,poslovna_godina_id:next.id,bank_statement_line_id:line75.id,document_type:'KIF',kif_entry_id:invoice75.id,amount:'75'}});
 assert.deepEqual(await project([invoice75,{...invoice75,id:randomUUID(),journal_id:null}]),[7500,0]);
 assert.equal((await s.loadSettlementLedger(tx,scopeNext,'2027-03-02')).items.find(i=>i.journalId===inv75.id).remainingCents,0);
 assert.equal(await run({revision:''}),'veze_uskladi');
 await tx.$executeRawUnsafe('SAVEPOINT explicit_qa');
 await tx.firma.update({where:{id:company.id},data:{automatsko_zatvaranje_izvoda:false}});
 await bankLogic.postBankSettlements(tx,scopeNext,stmt.id);
 const explicit=await reopen.journalSettlementLinks(tx,scopeNext,inv75.id);
 assert.equal(explicit.links[0].nacin,'LEGACY_BANK');
 assert.equal(await run({revision:explicit.revision}),'nalog_nacrt_veze');
 assert.equal(await s.invoiceSettlementPaid(tx,'KIF',invoice75.id),0);
 assert.equal(await s.importLegacySettlements(tx,scopeNext,'2027-03-02'),0);
 await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT explicit_qa');
 assert.equal(await s.importLegacySettlements(tx,scopeNext,'2027-03-02'),1);assert.equal(await s.invoiceSettlementPaid(tx,'KIF',invoice75.id),7500);assert.equal(await s.importLegacySettlements(tx,scopeNext,'2027-03-02'),0);
 const legacyEdge=await tx.zatvaranjeStavki.findUnique({where:{izvor_ref:legacy75.id}});assert(legacyEdge);
 await s.cancelSettlements(tx,scopeNext,{date:'2027-03-02',accountId:account.id,partnerId:partner.id,ids:[legacyEdge.id],all:false});assert.equal(await s.invoiceSettlementPaid(tx,'KIF',invoice75.id),0);
 // Audit failure rolls back the closing edge with the rest of the transaction.
 const audit=load('src/lib/audit.ts');const failed=sourceLoader({...base,'@/lib/audit':{...audit,auditLogInTransaction:async()=>{throw Error('AUDIT_FAILURE')}}})('src/lib/settlements.ts');
 const before=await tx.zatvaranjeStavki.count({where:{firma_id:company.id}});
 await assert.rejects(()=>transactionProxy(tx).$transaction(t=>failed.settleInTransaction(t,scopeNext,{date:'2027-12-31',accountId:account.id,partnerIds:[partner.id],mode:'EXACT'})),/AUDIT_FAILURE/);
 assert.equal(await tx.zatvaranjeStavki.count({where:{firma_id:company.id}}),before);

 const action=sourceLoader({...base,'next/cache':{revalidatePath(){}},'@/lib/work-context':{readWorkContext:async()=>({firmaId:company.id,poslovnaGodinaId:next.id})}})('src/app/agencija/nalozi/zatvaranje-stavki/actions.ts').settlementAction;
 const selectedForm=new FormData();for(const[k,v]of Object.entries({firma_id:company.id,godina_id:next.id,konto:account.id,partner:partner.id,datum:'2027-12-31',mode:'SELECTED'}))selectedForm.append(k,v);
 selectedForm.append('stavka_id',inv75.stavke.find(l=>l.komitent_id).id);selectedForm.append('stavka_id',pay75.stavke.find(l=>l.komitent_id).id);
 await assert.rejects(()=>action(selectedForm),/REDIRECT:/);assert.equal((await tx.kifEntry.findUnique({where:{id:invoice75.id}})).payment_status,'PAID');
 console.log('Bank auto suggestion/post/idempotence; KIF payment status; legacy import/reversal; historical cancellation; audit rollback passed.');

 const futureInvoice=await journal(66,'INV-66',next.id,'2027-04-30');const futureItem=futureInvoice.stavke.find(l=>l.komitent_id);
 await tx.stavkaNaloga.update({where:{id:futureItem.id},data:{datum_dokumenta:date('2027-04-01')}});
 const earlyPayment=await journal(-66,'EARLY',next.id,'2027-04-02');
 const earlyStatement=await tx.bankStatement.create({data:{agencija_id:agency.id,firma_id:company.id,poslovna_godina_id:next.id,company_bank_account_id:bankAccount.id,bank_account_konto_id:bank.id,journal_id:earlyPayment.id,statement_number:'66',statement_date:date('2027-04-02'),status:'POSTED',total_inflow:'66',closing_balance:'66',lines:{create:{line_number:1,posting_date:date('2027-04-02'),direction:'INFLOW',inflow_amount:'66',description:'Customer payment',partner_id:partner.id,credit_account_id:account.id,posting_status:'READY'}}}});
 const earlyProposals=await bankLogic.bankSettlementProposals(tx,scopeNext,earlyStatement.id);assert.equal(earlyProposals[0].effectiveDate,'2027-04-30');
 await bankLogic.postBankSettlements(tx,scopeNext,earlyStatement.id);
 assert.equal((await tx.zatvaranjeStavki.findFirst({where:{duguje_stavka_id:futureItem.id,is_deleted:false}})).datum.toISOString().slice(0,10),'2027-04-30');
 assert.equal((await s.loadSettlementLedger(tx,scopeNext,'2027-04-02')).items.find(i=>i.journalId===earlyPayment.id).remainingCents,-6600);
 console.log('Invoice document date before payment, later book date: reference proposal with later effective settlement date passed.');

 const debit25=await journal(25,'INV-25',next.id,'2027-05-01'),credit25=await journal(-25,'CN-25',next.id,'2027-05-01');
 const creditEntry=await tx.kifEntry.create({data:{agencija_id:agency.id,firma_id:company.id,poslovna_godina_id:next.id,kupac_id:partner.id,redni_broj:2,internal_kif_number:'QA-CN25',customer_invoice_number:'CN-25',invoice_date:date('2027-05-01'),total_gross:'-25',journal_id:credit25.id,posting_status:'POSTED'}});
 await s.settleInTransaction(tx,scopeNext,{date:'2027-12-31',accountId:account.id,partnerIds:[partner.id],mode:'MANUAL',pairs:[{debitId:debit25.stavke.find(l=>l.komitent_id).id,creditId:credit25.stavke.find(l=>l.komitent_id).id,cents:2500}]});
 await s.refreshSettlementInvoices(tx,scopeNext);assert.equal(await s.invoiceSettlementPaid(tx,'KIF',creditEntry.id),2500);assert.equal((await tx.kifEntry.findUnique({where:{id:creditEntry.id}})).payment_status,'PAID');
 console.log('Source mutation guards and credit-note settlement/payment status passed.');

 const iosLoad=sourceLoader({...base,'@/lib/work-context':{readWorkContext:async()=>({firmaId:company.id,poslovnaGodinaId:next.id})}});
 const ios=iosLoad('src/lib/ios.ts');
 const report=await ios.loadIosReport({datum:'2027-12-31',nulti:'1',partner:partner.id});assert.equal(report.reports.length,1);assert.equal(report.reports[0].items.length,0);
 const secondPartner=await tx.komitent.create({data:{agencija_id:agency.id,scope:'AGENCY',naziv:'IOS second partner',is_foreign:true,foreign_tax_number:'FOREIGN-123'}});
 const secondJournal=await tx.nalog.create({data:{agencija_id:agency.id,firma_id:company.id,poslovna_godina_id:next.id,vrsta_naloga_id:type.id,broj:++num,datum:date('2027-06-01'),status:'POSTED',kreirao_korisnik_id:admin.id,stavke:{create:[{konto_id:account.id,komitent_id:secondPartner.id,duguje:'11.23',potrazuje:'0',broj_dokumenta:'IOS-11',redni_broj:1},{konto_id:bank.id,duguje:'0',potrazuje:'11.23',redni_broj:2}]}}});assert(secondJournal);
 assert.equal((await ios.loadIosReport({datum:'2027-12-31',prikaz:'ino'})).reports[0].debit,1123);
 const iosPage=iosLoad('src/app/agencija/izvjestaji/ios/page.tsx').default;
 const iosHtml=renderToStaticMarkup(await iosPage({searchParams:Promise.resolve({datum:'2027-12-31',nulti:'1'})}));assert.match(iosHtml,/IOS second partner/);assert.match(iosHtml,/Štampaj izabrane IOS-e/);
 const printPage=iosLoad('src/app/stampa/ios/page.tsx').default;
 const printHtml=renderToStaticMarkup(await printPage({searchParams:Promise.resolve({datum:'2027-12-31',nulti:'1',partner:[partner.id,secondPartner.id]})}));
 assert.equal((printHtml.match(/class="ios-document"/g)||[]).length,2);assert.match(printHtml,/11,23/);assert.match(printHtml,/Nijesmo saglasni/);assert.match(printHtml,/Obrazloženje razlike/);assert.match(printHtml,/Ovlašćeno lice primaoca/);
 const external=await tx.komitent.create({data:{agencija_id:other.id,scope:'AGENCY',naziv:'Foreign hidden IOS'}});
 await assert.rejects(()=>ios.loadIosReport({datum:'2027-12-31',partner:external.id},true),/nema dostupnih/);
 await assert.rejects(()=>ios.loadIosReport({datum:'2027-12-31'},true),/najmanje jednog/);
 await assert.rejects(()=>ios.loadIosReport({datum:'2027-12-31',partner:'invalid'},true),/Neispravan/);
 const deniedIos=sourceLoader({...base,'@/lib/work-context':{readWorkContext:async()=>({firmaId:company.id,poslovnaGodinaId:next.id})},'@/lib/permissions':{hasAllPermissions:async()=>false}})('src/lib/ios.ts');
 await assert.rejects(()=>deniedIos.loadIosReport({datum:'2027-12-31',partner:partner.id},true),/Nemate pravo/);
 console.log('IOS: exact cents; zero/foreign filters; selected partner isolation; batch print; confirmation; export rights; no-selection and tamper guards passed.');
 // Reproduce a monthly sales journal with 36 lines, four bank receipts and one shared payment.
 const owner={agencija_id:agency.id,firma_id:company.id,poslovna_godina_id:next.id};
 const amounts=['5082.00','242.00','1016.40','1452.00',...Array(14).fill('10.50')];
 const monthly=await tx.nalog.create({data:{...owner,vrsta_naloga_id:type.id,broj:++num,sifra:'IR-QA',status:'POSTED',
   datum:date('2027-12-31'),stavke:{create:amounts.flatMap((value,index)=>[
    {konto_id:account.id,komitent_id:partner.id,duguje:value,potrazuje:'0',redni_broj:index*2+1,broj_dokumenta:'QA-'+index},
    {konto_id:bank.id,duguje:'0',potrazuje:value,redni_broj:index*2+2}
   ])}},include:{stavke:{orderBy:{redni_broj:'asc'}}}});
 const receipts=[];
 for(let i=0;i<4;i++){
   const receipt=await journal(-Number(amounts[i]),'PAY-'+i,next.id,'2027-12-31');
   receipts.push(receipt);
   const statement=await tx.bankStatement.create({data:{...owner,company_bank_account_id:bankAccount.id,
     bank_account_konto_id:bank.id,journal_id:receipt.id,statement_number:'QA-PAY-'+i,statement_date:date('2027-12-31'),
     status:'POSTED',total_inflow:amounts[i],closing_balance:amounts[i],
     lines:{create:{line_number:1,posting_date:date('2027-12-31'),description:'Račun QA-'+i,partner_id:partner.id,
       posting_status:'READY',direction:'INFLOW',inflow_amount:amounts[i],credit_account_id:account.id}}}});
   await bankLogic.postBankSettlements(tx,scopeNext,statement.id);
 }
 const four=await reopen.journalSettlementLinks(tx,scopeNext,monthly.id);
 assert.equal(four.links.length,4);
 assert.equal(four.links.reduce((sum,l)=>sum+s.settlementCents(l.iznos),0),779240);
 const form=new FormData();
 form.set('nalog_id',monthly.id);form.set('veze_verzija',four.revision);form.set('verzija_naloga',monthly.updated_at.toISOString());
 const actions=settingsLoad('src/app/agencija/nalozi/actions.ts');
 await assert.rejects(()=>actions.reopenJournal(form),/poruka=veze_potvrda/);
 form.set('ponisti_zatvaranja','DA');
 const unrelated=await journal(5,'OTHER',next.id,'2027-12-31');
 const shared=await journal(-10,'SHARED',next.id,'2027-12-31');
 const sharedId=shared.stavke.find(l=>l.komitent_id).id;
 await s.settleInTransaction(tx,scopeNext,{date:'2027-12-31',partnerIds:[partner.id],mode:'MANUAL',pairs:[
  {debitId:monthly.stavke[8].id,creditId:sharedId,cents:500},
  {debitId:unrelated.stavke.find(l=>l.komitent_id).id,creditId:sharedId,cents:500}
 ]});
 await assert.rejects(()=>actions.reopenJournal(form),/poruka=veze_promijenjene/);
 const latest=await reopen.journalSettlementLinks(tx,scopeNext,monthly.id);
 assert.equal(latest.links.length,5);form.set('veze_verzija',latest.revision);
 await tx.firma.update({where:{id:company.id},data:{automatsko_zatvaranje_izvoda:false}});
 const vat=await tx.pdvPeriod.create({data:{...owner,mjesec:12,datum_od:date('2027-12-01'),datum_do:date('2027-12-31'),status:'OPEN'}});
 await tx.kifEntry.create({data:{...owner,kupac_id:partner.id,redni_broj:11,internal_kif_number:'QA-DEC',
   customer_invoice_number:'QA-0',invoice_date:date('2027-12-01'),total_gross:amounts[0],journal_id:monthly.id,posting_status:'POSTED'}});
 await tx.pdvPeriod.update({where:{id:vat.id},data:{status:'LOCKED'}});
 await assert.rejects(()=>actions.reopenJournal(form),/poruka=pdv_period_zakljucan/);
 assert.equal((await reopen.journalSettlementLinks(tx,scopeNext,monthly.id)).links.length,5);
 await tx.pdvPeriod.update({where:{id:vat.id},data:{status:'OPEN'}});
 await assert.rejects(()=>actions.reopenJournal(form),/poruka=nalog_nacrt_veze/);
 assert.equal((await reopen.journalSettlementLinks(tx,scopeNext,monthly.id)).links.length,0);
 assert.equal((await reopen.journalSettlementLinks(tx,scopeNext,unrelated.id)).links.length,1);
 assert.equal(await tx.nalog.count({where:{id:{in:receipts.map(r=>r.id)},status:'POSTED'}}),4);
 assert.equal(await tx.stavkaNaloga.count({where:{nalog_id:monthly.id}}),36);
 assert.equal(await load('src/lib/post-journal.ts').postJournalInTransaction(tx,admin,{...owner,id:monthly.id},next.id),null);
 assert.equal((await reopen.journalSettlementLinks(tx,scopeNext,monthly.id)).links.length,0);
 const postedAgain=await tx.nalog.findUnique({where:{id:monthly.id}});
 assert.equal(await run({journalId:monthly.id,version:postedAgain.updated_at.toISOString(),revision:'',confirmed:false}),'nalog_nacrt');
 console.log('PASS 36-line journal, four AUTO_BANK receipts, concurrent manual split, changed preview, VAT lock, scoped reversal and repost.');
 const supplierAccount=await tx.firmaKonto.create({data:{firma_id:company.id,plan_id:2,sifra:'4330',naziv:'Dobavljači',
   tip_konta:'analiticko',analitika_obavezna:true,override_type:'CUSTOM'}});
 const supplierBill=await journal(-123,'SUP-123',next.id,'2027-11-01');
 const supplierPayment=await journal(123,'SUP-123',next.id,'2027-11-02');
 await tx.stavkaNaloga.updateMany({where:{nalog_id:{in:[supplierBill.id,supplierPayment.id]},komitent_id:partner.id},
   data:{konto_id:supplierAccount.id}});
 const kuf=await tx.kufEntry.create({data:{...owner,dobavljac_id:partner.id,redni_broj:1,internal_kuf_number:'QA-123',
   supplier_invoice_number:'SUP-123',invoice_date:date('2027-11-01'),receipt_date:date('2027-11-01'),
   total_gross:'123',journal_id:supplierBill.id,posting_status:'POSTED'}});
 const manual=await tx.bankStatement.create({data:{...owner,company_bank_account_id:bankAccount.id,
   bank_account_konto_id:bank.id,journal_id:supplierPayment.id,statement_number:'SUP-PAY',statement_date:date('2027-11-02'),
   journal_mode:'MANUAL',status:'POSTED',total_outflow:'123',closing_balance:'0'}});
 await bankLogic.postBankSettlements(tx,scopeNext,manual.id);
 assert.equal(await s.invoiceSettlementPaid(tx,'KUF',kuf.id),0);
 const bankType=await tx.vrstaNaloga.findFirst({where:{sifra:'BANK_STATEMENT',sistemska:true}}) ??
   await tx.vrstaNaloga.create({data:{sistemska:true,sifra:'BANK_STATEMENT',naziv:'Izvodi QA',prefiks:'IZV'}});
 await tx.nalog.update({where:{id:supplierPayment.id},data:{status:'DRAFT',source_module:'IZVODI',source_type:'BANK_STATEMENT',
   izvorni_dokument_id:manual.id,vrsta_naloga_id:bankType.id}});
 await tx.bankStatement.update({where:{id:manual.id},data:{status:'READY'}});
 const manualBatch=await settings.prepareBankStatementPosting(company.id,next.id);
 assert.deepEqual(await manualBatch.preview([manual.id]),{proposals:[]});
 await tx.firma.update({where:{id:company.id},data:{automatsko_zatvaranje_izvoda:true}});
 const manualReview=await manualBatch.preview([manual.id]);
 assert.equal(manualReview.proposals[0].document,'SUP-123');
 assert.equal(manualReview.proposals[0].cents,12300);
 const manualResult=await manualBatch.post([manual.id]);
 assert.equal(manualResult.posted,1,JSON.stringify(manualResult));
 const manualLinks=await reopen.journalSettlementLinks(tx,scopeNext,supplierBill.id);
 assert.equal(manualLinks.links[0].nacin,'MANUAL_BANK_REFERENCE');
 assert.equal((await tx.kufEntry.findUnique({where:{id:kuf.id}})).payment_status,'PAID');
 assert.equal(await run({journalId:supplierBill.id,version:supplierBill.updated_at.toISOString(),revision:manualLinks.revision}),'nalog_nacrt_veze');
 assert.equal((await tx.kufEntry.findUnique({where:{id:kuf.id}})).payment_status,'UNPAID');
 console.log('PASS manual bank reference, grouped preview on/off, KUF credit-side reversal, explicit allocations with matching disabled.');
 const purge=load('src/lib/company-purge.ts');await purge.purgeCompanyData(tx,{agencijaId:agency.id,firmaId:company.id,potvrdaNaziva:company.naziv,korisnikId:admin.id});
 assert.equal(await tx.firma.count({where:{id:company.id}}),0);
 console.log('Settlement DB lifecycle: partial/multiple/exact/ambiguous/oldest/stale/scope/locked-year/carry/reversal/SSR passed.');throw rollback;
 },{timeout:120000});}catch(e){if(e!==rollback)throw e;}finally{await db.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1;});
