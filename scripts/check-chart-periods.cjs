/* eslint-disable @typescript-eslint/no-require-imports -- Rollback-only PostgreSQL regression. */
const { randomUUID } = require("node:crypto");
const assert = require("node:assert/strict");
const { PrismaClient } = require("@prisma/client");
const { sourceLoader, transactionProxy } = require("../tests/helpers/source-loader.cjs");
const url = new URL(process.env.TEST_DATABASE_URL);
assert.ok(["localhost","127.0.0.1"].includes(url.hostname) && /_test(_|$)/.test(url.pathname));
process.env.DATABASE_URL = url.href;
const db = new PrismaClient();
const rollback = Error("ROLLBACK_CHART");
const day = value => new Date(value + "T00:00:00Z");

async function check(tx) {
  const proxy = transactionProxy(tx);
  const admin = await require("../tests/helpers/platform-owner.cjs")(tx);
  const agency = await tx.agencija.create({data:{naziv:"Plan A"}});
  const other = await tx.agencija.create({data:{naziv:"Plan B"}});
  const firm = (agencija_id, naziv) => tx.firma.create({data:{agencija_id,naziv}});
  const a = await firm(agency.id,"A");
  const b = await firm(other.id,"B");
  const manager = await tx.korisnik.create({data:{agencija_id:agency.id,korisnicko_ime:randomUUID(),lozinka_hash:"disabled",rola:"admin_agencije"}});
  await require("../tests/helpers/accounting-subscription.cjs").accountingSubscription(tx,agency,manager);
  let actor = admin, activeYear;
  const load = sourceLoader({
    "@/lib/prisma":{prisma:proxy},
    "@/lib/financial-report-export-context":{financialReportExportContext:async()=>({agencijaId:agency.id,firma:a,user:actor,godina:await tx.poslovnaGodina.findUnique({where:{id:activeYear}})})},
    "@/lib/work-context":{readWorkContext:async()=>({firmaId:a.id,poslovnaGodinaId:activeYear})},
    "@/lib/permissions":{hasAllPermissions:async()=>actor.id===manager.id,hasPermission:async()=>actor.id===manager.id},
    "@/lib/auth":{requireAnyRole:async roles=>{assert.ok(roles.includes(actor.rola));return actor;},requireRole:async role=>{assert.equal(actor.rola,role,"denied");return actor;},getCurrentUser:async()=>actor},
    "@/lib/accounting-write":{requireAccountingWrite:async()=>{}},
    "next/cache":{revalidatePath:()=>{}},
    "next/headers":{headers:async()=>new Headers()},
    "next/navigation":{redirect:url=>{throw Object.assign(Error("redirect"),{url});}}
  });
  const {saveGlobalAccount:global,saveSchedule:schedule} = load("src/app/admin/kontni-plan/actions.ts");
  const {saveAgencyAccount:agencyEdit,saveCompanyAccount:companyEdit} = load("src/app/agencija/podesavanja/kontni-plan/actions.ts");
  const {planIdFor,postingAccount} = load("src/lib/chart-period.ts");
  const {chartRevision,scheduleRevision} = load("src/lib/chart-management.ts");
  const old = day("2026-12-31"), start = day("2027-01-01");
  assert.equal(await planIdFor(tx,old),1);
  assert.equal(await planIdFor(tx,start),2);
  const rows = await tx.konto.findMany({where:{plan_id:2}});
  const codes = new Map(rows.map(r=>[r.sifra,r]));
  assert.equal(codes.size,1471);
  assert.equal(rows.filter(r=>r.sifra.length===3).length,366);
  for (const row of rows) {
    assert.equal(row.tip_konta,row.sifra.length>=4?"analiticko":"sinteticko");
    if(row.sifra.length!==3) continue;
    const analytic = codes.get(row.sifra+"0");
    assert.equal(analytic.sinteticki_konto,row.sifra);
    assert.ok(analytic.naziv);
  }
  assert.equal(rows.filter(r=>r.sifra.length===4&&!r.sifra.endsWith("0")).length,639);
  for(const code of ["5298","4751","6128","1344","1349","2419","24101","24102","24103","24191","24192","4519","4655","4695","2422","2442","4521","4534","5208","5211","5556","0234","5121","5503","6122"]) {
    const added=codes.get(code);
    assert(added?.aktivan && added.tip_konta==="analiticko",code);
    assert.equal(added.sinteticki_konto,code.slice(0,3));
    assert.equal(added.normalni_saldo,codes.get(code.slice(0,3)).normalni_saldo);
  }
  for(const [code,rate] of [["2700",21],["2710",7],["2711",15],["2731",15],["2740",21],["2750",7],["2751",15],["4700",21],["4710",7],["4711",15],["4720",21],["4730",7],["4731",15]]) {
    const account=codes.get(code);
    assert.equal(account.naziv,codes.get(code.slice(0,3)).naziv+" · "+rate+"%");
    assert.equal(account.analitika_obavezna,false);
    assert.equal(account.normalni_saldo,code.startsWith("2")?"D":"P");
  }
  for(const code of ["2411","1341","3401","3501","4303","4306","6112","6113","6114","4344","5555","2370","2810","5911","6911"])
    assert(!codes.has(code),code);
  for (const [code,name] of [["0115","Softver"],["0231","Oprema za proizvodnju"],["2421","Biznis kartica"],
      ["5557","Troškovi administrativnih, sudskih i drugih taksi"]]) {
    assert.equal(codes.get(code).naziv,name);
    assert.equal(codes.get(code).sinteticki_konto,code.slice(0,3));
    assert.equal((await postingAccount(tx,a.id,code,start,false)).naziv,name);
  }
  for(const [prefix,type] of [["6028","robe"],["6128","proizvoda"],["6129","usluga"],["612","proizvoda i usluga"]]) {
    for(const [i,rate] of ["21%","15%","7%","0%","oslobođeni promet"].entries()) {
      const code=prefix+(i+3);
      const row=codes.get(code);
      assert.equal(row.naziv,"Prihodi od prodaje "+type+" na domaćem tržištu · "+rate);
      assert.equal(row.sinteticki_konto,code.slice(0,3));
      assert.equal(row.normalni_saldo,"P");
      assert.equal((await postingAccount(tx,a.id,code,start,false)).plan_id,2);
      assert.equal(await postingAccount(tx,a.id,code,old,false),null);
    }
  }
  assert(codes.get("2022").analitika_obavezna);
  assert(codes.get("4341").analitika_obavezna && codes.get("4341").koristi_radnu_jedinicu);
  assert.equal(codes.get("4350").analitika_obavezna,true);
  assert.equal(codes.get("4350").naziv,"Primljeni avansi");
  assert.equal(codes.get("4351").naziv,"Ostale ugovorne obaveze");
  assert.equal(await tx.preslikavanjeKonta.count({where:{stranica:{not:null}}}),98);
  assert.ok(codes.has("0000"));
  assert.equal(codes.get("2430").naziv,"Blagajna");
  assert.equal(await postingAccount(tx,a.id,"243",start),null);
  const original = await postingAccount(tx,a.id,"2430",start);
  const base = () => tx.konto.findFirstOrThrow({where:{plan_id:2,sifra:"2430"}});
  const inherited = () => tx.agencijaKonto.findFirstOrThrow({where:{agencija_id:agency.id,plan_id:2,sifra:"2430"}});
  const current = (f=a) => postingAccount(tx,f.id,"2430",start);
  const form = data => {const f=new FormData();for(const [k,v] of Object.entries(data)) f.set(k,v);return f;};
  async function submit(action, data, expected="sacuvano") {
    await assert.rejects(action(form({plan:2,...data})),err=>{
      if (!err.url) throw err;
      assert.equal(new URL(err.url,"http://localhost").searchParams.get("poruka"),expected,err.url);
      return true;
    });
  }
  const edit = (row,naziv) => ({sifra:"2430",tip_konta:"analiticko",sinteticki_konto:"243",naziv,radnja:"izmjena",verzija:chartRevision(row)});
  const change = edit(await base(),"Global");
  await submit(global,change);
  await submit(global,change,"staro");
  assert.equal((await current()).naziv,"Global");
  actor=manager;
  await assert.rejects(global(form(change)),/denied/);
  await assert.rejects(schedule(form({})),/denied/);
  await submit(agencyEdit,edit(await base(),"Agency"));
  await submit(companyEdit,{...edit(await inherited(),"Wrong"),firma_id:b.id},"prava");
  const sibling = await firm(agency.id,"A2");
  assert.equal((await current(sibling)).naziv,"Agency");
  await submit(companyEdit,{...edit(await inherited(),"Firm"),firma_id:a.id});
  await submit(agencyEdit,edit(await inherited(),"Agency 2"));
  actor=admin;
  await submit(global,edit(await base(),"Global 2"));
  assert.equal((await current()).naziv,"Firm");
  assert.equal((await current(sibling)).naziv,"Agency 2");
  assert.equal((await current(b)).naziv,"Global 2");
  actor=manager;
  await submit(companyEdit,{...edit(await current()),firma_id:a.id,radnja:"vrati"});
  await submit(agencyEdit,{...edit(await inherited()),radnja:"status"});
  assert.equal(await current(),null);
  await submit(agencyEdit,{...edit(await inherited()),radnja:"vrati"});
  assert.equal((await current()).naziv,"Global 2");
  assert.equal((await current()).id,original.id);
  assert.ok(await tx.auditLog.count({where:{korisnik_id:manager.id,akcija:"agency_izmjena"}}));
  actor=admin;
  const {mappingData,permittedTarget}=load("src/lib/chart-mapping.ts");
  const {saveGlobalMapping,saveAgencyMapping,saveFirmMapping}=load("src/app/admin/mapiranje-konta/actions.ts");
  const mapping=(scope={})=>mappingData(tx,1,2,scope);
  const local={agency:agency.id,firm:a.id};
  const standard=await mapping();
  assert.equal(standard.hint("2370").code,"3600");
  assert.equal(standard.hint("2430").code,"2430");
  for (const code of ["2711","4711","2710","4710","2419","1344","5208"]) assert.equal(standard.hint(code).code,code);
  for (const code of ["5631","6632","6111","6112","4300","2418","241","4530"]) assert.equal(standard.hint(code).code,"");
  for(const [source,target] of [["02311","0115"],["2421","2421"],["274","2740"],["4398","4391"],["522","5220"],["5507","5557"]]) {
    assert.equal(standard.hint(source).code,target);
    assert.deepEqual(standard.hint(source).choices,[target]);
  }
  for(const target of ["0231","0510"]) assert(permittedTarget(standard,"0231",target));
  assert(!permittedTarget(standard,"02311","0231"));
  assert.deepEqual(standard.hint("275").choices,["2750","2751"]);
  for(const source of ["6112","6113"]) {
    assert.equal(standard.hint(source).code,"");
    assert(standard.hint(source).review);
    for(const target of ["6100","6111","6132","6030","6123","60284","61285","61296","61297"])
      assert(permittedTarget(standard,source,target));
    assert(!permittedTarget(standard,source,"2740"));
  }
  const legacyVat=await postingAccount(tx,a.id,"2711",old);
  const newVat=await postingAccount(tx,a.id,"2711",start);
  assert.equal(legacyVat.plan_id,1);
  assert.equal(newVat.plan_id,2);
  assert.notEqual(legacyVat.id,newVat.id);
  assert.equal((await postingAccount(tx,b.id,"2711",start)).naziv,newVat.naziv);
  assert.deepEqual(standard.hint("4300").choices,["4300","4307","4309","4350"]);
  assert(standard.hint("2810").choices.includes("2050"));
  assert.equal(permittedTarget(standard,"7400","2430"),false);
  assert(standard.hint("9700").blocked);
  assert(!standard.hint("3220").code);
  for(const rule of standard.effective.values()) for(const target of rule.ciljevi)
    assert.ok(standard.accounts.some(x=>x.code.startsWith(target)),rule.sifra+" → "+target);
  const changes=async(scope,target)=>({iz:1,u:2,verzija:(await mapping(scope)).revision,sifra:"4301",firma:a.id,
    naziv:"QA",opis:"QA",ciljevi:target,nacin:"auto",radnja:"snimi"});
  await submit(saveGlobalMapping,await changes({},"430"),"podaci");
  await submit(saveGlobalMapping,await changes({},"4300"),"ok");
  await submit(saveGlobalMapping,await changes({},"430,4350"),"podaci");
  await submit(saveGlobalMapping,await changes({},"88888"),"podaci");
  actor=manager;
  await assert.rejects(saveGlobalMapping(form({})),/denied/);
  const agencyForm=await changes({agency:agency.id},"4350");
  await submit(saveAgencyMapping,agencyForm,"ok");
  await submit(saveAgencyMapping,agencyForm,"staro");
  await submit(saveFirmMapping,{...await changes(local,"4300"),firma:b.id},"kontekst");
  await submit(saveFirmMapping,await changes(local,"4300"),"ok");
  assert.equal((await mapping(local)).hint("4301").code,"4300");
  assert.equal((await mapping({...local,firm:sibling.id})).hint("4301").code,"4350");
  assert.equal((await mapping({agency:other.id,firm:b.id})).hint("4301").code,"4300");
  await assert.rejects(mapping({...local,firm:b.id}),/Nedostupna/);
  await submit(saveFirmMapping,{...await changes(local,""),radnja:"vrati"},"ok");
  assert.equal((await mapping(local)).hint("4301").code,"4350");
  assert.equal(await tx.auditLog.count({where:{korisnik_id:manager.id,akcija:"sacuvaj_mapiranje"}}),2);
  await tx.firmaPodrazumijevanoKonto.create({data:{firma_id:a.id,namjena:"QA",sifra_konta:"2370"}});
  const {reviewSchemes}=load("src/lib/chart-review.ts");
  const review=await reviewSchemes(tx,agency.id,a.id,await mapping(local));
  assert(review.issues.some(i=>i.code==="2370" && i.target==="3600"));
  assert.equal((await tx.firmaPodrazumijevanoKonto.findFirstOrThrow({where:{firma_id:a.id,namjena:"QA"}})).sifra_konta,"2370");
  actor=admin;
  const revision = async()=>scheduleRevision(await tx.kontniPlan.findMany());
  const bounds = {radnja:"periodi",do_1:"2026-12-31",raspored:await revision()};
  for(const od_2 of ["2026-12-31","2027-01-02","2027-02-29"])
    await submit(schedule,{...bounds,od_2},"datum");
  await submit(schedule,{...bounds,do_1:"2027-01-14",od_2:"2027-01-15"});
  assert.equal(await planIdFor(tx,start),1);
  await submit(schedule,{...bounds,od_2:"2027-01-01",raspored:await revision()});
  const year=await tx.poslovnaGodina.create({data:{firma_id:a.id,godina:2027,datum_od:start,datum_do:day("2027-12-31")}});
  const type=await tx.vrstaNaloga.findFirst()||await tx.vrstaNaloga.create({data:{sistemska:true,sifra:"QA",naziv:"QA",prefiks:"QA"}});
  const previous=await tx.firmaKonto.create({data:{firma_id:a.id,plan_id:1,sifra:"2430",naziv:"Previous",tip_konta:"analiticko",override_type:"CUSTOM"}});
  assert.equal((await mapping(local)).hint("2430").code,"");
  actor=manager;
  await submit(saveFirmMapping,{...await changes(local,"2430"),sifra:"2430"},"ok");
  actor=admin;
  const second=await postingAccount(tx,a.id,"2410",start);
  const journal=async id=>tx.nalog.create({data:{agencija_id:agency.id,firma_id:a.id,poslovna_godina_id:year.id,broj:1,datum:start,vrsta_naloga_id:type.id,kreirao_korisnik_id:manager.id,
    stavke:{create:[{konto_id:id,duguje:"1.01",redni_broj:1},{konto_id:second.id,potrazuje:"1.01",redni_broj:2}]}}});
  await assert.rejects(proxy.$transaction(()=>journal(previous.id)),/Konto ne važi/);
  await journal(original.id);
  await submit(schedule,{...bounds,do_1:"2027-01-01",od_2:"2027-01-02",raspored:await revision()},"istorija");
  await submit(schedule,{radnja:"kopija",naziv:"Plan QA",od:"2027-07-01",raspored:await revision()});
  const copy=await planIdFor(tx,day("2027-07-01"));
  assert.notEqual(copy,2);
  assert.equal(await planIdFor(tx,day("2027-06-30")),2);
  assert.equal(await tx.konto.count({where:{plan_id:copy}}),1471);
  assert.equal((await postingAccount(tx,a.id,"2430",old)).naziv,"Previous");
  activeYear=year.id;
  actor=manager;
  const prior=await tx.poslovnaGodina.create({data:{firma_id:a.id,godina:2026,datum_od:day("2026-01-01"),datum_do:old}});
  const advance=await tx.firmaKonto.create({data:{firma_id:a.id,plan_id:1,sifra:"4300",naziv:"Old deposits",tip_konta:"analiticko",override_type:"CUSTOM"}});
  for(const [sifra,amount] of [["OPENING_BALANCE","10.01"],["MANUAL","13.53"],["FINAL_ACCOUNT","2.12"]]) {
    const kind=await tx.vrstaNaloga.findFirst({where:{sifra}})||await tx.vrstaNaloga.create({data:{sistemska:true,sifra,naziv:sifra,prefiks:sifra}});
    await tx.nalog.create({data:{agencija_id:agency.id,firma_id:a.id,poslovna_godina_id:prior.id,broj:1,datum:old,vrsta_naloga_id:kind.id,
      status:"POSTED",kreirao_korisnik_id:manager.id,stavke:{create:[{konto_id:previous.id,duguje:amount,redni_broj:1},{konto_id:advance.id,potrazuje:amount,redni_broj:2}]}}});
  }
  const {comparison,comparativeTotals}=load("src/lib/chart-comparison.ts");
  const {saveComparison}=load("src/app/agencija/zavrsni-racun/actions.ts");
  const scope={agency:agency.id,company:a.id,year:prior.id};
  const compare=()=>comparison(tx,scope,year.id);
  const pending=await compare();
  assert.deepEqual(pending.pending,["4300"]);
  const reports=load("src/lib/financial-reports.ts");
  const reportScope={agencijaId:agency.id,firmaId:a.id,poslovnaGodinaId:year.id};
  for(const tip_sifra of Object.values(reports.financialReportTypes)) await tx.finansijskiIzvjestajSablon.create({data:{
    agencija_id:agency.id,tip_sifra,naziv:"QA",pozicije:{create:[{rbr:1,pozicija:"Avansi",aop:"A001",konto:"4350P",znak:-1},{rbr:2,pozicija:"Provjera",aop:"A002",konto:"011,0111,237,360",znak:1}]}
  }});
  const checks=(await reviewSchemes(tx,agency.id,a.id,await mapping(local))).issues.filter(r=>r.module==="Obrasci");
  assert(checks.some(r=>r.code==="237")&&checks.some(r=>r.code==="360"));
  assert(checks.some(r=>r.code==="011" && r.target.includes("02311 → 0115")));
  assert(!checks.some(r=>r.code==="0111"));
  const calculate=()=>Promise.all([reports.calculateBalanceSheet(reportScope),reports.calculateIncomeStatement(reportScope),reports.calculateStatisticalAnnex(reportScope)]);
  for(const result of await calculate()) assert.deepEqual(result.pending,["4300"]);
  for(const path of ["bilans-stanja","bilans-uspjeha","statisticki-aneks"]) {
    const print=load("src/app/stampa/zavrsni-racun/"+path+"/page.tsx");
    const html=require("react-dom/server").renderToStaticMarkup(await print.default());
    assert.match(html,/Prije štampe rasporedite/);
  }
  const xml=load("src/app/agencija/zavrsni-racun/xml/preuzmi/route.ts");
  const response=await xml.POST(new Request("http://localhost/",{method:"POST",headers:{"x-financial-xml":"1"},body:form({firmaId:a.id,godinaId:year.id,potvrda:"on"})}));
  assert.equal(response.status,409);
  assert.match((await response.json()).error,/uporedna konta/);
  const {saveFinalAccountArchive}=load("src/app/agencija/zavrsni-racun/actions.ts");
  await assert.rejects(saveFinalAccountArchive(form({})),e=>e.url==="/agencija/zavrsni-racun/uporedna-konta");
  const picked=pending.entries.find(e=>e.source.sifra==="4300");
  const parts=(c,d)=>JSON.stringify([{code:"4300",amount:c},{code:"4350",amount:d}]);
  const confirmation={firma:a.id,godina:year.id,token:picked.token,
    pocetnoPotrazuje:parts("8","2.01"),potrazuje:parts("11.11","2.42"),krajP:parts("1.12","1")};
  await submit(saveComparison,{...confirmation,potrazuje:parts("11.11","2.41")},"provjera");
  await submit(saveComparison,{...confirmation,token:"stale"},"provjera");
  assert.equal(await tx.uporednaRaspodjela.count({where:{firma_id:a.id}}),0);
  await submit(saveComparison,confirmation,"ok");
  await submit(saveComparison,confirmation,"provjera");
  assert.deepEqual((await compare()).pending,[]);
  const [bs,bu,sa]=await calculate();
  assert.equal(bs.rows[0].prethodnaGodinaPocetak,2.01);
  assert.equal(bs.rows[0].prethodnaGodinaKraj,5.43);
  assert.equal(bu.rows[0].prethodnaGodina,2.42);
  assert.equal(sa.rows[0].prethodnaGodina,4.43);
  const amounts=async excludeFinal=>(await comparativeTotals(tx,{...scope,excludeFinal},year.id)).totals
    .filter(r=>r.sifra!=="2430").map(r=>[r.sifra,r.pocetnoPotrazuje,r.potrazuje]);
  assert.deepEqual(await amounts(true),[["4300",800,1111],["4350",201,242]]);
  assert.deepEqual(await amounts(false),[["4300",800,1223],["4350",201,342]]);
  assert.equal(await tx.auditLog.count({where:{korisnik_id:manager.id,akcija:"rasporedi_uporedna_konta"}}),1);
  const history=await tx.stavkaNaloga.findMany({where:{konto_id:advance.id}});
  assert.equal(history.length,3);
  await tx.poslovnaGodina.update({where:{id:year.id},data:{zakljucena:true}});
  await submit(saveComparison,confirmation,"godina_zakljucena");
  await tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
  console.log("PASS 98 reference rules, 8 additional mappings, revenue by rate, scoped inheritance, settings review, prior year splits and closing totals, locks, audit");
  throw rollback;
}
db.$transaction(check,{timeout:60000}).catch(error=>{
  if(error!==rollback) throw error;
  console.log("PASS chart editions, 366 pairs, admin dates, clone, inheritance, isolation, audit and journal guards");
}).finally(()=>db.$disconnect());
