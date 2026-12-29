/* eslint-disable @typescript-eslint/no-require-imports -- Real PostgreSQL lifecycle regression. */
require('@next/env').loadEnvConfig(process.cwd(),false,{info(){},error(){}});
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {PrismaClient}=require('@prisma/client');
const React=require('react');
const {renderToStaticMarkup}=require('react-dom/server');
const {sourceLoader,transactionProxy}=require('../tests/helpers/source-loader.cjs');
const db=new PrismaClient(),rollback=Error('ROLLBACK_BANK_REOPEN');
const date=s=>new Date(s+'T00:00:00Z');
const form=data=>{const f=new FormData();for(const[k,v]of Object.entries(data))for(const item of [].concat(v))f.append(k,String(item));return f;};
async function reply(action,data){try{await action(form(data));throw Error('Expected redirect');}catch(e){if(!e.message.startsWith('REDIRECT:'))throw e;return decodeURIComponent(e.message);}}
(async()=>{try{await db.$transaction(async tx=>{
 const agency=await tx.agencija.create({data:{naziv:'Bank reopen regression'}});
 const foreignAgency=await tx.agencija.create({data:{naziv:'Foreign agency'}});
 const company=await tx.firma.create({data:{agencija_id:agency.id,naziv:'Bank correction fixture'}});
 const other=await tx.firma.create({data:{agencija_id:foreignAgency.id,naziv:'Other firm'}});
 const year=await tx.poslovnaGodina.create({data:{firma_id:company.id,godina:2026,datum_od:date('2026-01-01'),datum_do:date('2026-12-31')}});
 const admin=await tx.korisnik.create({data:{agencija_id:agency.id,korisnicko_ime:randomUUID(),lozinka_hash:'disabled',rola:'admin_agencije'}});
 const pkg=await tx.pretplataPaket.create({data:{created_by:admin.id,sifra:randomUUID(),naziv:'Test',mjesecna_cijena:'29',godisnja_cijena:'290'}});
 await tx.agencijaPretplata.create({data:{
  agencija_id:agency.id,paket:pkg.naziv,paket_id:pkg.id,created_by:admin.id,vrsta:'REDOVNA',period:'MJESECNI',
  redovna_cijena:'29',ugovorena_cijena:'29',pocinje_at:new Date(Date.now()-864000000),
  istice_at:new Date(Date.now()+1728000000),cijene_sa_pdv:false,status:'AKTIVNA'
 }});
 const worker=await tx.korisnik.create({data:{agencija_id:agency.id,korisnicko_ime:randomUUID(),lozinka_hash:'disabled',rola:'korisnik_agencije'}});
 const partner=await tx.komitent.create({data:{scope:'COMPANY', agencija_id:agency.id,firma_id:company.id,naziv:'Partner'}});
 const type=await tx.vrstaNaloga.findFirst({where:{sifra:'BANK_STATEMENT',aktivan:true}})||await tx.vrstaNaloga.create({data:{sifra:'BANK_STATEMENT',naziv:'Izvodi',prefiks:'IZV',sistemska:true}});
 const accounts={};for(const code of ['2410','2020','2021','4330'])accounts[code]=await tx.firmaKonto.create({data:{firma_id:company.id,sifra:code,naziv:'Fixture '+code,tip_konta:'analiticko',analitika_obavezna:code!=='2410'}});
 const bank=await tx.firmaBankovniRacun.create({data:{agencija_id:agency.id,firma_id:company.id,broj_racuna:'530-12345-67',naziv_banke:'Fixture bank'}});
 await tx.bankStatementAccountSetting.create({data:{agencija_id:agency.id,firma_id:company.id,company_bank_account_id:bank.id,bank_account_konto_id:accounts['2410'].id,journal_type_id:type.id}});
 const scope={agencija_id:agency.id,firma_id:company.id,poslovna_godina_id:year.id};
 const invoice={};for(const kind of ['KIF','KUF']){
  const kif=kind==='KIF';const rt=await tx.racunVrsta.create({data:{agencija_id:agency.id,firma_id:company.id,dokument_tip:kind,sifra:randomUUID(),naziv:kind}});
  const book=await tx[kif?'kifBook':'kufBook'].create({data:{...scope,racun_vrsta_id:rt.id,redni_broj:1,mjesec:6,[kif?'internal_kif_number':'internal_kuf_number']:kind+'1',[kif?'kif_date':'kuf_date']:date('2026-06-30')}});
  invoice[kind]=await tx[kif?'kifEntry':'kufEntry'].create({data:{...scope,[kif?'kif_book_id':'kuf_book_id']:book.id,[kif?'kupac_id':'dobavljac_id']:partner.id,redni_broj:1,[kif?'internal_kif_number':'internal_kuf_number']:kind+'1',[kif?'customer_invoice_number':'supplier_invoice_number']:'INV1',invoice_date:date('2026-06-01'),...(!kif?{receipt_date:date('2026-06-01')}:{}),total_base:'200',total_gross:'200'}});
 }
 let user=admin,context={firmaId:company.id,poslovnaGodinaId:year.id},failAudit=false;
 const base={'@/lib/prisma':{prisma:transactionProxy(tx)},'@/lib/auth':{getCurrentUser:async()=>user,isDirectFiscalTenantUser:()=>false,requireAnyRole:async roles=>{if(!roles.includes(user.rola))throw Error('ROLE');return user;}},'@/lib/work-context':{readWorkContext:async()=>context},'next/headers':{headers:async()=>new Map()},'next/cache':{revalidatePath(){}},'next/navigation':{useRouter:()=>({refresh(){}}),redirect:url=>{throw Error('REDIRECT:'+url);}},'next/link':{__esModule:true,default:({children,href,className})=>React.createElement('a',{href,className},children)}};
 const audit=sourceLoader(base)('src/lib/audit.ts');
 const load=sourceLoader({...base,'@/lib/audit':{...audit,auditLogInTransaction:async(t,input,...args)=>{if(failAudit==='group' ? input.akcija==='post' : failAudit&&['reopen_statement','sync_draft_statement','post_statement','update_lines','reapply_posting_rules'].includes(input.akcija))throw Error('AUDIT_FAILURE');return audit.auditLogInTransaction(t,input,...args);}}});
 const service=load('src/lib/bank-statement-service.ts'),life=load('src/lib/bank-statement-lifecycle.ts'),journals=load('src/app/agencija/nalozi/actions.ts');
 await tx.$executeRawUnsafe('SAVEPOINT merchant_rules');
 {
  const accountNumber='530-0000000000001-10',normalized=accountNumber.replace(/\D/g,'');
  const shared=await tx.komitent.create({data:{scope:'AGENCY',agencija_id:agency.id,naziv:'ONE test'}});
  const card=await tx.firmaKonto.create({data:{firma_id:company.id,sifra:'2421',naziv:'Card',tip_konta:'analiticko',analitika_obavezna:false}});
  const insert=async(number,description)=>tx.bankStatement.create({data:{...scope,
   company_bank_account_id:bank.id,bank_account_konto_id:accounts['2410'].id,statement_number:number,
   statement_date:date('2026-02-15'),total_outflow:'10',opening_balance:'10',closing_balance:'0',status:'READY',
   lines:{create:[{line_number:1,posting_date:date('2026-02-15'),description,payment_code:'220',
    counterparty_account_number:accountNumber,counterparty_account_number_normalized:normalized,
    direction:'OUTFLOW',outflow_amount:'10',posting_status:'READY',debit_account_id:card.id}]}},include:{lines:true}});
  const source=await insert('60','PODGORICA ONE · Šifra 220'),otherCard=await insert('61','GLOVO · Šifra 220');
  const common={company:company.id,year:year.id,direction:'OUTFLOW',counterparty_account_number:accountNumber};
  const baseRule={...common,scope:'FIRM',priority:10,account_code:'2421'};
  assert.match(await reply(service.createBankPostingRule,baseRule),/pravilo_sacuvano/);
  const specific={...common,scope:'AGENCY',priority:11,description_contains:'PODGORICA ONE',payment_code:'220',account_code:'4330',partner_id:shared.id};
  const preview=async data=>service.previewBankPostingRule(form(data));
  assert.match((await preview({...specific,partner_id:partner.id})).error,/zajedničkog/);
  assert.match((await preview({...specific,company:other.id})).error,/promijenjeni/);
  const test=(await preview(specific)).result;
  assert.equal(test.matches,1);assert.equal(test.wins,1);assert.deepEqual(test.accounts,[['4330',1]]);
  assert.match(test.warnings.join(' '),/2421.*prednost ima novo/);
  assert.equal((await preview({...specific,priority:9})).result.wins,0);
  assert.equal(await tx.bankPostingRule.count({where:{agencija_id:agency.id}}),1);
  const save={statement_id:source.id,line_id:source.lines[0].id,line_direction:'OUTFLOW',debit_account_code:'4330',partner_id:shared.id};
  const remember={id:save.line_id,mode:'merchant',description:'PODGORICA ONE',scope:'AGENCY'};
  assert.match(await reply(service.updateBankStatementLines,{...save,remember_rule:JSON.stringify({...remember,description:'GLOVO'})}),/pravilo_obavezno/);
  assert.match(await reply(service.updateBankStatementLines,{...save,remember_rule:JSON.stringify(remember)}),/stavke_sacuvane/);
  const rules=await tx.bankPostingRule.findMany({where:{agencija_id:agency.id},orderBy:{priority:'desc'}});
  assert.equal(rules.length,2);assert.equal(rules[0].partner_id,shared.id);assert.equal(rules[0].priority,30);
  assert.equal(rules[1].account_code,'2421');assert.equal(rules[1].partner_id,null);
  assert.equal(await tx.partnerBankAccount.count({where:{agencija_id:agency.id}}),0);
  assert.equal((await tx.bankStatementLine.findUniqueOrThrow({where:{id:otherCard.lines[0].id}})).debit_account_id,card.id);
  assert.match(await reply(service.createBankPostingRule,specific),/pravilo_sacuvano/);
  assert.equal(await tx.bankPostingRule.count({where:{agencija_id:agency.id}}),2);
  assert.equal((await tx.bankPostingRule.findUniqueOrThrow({where:{id:rules[0].id}})).priority,11);
  const editor=load('src/app/agencija/izvodi/pravila/page.tsx').default;
  const markup=renderToStaticMarkup(await editor({searchParams:Promise.resolve({pravilo:rules[0].id})}));
  assert.match(markup,/ONE test/);assert.match(markup,/Testiraj pravilo/);
  const manual=load('src/lib/bank-manual-journal.ts'),actor={userId:admin.id,agencyId:agency.id,companyId:company.id,yearId:year.id};
  const id=otherCard.lines[0].id;
  const manualForm={statement_id:otherCard.id,statement_version:otherCard.updated_at.toISOString(),journal_id:'',journal_version:'',
   datum:'2026-02-15',opis:'Test',konto_sifra:['2410','4330'],komitent_id:['',partner.id],stavka_opis:['Bank','GLOVO · Šifra 220'],
   broj_dokumenta:['61','61'],datum_dokumenta:['2026-02-15','2026-02-15'],datum_valute:['',''],duguje:['','10'],potrazuje:['10',''],
   bank_source_id:['',id],remember_rule:JSON.stringify({id,mode:'merchant',scope:'FIRM',description:'GLOVO'})};
  await assert.rejects(()=>manual.saveManualBankJournal(actor,form({...manualForm,bank_source_id:['',save.line_id]})),/pravilo_obavezno/);
  await assert.rejects(()=>manual.saveManualBankJournal(actor,form({...manualForm,duguje:['','9']})),/pravilo_obavezno/);
  await manual.saveManualBankJournal(actor,form(manualForm));
  const merchantRule=await tx.bankPostingRule.findFirstOrThrow({where:{agencija_id:agency.id,description_contains:'GLOVO'}});
  assert.equal(merchantRule.partner_id,partner.id);assert.equal(merchantRule.account_code,'4330');
  assert.equal(await tx.partnerBankAccount.count({where:{agencija_id:agency.id}}),0);
  const noRule=await insert('62','VIBER');
  assert.match(await reply(service.updateBankStatementLines,{...save,statement_id:noRule.id,line_id:noRule.lines[0].id}),/stavke_sacuvane/);
  assert.equal(await tx.bankPostingRule.count({where:{agencija_id:agency.id}}),3);
  const view=load('src/app/agencija/izvodi/page.tsx').default;
  const details=renderToStaticMarkup(await view({searchParams:Promise.resolve({izvod:source.id,tab:'nalog'})}));
  assert.match(details,/Zašto ovaj izbor/);
  assert.match(details,/Ručni izbor konta ili partnera/);
  assert.match(details,/prioritet 11/);
  const whole=await insert('63','Miscellaneous');
  const changeAll={...save,statement_id:whole.id,line_id:whole.lines[0].id,
   remember_rule:JSON.stringify({id:whole.lines[0].id,mode:'account',description:'',scope:'FIRM'})};
  failAudit=true;
  await assert.rejects(()=>service.updateBankStatementLines(form(changeAll)),/AUDIT_FAILURE/);
  failAudit=false;
  const general=()=>tx.bankPostingRule.findUniqueOrThrow({where:{id:rules[1].id}});
  assert.equal((await general()).account_code,'2421');
  assert.match(await reply(service.updateBankStatementLines,changeAll),/stavke_sacuvane/);
  assert.equal((await general()).account_code,'4330');
  assert.equal((await general()).partner_id,shared.id);
  assert.equal(await tx.bankPostingRule.count({where:{agencija_id:agency.id}}),3);
  assert.equal((await tx.bankPostingRule.findUniqueOrThrow({where:{id:rules[0].id}})).priority,11);
  const custom=await insert('64','Podgorica KIOSK · Šifra 220');
  const customId=custom.lines[0].id;
  await tx.bankStatementLine.update({where:{id:customId},data:{reference_number:'REF-412-01'}});
  const filters={account:false,description:true,payment:false,reference:true,direction:false};
  const picked={id:customId,mode:'custom',scope:'FIRM',conditions:filters,description:'KIOSK',reference:'REF-412'};
  const saveCustom=patch=>reply(service.updateBankStatementLines,{...save,statement_id:custom.id,line_id:customId,
   remember_rule:JSON.stringify({...picked,...patch})});
  for(const patch of [{reference:'999'}, {description:'GLOVO'}, {conditions:{...filters,account:'false'}},
   {conditions:{...filters,payment:undefined}}, {conditions:{...filters,description:false,reference:false}}]){
   assert.match(await saveCustom(patch),/pravilo_obavezno/);
  }
  assert.equal((await tx.bankStatementLine.findUniqueOrThrow({where:{id:customId}})).debit_account_id,card.id);
  assert.equal(await tx.bankPostingRule.count({where:{agencija_id:agency.id}}),3);
  const probe={company:company.id,year:year.id,scope:'FIRM',direction:'BOTH',description_contains:'KIOSK',
   reference_contains:'REF-412',priority:30,account_code:'4330',partner_id:shared.id};
  const check=(await preview(probe)).result;
  assert.equal(check.matches,1);assert.equal(check.wins,1);
  assert.match(await saveCustom({}),/stavke_sacuvane/);
  const stored=await tx.bankPostingRule.findFirstOrThrow({where:{agencija_id:agency.id,description_contains:'KIOSK'}});
  assert.equal(stored.direction,'BOTH');assert.equal(stored.counterparty_account_number_normalized,null);
  assert.equal(stored.reference_contains,'REF-412');assert.equal(stored.payment_code,null);
  assert.equal(stored.priority,30);assert.equal(stored.partner_id,shared.id);
  const html=renderToStaticMarkup(await editor({searchParams:Promise.resolve({pravilo:stored.id})}));
  assert.match(html,/value="BOTH" selected/);
  const xmlLine=(benefit,ref)=>'<stmttrn><dtposted>2026-02-16</dtposted><benefit>'+benefit+
   '</benefit><trnamt>10.00</trnamt><purpose>Bar Kiosk</purpose><purposecode>221</purposecode>'+
   '<payeeaccountinfo><acctid>540-54321-98</acctid></payeeaccountinfo><payeerefnumber>'+ref+'</payeerefnumber></stmttrn>';
  const xml='<stmtrs><acctid>530-12345-67</acctid><stmtnumber>65</stmtnumber><ledgerbal><balamt>100.00</balamt></ledgerbal>'+
   '<availbal><dtasof>2026-02-16</dtasof><balamt>90.00</balamt></availbal>'+xmlLine('credit','REF-412-02')+
   xmlLine('debit','REF-412-03')+xmlLine('debit','REF-999')+'</stmtrs>';
  assert.match(await reply(service.importBankStatement,{company_bank_account_id:bank.id,statement_number:'65',
   statement_date:'2026-02-16',opening_balance:'100,00',closing_balance:'90,00',raw_text:xml}),/izvod_uvezen/);
  const imported=await tx.bankStatement.findFirstOrThrow({where:{...scope,statement_number:'65'},
   include:{lines:{orderBy:{line_number:'asc'}}}});
  assert.equal(imported.lines.length,3);
  assert.equal(imported.lines[0].credit_account_id,accounts['4330'].id);
  assert.equal(imported.lines[1].debit_account_id,accounts['4330'].id);
  assert.equal(imported.lines[1].partner_id,shared.id);
  assert.equal(imported.lines[2].debit_account_id,null);
  assert.equal((await preview(probe)).result.wins,3);
  assert.equal((await preview({...probe,direction:'INFLOW'})).result.wins,1);
  // Cross the preview's 1,000-row cursor boundary with an actual XML import.
  const manyXml=xml.replace('>65<','>67<').replace('90.00','100.00')
   .replace(/<stmttrn>[\s\S]*<\/stmttrn>/,Array.from({length:1000},(_,i)=>
    xmlLine(i%2?'credit':'debit','REF-412-'+(1000+i))).join(''));
  assert.match(await reply(service.importBankStatement,{company_bank_account_id:bank.id,statement_number:'67',
   statement_date:'2026-02-16',opening_balance:'100,00',closing_balance:'100,00',raw_text:manyXml}),/izvod_uvezen/);
  const many=await tx.bankStatement.findFirstOrThrow({where:{...scope,statement_number:'67'}});
  const matched={bank_statement_id:many.id,partner_id:shared.id,posting_status:'READY'};
  assert.equal(await tx.bankStatementLine.count({where:{...matched,credit_account_id:accounts['4330'].id}}),500);
  assert.equal(await tx.bankStatementLine.count({where:{...matched,debit_account_id:accounts['4330'].id}}),500);
  const large=(await preview(probe)).result;
  assert.equal(large.matches,1003);assert.equal(large.wins,1003);
  assert.deepEqual(large.accounts,[['4330',1003]]);
  assert.equal((await preview({...probe,direction:'OUTFLOW',priority:29})).result.wins,0);
  assert.equal((await preview({...probe,direction:'OUTFLOW'})).result.wins,502);
  console.log('PASS 1000 XML rows, 500 per direction, 1003 simulated matches, narrower direction and priority.');
  const fromJournal=await insert('66','KIOSK');
  const fromId=fromJournal.lines[0].id;
  const manualChoice={...picked,id:fromId,description:'',reference:'',conditions:{...filters,
   account:true,payment:true,direction:true,description:false,reference:false}};
  const changeJournal=choice=>manual.saveManualBankJournal(actor,form({...manualForm,statement_id:fromJournal.id,
   statement_version:fromJournal.updated_at.toISOString(),bank_source_id:['',fromId],stavka_opis:['Bank','KIOSK'],
   remember_rule:JSON.stringify(choice)}));
  await assert.rejects(()=>changeJournal({...picked,id:fromId}),/pravilo_obavezno/);
  await assert.rejects(()=>changeJournal({...manualChoice,scope:'AGENCY'}),/pravilo_partner/);
  await changeJournal(manualChoice);
  const manualRule=await tx.bankPostingRule.findFirstOrThrow({where:{agencija_id:agency.id,firma_id:company.id,
   payment_code:'220',description_contains:null,counterparty_account_number_normalized:normalized}});
  assert.equal(manualRule.partner_id,partner.id);assert.equal(manualRule.reference_contains,null);
  assert.equal(manualRule.priority,20);assert.equal(manualRule.direction,'OUTFLOW');
  const pair=await insert('68','PROBA jedan');
  const second=await tx.bankStatementLine.create({data:{bank_statement_id:pair.id,line_number:2,
   posting_date:pair.statement_date,direction:'OUTFLOW',description:'PROBA dva',payment_code:'221',
   outflow_amount:'10',posting_status:'READY',debit_account_id:card.id}});
  await tx.bankStatement.update({where:{id:pair.id},data:{total_outflow:'20',opening_balance:'20'}});
  const ids=[pair.lines[0].id,second.id];
  const savePair=codes=>reply(service.updateBankStatementLines,{statement_id:pair.id,line_id:ids,
   line_direction:['OUTFLOW','OUTFLOW'],debit_account_code:codes,partner_id:[partner.id,partner.id],
   remember_rule:ids.map(id=>JSON.stringify({...picked,id,description:'PROBA',conditions:{...filters,reference:false,direction:true}}))});
  const countPair=()=>tx.bankPostingRule.count({where:{agencija_id:agency.id,description_contains:'PROBA'}});
  assert.match(await savePair(['4330','2021']),/pravilo_sukob/);
  assert.equal(await countPair(),0);
  assert.equal(await tx.bankStatementLine.count({where:{id:{in:ids},debit_account_id:card.id}}),2);
  assert.match(await savePair(['4330','4330']),/stavke_sacuvane/);
  assert.equal(await countPair(),1);
  console.log('PASS conflicting selections rolled back together, identical rules saved once.');
  console.log('PASS individual conditions, missing/forged values, manual journal, private partner, both directions, XML and simulation.');
  console.log('PASS preview and overlap, scope, merchant and manual learning, one-off, partner isolation, same card, source identity and amounts.');
 }
 await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT merchant_rules');
 await tx.$executeRawUnsafe('SAVEPOINT rule_queue');
 {
  const importOne=async number=>{
   const day='2026-05-'+number;
   assert.match(await reply(service.importBankStatement,{
    company_bank_account_id:bank.id,statement_number:number,statement_date:day,
    opening_balance:'100,00',closing_balance:'90,00',raw_text:day+' Plaćanje trgovcu ABC 10,00'
   }),/izvod_uvezen/);
   return tx.bankStatement.findFirstOrThrow({where:{...scope,statement_number:String(number)},include:{lines:true}});
  };
  const source=await importOne(10), one=await importOne(11), two=await importOne(12);
  const skipped=[];
  for(const [index,changes] of [{status:'POSTED'},{journal_mode:'MANUAL'},{is_deleted:true},{statement_date:date('2026-04-01')}].entries()){
   const row=await importOne(13+index);
   await tx.bankStatement.update({where:{id:row.id},data:changes});
   skipped.push(row.lines[0].id);
  }
  await tx.pdvPeriod.create({data:{...scope,mjesec:4,datum_od:date('2026-04-01'),datum_do:date('2026-04-30'),status:'LOCKED'}});
  await tx.bankStatementLine.update({where:{id:two.lines[0].id},data:{debit_account_id:accounts['2021'].id}});
  for(const [i,status] of ['READY','IGNORED','NEEDS_REVIEW'].entries()){
   const line=await tx.bankStatementLine.create({data:{
    bank_statement_id:two.id,line_number:i+2,posting_date:two.statement_date,direction:'OUTFLOW',
    description:i===2?'Other merchant':source.lines[0].description,posting_status:status
   }});
   skipped.push(line.id);
  }
  assert.match(await reply(service.updateBankStatementLines,{
   statement_id:source.id,line_id:source.lines[0].id,
   remember_rule:JSON.stringify({id:source.lines[0].id,mode:'merchant',scope:'FIRM',description:'trgovcu ABC'}),line_direction:'OUTFLOW',partner_id:partner.id,debit_account_code:'4330'
  }),/stavke_sacuvane/);
  const actions=load('src/app/agencija/izvodi/actions.ts');
  const batch=()=>actions.reapplyPendingBankRules(company.id,year.id);
  await assert.rejects(service.reapplyPendingBankRules(other.id,year.id),/izvod_greska/);
  user=worker;
  await assert.rejects(batch(),/prava|izvod_greska/);
  user=admin;
  const queue=load('src/app/agencija/izvodi/obrada/page.tsx').default;
  assert.match(renderToStaticMarkup(await queue()),/Ponovo primijeni pravila na sve stavke/);
  await tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:true}});
  await assert.rejects(batch(),/godina_zakljucena/);
  assert.doesNotMatch(renderToStaticMarkup(await queue()),/Ponovo primijeni/);
  await tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:false}});
  failAudit=true;
  assert.equal((await batch()).interrupted,true);
  assert.equal((await tx.bankStatementLine.findUniqueOrThrow({where:{id:one.lines[0].id}})).posting_status,'NEEDS_REVIEW');
  failAudit=false;
  assert.deepEqual(await batch(),{statements:2,checked:3,applied:2,manual:1,locked:1,changed:0,interrupted:false});
  const read=id=>tx.bankStatementLine.findUniqueOrThrow({where:{id}});
  assert.equal((await read(one.lines[0].id)).partner_id,partner.id);
  assert.equal((await read(two.lines[0].id)).debit_account_id,accounts['2021'].id);
  assert.equal((await tx.bankStatement.findUniqueOrThrow({where:{id:one.id}})).status,'READY');
  assert.equal((await tx.bankStatement.findUniqueOrThrow({where:{id:two.id}})).status,'NEEDS_REVIEW');
  for(const id of skipped) assert.equal((await read(id)).partner_id,null);
  assert.equal((await batch()).applied,0);
  const future=await importOne(17);
  assert.equal(future.lines[0].partner_id,partner.id);
  assert.equal(future.status,'READY');
  console.log('PASS learned rule, pending statement queue, scope, locks, manual accounts, repeat and future import.');
 }
 await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT rule_queue');
 const make=async(number,inflow,outflow)=>{
  const statement=await tx.bankStatement.create({data:{...scope,company_bank_account_id:bank.id,bank_account_konto_id:accounts['2410'].id,statement_number:String(number),statement_date:date('2026-06-20'),status:'READY',total_inflow:String(inflow),total_outflow:String(outflow),closing_balance:String(inflow-outflow),lines:{create:[{line_number:1,posting_date:date('2026-06-20'),description:'Customer payment',direction:'INFLOW',inflow_amount:String(inflow),credit_account_id:accounts['2020'].id,partner_id:partner.id,posting_status:'READY'},{line_number:2,posting_date:date('2026-06-20'),description:'Supplier payment',direction:'OUTFLOW',outflow_amount:String(outflow),debit_account_id:accounts['4330'].id,partner_id:partner.id,posting_status:'READY'}]}}});
  const lines=await tx.bankStatementLine.findMany({where:{bank_statement_id:statement.id},orderBy:{line_number:'asc'}});
  const data={statement_id:statement.id,line_id:lines.map(l=>l.id),line_direction:['INFLOW','OUTFLOW'],partner_id:[partner.id,partner.id],credit_account_code:['2020',''],debit_account_code:['','4330'],allocation_target:['KIF:'+invoice.KIF.id,'KUF:'+invoice.KUF.id]};
  assert.match(await reply(service.updateBankStatementLines,data),/stavke_sacuvane/);return{statement,lines,data};
 };
 const balance=async code=>{const sum=await tx.stavkaNaloga.aggregate({where:{konto_id:accounts[code].id,nalog:{...scope,status:'POSTED',is_deleted:false}},_sum:{duguje:true,potrazuje:true}});return Math.round(Number(sum._sum.duguje||0)*100)-Math.round(Number(sum._sum.potrazuje||0)*100);};
 const status=kind=>tx[kind==='KIF'?'kifEntry':'kufEntry'].findUniqueOrThrow({where:{id:invoice[kind].id}}).then(e=>e.payment_status);
 const first=await make(1,80,30);const second=await make(2,20,10);
 const route=load('src/app/api/izvodi/knjizenje/route.ts');
 const postBatch=(data,origin='http://localhost')=>route.POST(new Request('http://localhost/api/izvodi/knjizenje',{
  method:'POST',headers:{origin,'content-type':'application/json'},
  body:JSON.stringify({companyId:company.id,yearId:year.id,mode:'plan',...data})
 }));
 const post=async data=>{
  const response=await postBatch(data);
  assert.equal(response.status,200);
  return response.json();
 };
 assert.equal((await postBatch({},'https://other.invalid')).status,403);
 assert.equal((await postBatch({companyId:other.id})).status,409);
 assert.equal((await postBatch({yearId:randomUUID()})).status,409);
 assert.equal((await postBatch({mode:'batch',ids:['invalid']})).status,400);
 user=worker;assert.equal((await postBatch({})).status,409);user=admin;
 await tx.$executeRawUnsafe('SAVEPOINT posting_test');
 const chosen={mode:'batch',ids:[first.statement.id,first.statement.id]};
 assert.equal((await postBatch({mode:'batch',ids:[]})).status,400);
 assert.equal((await postBatch({mode:'batch',ids:Array(11).fill(first.statement.id)})).status,400);
 const ids=(await post({})).ids;
 assert.deepEqual(ids,[first.statement.id,second.statement.id]);
 failAudit='group';
 const failed=await post({mode:'batch',ids});
 assert.equal(failed.posted,0);assert.ok(failed.stopped);
 failAudit=false;
 assert.equal(await balance('2410'),0);
 assert.deepEqual(await post({mode:'batch',ids}),{posted:2,issues:[]});
 assert.deepEqual(await post({}),{ids:[]});
 assert.equal(await balance('2410'),6000);
 const duplicate=await post(chosen);
 assert.equal(duplicate.posted,0);assert.equal(duplicate.issues[0].kind,'skipped');
 await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT posting_test');
 assert.deepEqual(await post(chosen),{posted:1,issues:[]});
 assert.equal(await balance('2410'),5000);
 await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT posting_test');
 for (const change of [{partner_id:null},{posting_status:'NEEDS_REVIEW'},{credit_account_id:null}]) {
  await tx.bankStatementLine.update({where:{id:first.lines[0].id},data:change});
  const listPage=load('src/app/agencija/izvodi/page.tsx').default;
  const list=renderToStaticMarkup(await listPage({searchParams:Promise.resolve({})}));
  assert.match(list,new RegExp('disabled=""[^>]*name="statement_id"[^>]*value="'+first.statement.id+'"'));
  const result=await post({mode:'batch',ids});
  assert.equal(result.posted,1);assert.equal(result.issues[0].number,'1');
  assert.equal((await tx.bankStatement.findUniqueOrThrow({where:{id:first.statement.id}})).journal_id,null);
  assert.equal(await balance('2410'),1000);
  await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT posting_test');
 }
 await tx.firmaKonto.update({where:{id:accounts['2020'].id},data:{analitika_obavezna:false}});
 await tx.bankStatementLine.update({where:{id:first.lines[0].id},data:{partner_id:null,match_status:'UNMATCHED'}});
 await tx.bankStatementLineAllocation.deleteMany({where:{bank_statement_line_id:first.lines[0].id}});
 assert.equal((await post(chosen)).posted,1);
 await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT posting_test');
 console.log('PASS groups, readiness, optional partners, duplicates, rollback, origin, rights and active scope.');
 assert.equal(await status('KIF'),'UNPAID');assert.equal(await status('KUF'),'UNPAID');
 for(const item of[first,second])assert.match(await reply(service.postSelectedBankStatements,{statement_id:item.statement.id}),/izvodi_proknjizeni/);
 const before=await tx.bankStatement.findUniqueOrThrow({where:{id:first.statement.id}}),journalId=before.journal_id;
 const original=await tx.nalog.findUniqueOrThrow({where:{id:journalId}});
 assert.equal(await balance('2410'),6000);assert.equal(await balance('2020'),-10000);assert.equal(await status('KIF'),'PARTIALLY_PAID');
 // Failed audit must not leave half a transition or payment-status change.
 failAudit=true;await assert.rejects(()=>service.reopenPostedBankStatement(form({statement_id:first.statement.id})),/AUDIT_FAILURE/);failAudit=false;
 assert.equal((await tx.bankStatement.findUniqueOrThrow({where:{id:first.statement.id}})).status,'POSTED');assert.equal(await balance('2410'),6000);
 // Roles, scope, assignment, rights, year and period checks use real DB state.
 user=worker;assert.match(await reply(service.reopenPostedBankStatement,{statement_id:first.statement.id}),/izvod_greska/);user=admin;
 await assert.rejects(()=>life.reopenBankStatement({userId:admin.id,agencyId:foreignAgency.id},{statementId:first.statement.id}),/izvod_greska/);
 context={firmaId:other.id,poslovnaGodinaId:year.id};assert.match(await reply(service.reopenPostedBankStatement,{statement_id:first.statement.id}),/izvod_greska/);context={firmaId:company.id,poslovnaGodinaId:year.id};
 await tx.korisnikFirma.create({data:{korisnik_id:worker.id,firma_id:company.id}});
 user=worker;await assert.rejects(postBatch({}),/prava/);user=admin;
 for(const akcija of['post','update'])await tx.korisnikPravo.create({data:{agencija_id:agency.id,firma_id:company.id,korisnik_id:worker.id,modul:'izvodi',akcija,dozvoljeno:akcija==='post'}});
 user=worker;assert.match(await reply(service.reopenPostedBankStatement,{statement_id:first.statement.id}),/prava/);user=admin;
 await tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:true}});assert.match(await reply(service.reopenPostedBankStatement,{statement_id:first.statement.id}),/godina_zakljucena/);await tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:false}});
 const period=await tx.pdvPeriod.create({data:{...scope,mjesec:6,datum_od:date('2026-06-01'),datum_do:date('2026-06-30'),status:'LOCKED'}});
 assert.match(await reply(service.reopenPostedBankStatement,{statement_id:first.statement.id}),/pdv_period_zakljucan/);await tx.pdvPeriod.update({where:{id:period.id},data:{status:'OPEN'}});
 await tx.kifEntry.update({where:{id:invoice.KIF.id},data:{journal_id:journalId}});assert.match(await reply(service.reopenPostedBankStatement,{statement_id:first.statement.id}),/izvod_nalog_veze/);await tx.kifEntry.update({where:{id:invoice.KIF.id},data:{journal_id:null}});
 // Reopen from the journal is the very same atomic workflow.
 assert.match(await reply(journals.reopenJournal,{nalog_id:journalId}),/nalog_nacrt/);
 const draft=await tx.nalog.findUniqueOrThrow({where:{id:journalId}});
 assert.equal(draft.status,'DRAFT');assert.equal(draft.proknjizen_at,null);assert.equal(draft.proknjizen_by,null);assert.ok(draft.vracen_u_nacrt_at);
 const reopened=await tx.bankStatement.findUniqueOrThrow({where:{id:first.statement.id}});assert.equal(reopened.status,'NEEDS_REVIEW');assert.equal(reopened.journal_id,journalId);assert.equal(reopened.posted_at,null);
 assert.equal(await balance('2410'),1000);assert.equal(await balance('2020'),-2000);
 assert.equal(await tx.bankStatementLineAllocation.count({where:{bank_statement_line:{bank_statement_id:first.statement.id}}}),2);
 const sums=await tx.bankStatementLineAllocation.aggregate({where:{...life.postedBankAllocationWhere,kif_entry_id:invoice.KIF.id},_sum:{amount:true}});assert.equal(Number(sums._sum.amount),20);
 await service.reopenPostedBankStatement(form({statement_id:first.statement.id})).catch(e=>{assert.match(e.message,/REDIRECT:.*izvod_nacrt/)});
 assert.equal(await tx.auditLog.count({where:{entitet_id:first.statement.id,akcija:'reopen_statement'}}),1);
 assert.match(await reply(journals.postJournal,{nalog_id:journalId}),/izvod_uredjivanje/);
 assert.match(await reply(journals.updateDraftJournalLines,{nalog_id:journalId}),/nalog_greska/);
 assert.match(await reply(journals.deleteJournal,{nalog_id:journalId}),/nalog_greska/);
 assert.match(await reply(service.deleteBankStatement,{statement_id:first.statement.id}),/izvod_greska/);
 // Existing selections are rendered for correction, and the bank-generated line editor stays protected.
 const detail=load('src/app/agencija/nalozi/[id]/page.tsx').default;
 let html=renderToStaticMarkup(await detail({params:Promise.resolve({id:journalId})}));assert.match(html,/Otvori izvod/);assert.doesNotMatch(html,/Izmijeni stavke|Proknjiži nalog \(F9\)/);
 const page=load('src/app/agencija/izvodi/page.tsx').default;
 html=renderToStaticMarkup(await page({searchParams:Promise.resolve({izvod:first.statement.id,tab:'nalog'})}));assert.match(html,/Nalog je u nacrtu/);assert.match(html,/Sačuvaj predlog naloga/);assert.doesNotMatch(html,/>Proknjiži izvod<|>Vrati u nacrt</);
 // An old form revision and a concurrent audit failure cannot overwrite the correction.
 assert.match(await reply(service.updateBankStatementLines,{...first.data,statement_version:before.updated_at.toISOString()}),/izvod_promijenjen/);
 const corrected={...first.data,credit_account_code:['2021',''],allocation_target:['','KUF:'+invoice.KUF.id]};
 failAudit=true;await assert.rejects(()=>service.updateBankStatementLines(form(corrected)),/AUDIT_FAILURE/);failAudit=false;
 assert.equal((await tx.bankStatementLine.findUniqueOrThrow({where:{id:first.lines[0].id}})).credit_account_id,accounts['2020'].id);
 assert.match(await reply(service.updateBankStatementLines,corrected),/stavke_sacuvane/);
 assert.equal((await tx.bankStatement.findUniqueOrThrow({where:{id:first.statement.id}})).journal_id,journalId);
 assert.equal(await status('KIF'),'PARTIALLY_PAID');
 html=renderToStaticMarkup(await page({searchParams:Promise.resolve({izvod:first.statement.id,tab:'nalog'})}));assert.match(html,/>Proknjiži izvod</);
 failAudit=true;assert.match(await reply(service.postSelectedBankStatements,{statement_id:first.statement.id}),/knjizenje_greska/);failAudit=false;
 assert.equal((await tx.nalog.findUniqueOrThrow({where:{id:journalId}})).status,'DRAFT');assert.equal(await balance('2410'),1000);
 assert.match(await reply(service.postSelectedBankStatements,{statement_id:first.statement.id}),/izvodi_proknjizeni/);
 const posted=await tx.nalog.findUniqueOrThrow({where:{id:journalId}});assert.equal(posted.status,'POSTED');assert.equal(posted.broj,original.broj);assert.equal(posted.sifra,original.sifra);assert.equal(posted.vrsta_naloga_id,original.vrsta_naloga_id);
 assert.equal(await balance('2410'),6000);assert.equal(await balance('2020'),-2000);assert.equal(await balance('2021'),-8000);assert.equal(await balance('4330'),4000);
 assert.equal(await tx.nalog.count({where:{izvorni_dokument_id:first.statement.id}}),1);
 assert.equal(await tx.stavkaNaloga.count({where:{nalog_id:journalId}}),4);
 assert.equal(await tx.bankStatementLineAllocation.count({where:{bank_statement_line:{bank_statement_id:first.statement.id}}}),1);
 assert.equal(Number((await tx.bankStatementLineAllocation.aggregate({where:{...life.postedBankAllocationWhere,kuf_entry_id:invoice.KUF.id},_sum:{amount:true}}))._sum.amount),40);
 html=renderToStaticMarkup(await page({searchParams:Promise.resolve({izvod:first.statement.id,tab:'nalog'})}));assert.match(html,/>Vrati u nacrt</);assert.doesNotMatch(html,/>Proknjiži izvod</);
 assert.match(await reply(service.postSelectedBankStatements,{statement_id:first.statement.id}),/nema_spremnih_izvoda/);assert.equal(await balance('2410'),6000);
 // CBCG's compact form updates one unresolved row through the same guarded
 // action, preserving the other rows and learning the account on confirmation.
 const cbcgStatement=await tx.bankStatement.create({data:{...scope,company_bank_account_id:bank.id,bank_account_konto_id:accounts['2410'].id,statement_number:'98',statement_date:date('2026-06-20'),status:'NEEDS_REVIEW',total_inflow:'10',total_outflow:'3',closing_balance:'7',lines:{create:[
  {line_number:1,posting_date:date('2026-06-20'),description:'Unresolved account',direction:'INFLOW',inflow_amount:'10',credit_account_id:accounts['2020'].id,counterparty_account_number:'530-19109-13',counterparty_account_number_normalized:'5301910913',posting_status:'NEEDS_REVIEW'},
  {line_number:2,posting_date:date('2026-06-20'),description:'Do not change',direction:'OUTFLOW',outflow_amount:'3',debit_account_id:accounts['4330'].id,partner_id:partner.id,posting_status:'IGNORED'}]}}});
 const cbcgLines=await tx.bankStatementLine.findMany({where:{bank_statement_id:cbcgStatement.id},orderBy:{line_number:'asc'}});
 html=renderToStaticMarkup(await page({searchParams:Promise.resolve({izvod:cbcgStatement.id})}));assert.match(html,/>CBCG<\/button>/);
 const compact={statement_id:cbcgStatement.id,statement_version:cbcgStatement.updated_at.toISOString(),line_id:cbcgLines[0].id,line_direction:'INFLOW',partner_id:partner.id,credit_account_code:'2020',debit_account_code:'',allocation_target:''};
 failAudit=true;await assert.rejects(()=>service.updateBankStatementLines(form(compact)),/AUDIT_FAILURE/);failAudit=false;
 assert.equal((await tx.bankStatementLine.findUniqueOrThrow({where:{id:cbcgLines[0].id}})).partner_id,null);
 assert.match(await reply(service.updateBankStatementLines,compact),/stavke_sacuvane/);
 assert.equal((await tx.bankStatementLine.findUniqueOrThrow({where:{id:cbcgLines[0].id}})).partner_id,partner.id);
 assert.deepEqual(await tx.bankStatementLine.findUniqueOrThrow({where:{id:cbcgLines[1].id}}),cbcgLines[1]);
 assert.equal(await tx.partnerBankAccount.count({where:{agencija_id:agency.id,normalized_account_number:'5301910913'}}),0);
 assert.equal(await tx.bankPostingRule.count({where:{agencija_id:agency.id,counterparty_account_number_normalized:'5301910913'}}),0);
 assert.match(await reply(service.updateBankStatementLines,compact),/izvod_promijenjen/);
 html=renderToStaticMarkup(await page({searchParams:Promise.resolve({izvod:cbcgStatement.id})}));assert.doesNotMatch(html,/>CBCG<\/button>/);
 await tx.bankStatementLine.update({where:{id:cbcgLines[0].id},data:{partner_id:null,posting_status:'NEEDS_REVIEW'}});
 const latest=await tx.bankStatement.findUniqueOrThrow({where:{id:cbcgStatement.id}});const latestForm={...compact,statement_version:latest.updated_at.toISOString()};
 await tx.pdvPeriod.update({where:{id:period.id},data:{status:'LOCKED'}});assert.match(await reply(service.updateBankStatementLines,latestForm),/pdv_period_zakljucan/);await tx.pdvPeriod.update({where:{id:period.id},data:{status:'OPEN'}});
 await tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:true}});
 html=renderToStaticMarkup(await page({searchParams:Promise.resolve({izvod:cbcgStatement.id})}));assert.doesNotMatch(html,/>CBCG<\/button>/);assert.match(await reply(service.updateBankStatementLines,latestForm),/godina_zakljucena/);
 await tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:false}});
 await tx.korisnikPravo.create({data:{agencija_id:agency.id,firma_id:company.id,korisnik_id:worker.id,modul:'izvodi',akcija:'view',dozvoljeno:true}});
 user=worker;html=renderToStaticMarkup(await page({searchParams:Promise.resolve({izvod:cbcgStatement.id})}));assert.doesNotMatch(html,/>CBCG<\/button>/);user=admin;
 context={firmaId:other.id,poslovnaGodinaId:year.id};assert.match(await reply(service.updateBankStatementLines,latestForm),/izvod_greska/);
 context={firmaId:company.id,poslovnaGodinaId:year.id};
 // Historical READY flags with inconsistent header/rows must not poison a
 // valid batch, nor become READY again after saving or applying rules.
 const invalid=await make(99,8,3);
 await tx.bankStatementLine.update({where:{id:invalid.lines[0].id},data:{inflow_amount:'9'}});
 html=renderToStaticMarkup(await page({searchParams:Promise.resolve({izvod:invalid.statement.id})}));
 assert.match(html,/Zbir priliva stavki 9,00 ne odgovara prilivu zaglavlja 8,00/);assert.doesNotMatch(html,/>Proknjiži izvod</);
 html=renderToStaticMarkup(await page({searchParams:Promise.resolve({})}));
 assert.match(html,new RegExp('disabled=""[^>]*name="statement_id"[^>]*value="'+invalid.statement.id+'"'));
 assert.match(await reply(service.postSelectedBankStatements,{statement_id:invalid.statement.id}),/izvod_promet_greska/);
 assert.equal((await tx.bankStatement.findUniqueOrThrow({where:{id:invalid.statement.id}})).journal_id,null);
 const valid=await make(100,7,2);
 assert.match(await reply(service.postReadyBankStatements,{}),/izvodi_proknjizeni_dio_za_provjeru/);
 assert.equal((await tx.bankStatement.findUniqueOrThrow({where:{id:valid.statement.id}})).status,'POSTED');
 assert.equal((await tx.bankStatement.findUniqueOrThrow({where:{id:invalid.statement.id}})).journal_id,null);
 // No historical record is written merely to change its label during a read.
 assert.equal((await tx.bankStatement.findUniqueOrThrow({where:{id:invalid.statement.id}})).status,'READY');
 assert.match(await reply(service.updateBankStatementLines,invalid.data),/stavke_sacuvane/);
 assert.equal((await tx.bankStatement.findUniqueOrThrow({where:{id:invalid.statement.id}})).status,'NEEDS_REVIEW');
 assert.match(await reply(service.reapplyBankStatementRules,{statement_id:invalid.statement.id}),/pravila_/);
 assert.equal((await tx.bankStatement.findUniqueOrThrow({where:{id:invalid.statement.id}})).status,'NEEDS_REVIEW');
 await tx.bankStatement.update({where:{id:invalid.statement.id},data:{status:'READY'}});
 assert.match(await reply(service.postReadyBankStatements,{}),/izvodi_za_provjeru/);
 // Old generic journal reopening left a POSTED source attached to a DRAFT
 // journal. Show the actual state and repair only on an explicit guarded edit.
 const legacy=await make(101,8,3);await reply(service.postSelectedBankStatements,{statement_id:legacy.statement.id});
 const legacySource=await tx.bankStatement.findUniqueOrThrow({where:{id:legacy.statement.id}}),oldReopen=date('2026-06-10');
 await tx.nalog.update({where:{id:legacySource.journal_id},data:{status:'DRAFT',vracen_u_nacrt_at:oldReopen,vracen_u_nacrt_by:admin.id}});
 html=renderToStaticMarkup(await page({searchParams:Promise.resolve({})}));assert.match(html,/Nalog u nacrtu/);
 html=renderToStaticMarkup(await page({searchParams:Promise.resolve({izvod:legacy.statement.id,tab:'nalog'})}));
 assert.match(html,/Uskladi sa nacrtom/);assert.match(html,/<button class="primary-button" type="submit">Sačuvaj predlog naloga<\/button>/);
 assert.equal((await tx.bankStatement.findUniqueOrThrow({where:{id:legacy.statement.id}})).status,'POSTED'); // SSR is read-only
 assert.match(await reply(service.updateBankStatementLines,{...legacy.data,statement_version:new Date(0).toISOString()}),/izvod_promijenjen/);
 await tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:true}});assert.match(await reply(service.updateBankStatementLines,legacy.data),/godina_zakljucena/);await tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:false}});
 await tx.pdvPeriod.update({where:{id:period.id},data:{status:'LOCKED'}});assert.match(await reply(service.updateBankStatementLines,legacy.data),/pdv_period_zakljucan/);await tx.pdvPeriod.update({where:{id:period.id},data:{status:'OPEN'}});
 await tx.korisnikPravo.updateMany({where:{korisnik_id:worker.id,modul:'izvodi',akcija:'update'},data:{dozvoljeno:true}});
 await tx.korisnikPravo.updateMany({where:{korisnik_id:worker.id,modul:'izvodi',akcija:'post'},data:{dozvoljeno:false}});
 user=worker;assert.match(await reply(service.updateBankStatementLines,legacy.data),/prava/);
 html=renderToStaticMarkup(await page({searchParams:Promise.resolve({izvod:legacy.statement.id,tab:'nalog'})}));
 assert.doesNotMatch(html,/Uskladi sa nacrtom<\/button>/);assert.match(html,/<button class="primary-button" disabled="" type="submit">Sačuvaj predlog naloga/);user=admin;
 assert.equal((await tx.bankStatement.findUniqueOrThrow({where:{id:legacy.statement.id}})).status,'POSTED');
 failAudit=true;await assert.rejects(()=>service.updateBankStatementLines(form(legacy.data)),/AUDIT_FAILURE/);failAudit=false;
 assert.equal((await tx.bankStatement.findUniqueOrThrow({where:{id:legacy.statement.id}})).status,'POSTED');
 assert.ok((await tx.nalog.findUniqueOrThrow({where:{id:legacySource.journal_id}})).proknjizen_at);
 await tx.kifEntry.update({where:{id:invoice.KIF.id},data:{journal_id:legacySource.journal_id}});
 assert.match(await reply(service.updateBankStatementLines,legacy.data),/izvod_nalog_veze/);await tx.kifEntry.update({where:{id:invoice.KIF.id},data:{journal_id:null}});
 assert.match(await reply(service.updateBankStatementLines,legacy.data),/stavke_sacuvane/);
 const normalized=await tx.bankStatement.findUniqueOrThrow({where:{id:legacy.statement.id}}),normalizedJournal=await tx.nalog.findUniqueOrThrow({where:{id:legacySource.journal_id}});
 assert.equal(normalized.status,'READY');assert.equal(normalized.posted_at,null);assert.equal(normalized.journal_id,legacySource.journal_id);
 assert.equal(normalizedJournal.proknjizen_at,null);assert.equal(normalizedJournal.proknjizen_by,null);assert.equal(normalizedJournal.datum_knjizenja,null);assert.equal(normalizedJournal.vracen_u_nacrt_at.getTime(),oldReopen.getTime());
 assert.equal(await tx.auditLog.count({where:{entitet_id:legacy.statement.id,akcija:'sync_draft_statement'}}),1);
 html=renderToStaticMarkup(await page({searchParams:Promise.resolve({izvod:legacy.statement.id,tab:'nalog'})}));assert.match(html,/>Proknjiži izvod</);
 await reply(service.postSelectedBankStatements,{statement_id:legacy.statement.id});
 assert.match(await reply(service.updateBankStatementLines,legacy.data),/izvod_greska/);
 assert.equal((await tx.bankStatement.findUniqueOrThrow({where:{id:legacy.statement.id}})).journal_id,legacySource.journal_id);
 assert.equal(await tx.nalog.count({where:{izvorni_dokument_id:legacy.statement.id}}),1);
 // The explicit sync/reopen action also accepts the legacy pair and is idempotent.
 await tx.nalog.update({where:{id:legacySource.journal_id},data:{status:'DRAFT'}});
 await life.reopenBankStatement({userId:admin.id,agencyId:agency.id},{statementId:legacy.statement.id});
 assert.equal((await tx.bankStatement.findUniqueOrThrow({where:{id:legacy.statement.id}})).status,'NEEDS_REVIEW');
 await life.reopenBankStatement({userId:admin.id,agencyId:agency.id},{statementId:legacy.statement.id});
 assert.equal(await tx.auditLog.count({where:{entitet_id:legacy.statement.id,akcija:'sync_draft_statement'}}),2);
 await tx.bankStatement.update({where:{id:legacy.statement.id},data:{status:'POSTED'}});
 await tx.bankStatementLine.update({where:{id:legacy.lines[0].id},data:{inflow_amount:'9'}});
 await reply(service.updateBankStatementLines,legacy.data);
 assert.equal((await tx.bankStatement.findUniqueOrThrow({where:{id:legacy.statement.id}})).status,'NEEDS_REVIEW');
 assert.equal(String((await tx.bankStatementLine.findUniqueOrThrow({where:{id:legacy.lines[0].id}})).inflow_amount),'9');
 await tx.bankStatement.update({where:{id:legacy.statement.id},data:{status:'POSTED'}});
 assert.match(await reply(service.reapplyBankStatementRules,{statement_id:legacy.statement.id}),/pravila_/);
 assert.equal((await tx.bankStatement.findUniqueOrThrow({where:{id:legacy.statement.id}})).status,'NEEDS_REVIEW');
 console.log('PASS bank lifecycle: legacy POSTED/DRAFT sync, guarded save/reopen/repost, original journal/amounts, read-only SSR, math quarantine, mixed batch, CBCG, scope/rights/period/version/dependencies and atomic audit rollback.');
 throw rollback;
},{timeout:120000});}catch(e){if(e!==rollback)throw e;}finally{await db.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1;});
