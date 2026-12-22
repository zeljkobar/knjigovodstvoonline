/* eslint-disable @typescript-eslint/no-require-imports -- Node regression runner. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { sourceLoader } = require("./helpers/source-loader.cjs");
const { automationQuota, extraService, automations } = sourceLoader()("src/lib/automation-policy.ts");
const date = day => new Date(Date.UTC(2026, 11, day));
const item = {
  usluga: "SEP_NOCNI", ukljucena: true, kvota: 1, firma_id: null, status: "AKTIVNA", vrsta: "REDOVNA",
  samo_pregled: false, pocinje_at: date(1), istice_at: date(31)
};
const selected = ["A","B","C"].map(firma_id => ({firma_id, usluga:item.usluga}));
test("Proširenje kvote čuva redosljed i važi zaključno sa posljednjim danom", () => {
  const terms = [item, {...item, usluga:extraService(item.usluga), pocinje_at:date(10),istice_at:date(14)}];
  for (const day of [9,10,14,15]) {
    const q = automationQuota(item.usluga,terms,selected,date(day));
    assert.deepEqual([...q.used], day===10||day===14 ? ["A","B"] : ["A"]);
    assert.equal(q.selected.size,3);
    assert(q.reason("D"));
  }
});
test("Posebna mjesta su rezervisana za firmu i ne troše zajedničku kvotu", () => {
  const q = automationQuota(item.usluga,[item,{...item,firma_id:"A",ukljucena:false,kvota:0},
    {...item,firma_id:"C",vrsta:"GRATIS_TRAJNO",istice_at:null},
    {...item,firma_id:"D",vrsta:"PROBNA"}], selected, date(4));
  assert.equal(q.sharedUsed,1);
  assert.equal(q.total,3);
  assert.deepEqual([...q.used],["B","C"]);
  assert(q.reason("A"));
  assert.equal(q.reason("D"),null);
  assert(q.reason("E"));
});
test("Nulta, neograničena i ugašena kvota, zasebna potrošnja četiri usluge", () => {
  for (const usluga of automations) {
    const choice = [...selected,{firma_id:"A",usluga}];
    const quota = data => automationQuota(usluga,[{...item,usluga,...data}],choice,date(3));
    for (const terms of [{kvota:0},{ukljucena:false},{samo_pregled:true},{status:"PONISTENA"}]) {
      assert.equal(quota(terms).used.size,0);
      assert(quota(terms).reason("A"));
    }
    const all = quota({kvota:null});
    assert.equal(all.used.size, usluga === item.usluga ? 3 : 1);
    assert.equal(all.reason("D"),null);
  }
});

const { cents, euroCents, seatAmount, chargeTotals } = sourceLoader()("src/lib/automation-pricing.ts");
test("Dodatna mjesta množe ugovorene cente, uz nulu za GRATIS, probu i isključenje", () => {
  assert.equal(euroCents(seatAmount(cents("2,00"), 2, "REDOVNA")), "4,00 €");
  assert.equal(seatAmount(cents("1.17"), 3, "REDOVNA"), 351);
  assert.equal(seatAmount(250, 0, "REDOVNA"), 0);
  assert.equal(seatAmount(250, null, "REDOVNA"), 250);
  for (const kind of ["PROBNA","GRATIS_PRIVREMENO","GRATIS_TRAJNO"]) assert.equal(seatAmount(250, 3, kind), 0);
  assert.throws(() => seatAmount(cents("999999999999.99"), 2, "REDOVNA"), /previsok/);
});
test("START i dva SEP mjesta daju 33 €, različiti periodi i PDV se ne sabiraju", () => {
  const monthly = amount => ({period:"MJESECNI", vat:false, amount});
  assert.deepEqual(chargeTotals([monthly(2900),monthly(400),{...monthly(100),vat:true},
    {...monthly(900),period:"GODISNJI"}]), ["Mjesečno bez PDV-a · 33,00 €","Mjesečno sa PDV-om · 1,00 €","Godišnje bez PDV-a · 9,00 €"]);
});
