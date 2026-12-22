/* eslint-disable @typescript-eslint/no-require-imports -- Local rollback-only PostgreSQL regression. */
const { randomUUID } = require("node:crypto");
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { PrismaClient } = require("@prisma/client");
const load = require("../tests/helpers/source-loader.cjs").sourceLoader();
const { initializeCatalog } = load("src/lib/subscription-catalog-service.ts");
const { dayKey } = load("src/lib/subscription-catalog.ts");
const { extendEnd, initialEnd, calendarDay, trialServices } = load("src/lib/agency-subscription-policy.ts");
const { agencyDecision, eligibleFirms } = load("src/lib/agency-subscription.ts");

test("Kraj mjeseca i prestupna godina", () => {
  assert.equal(dayKey(extendEnd(new Date("2027-01-31"), 1)), "2027-02-28");
  assert.equal(dayKey(extendEnd(new Date("2028-01-31"), 1)), "2028-02-29");
  assert.equal(dayKey(extendEnd(new Date("2028-02-29"), 12)), "2029-02-28");
  assert.equal(dayKey(extendEnd(new Date("2027-02-28"), 1)), "2027-03-31");
  assert.equal(dayKey(initialEnd(new Date("2027-01-01"), 1)), "2027-01-31");
  assert.equal(dayKey(initialEnd(new Date("2027-01-31"), 1)), "2027-02-28");
  assert.throws(() => calendarDay("2027-02-29"));
});

