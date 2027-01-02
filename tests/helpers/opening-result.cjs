/* eslint-disable @typescript-eslint/no-require-imports -- Standalone in-memory opening balance regression. */
const assert = require("node:assert/strict");
const { sourceLoader } = require("./source-loader.cjs");

async function checkOpeningResult() {
  const source = { id: "before", datum_do: new Date("2027-12-31") };
  const date = new Date("2028-01-01");
  let plan = 2;
  let data = [];
  let postedResult = [];
  let disabled = "";
  const schemes = new Map();
  const load = sourceLoader({
    "@/lib/posting-schemes": { activeScheme: async (_db, firm, period) => {
      assert.equal(firm, "firm");
      return schemes.get(period) ?? null;
    } },
    "@/lib/chart-period": {
      planIdFor: async (_db, period) => { assert.equal(period, date); return plan; },
      postingAccount: async (_db, firm, code, period, materialize) => {
        assert.equal(firm, "firm");
        assert.equal(period, plan);
        assert.equal(materialize, false);
        return code === disabled ? null : { id: code, naziv: code };
      },
    },
  });
  const { openingSource, resultMappingCode, combineResultLines } = load("src/lib/opening-result.ts");
  const { openingBalanceTotals } = load("src/lib/opening-balance.ts");
  const db = {
    $queryRaw: async (_query, agency, firm, year, pattern) => {
      assert.deepEqual([agency,firm,year,pattern], ["agency","firm","before",plan === 1 ? "^[56]" : "^[567]"]);
      return [];
    },
    stavkaNaloga: { findMany: async ({ where }) => {
      if (where.nalog.source_type) {
        assert.equal(where.nalog.source_type, "FINAL_ACCOUNT");
        assert.equal(where.nalog.source_sync_status, "ZR_AUTO");
        assert.equal(where.nalog.status, "POSTED");
        return postedResult;
      }
      assert.deepEqual(where.nalog, { firma: { agencija_id:"agency" }, OR:[{ agencija_id:"agency" },{ agencija_id:null }],
        firma_id: "firm", poslovna_godina_id: "before", status: "POSTED", is_deleted: false });
      return data;
    } },
  };
  const run = () => openingSource(db, "agency", "firm", source, date, false);
  function line(code, debit, credit, partner = null) {
    return { firma_konto: { id: code, sifra: code, plan_id: plan, naziv: code },
      duguje: debit, potrazuje: credit, komitent_id: partner, komitent: null };
  }
  const compact = ({ lines }) => lines.map(l => [l.accountCode, l.debitCents, l.creditCents]);
  data = [line("3400", 0, "1.05"), line("3410", 0, "10.01"), line("2410", "11.06", 0)];
  const profit = await run();
  assert.deepEqual(compact(profit), [["2410",1106,0],["3400",0,1106]]);
  assert.deepEqual(profit.unclosed, []);
  assert.deepEqual(openingBalanceTotals(profit.lines), { debitCents:1106, creditCents:1106 });
  data = [line("3510", "11.06", 0), line("3500", "0.01", 0), line("4330", 0, "11.07")];
  const loss = await run();
  assert.deepEqual(compact(loss), [["3500",1107,0],["4330",0,1107]]);
  disabled = "3500";
  assert.equal((await run()).invalid, true);
  disabled = "";
  postedResult = [line("3510", "11.06", 0)];
  schemes.set(source.datum_do, new Map([["CLOSE.loss","3519"]]));
  assert.deepEqual(compact(await run()), compact(loss));
  data.push(line("3519", 1, 0));
  assert.equal((await run()).invalid, true);
  data.pop();
  schemes.get(source.datum_do).set("CLOSE.pastLoss","3510");
  assert.equal((await run()).invalid, true);
  postedResult = [line("3410", 0, "10.01")];
  schemes.set(source.datum_do, new Map([["CLOSE.profit","3419"]]));
  data = [line("3400", 0, "1.05"), ...postedResult, line("2410", "11.06", 0)];
  assert.deepEqual(compact(await run()), compact(profit));
  postedResult = [];
  schemes.set(source.datum_do, new Map([["CLOSE.profit", "3419"],["CLOSE.loss", "3519"]]));
  schemes.set(plan, new Map([["CLOSE.retained", "3402"], ["CLOSE.pastLoss","3502"]]));
  data = [line("3419", 0, "0.01"), line("3402", 0, "0.02"), line("3519", "0.03", 0)];
  const custom = await run();
  assert.deepEqual(compact(custom), [["3402",0,3],["3502",3,0]]);
  const map = {usable:new Map([["3410",{}],["3402",{}]]), hint:()=>({ choices:["3410"] }),
    effective:new Map([["3419",{}]])};
  assert.equal(resultMappingCode(map, "3419", custom.routes.get("3419")), "3410");
  map.effective.clear();
  assert.equal(resultMappingCode(map, "3419", custom.routes.get("3419")), "3402");
  const opposite = { ...custom.lines[0], debitCents: 3, creditCents: 0 };
  assert.deepEqual(combineResultLines([custom.lines[0],opposite],custom.priorCodes), []);
  assert.equal(combineResultLines([custom.lines[0],{ ...opposite, partnerId:"other" }],custom.priorCodes).length,2);
  assert.throws(() => combineResultLines([{ ...opposite, debitCents: 100_000_000_000_000 }],custom.priorCodes),/rezultat_konto/);
  schemes.clear();
  plan = 1;
  data = [line("3410", 0, 5), line("3400", 0, 2), line("2410", 7, 0)];
  assert.deepEqual(compact(await run()), [["2410",700,0],["3400",0,200],["3410",0,500]]);
  console.log("PASS PS profit, loss, netting, cent, scope, schemes, legacy, mapped result, disabled account");
}

module.exports = { checkOpeningResult };
if (require.main === module) checkOpeningResult().catch(error => { console.error(error); process.exitCode = 1; });
