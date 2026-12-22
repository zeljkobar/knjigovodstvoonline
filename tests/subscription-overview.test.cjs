/* eslint-disable @typescript-eslint/no-require-imports -- Node test runner. */
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {sourceLoader} = require("./helpers/source-loader.cjs");
const {overviewRows, overviewResult, filterParams} = sourceLoader()("src/lib/subscription-overview.ts");
const day = new Date("2026-12-22");
const date = offset => new Date(+day + offset*86400000);
const agency = {id:"A",naziv:"Agencija",pib:"11111111",aktivan:true};
function contract(id, start, end, kind="REDOVNA", extra={}) {
  return {id, agencija:{...agency,id}, paket:"PRO",paket_id:"P",vrsta:kind,
    pocinje_at:date(start),istice_at:end===null?null:date(end),status:"AKTIVNA",samo_pregled:false,stavke:[],...extra};
}
const lookup = rows => overviewRows({agencijaPretplata:{findMany:async()=>rows},
  firmaOfficeLicenca:{findMany:async()=>[]},posLicenca:{findMany:async()=>[]}},day);
test("Istek je uključiv, GRATIS i probni rad su odvojeni od statusa",async()=>{
  const rows = await lookup([contract("T",-10,null,"GRATIS_TRAJNO"),contract("G",-12,0,"GRATIS_PRIVREMENO"),
    contract("P",-10,7,"PROBNA"),contract("R",-1,15,"REDOVNA",{samo_pregled:true}),contract("E",-10,-1),
    contract("A",-1,30),contract("B",-1,31)]);
  const get=filters=>overviewResult(rows,filters,day);
  const all=get({});
  assert.deepEqual([all.gratis,all.active,all.expired,all.manual,all.soon],[2,5,1,1,4]);
  assert.deepEqual(["7","15","30"].map(rok=>get({rok}).count),[2,3,4]);
  assert.equal(get({vrsta:"GRATIS",stanje:"ACTIVE"}).count,2);
  assert.equal(get({vrsta:"GRATIS_TRAJNO",rok:"30"}).count,0);
  assert.equal(get({stanje:"MANUAL",rok:"15"}).rows[0].record.id,"R");
  assert.equal(get({q:"agenCIJA",vrsta:"PROBNA",paket:"PRO",platilac:"AGENCIJA",agencija:"P"}).count,1);
});
test("Zakazani period ne skriva tekući, obnovljeni period ne ostaje u isteklima",async()=>{
  const rows = await lookup([contract("A",12,41),contract("A",-5,11),contract("A",-35,-6),contract("B",1,21),contract("B",-22,-2)]);
  assert.equal(rows.length,4);
  assert.equal(overviewResult(rows,{stanje:"NOT_STARTED"},day).count,2);
  assert.equal(overviewResult(rows,{stanje:"EXPIRED"},day).rows[0].agency.id,"B");
});
test("Povratak na listu zadržava samo podržane filtere i važeću stranicu",async()=>{
  assert.deepEqual(filterParams({red:"X",q:" 123 ",rok:"7",url:"https://example.test",firma:["A"]}),{q:"123",rok:"7"});
  const rows=await lookup(Array.from({length:27},(_,i)=>contract(String(i),-1,1)));
  const page=overviewResult(rows,{strana:"999"},day);
  assert.deepEqual([page.page,page.pages,page.rows.length],[2,2,2]);
});