test("Odobrenje, posebne cijene, obnova, GRATIS, probni rad i izolacija", async t => {
  const url = new URL(process.env.DATABASE_URL);
  assert.ok(["localhost","127.0.0.1"].includes(url.hostname) && /_(test|check)(_|$)/.test(url.pathname));
  const db = new PrismaClient();
  t.after(() => db.$disconnect());
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2027-01-01T08:00:00Z") });
  const rollback = new Error("ROLLBACK");
  await assert.rejects(db.$transaction(async tx => {
    const { id: actor } = await tx.korisnik.create({ data: {
      rola: "admin", korisnicko_ime: randomUUID(), lozinka_hash: "disabled", aktivan: false
    } });
    await initializeCatalog(tx, actor);
    const codes = await tx.pretplataPaket.findMany();
    async function agency(naziv) {
      return (await tx.agencija.create({ data: { naziv } })).id;
    }
    const a = await agency("Test 1"), b = await agency("Test 2"), c = await agency("Test 3"), d = await agency("Test 4");
    const current = agencija_id => tx.agencijaPretplata.findFirstOrThrow({
      where: { agencija_id, status: { not: "PONISTENA" } }, orderBy: { pocinje_at: "desc" }, include: { stavke: true }
    });
    const toForm = values => {
      const form = new FormData();
      for (const [key,value] of Object.entries(values)) form.set(key, value);
      return form;
    };
    const prepare = (agencyId, values, token) => agencyDecision(tx, actor, agencyId, toForm(values), token);
    const submit = async (agencyId, values) => {
      const { token, summary } = await prepare(agencyId, values);
      assert.ok(token && summary.length);
      assert.equal((await prepare(agencyId, values, token)).saved, true);
    };
    const change = async (id, values) => {
      const old = await current(id);
      await submit(id, { ...values, contract: old.id, version: old.updated_at.toISOString() });
      return current(id);
    };
    const assign = (code, price, firms, users, kind = "REDOVNA") => ({
      operation: "assign", package: code, offer: codes.find(p => p.sifra === code).id,
      start: "2027-01-01", end: "2027-01-31", price, firms, users, kind, period: "MJESECNI"
    });
    const sample = await agency("START dodatna mjesta");
    await submit(sample, assign("START", "29", 10, 2));
    const locked = await change(sample, { operation: "review" });
    const seats = { operation: "seats", contract: locked.id, version: locked.updated_at.toISOString(),
      SEP_NOCNI: "2", AUTO_IZVODI: "1", AUTO_DOKUMENTACIJA: "2", ONEDRIVE: "3", price: "0" };
    const addon = (contract, service = "SEP_NOCNI") => contract.stavke.find(
      i => i.usluga === "DODATNO_" + service && i.status !== "PONISTENA");
    const quote = await prepare(sample, seats);
    assert.match(quote.summary.join(" "), /2 × 2,00 € · Za naplatu 4,00 €/);
    assert.equal(addon(await current(sample)), undefined);
    await assert.rejects(prepare(sample, { ...seats, SEP_NOCNI: "-1" }), /Limit/);
    await assert.rejects(prepare(sample, { ...seats, SEP_NOCNI: "3" }, quote.token), /promijenjeni/);
    await submit(sample, seats);
    await assert.rejects(prepare(sample, seats, quote.token), /promijenjeni/);
    const saved = await current(sample);
    assert.equal(saved.samo_pregled, true);
    assert.equal(saved.iznos_za_naplatu.toFixed(2), "29.00");
    assert.deepEqual(trialServices.map(code => addon(saved, code).iznos_za_naplatu.toFixed(2)), ["4.00","3.00","2.00","3.00"]);
    const custom = { operation: "item", contract: locked.id, version: locked.updated_at.toISOString(),
      service: "DODATNO_SEP_NOCNI", kind: "REDOVNA", start: "2027-01-01", end: "2027-01-20",
      price: "1,17", regular: "2", enabled: "on", quota: "3", period: "MJESECNI", vat: "on", note: "Posebna cijena" };
    assert.match((await prepare(sample, custom)).summary.join(" "), /Za naplatu 3,51 € sa PDV-om/);
    await submit(sample, custom);
    const reduce = async qty => addon(await change(sample, { operation: "seats", SEP_NOCNI: qty,
      SEP_NOCNI_previous: addon(await current(sample)).id }));
    const reduced = await reduce(2);
    assert.equal(reduced.iznos_za_naplatu.toFixed(2), "2.34");
    assert.equal(dayKey(reduced.istice_at), "2027-01-20");
    assert.equal(reduced.napomena, "Posebna cijena");
    assert.equal(reduced.cijene_sa_pdv, true);
    assert.equal((await reduce(0)).iznos_za_naplatu.toFixed(2), "0.00");
    assert.equal((await reduce(1)).iznos_za_naplatu.toFixed(2), "1.17");
    await submit(sample, { ...custom, kind: "GRATIS_PRIVREMENO" });
    assert.equal((await reduce(4)).iznos_za_naplatu.toFixed(2), "0.00");
    const editAddon = async (action, values = {}) => {
      const row = addon(await current(sample));
      return addon(await change(sample, { operation: "addon", action, item: row.id,
        itemVersion: row.updated_at.toISOString(), ...values }));
    };
    assert.equal((await editAddon("review")).samo_pregled, true);
    assert.equal((await editAddon("review")).samo_pregled, false);
    assert.equal(dayKey((await editAddon("month")).istice_at), "2027-02-20");
    assert.equal(dayKey((await editAddon("year")).istice_at), "2028-02-20");
    assert.equal(dayKey((await editAddon("date", { end: "2027-01-31" })).istice_at), "2027-01-31");
    const restoredAddon = await editAddon("switch", { kind: "REDOVNA", end: "2027-01-31" });
    assert.equal(restoredAddon.iznos_za_naplatu.toFixed(2), "4.68");
    assert.equal((await current(sample)).samo_pregled, true);
    const pro = assign("PRO", "55", 60, 8);
    const preview = await prepare(a, pro);
    assert.equal(await tx.agencijaPretplata.count({ where: { agencija_id: a } }), 0);
    await assert.rejects(prepare(a, { ...pro, price: "50" }, preview.token), /promijenjeni/);
    await submit(a, pro);
    await submit(b, assign("PRO", "69", 40, 5));
    await submit(c, assign("PREMIUM", "149", 100, 15, "GRATIS_TRAJNO"));
    const first = await current(a), second = await current(b), third = await current(c);
    assert.deepEqual([first.ugovorena_cijena.toString(), first.max_firmi, first.max_korisnika], ["55",60,8]);
    assert.deepEqual([second.ugovorena_cijena.toString(), second.max_firmi, second.max_korisnika], ["69",40,5]);
    assert.equal(first.stavke.length, 25);
    assert.equal(third.istice_at, null);
    assert.equal(third.redovna_cijena.toString(), "149");
    assert.equal(third.iznos_za_naplatu.toString(), "0");
    await assert.rejects(prepare(b, { operation: "review", contract: first.id, version: first.updated_at.toISOString() }), /promijenjeni/);
    const sepExtra = await change(a, { operation: "item", kind: "GRATIS_PRIVREMENO", start: "2027-01-01",
      end: "2027-01-31", service: "DODATNO_SEP_NOCNI", quota: "2", price: "2", regular: "2",
      enabled: "on", period: "MJESECNI" });
    assert.equal(addon(sepExtra).iznos_za_naplatu.toFixed(2), "0.00");
    const { automationOverview } = load("src/lib/automation-access.ts");
    const sepLimit = async agency => (await automationOverview(tx, agency)).quotas.find(q => q.code === "SEP_NOCNI").total;
    assert.equal(await sepLimit(a),17);
    assert.equal(await sepLimit(b),15);
    const originalPrice = await tx.pretplataPaket.findUniqueOrThrow({where:{id:first.paket_id}});
    assert.equal(originalPrice.mjesecna_cijena.toFixed(2),"69.00");
    await tx.pretplataPaket.update({where:{id:first.paket_id},data:{mjesecna_cijena:"79",updated_by:actor}});
    assert.equal(addon(await current(a)).iznos_za_naplatu.toFixed(2),"0.00");
    assert.equal(await sepLimit(a),17);
    assert.equal((await current(b)).ugovorena_cijena.toFixed(2),"69.00");
    await tx.pretplataPaket.update({where:{id:first.paket_id},data:{mjesecna_cijena:"69",updated_by:actor}});
    await change(a, { operation: "review" });
    const extended = await change(a, { operation: "month" });
    assert.equal(extended.samo_pregled, true);
    assert.equal(dayKey(extended.istice_at), "2027-02-28");
    assert.ok(extended.stavke.filter(item => item.prati_pretplatu).every(item => dayKey(item.istice_at) === "2027-02-28"));
    assert.equal(dayKey(addon(extended).istice_at), "2027-01-31");
    const yearly = await change(a, { operation: "year" });
    assert.equal(dayKey(yearly.istice_at), "2028-02-29");
    const terms = await change(a, { operation: "terms", price: "52,25", firms: "", users: 9, note: "Test", vat: "on" });
    assert.equal(terms.max_firmi, null);
    assert.equal(terms.ugovorena_cijena.toFixed(2), "52.25");
    const scope = { agencija_id: d };
    const firm = await tx.firma.create({ data: { ...scope, naziv: "Probna" } });
    assert.equal((await eligibleFirms(tx, d, new Date("2027-01-01"))).length, 1);
    const trial = { ...assign("PRO", "69", 5, 3, "PROBNA"), end: "2027-01-30", trialFirm: firm.id };
    for (const key of trialServices) trial[key] = "on";
    await assert.rejects(prepare(d, { ...trial, trialFirm: randomUUID() }), /firmu/);
    await submit(d, trial);
    const test = await current(d);
    assert.equal(test.iznos_za_naplatu.toString(), "0");
    assert.equal(test.stavke.filter(row => row.firma_id === firm.id && row.ukljucena).length, 4);
    assert.ok(test.stavke.find(row => row.usluga === "ROBNO").ukljucena);
    await assert.rejects(prepare(d, trial), /ponovljeni/);
    assert.equal(dayKey((await change(d, { operation: "trialDays", days: "7" })).istice_at), "2027-02-06");
    const item = { operation: "item", kind: "GRATIS_PRIVREMENO", start: "2027-01-01", end: "2027-01-05",
      service: "DODATNA_FIRMA", quota: "2", price: "2", regular: "2", enabled: "on", period: "MJESECNI" };
    await assert.rejects(change(a, { ...item, firm: firm.id }), /Firma/);
    const changed = await change(a, item);
    assert.ok(changed.stavke.some(row => row.kvota === 2 && row.iznos_za_naplatu.isZero()));
    await change(c, { ...item, service: "DODATNI_KORISNIK", kind: "GRATIS_TRAJNO", price: "5" });
    t.mock.timers.setTime(new Date("2027-01-12T00:00:00Z").getTime());
    const gratis = await change(a, { operation: "switch", kind: "GRATIS_TRAJNO", start: "2027-01-12" });
    assert.equal(gratis.istice_at, null);
    assert.equal(gratis.iznos_za_naplatu.toString(), "0");
    assert.equal(dayKey((await tx.agencijaPretplata.findUnique({where:{id:first.id}})).istice_at),"2027-01-11");
    const regular = await change(c, { operation: "switch", kind: "REDOVNA", start: "2027-01-12", end: "2027-02-11" });
    assert.equal(regular.iznos_za_naplatu.toString(), "149");
    const separate = regular.stavke.find(row => row.usluga === "DODATNI_KORISNIK");
    assert.equal(separate.vrsta, "GRATIS_TRAJNO");
    assert.equal(separate.istice_at, null);
    assert.equal(separate.iznos_za_naplatu.toString(), "0");
    assert.equal(separate.prati_pretplatu, false);
    const license = { ...scope, firma_id: firm.id, pocinje_at: new Date("2027-01-01"), istice_at: new Date("2027-01-31"),
      redovna_cijena: "10", ugovorena_cijena: "8", period: "MJESECNI", vrsta: "REDOVNA", platilac: "FIRMA", created_by: actor };
    const office = await tx.firmaOfficeLicenca.create({data:license});
    const unit = randomUUID();
    const register = await tx.posRegister.create({data:{...scope, firma_id:firm.id, naziv:"Test", sifra:"K1",
      fiscal_business_unit_id:unit, fiscal_device_id:randomUUID()}});
    const pos = await tx.posLicenca.create({data:{...license,pos_register_id:register.id,fiscal_business_unit_id:unit}});
    const grant = { operation: "office", license: office.id, firm: firm.id, version: office.updated_at.toISOString(),
      kind: "GRATIS_TRAJNO", start: "2027-01-12" };
    await assert.rejects(prepare(a, grant), /promijenjeni/);
    await submit(d, grant);
    assert.equal((await tx.posLicenca.findUnique({where:{id:pos.id}})).vrsta,"REDOVNA");
    await submit(d,{...grant,operation:"pos",license:pos.id,version:pos.updated_at.toISOString()});
    assert.equal((await tx.posLicenca.findFirst({where:{pos_register_id:register.id,istice_at:null}})).iznos_za_naplatu.toString(),"0");
    assert.equal((await current(d)).vrsta,"PROBNA");
    t.mock.timers.setTime(new Date("2027-02-05T00:00:00Z").getTime());
    const restored = await change(b, {operation:"month"});
    assert.equal(dayKey(restored.pocinje_at),"2027-02-05");
    assert.equal(dayKey(restored.istice_at),"2027-03-04");
    assert.equal(restored.ugovorena_cijena.toString(),"69");
    assert.ok(await tx.auditLog.count({where:{agencija_id:a,korisnik_id:actor,modul:"admin.pretplate"}}));
    throw rollback;
  }, { timeout: 30000, isolationLevel:"Serializable" }), error => error === rollback);
});
