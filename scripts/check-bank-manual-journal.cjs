/* eslint-disable @typescript-eslint/no-require-imports -- Real PostgreSQL rollback lifecycle. */
require('@next/env').loadEnvConfig(process.cwd(),false,{info(){},error(){}});
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const{PrismaClient}=require('@prisma/client');
const{sourceLoader,transactionProxy}=require('../tests/helpers/source-loader.cjs');
const db=new PrismaClient(),rollback=Error('ROLLBACK_MANUAL_BANK');
const date=s=>new Date(s+'T00:00:00Z');
const form=data=>{const f=new FormData();for(const[k,v]of Object.entries(data))for(const x of [].concat(v))f.append(k,String(x));return f;};
async function reply(action,data){try{await action(form(data));throw Error('Expected redirect');}catch(e){if(!e.message.startsWith('REDIRECT:'))throw e;return decodeURIComponent(e.message);}}
(async()=>{try{await db.$transaction(async tx=>{
 const agency=await tx.agencija.create({data:{naziv:'Manual bank fixture'}}),foreignAgency=await tx.agencija.create({data:{naziv:'Foreign manual fixture'}});
 const company=await tx.firma.create({data:{agencija_id:agency.id,naziv:'Manual bank company'}}),other=await tx.firma.create({data:{agencija_id:foreignAgency.id,naziv:'Foreign manual company'}});
 const year=await tx.poslovnaGodina.create({data:{firma_id:company.id,godina:2026,datum_od:date('2026-01-01'),datum_do:date('2026-12-31')}});
 const admin=await tx.korisnik.create({data:{agencija_id:agency.id,korisnicko_ime:randomUUID(),lozinka_hash:'disabled',rola:'admin_agencije'}});
 const pkg=await tx.pretplataPaket.create({data:{created_by:admin.id,sifra:randomUUID(),naziv:'Test',mjesecna_cijena:'29',godisnja_cijena:'290'}});
 await tx.agencijaPretplata.create({data:{
  agencija_id:agency.id,paket:pkg.naziv,paket_id:pkg.id,created_by:admin.id,vrsta:'REDOVNA',period:'MJESECNI',
  redovna_cijena:'29',ugovorena_cijena:'29',pocinje_at:new Date(Date.now()-864000000),
  istice_at:new Date(Date.now()+1728000000),cijene_sa_pdv:false,status:'AKTIVNA'
 }});
 const worker=await tx.korisnik.create({data:{agencija_id:agency.id,korisnicko_ime:randomUUID(),lozinka_hash:'disabled',rola:'korisnik_agencije'}});
 await tx.korisnikFirma.create({data:{korisnik_id:worker.id,firma_id:company.id}});
 const partner=await tx.komitent.create({data:{agencija_id:agency.id,scope:'AGENCY',naziv:'Supplier manual',pib:'12345678'}});
 const foreignPartner=await tx.komitent.create({data:{agencija_id:foreignAgency.id,scope:'AGENCY',naziv:'Other agency supplier'}});
 const type=await tx.vrstaNaloga.findFirst({where:{sifra:'BANK_STATEMENT',aktivan:true}})||await tx.vrstaNaloga.create({data:{sifra:'BANK_STATEMENT',naziv:'Izvodi',prefiks:'IZV',sistemska:true}});
 const accounts={};for(const code of['2410','2411','4330','5530'])accounts[code]=await tx.firmaKonto.create({data:{firma_id:company.id,sifra:code,naziv:'Manual '+code,tip_konta:'analiticko',analitika_obavezna:code==='4330',override_type:'CUSTOM'}});
 const bank=await tx.firmaBankovniRacun.create({data:{agencija_id:agency.id,firma_id:company.id,naziv_banke:'Fixture bank',broj_racuna:'530-1111-11'}});
 await tx.bankStatementAccountSetting.create({data:{agencija_id:agency.id,firma_id:company.id,company_bank_account_id:bank.id,bank_account_konto_id:accounts['2410'].id,journal_type_id:type.id}});
 const scope={agencija_id:agency.id,firma_id:company.id,poslovna_godina_id:year.id};
 const statement=await tx.bankStatement.create({data:{...scope,company_bank_account_id:bank.id,bank_account_konto_id:accounts['2410'].id,statement_number:'3',statement_date:date('2026-06-20'),status:'NEEDS_REVIEW',total_outflow:'126.4',closing_balance:'-126.4',lines:{create:[
  {line_number:1,posting_date:date('2026-06-20'),description:'Misparsed commission',direction:'INFLOW',inflow_amount:'.36',outflow_amount:'12.8',partner_id:partner.id,credit_account_id:accounts['4330'].id,posting_status:'READY'},
  {line_number:2,posting_date:date('2026-06-20'),description:'Expense',direction:'OUTFLOW',outflow_amount:'113.6',debit_account_id:accounts['5530'].id,posting_status:'READY'}]}}});
 const actor={userId:admin.id,agencyId:agency.id,companyId:company.id,yearId:year.id};let user=admin,failAudit=false;
 const base={'@/lib/prisma':{prisma:transactionProxy(tx)},'@/lib/auth':{getCurrentUser:async()=>user,requireAnyRole:async()=>user,isDirectFiscalTenantUser:()=>false},'@/lib/work-context':{readWorkContext:async()=>({firmaId:company.id,poslovnaGodinaId:year.id})},'next/headers':{headers:async()=>new Map()},'next/cache':{revalidatePath(){}},'next/navigation':{redirect:url=>{throw Error('REDIRECT:'+url)},useRouter:()=>({replace(){},refresh(){}})},'next/link':{__esModule:true,default:({children,href,className})=>React.createElement('a',{href,className},children)}};
 const audit=sourceLoader(base)('src/lib/audit.ts');
 const load=sourceLoader({...base,'@/lib/audit':{...audit,auditLogInTransaction:async(t,input,...args)=>{if(failAudit&&['manual_journal_save','manual_journal_post'].includes(input.akcija))throw Error('AUDIT_FAILURE');return audit.auditLogInTransaction(t,input,...args)}}});
 const manual=load('src/lib/bank-manual-journal.ts'),service=load('src/lib/bank-statement-service.ts'),life=load('src/lib/bank-statement-lifecycle.ts');
 const versions=async id=>{const s=await tx.bankStatement.findUniqueOrThrow({where:{id},include:{journal:true}});return{statement_id:id,statement_version:s.updated_at.toISOString(),journal_id:s.journal_id||'',journal_version:s.journal?.updated_at.toISOString()||''};};
 const rows=(cost='113.60')=>({konto_sifra:['2411','4330','5530'],komitent_id:['',partner.id,''],stavka_opis:['Bank corrected','Supplier corrected','Expense corrected'],broj_dokumenta:['3','INV-A','3'],datum_dokumenta:['2026-06-20','2026-06-20','2026-06-20'],datum_valute:['','',''],duguje:['','12.80',cost],potrazuje:['126.40','','']});
 const data={...await versions(statement.id),datum:'2026-06-20',opis:'Reviewed manual bank journal',...rows('113.59')};
 const originals=JSON.stringify(await tx.bankStatementLine.findMany({where:{bank_statement_id:statement.id},orderBy:{id:'asc'}}));
 await assert.rejects(()=>manual.loadManualBankEditor({...actor,agencyId:foreignAgency.id},statement.id),/prava/);
 const editor=await manual.loadManualBankEditor(actor,statement.id);assert.equal(editor.statement.journal,null);assert.equal(await tx.nalog.count({where:{firma_id:company.id}}),0);
 const editPage=load('src/app/agencija/izvodi/[id]/nalog/page.tsx').default;
 const html=renderToStaticMarkup(await editPage({params:Promise.resolve({id:statement.id})}));assert.match(html,/Obriši stavku/);assert.match(html,/Dodaj stavku/);assert.match(html,/Sačuvaj nalog \(F8\)/);assert.doesNotMatch(html,/Proknjiži nalog \(F9\)/);
 await assert.rejects(()=>manual.saveManualBankJournal({...actor,userId:worker.id},form(data)),/prava/);
 await assert.rejects(()=>manual.saveManualBankJournal({...actor,companyId:other.id},form(data)),/prava/);
 await assert.rejects(()=>manual.saveManualBankJournal(actor,form({...data,statement_version:new Date(0).toISOString()})),/izvod_promijenjen/);
 await tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:true}});await assert.rejects(()=>manual.saveManualBankJournal(actor,form(data)),/godina_zakljucena/);await tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:false}});
 const period=await tx.pdvPeriod.create({data:{...scope,mjesec:6,datum_od:date('2026-06-01'),datum_do:date('2026-06-30'),status:'LOCKED'}});await assert.rejects(()=>manual.saveManualBankJournal(actor,form(data)),/pdv_period_zakljucan/);await tx.pdvPeriod.update({where:{id:period.id},data:{status:'OPEN'}});
 await assert.rejects(()=>manual.saveManualBankJournal(actor,form({...data,komitent_id:['',foreignPartner.id,'']})),/partner_obavezan/);
 await assert.rejects(()=>manual.saveManualBankJournal(actor,form({...data,konto_sifra:['2411','4330','9999999999']})),/konto_nevalidno/);
 failAudit=true;await assert.rejects(()=>manual.saveManualBankJournal(actor,form(data)),/AUDIT_FAILURE/);failAudit=false;
 assert.equal(await tx.nalog.count({where:{firma_id:company.id}}),0);assert.equal((await tx.bankStatement.findUniqueOrThrow({where:{id:statement.id}})).journal_mode,'AUTO');
 const journalId=await manual.saveManualBankJournal(actor,form(data));
 let source=await tx.bankStatement.findUniqueOrThrow({where:{id:statement.id}});assert.equal(source.journal_mode,'MANUAL');assert.equal(source.status,'NEEDS_REVIEW');
 assert.equal(JSON.stringify(await tx.bankStatementLine.findMany({where:{bank_statement_id:statement.id},orderBy:{id:'asc'}})),originals);
 assert.equal(await tx.stavkaNaloga.count({where:{nalog_id:journalId}}),3);
 await assert.rejects(async()=>manual.postManualBankJournal(actor,form(await versions(statement.id))),/nalog_nije_balansiran/);
 assert.match(await reply(service.updateBankStatementLines,{statement_id:statement.id}),/izvod_rucni_nalog/);assert.match(await reply(service.reapplyBankStatementRules,{statement_id:statement.id}),/izvod_rucni_nalog/);
 const good={...data,...await versions(statement.id),...rows()};await manual.saveManualBankJournal(actor,form(good));
 await assert.rejects(()=>manual.saveManualBankJournal(actor,form(good)),/izvod_promijenjen/);
 assert.match(await reply(service.postSelectedBankStatements,{statement_id:statement.id,...data}),/izvod_promijenjen/);
 failAudit=true;await assert.rejects(async()=>manual.postManualBankJournal(actor,form(await versions(statement.id))),/AUDIT_FAILURE/);failAudit=false;
 assert.equal((await tx.nalog.findUniqueOrThrow({where:{id:journalId}})).status,'DRAFT');
 const rowIds=(await tx.stavkaNaloga.findMany({where:{nalog_id:journalId},orderBy:{id:'asc'}})).map(r=>r.id);
 await manual.postManualBankJournal(actor,form(await versions(statement.id)));
 source=await tx.bankStatement.findUniqueOrThrow({where:{id:statement.id}});assert.equal(source.status,'POSTED');assert.equal(source.bank_account_konto_id,accounts['2410'].id);
 assert.deepEqual((await tx.stavkaNaloga.findMany({where:{nalog_id:journalId},orderBy:{id:'asc'}})).map(r=>r.id),rowIds);
 await assert.rejects(async()=>manual.saveManualBankJournal(actor,form({...good,...await versions(statement.id)})),/izvod_greska/);
 await life.reopenBankStatement(actor,{statementId:statement.id});
 await manual.saveManualBankJournal(actor,form({...good,...await versions(statement.id)}));
 assert.match(await reply(service.postReadyBankStatements,{}),/izvodi_proknjizeni/);
 assert.equal((await tx.bankStatement.findUniqueOrThrow({where:{id:statement.id}})).journal_id,journalId);assert.equal(await tx.nalog.count({where:{izvorni_dokument_id:statement.id}}),1);
 // Existing settlements survive only while the edited ledger supports them.
 const kind=await tx.racunVrsta.create({data:{agencija_id:agency.id,firma_id:company.id,dokument_tip:'KUF',sifra:randomUUID(),naziv:'KUF fixture'}});
 const book=await tx.kufBook.create({data:{...scope,racun_vrsta_id:kind.id,redni_broj:1,mjesec:6,internal_kuf_number:'KUF1',kuf_date:date('2026-06-30')}});
 const invoice=await tx.kufEntry.create({data:{...scope,kuf_book_id:book.id,dobavljac_id:partner.id,redni_broj:1,internal_kuf_number:'KUF1',supplier_invoice_number:'INV-A',invoice_date:date('2026-06-01'),receipt_date:date('2026-06-01'),total_base:'10',total_gross:'10'}});
 const allocated=await tx.bankStatement.create({data:{...scope,company_bank_account_id:bank.id,bank_account_konto_id:accounts['2410'].id,statement_number:'4',statement_date:date('2026-06-20'),status:'READY',total_outflow:'10',closing_balance:'-10',lines:{create:{line_number:1,posting_date:date('2026-06-20'),description:'Invoice settlement',direction:'OUTFLOW',outflow_amount:'10',debit_account_id:accounts['4330'].id,partner_id:partner.id,posting_status:'READY',allocations:{create:{...scope,document_type:'KUF',kuf_entry_id:invoice.id,amount:'10'}}}}}});
 const allocatedData={...await versions(allocated.id),datum:'2026-06-20',opis:'Settlement',konto_sifra:['2410','4330'],komitent_id:['',partner.id],stavka_opis:['Bank','Supplier'],broj_dokumenta:['4','INV-A'],datum_dokumenta:['',''],datum_valute:['',''],duguje:['','10'],potrazuje:['10','']};
 const settlementId=await manual.saveManualBankJournal(actor,form(allocatedData));await manual.postManualBankJournal(actor,form(await versions(allocated.id)));
 assert.equal((await tx.kufEntry.findUniqueOrThrow({where:{id:invoice.id}})).payment_status,'PAID');
 await life.reopenBankStatement(actor,{statementId:allocated.id});assert.equal((await tx.kufEntry.findUniqueOrThrow({where:{id:invoice.id}})).payment_status,'UNPAID');
 const changed={...allocatedData,...await versions(allocated.id),konto_sifra:['2410','5530'],komitent_id:['','']};
 await assert.rejects(()=>manual.saveManualBankJournal(actor,form(changed)),/izvod_veze_faktura/);
 failAudit=true;await assert.rejects(()=>manual.saveManualBankJournal(actor,form({...changed,clear_allocations:'1'})),/AUDIT_FAILURE/);failAudit=false;
 assert.equal(await tx.bankStatementLineAllocation.count({where:{bank_statement_line:{bank_statement_id:allocated.id}}}),1);
 await manual.saveManualBankJournal(actor,form({...changed,clear_allocations:'1'}));
 assert.equal(await tx.bankStatementLineAllocation.count({where:{bank_statement_line:{bank_statement_id:allocated.id}}}),0);
 const journalActions=load('src/app/agencija/nalozi/actions.ts');
 assert.match(await reply(journalActions.postJournal,{nalog_id:settlementId,...await versions(allocated.id)}),/nalog_proknjizen/);
 assert.equal((await tx.kufEntry.findUniqueOrThrow({where:{id:invoice.id}})).payment_status,'UNPAID');
 // Batch account replacement follows a MANUAL ledger rather than parsed rows.
 const replacement=load('src/lib/journal-account-replacement.ts');
 const preview=await replacement.previewAccountReplacement(form({from:'2411',to:'2410',journalTypeId:type.id,dateFrom:'',dateTo:''}));
 assert.equal(preview.blocked.length,0);assert.ok(preview.token);
 await replacement.applyAccountReplacement(preview.token);
 assert.equal(await tx.stavkaNaloga.count({where:{nalog_id:journalId,konto_id:accounts['2411'].id}}),0);
 assert.equal(JSON.stringify(await tx.bankStatementLine.findMany({where:{bank_statement_id:statement.id},orderBy:{id:'asc'}})),originals);
 const purge=load('src/lib/company-purge.ts');await purge.purgeCompanyData(tx,{agencijaId:agency.id,firmaId:company.id,potvrdaNaziva:company.naziv,korisnikId:admin.id});
 assert.equal(await tx.bankStatement.count({where:{firma_id:company.id}}),0);assert.equal(await tx.nalog.count({where:{firma_id:company.id}}),0);
 console.log('PASS manual bank journal: read-only editor; invalid parser bypass; full row save; unbalanced draft; manual post/reopen/batch; same journal and immutable source; stale AUTO guard; allocations and explicit removal; permissions/period/version/atomic audit; purge.');
 throw rollback;
},{timeout:120000});}catch(e){if(e!==rollback)throw e;}finally{await db.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1});
