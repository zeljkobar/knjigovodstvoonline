/* eslint-disable @typescript-eslint/no-require-imports -- Real commits in a disposable local test database only. */
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { PrismaClient } = require("@prisma/client");
const { sourceLoader } = require("../tests/helpers/source-loader.cjs");

const url = new URL(process.env.TEST_DATABASE_URL);
if (url.pathname !== "/izvodi_test" || url.hostname !== "localhost" ||
    !/^\/private\/tmp\/izvodi1000\.[\w-]+$/.test(url.searchParams.get("host") || "")) {
  throw Error("Use an isolated local izvodi_test cluster on a temporary Unix socket.");
}
process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT = "true";
const db = new PrismaClient({ datasourceUrl: url.href });
const observer = new PrismaClient({ datasourceUrl: url.href });

async function check() {
  const agency = await db.agencija.create({data:{naziv:"Bank batch test"}});
  const company = await db.firma.create({data:{agencija_id:agency.id,naziv:"Test 1000"}});
  const year = await db.poslovnaGodina.create({data:{firma_id:company.id,godina:2026,
    datum_od:new Date("2026-01-01"),datum_do:new Date("2026-12-31")}});
  const scope = {agencija_id:agency.id, firma_id:company.id, poslovna_godina_id:year.id};
  const admin = await db.korisnik.create({data:{agencija_id:agency.id,korisnicko_ime:randomUUID(),
    lozinka_hash:"disabled",rola:"admin_agencije"}});
  const pkg = await db.pretplataPaket.create({data:{created_by:admin.id,sifra:randomUUID(),naziv:"Test",mjesecna_cijena:"29",godisnja_cijena:"290"}});
  await db.agencijaPretplata.create({data:{
    agencija_id:agency.id,paket:pkg.naziv,paket_id:pkg.id,created_by:admin.id,vrsta:"REDOVNA",period:"MJESECNI",
    redovna_cijena:"29",ugovorena_cijena:"29",pocinje_at:new Date(Date.now()-864000000),
    istice_at:new Date(Date.now()+1728000000),cijene_sa_pdv:false,status:"AKTIVNA"
  }});
  const type = await db.vrstaNaloga.findFirst({where:{sifra:"BANK_STATEMENT",aktivan:true}}) ||
    await db.vrstaNaloga.create({data:{sifra:"BANK_STATEMENT",naziv:"Izvodi",prefiks:"IZV",sistemska:true}});
  const accounts = {};
  for (const code of ["2410","2020","4330"]) accounts[code] = (await db.firmaKonto.create({data:{
    firma_id:company.id,sifra:code,naziv:"Fixture "+code,tip_konta:"analiticko",analitika_obavezna:code!=="2410"
  }})).id;
  const bank = await db.firmaBankovniRacun.create({data:{agencija_id:agency.id,firma_id:company.id,
    broj_racuna:"530-12345-67",naziv_banke:"Fixture bank"}});
  await db.bankStatementAccountSetting.create({data:{agencija_id:agency.id,firma_id:company.id,
    company_bank_account_id:bank.id,bank_account_konto_id:accounts["2410"],journal_type_id:type.id}});
  const partners = Array.from({length:100},(_,i)=>({id:randomUUID(),scope:"COMPANY",agencija_id:agency.id,
    firma_id:company.id,naziv:"Demo "+i}));
  await db.komitent.createMany({data:partners});
  const rows = Array.from({length:1000},(_,i)=>({...scope,id:randomUUID(),company_bank_account_id:bank.id,
    bank_account_konto_id:accounts["2410"],statement_number:String(i+1).padStart(4,"0"),
    statement_date:new Date(Date.UTC(2026,0,1+Math.floor(i/3))),status:"READY",
    total_inflow:"80.00", total_outflow:"30.00",closing_balance:"50.00"}));
  await db.bankStatement.createMany({data:rows});
  const lines = rows.flatMap((s,i)=>[60,20,10,20].map((amount,j)=>({
    id:randomUUID(),bank_statement_id:s.id,posting_date:s.statement_date,line_number:j+1,
    description:"Demo "+j,match_status:"MATCHED_PARTNER",direction:j<2?"INFLOW":"OUTFLOW",posting_status:"READY",
    partner_id:partners[(i+j)%partners.length].id,
    ...(j<2?{inflow_amount:String(amount),credit_account_id:accounts["2020"]}:
      {outflow_amount:String(amount),debit_account_id:accounts["4330"]})
  })));
  await db.bankStatementLine.createMany({data:lines});
  const mixed = process.argv.includes("--mixed");
  const bad = lines[136*4+3];
  if (mixed) {
    await db.bankStatementLine.update({where:{id:bad.id},data:{partner_id:null,match_status:"UNMATCHED"}});
    await db.bankStatement.update({where:{id:rows[140].id},data:{closing_balance:"49.99"}});
  }
  const infra = { "@/lib/auth":{getCurrentUser:async()=>admin,requireAnyRole:async()=>admin,isDirectFiscalTenantUser:()=>false},
    "@/lib/work-context":{readWorkContext:async()=>({firmaId:company.id,poslovnaGodinaId:year.id})},
    "next/headers":{headers:async()=>new Map()}, "next/cache":{revalidatePath(){}},
    "next/navigation":{redirect:path=>{throw Error(path);}} };
  const base = sourceLoader({...infra,"@/lib/prisma":{prisma:db}});
  const protectedDb = base("src/lib/accounting-restriction.ts").protectAccountingWrites(db,async()=>({agency:agency.id}));
  const prisma = base("src/lib/agency-partner-client.ts").agencyPartnerClient(protectedDb,async()=>agency.id);
  const audit = base("src/lib/audit.ts");
  let injectConflict = mixed;
  const route = sourceLoader({...infra,"@/lib/prisma":{prisma},"@/lib/audit":{...audit,
    async auditLogInTransaction(tx,input,meta) {
      await audit.auditLogInTransaction(tx,input,meta);
      // Force a rollback after all writes in one batch, then exercise the bounded retry.
      if (injectConflict && input.akcija==="post" && input.novaVrijednost.ids.includes(rows[122].id)) {
        injectConflict=false;
        throw Object.assign(Error("test conflict"),{code:"P2034"});
      }
    }
  }})("src/app/api/izvodi/knjizenje/route.ts");
  async function post(ids, preview = false) {
    const response = await route.POST(new Request("http://localhost/api/izvodi/knjizenje",{
      method:"POST",headers:{origin:"http://localhost","content-type":"application/json"},
      body:JSON.stringify({companyId:company.id,yearId:year.id,mode:preview?"preview":ids?"batch":"plan",ids})
    }));
    assert.equal(response.status,200);
    const data = await response.json();
    assert.ok(!data.stopped,data.stopped);
    return data;
  }
  const plan = async()=> (await post()).ids;
  let ids = await plan();
  assert.deepEqual(ids,rows.map(s=>s.id));
  assert.deepEqual(await post([ids[0],ids[0],randomUUID()],true),{proposals:[]});
  assert.equal(await observer.nalog.count({where:scope}),0);
  const start = Date.now(), issues = [];
  let posted = 0, longest = 0, batches = 0;
  for (let offset = 0; offset < ids.length; offset+=10) {
    const group = ids.slice(offset,offset+10), before = Date.now();
    const result = await post(group);
    longest = Math.max(longest,Date.now()-before);
    batches++;
    assert.equal(result.posted+result.issues.length,group.length);
    issues.push(...result.issues);
    posted+=result.posted;
    assert.equal(await observer.bankStatement.count({where:{...scope,status:"POSTED"}}),posted);
    if (batches%10===0) console.log({batches,posted,ms:Date.now()-start});
    if (mixed && batches===13) {
      assert.equal(posted,130);
      const repeat = await post(group);
      assert.equal(repeat.posted,0);
      assert.equal(repeat.issues.filter(i=>i.kind==="skipped").length,10);
      ids = await plan();
      assert.deepEqual(ids,rows.slice(130).map(s=>s.id));
      offset = -10;
    }
  }
  assert.equal(injectConflict,false);
  assert.equal(batches,100);
  assert.equal(posted,mixed?998:1000);
  assert.equal(issues.length,mixed?2:0);
  if (mixed) {
    assert.deepEqual(issues.map(i=>[i.kind,i.number]),[["error","0137"],["skipped","0141"]]);
    assert.match(issues[0].reason,/Stavka 4.*partner/i);
    assert.match(issues[1].reason,/stanje/i);
    assert.equal(await db.nalog.count({where:scope}),998);
    await db.bankStatementLine.update({where:{id:bad.id},data:{partner_id:bad.partner_id,match_status:"MATCHED_PARTNER"}});
    await db.bankStatement.update({where:{id:rows[140].id},data:{closing_balance:"50"}});
    const pending=await plan();
    assert.deepEqual(pending,[rows[136].id,rows[140].id]);
    assert.equal((await post(pending)).posted,2);
  }
  assert.deepEqual(await plan(),[]);
  const journals = await observer.nalog.findMany({where:scope,select:{id:true,status:true,izvorni_dokument_id:true,
    stavke:{select:{duguje:true,potrazuje:true}}}});
  assert.equal(journals.length,1000);
  assert.deepEqual(new Set(journals.map(j=>j.izvorni_dokument_id)),new Set(rows.map(s=>s.id)));
  for (const journal of journals) {
    assert.equal(journal.status,"POSTED");
    assert.equal(journal.stavke.length,6);
    for(const key of ["duguje","potrazuje"]) assert.equal(journal.stavke.reduce((n,line)=>n+line[key].mul(100).toNumber(),0),11000);
  }
  const bankRows = await observer.bankStatement.findMany({where:scope,select:{id:true,journal_id:true,status:true}});
  const bySource = new Map(journals.map(j=>[j.izvorni_dokument_id,j.id]));
  for (const row of bankRows) {
    assert.equal(row.status,"POSTED");
    assert.equal(row.journal_id,bySource.get(row.id));
  }
  const audits=await observer.auditLog.findMany({where:{firma_id:company.id,akcija:"post_statement"},select:{entitet_id:true}});
  assert.equal(audits.length,1000);
  assert.deepEqual(new Set(audits.map(a=>a.entitet_id)),new Set(rows.map(s=>s.id)));
  console.log("PASS", {mixed,posted,issues:issues.length,batches,longest,ms:Date.now()-start,journals:journals.length,audits:audits.length});
}
check().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>Promise.all([db.$disconnect(),observer.$disconnect()]));
