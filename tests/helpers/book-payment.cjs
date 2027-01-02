/* eslint-disable @typescript-eslint/no-require-imports -- Local, rolled-back PostgreSQL fixtures. */
const assert = require('node:assert/strict');

// One bank item covers an invoice through three different matching paths.
module.exports = async function bookPayment(tx, load, scope, user, entry, number) {
  const sales = 'kupac_id' in entry;
  const kind = sales ? 'KIF' : 'KUF';
  const partner = entry.kupac_id ?? entry.dobavljac_id;
  const invoice = await tx.nalog.findUniqueOrThrow({where:{id:entry.journal_id},
    include:{stavke:{where:{firma_konto:{analitika_obavezna:true}}}}});
  const item = invoice.stavke.find(s => s.komitent_id === partner &&
    s.broj_dokumenta === (entry.customer_invoice_number ?? entry.supplier_invoice_number));
  assert.ok(item);
  const {agencija_id,firma_id} = scope;
  const bank = await tx.firmaKonto.upsert({where:{firma_id_plan_id_sifra:{plan_id:1,firma_id,sifra:'2410'}},update:{},
    create:{firma_id,sifra:'2410',naziv:'Banka',tip_konta:'analiticko'}});
  const account = await tx.firmaBankovniRacun.create({data:{firma_id,agencija_id,naziv_banke:'QA',broj_racuna:'530-'+number+'-11'}});
  const date = invoice.datum;
  const type = await tx.vrstaNaloga.create({data:{agencija_id,sifra:'BANK'+number,naziv:'Test bank',prefiks:'BN'+number}});
  const payment = await tx.nalog.create({data:{...scope,vrsta_naloga_id:type.id,broj:1,
    datum:date,status:'POSTED',source_type:'BANK_STATEMENT',source_module:'IZVODI',kreirao_korisnik_id:user.id,
    stavke:{create:[
      {redni_broj:1,konto_id:item.konto_id,komitent_id:partner,duguje:sales?0:130,potrazuje:sales?130:0},
      {redni_broj:2,konto_id:bank.id,duguje:sales?130:0,potrazuje:sales?0:130}
    ]}},include:{stavke:true}});
  const statement = await tx.bankStatement.create({data:{...scope,company_bank_account_id:account.id,
    bank_account_konto_id:bank.id,journal_id:payment.id,statement_number:String(number),statement_date:date,
    status:'POSTED',total_inflow:sales?130:0,total_outflow:sales?0:130,closing_balance:sales?130:0,
    lines:{create:{line_number:1,posting_date:date,direction:sales?'INFLOW':'OUTFLOW',
      inflow_amount:sales?130:0,outflow_amount:sales?0:130,description:'QA',partner_id:partner,
      [sales?'credit_account_id':'debit_account_id']:item.konto_id,posting_status:'READY'}}},include:{lines:true}});
  await tx.nalog.update({where:{id:payment.id},data:{izvorni_dokument_id:statement.id}});
  const read = () => tx.bankStatement.findUniqueOrThrow({where:{id:statement.id},include:{
    journal:{include:{stavke:{orderBy:{id:'asc'}}}},lines:true}});
  const original = await read();
  const allocate = (id,amount) => tx.bankStatementLineAllocation.create({data:{...scope,document_type:kind,
    bank_statement_line_id:statement.lines[0].id,[sales?'kif_entry_id':'kuf_entry_id']:id,amount}});
  const allocation = await allocate(entry.id,70);
  const bankItem = payment.stavke.find(s=>s.komitent_id===partner);
  const actor = {companyId:firma_id,agencyId:agencija_id,yearId:scope.poslovna_godina_id,userId:user.id};
  const svc = load('src/lib/settlements.ts');
  const day = svc.settlementDate(date);
  const ledger = () => svc.loadSettlementLedger(tx,actor,day,item.konto_id,partner);
  const link = async (target,amount,mode,ref) => {
    const {items} = await svc.loadSettlementLedger(tx,actor,day,item.konto_id,partner,true);
    await svc.writeSettlementPair(tx,actor,items,{debitId:sales?target:bankItem.id,
      creditId:sales?bankItem.id:target,cents:amount*100},day,mode,ref);
  };
  await link(item.id,70,'LEGACY_BANK',allocation.id);
  await link(item.id,20,'MANUAL');
  await link(item.id,31,'AUTO_BANK');
  const edges = () => tx.zatvaranjeStavki.findMany({where:{...scope,
    duguje_stavka_id:sales?item.id:bankItem.id,potrazuje_stavka_id:sales?bankItem.id:item.id},orderBy:{id:'asc'}});
  const originalEdges = await edges();
  assert.equal(originalEdges.length,3);
  await svc.refreshSettlementInvoices(tx,actor,originalEdges.map(e=>e.id));
  const remaining = async () => (await ledger()).items.find(i=>i.id===bankItem.id).remainingCents;
  assert.equal(Math.abs(await remaining()),900);
  return {allocate,allocation,link,edges,originalEdges,remaining,read,original};
};
