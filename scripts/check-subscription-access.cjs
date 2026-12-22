/* eslint-disable @typescript-eslint/no-require-imports -- Local rollback-only PostgreSQL regression. */
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { test } = require("node:test");
const { PrismaClient } = require("@prisma/client");
const { sourceLoader } = require("../tests/helpers/source-loader.cjs");

const url = new URL(process.env.DATABASE_URL);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && /_(test|check)(_|$)/.test(url.pathname),
  "Koristiti lokalnu testnu kopiju baze (_test ili _check).");

test("Pristup u otvorenoj sesiji i neposredno prije upisa", async t => {
  const prisma = new PrismaClient();
  const rollback = new Error("ROLLBACK");
  t.after(() => prisma.$disconnect());
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2027-01-31T22:59:59Z") });
  await assert.rejects(prisma.$transaction(async tx => {
    let session = null;
    const load = sourceLoader({
      "@/lib/session": { readSession: async () => session },
      "@/lib/prisma": { prisma: tx }
    });
    const { checkSubscriptionAccess: check, requireSubscriptionWrite: guard } = load("src/lib/subscription-access.ts");
    const agency = await tx.agencija.create({ data: { naziv: "Test" } });
    const other = await tx.agencija.create({ data: { naziv: "Druga" } });
    const agencija_id = agency.id;
    const firm = await tx.firma.create({ data: { agencija_id, naziv: "Test" } });
    const foreign = await tx.firma.create({ data: { agencija_id: other.id, naziv: "Tuđa" } });
    const scope = { agencija_id, firma_id: firm.id };
    const makeUser = rola => tx.korisnik.create({ data: {
      rola, agencija_id: rola === "admin" ? null : agencija_id, korisnicko_ime: randomUUID(), lozinka_hash: "disabled"
    } });
    const platform = await makeUser("admin");
    const owner = await makeUser("admin_agencije");
    const worker = await makeUser("korisnik_agencije");
    const login = user => { session = { korisnikId: user.id, rola: user.rola }; };
    const january = new Date("2027-01-01");
    const february = new Date("2027-02-01");
    const year = await tx.poslovnaGodina.create({ data: {
      firma_id: firm.id, godina: 2027, datum_od: january, datum_do: new Date("2027-12-31")
    } });
    const post = {
      agencijaId: agencija_id, firmaId: firm.id, poslovnaGodinaId: year.id,
      modul: "nalozi", akcija: "post", datumi: [january]
    };
    const expect = async (request, allowed, reason) => {
      const result = await check(request);
      assert.deepEqual([result.allowed, result.reason], [allowed, reason], JSON.stringify({ request, result }));
    };
    await expect(post, false, "INACTIVE_OR_UNAUTHENTICATED");
    login(platform);
    await expect({ ...post, akcija: "view" }, false, "FORBIDDEN");
    login(owner);
    await expect({ ...post, firmaId: foreign.id }, false, "FORBIDDEN");
    await expect({ ...post, agencijaId: other.id, firmaId: foreign.id }, false, "FORBIDDEN");
    await expect(post, false, "UNCONFIGURED");
    await expect({ ...post, akcija: "view" }, true, "UNCONFIGURED");
    const created_by = platform.id;
    const pkg = await tx.pretplataPaket.create({ data: {
      created_by, sifra: randomUUID(), naziv: "Test", mjesecna_cijena: "29", godisnja_cijena: "290"
    } });
    const terms = {
      created_by, vrsta: "REDOVNA", period: "MJESECNI", redovna_cijena: "29", ugovorena_cijena: "29",
      pocinje_at: january, istice_at: new Date("2027-01-31")
    };
    const base = { ...terms, agencija_id, paket: pkg.naziv, paket_id: pkg.id, cijene_sa_pdv: false, status: "AKTIVNA" };
    const sub = data => tx.agencijaPretplata.create({ data: { ...base, ...data } });
    const permanent = { vrsta: "GRATIS_TRAJNO", istice_at: null };
    await sub({ ...permanent, pocinje_at: new Date("2027-03-01") });
    await expect(post, false, "NOT_STARTED");
    const current = await sub({ vrsta: "PROBNA" });
    await expect(post, true, "ACTIVE");
    const manual = samo_pregled => tx.agencijaPretplata.update({
      where: { id: current.id }, data: { samo_pregled, updated_by: created_by }
    });
    await manual(true);
    await assert.rejects(guard(tx, post), { reason: "READ_ONLY" });
    await expect({ ...post, akcija: "export" }, true, "READ_ONLY");
    await manual(false);
    await assert.rejects(guard(tx, { ...post, akcija: "view" }), { reason: "WRITE_REQUIRED" });
    await expect({ ...post, datumi: [] }, false, "MISSING_DATES");
    await expect({ ...post, poslovnaGodinaId: randomUUID() }, false, "INVALID_YEAR");
    await expect({ ...post, modul: "unknown" }, false, "FORBIDDEN");
    const inventory = { ...post, modul: "robno", akcija: "create" };
    await expect(inventory, false, "MODULE_DISABLED");
    const item = { ...terms, agencija_id, pretplata_id: current.id, usluga: "ROBNO" };
    await tx.agencijaPretplataStavka.create({ data: { ...item, ukljucena: false, kvota: 0 } });
    await tx.agencijaPretplataStavka.create({ data: { ...item, firma_id: firm.id, vrsta: "GRATIS_PRIVREMENO" } });
    await expect(inventory, true, "ACTIVE");

    login(worker);
    await expect(post, false, "FORBIDDEN");
    const assignment = await tx.korisnikFirma.create({ data: { firma_id: firm.id, korisnik_id: worker.id } });
    await expect(post, false, "FORBIDDEN");
    await tx.korisnikPravo.create({ data: { ...scope, korisnik_id: worker.id, modul: "nalozi", akcija: "post" } });
    await expect(post, true, "ACTIVE");
    await expect({ ...post, akcija: "delete" }, false, "FORBIDDEN");
    login(owner);

    const office = { ...post, modul: "fiskalizacija", akcija: "create" };
    const license = { ...terms, ...scope, platilac: "FIRMA" };
    await expect(office, false, "UNCONFIGURED");
    await tx.firmaOfficeLicenca.create({ data: { ...license, ...permanent } });
    await expect(office, false, "FISCAL_NOT_READY");
    await tx.fiscalCompanyLink.create({ data: {
      ...scope, fiscal_api_company_id: randomUUID(), fiscal_environment: "Test", onboarding_status: "TEST_ACTIVE"
    } });
    await tx.posPodesavanje.create({ data: { ...scope, aktivan: true } });
    const register = async (sifra, extra) => {
      const fiscal_business_unit_id = randomUUID();
      const kasa = await tx.posRegister.create({ data: {
        ...scope, sifra, naziv: sifra, fiscal_business_unit_id, fiscal_device_id: randomUUID()
      } });
      await tx.posLicenca.create({ data: {
        ...license, ...extra, pos_register_id: kasa.id, fiscal_business_unit_id
      } });
      return { ...office, modul: "pos", kasaId: kasa.id };
    };
    const first = await register("A", {});
    const second = await register("B", { ...permanent, platilac: "AGENCIJA", platilac_agencija_id: agencija_id });
    await expect({ ...first, kasaId: randomUUID(), akcija: "view" }, false, "INVALID_REGISTER");
    await expect(first, true, "ACTIVE");
    await guard(tx, post);
    t.mock.timers.setTime(new Date("2027-01-31T23:00:00Z").getTime());
    await assert.rejects(guard(tx, post), { reason: "EXPIRED" });
    for (const akcija of ["create", "post", "update", "delete", "approve", "manage", "cancel"]) {
      await expect({ ...post, akcija }, false, "EXPIRED");
    }
    for (const akcija of ["view", "export"]) await expect({ ...post, akcija }, true, "EXPIRED");
    await expect(first, false, "EXPIRED");
    await expect({ ...first, akcija: "export" }, true, "EXPIRED");
    assert.equal((await guard(tx, second)).service, "POS");
    assert.equal((await guard(tx, office)).service, "OFFICE");
    await sub({ pocinje_at: february, istice_at: new Date("2027-02-28") });
    assert.equal((await guard(tx, post)).service, "ACCOUNTING");

    await tx.poslovnaGodina.update({ where: { id: year.id }, data: { zakljucena: true } });
    await assert.rejects(guard(tx, post), { reason: "YEAR_LOCKED" });
    await expect({ ...post, akcija: "view" }, true, "ACTIVE");
    await tx.poslovnaGodina.update({ where: { id: year.id }, data: { zakljucena: false } });
    await tx.pdvPeriod.create({ data: {
      ...scope, poslovna_godina_id: year.id, mjesec: 1, datum_od: january,
      datum_do: terms.istice_at, status: "LOCKED"
    } });
    await assert.rejects(guard(tx, { ...post, datumi: [february, january] }), { reason: "VAT_LOCKED" });
    await guard(tx, { ...post, datumi: [february] });
    login(worker);
    const portal = { ...office, datumi: [february], portal: true };
    await expect(portal, false, "FORBIDDEN");
    const grant = data => tx.korisnikFirma.update({ where: { id: assignment.id }, data });
    await grant({ fiscal_portal_enabled: true, fiscal_portal_permissions: ["fiskalizacija:view", "fiskalizacija:create"] });
    await expect(portal, true, "ACTIVE");
    await expect({ ...portal, akcija: "cancel" }, false, "FORBIDDEN");
    await grant({ valid_to: terms.istice_at });
    await expect({ ...post, datumi: [february] }, false, "FORBIDDEN");
    await expect(portal, false, "FORBIDDEN");
    await grant({ valid_to: null });
    await tx.korisnik.update({ where: { id: worker.id }, data: { aktivan: false } });
    await assert.rejects(guard(tx, portal), { reason: "INACTIVE_OR_UNAUTHENTICATED" });
    login(owner);
    await tx.firmaOfficeLicenca.updateMany({
      where: scope, data: { updated_by: created_by, samo_pregled: true }
    });
    await expect({ ...office, datumi: [february] }, false, "READ_ONLY");
    await expect({ ...second, datumi: [february] }, true, "ACTIVE");
    await tx.agencija.update({ where: { id: agencija_id }, data: { aktivan: false } });
    await expect({ ...post, akcija: "view" }, false, "INACTIVE_OR_UNAUTHENTICATED");
    throw rollback;
  }, { timeout: 30000 }), error => error === rollback);
});
