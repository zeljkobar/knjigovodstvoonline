/* eslint-disable @typescript-eslint/no-require-imports -- Node regression runner. */
// Uses independent, committed PostgreSQL transactions. Drop this disposable DB afterwards.
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { sourceLoader } = require("../tests/helpers/source-loader.cjs");
const url = new URL(process.env.DATABASE_URL);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && /^\/summa_step09_test_\d+$/.test(url.pathname));
process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT = "true";
let session, firmaId, requests = 0;
process.env.BANK_AUTOMATION_ENABLED = "true";
process.env.SEP_AUTOMATION_ENABLED = "true";
const login = u => { session = { korisnikId: u.id, rola: u.rola }; };
const load = sourceLoader({
  "@/lib/session": { readSession: async () => session },
  "@/lib/work-context": { readWorkContext: async () => ({ firmaId }) },
  "@/lib/imap-mail": { listCompanyInbox: async () => { requests++; return { references: [] }; } },
  "@/lib/sep-client": { downloadSepExcel: async () => { throw Error("Unexpected SEP request"); } },
  "next/cache": { revalidatePath() {} },
  "next/navigation": { redirect: path => { throw Error(path); } },
  "next/headers": { headers: async () => new Map() }
});
const { rawPrisma: db, prisma } = load("src/lib/prisma.ts");
const { assignAutomation } = load("src/app/agencija/podesavanja/automatizacije/actions.ts");
const { retrySepAutomation } = load("src/app/agencija/podesavanja/sep-automatika/actions.ts");
const { automationOverview, automationAllowed, requireAutomation, AutomationDenied, setAutomation } = load("src/lib/automation-access.ts");
const { runDailyBankAutomation } = load("src/lib/bank-automation.ts");
const { processSepAutomationCompany } = load("src/lib/sep-automation.ts");
const { moduleDenied } = load("src/lib/module-access.ts");
const { podgoricaBusinessDate } = load("src/lib/subscription-policy.ts");
const today = podgoricaBusinessDate();
const date = days => new Date(+today + days * 86400000);
function form(values) {
  const result = new FormData();
  for (const [key,value] of Object.entries(values)) result.set(key, String(value));
  return result;
}
async function test() {
  const { id: agencija_id } = await db.agencija.create({ data: { naziv: "Kvote QA" } });
  const user = (rola, aktivan = true) => db.korisnik.create({ data: {
    agencija_id: rola === "admin" ? null : agencija_id, rola, aktivan,
    korisnicko_ime: randomUUID(), lozinka_hash: "disabled"
  } });
  const admin = await user("admin");
  const owner = await user("admin_agencije");
  login(owner);
  const created_by = admin.id;
  const pkg = await db.pretplataPaket.create({ data: {
    created_by, sifra: randomUUID(), naziv: "PRO", mjesecna_cijena: "29", godisnja_cijena: "290",
    max_firmi: 40, max_korisnika: 2
  } });
  const terms = { created_by, agencija_id, cijene_sa_pdv: false, pocinje_at: date(-10), istice_at: date(30),
    vrsta: "REDOVNA", period: "MJESECNI", redovna_cijena: "29", ugovorena_cijena: "29", status: "AKTIVNA" };
  const sub = await db.agencijaPretplata.create({ data: {
    ...terms, paket_id: pkg.id, paket: pkg.naziv, max_firmi: 40, max_korisnika: 2
  } });
  const grant = (usluga, kvota, data = {}) => db.agencijaPretplataStavka.create({ data: {
    ...terms, pretplata_id: sub.id, usluga, ukljucena: true, kvota, ...data
  } });
  const firms = [];
  for (let i=0; i<20; i++) {
    const firm = await db.firma.create({ data: { agencija_id, naziv: "Firma "+(i+1), pib: String(10000000+i) } });
    firms.push(firm.id);
  }
  const sep = "SEP_NOCNI";
  const base = await grant(sep, 15);
  const overview = () => automationOverview(db, agencija_id);
  const report = async () => (await overview()).quotas.find(q => q.code === sep);
  const assign = (id, code=sep, enabled=true) => prisma.$transaction(tx =>
    setAutomation(tx, agencija_id, id, owner.id, code, enabled));
  for (const id of firms.slice(0,14)) await assign(id);
  const race = await Promise.allSettled([assign(firms[14]), assign(firms[15])]);
  assert.equal(race.filter(r => r.status === "fulfilled").length, 1);
  assert(race.find(r => r.status === "rejected").reason instanceof AutomationDenied);
  assert.equal((await report()).used.size,15);
  firmaId = firms[16];
  const action = () => assignAutomation(form({firma_id:firmaId,usluga:sep,izbor:"da"}));
  await assert.rejects(action(),/poruka=kvota/);
  await grant("DODATNO_SEP_NOCNI",3);
  await assert.rejects(action(),/poruka=sacuvano/);
  for (const id of firms.slice(14,18)) await assign(id);
  assert.equal((await report()).used.size,18);
  await assert.rejects(assign(firms[18]),AutomationDenied);
  const gift = await grant(sep,1,{firma_id:firms[18],vrsta:"GRATIS_PRIVREMENO",istice_at:today});
  await assign(firms[18]);
  assert.equal((await report()).used.size,19);
  const expire = item => db.agencijaPretplataStavka.update({where:{id:item.id},data:{updated_by:admin.id,istice_at:date(-1)}});
  await expire(gift);
  assert.equal((await report()).used.size,18);
  await assign(firms[18],sep,false);
  assert.equal((await report()).selected.size,18);
  const foreign = await db.agencija.create({data:{naziv:"Druga QA"}});
  const other = await db.firma.create({data:{agencija_id:foreign.id,naziv:"Izvan agencije"}});
  await assert.rejects(assign(other.id),AutomationDenied);
  const demo = await db.firma.create({data:{agencija_id,naziv:"Demo",is_platform_demo:true}});
  await assert.rejects(assign(demo.id),AutomationDenied);
  console.log("PASS PRO 15, konkurentna dodjela, direktni zahtjev, +3, GRATIS, istek, demo i izolacija");
  firmaId = firms[0];
  const scope = { agencija_id, firma_id: firmaId };
  const cert = await db.agencijaSepSertifikat.create({data:{agencija_id,korisnik_id:owner.id,naziv:"QA",sifrovani_podaci:"mock"}});
  const kind = await db.racunVrsta.create({ data: { ...scope, naziv:"KIF", sifra:"QA", dokument_tip:"KIF" } });
  const config = await db.sepAutomatikaPodesavanje.create({data:{...scope,aktivna:true,sertifikat_id:cert.id,racun_vrsta_id:kind.id,updated_at:date(-3)}});
  const mail = await db.agencijaMailNalog.create({data:{agencija_id,naziv:"QA",host:"example.invalid",korisnicko_ime:"qa",lozinka_sifrovana:"mock",automatska_obrada:true}});
  await db.firmaMailPodesavanje.create({data:{...scope,mail_nalog_id:mail.id,folder:"QA",prijem_dokumenata:true,dokumenti_od:date(-5)}});
  await db.dokumentaOneDrive.create({data:{agencija_id,drive_id:"qa",refresh_token:"mock"}});
  await db.dokumentaFolder.create({data:{...scope,drive_id:"qa",folder_id:randomUUID()}});
  const year=today.getUTCFullYear();
  await db.poslovnaGodina.create({data:{firma_id:firmaId,godina:year,datum_od:new Date(Date.UTC(year,0,1)),datum_do:new Date(Date.UTC(year,11,31))}});
  const allowed = code => automationAllowed(db,agencija_id,firmaId,code);
  const bank="AUTO_IZVODI", docs="AUTO_DOKUMENTACIJA";
  for (const code of [bank,docs,"ONEDRIVE"]) {
    await grant(code,null);
    assert(!await allowed(code));
    await assign(firmaId,code);
    assert(await allowed(code));
  }
  assert(await allowed(sep));
  // A second company on the same mailbox has malformed, unrelated rules.
  await db.firmaMailPodesavanje.create({data:{agencija_id,firma_id:firms[1],mail_nalog_id:mail.id,
    folder:"Other",pravila:[{sender:"missing-fields"}]}});
  assert(await allowed(sep));
  const run = () => runDailyBankAutomation(new Date(+today+12*3600000));
  await run();
  assert.equal(requests,0);
  const extra=await db.agencijaPretplataStavka.findFirstOrThrow({where:{agencija_id,usluga:"DODATNO_SEP_NOCNI"}});
  await expire(extra);
  await expire(base);
  assert(!await allowed(sep));
  assert(await allowed(bank) && await allowed(docs) && await allowed("ONEDRIVE"));
  assert.equal(await moduleDenied(db,agencija_id,firmaId,["SEP"]),undefined);
  await assert.rejects(retrySepAutomation(form({firma_id:firmaId})), /poruka=kvota/);
  session = null;
  await assert.rejects(processSepAutomationCompany(config,today.toISOString().slice(0,10)),AutomationDenied);
  assert.equal(await db.sepAutomatikaObrada.count({where:scope}),0);
  await run();
  await run();
  assert.equal(requests,1);
  assert.equal(await db.auditLog.count({where:{...scope,akcija:"AUTO_BANK_RUN"}}),1);
  assert.equal(await db.auditLog.count({where:{...scope,akcija:"AUTO_SKIP_SEP_NOCNI"}}),1);
  login(owner);
  await assign(firmaId,bank,false);
  await assert.rejects(requireAutomation(db,agencija_id,firmaId,bank),AutomationDenied);
  assert(await allowed(docs));
  await db.agencijaPretplata.update({where:{id:sub.id},data:{updated_by:admin.id,samo_pregled:true}});
  assert(!await allowed(docs) && !await allowed("ONEDRIVE"));
  await db.agencijaPretplata.update({where:{id:sub.id},data:{updated_by:admin.id,samo_pregled:false}});
  assert(await allowed(docs));
  // The integration test commits its setup for concurrent requests. Leave no
  // active jobs for other scheduler suites sharing the disposable database.
  await db.agencijaMailNalog.update({where:{id:mail.id},data:{automatska_obrada:false,aktivan:false}});
  await db.sepAutomatikaPodesavanje.update({where:{id:config.id},data:{aktivna:false}});
  console.log("PASS operativna podešavanja, ručni SEP, blokiran retry, nezavisni izvodi bez dupliranja, audit, obnova");
}
test().catch(error=>{console.error(error);process.exitCode=1}).finally(()=>db.$disconnect());
