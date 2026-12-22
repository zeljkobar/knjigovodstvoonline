/* eslint-disable @typescript-eslint/no-require-imports -- Local rollback-only PostgreSQL regression. */
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { PrismaClient } = require("@prisma/client");
const { sourceLoader, transactionProxy } = require("../tests/helpers/source-loader.cjs");

const url = new URL(process.env.DATABASE_URL);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && /_(test|check)(_|$)/.test(url.pathname),
  "Koristiti lokalnu testnu kopiju baze (_test ili _check).");
const prisma = new PrismaClient();
const load = sourceLoader();
const { approveCompanyAgencyTransfer } = load("src/lib/company-agency-transfer.ts");
const { purgeCompanyData } = load("src/lib/company-purge.ts");
const rollback = new Error("ROLLBACK");

async function verify(tx) {
  const nested = transactionProxy(tx);
  const reject = async (fn, reason) => {
    await assert.rejects(nested.$transaction(fn), reason);
  };
  const actor = await tx.korisnik.create({ data: {
    korisnicko_ime: randomUUID(), lozinka_hash: "disabled", aktivan: false, rola: "admin"
  } });
  const direct = await tx.agencija.findFirst({ where: { is_fiscal_direct_container: true, is_deleted: false } })
    ?? await tx.agencija.create({ data: { naziv: "Test DIRECT", is_fiscal_direct_container: true } });
  const target = await tx.agencija.create({ data: { naziv: "Test cilj" } });
  const firm = await tx.firma.create({ data: { naziv: "Test prenosa", agencija_id: direct.id } });
  const other = await tx.firma.create({ data: { naziv: "Test izolacije", agencija_id: target.id } });
  const scope = { agencija_id: direct.id, firma_id: firm.id };
  await tx.fiscalCompanyLink.create({ data: scope });
  const created = { created_by: actor.id };
  const paket = await tx.pretplataPaket.create({ data: {
    ...created, sifra: randomUUID(), naziv: "Test", mjesecna_cijena: "69", godisnja_cijena: "690"
  } });
  const def = { ...created, paket_id: paket.id, usluga: "SEP", mjesecna_cijena: "2.00" };
  await tx.pretplataPaketStavka.create({ data: { ...def, kvota: 0 } });
  const terms = {
    ...created, pocinje_at: new Date("2027-01-01"), istice_at: new Date("2027-01-31"),
    vrsta: "REDOVNA", period: "MJESECNI", redovna_cijena: "69.00", ugovorena_cijena: "55.12"
  };
  const base = {
    ...terms, agencija_id: direct.id, paket_id: paket.id, paket: paket.naziv,
    cijene_sa_pdv: false, status: "AKTIVNA", max_firmi: 10
  };
  const sub = await tx.agencijaPretplata.create({ data: base });
  assert.equal(sub.iznos_za_naplatu.toFixed(2), "55.12");
  const add = (change) => tx.agencijaPretplata.create({ data: { ...base, ...change } });
  await reject(() => add({ pocinje_at: base.istice_at }), /pretplata_periodi/);
  await reject(() => add({ istice_at: null }), /pretplata_datumi/);
  await reject(() => add({ vrsta: "GRATIS_TRAJNO" }), /pretplata_datumi/);
  await reject(() => add({ istice_at: new Date("2026-12-01") }), /range|pretplata_datumi/);
  await reject(() => add({ max_firmi: -1 }), /pretplata_limiti/);
  const gratis = await add({ pocinje_at: new Date("2027-02-01"), istice_at: null, vrsta: "GRATIS_TRAJNO" });
  assert.equal(gratis.iznos_za_naplatu.toFixed(2), "0.00");
  await reject(() => add({ pocinje_at: new Date("2030-01-01"), istice_at: new Date("2030-02-01") }), /pretplata_periodi/);
  const item = { ...terms, agencija_id: direct.id, pretplata_id: sub.id, usluga: "SEP" };
  const itemCreate = (change) => tx.agencijaPretplataStavka.create({ data: { ...item, ...change } });
  await itemCreate({ kvota: null });
  await itemCreate({ firma_id: firm.id, kvota: 1, vrsta: "GRATIS_PRIVREMENO" });
  await reject(() => itemCreate({}), /pretplata_stavka_agencija_periodi/);
  await reject(() => itemCreate({ firma_id: firm.id }), /pretplata_stavka_firma_periodi/);
  await reject(() => itemCreate({ firma_id: other.id }), { code: "P2003" });
  await reject(() => itemCreate({ usluga: "ROBA", ukljucena: false, kvota: null }), /check constraint/);
  const disabled = await itemCreate({ usluga: "ROBA", ukljucena: false, kvota: 0 });
  assert.equal(disabled.iznos_za_naplatu.toString(), "0");
  const office = { ...scope, ...terms, platilac: "FIRMA" };
  const officeCreate = (change) => tx.firmaOfficeLicenca.create({ data: { ...office, ...change } });
  await reject(() => officeCreate({ vrsta: "PROBNA" }), /check constraint/);
  await reject(() => officeCreate({ platilac: "AGENCIJA", platilac_agencija_id: target.id }), { code: "P2003" });
  await reject(() => officeCreate({ firma_id: other.id }), /foreign key/i);
  const license = await officeCreate({});
  await reject(() => officeCreate({}), /office_periodi/);
  const where = { id: license.id };
  await reject(() => tx.firmaOfficeLicenca.delete({ where }), /Ugovoreni period/);
  const next = await officeCreate({
    pocinje_at: new Date("2027-02-01"), istice_at: new Date("2027-02-28"),
    platilac: "AGENCIJA", platilac_agencija_id: direct.id, ugovorena_cijena: "8.00"
  });
  assert.equal(next.iznos_za_naplatu.toFixed(2), "8.00");
  assert.equal((await tx.firmaOfficeLicenca.findUniqueOrThrow({ where })).platilac, "FIRMA");
  await tx.firmaOfficeLicenca.update({ where, data: { updated_by: actor.id, samo_pregled: true, napomena: "Test" } });
  const log = await tx.auditLog.findFirstOrThrow({ where: { entitet_id: license.id, akcija: "update" } });
  assert.equal(log.korisnik_id, actor.id);
  assert.equal(log.stara_vrijednost.samo_pregled, false);
  assert.equal(log.nova_vrijednost.samo_pregled, true);
  assert.equal(log.napomena, "Test");
  await reject(() => tx.firmaOfficeLicenca.update({ where, data: { updated_by: randomUUID(), samo_pregled: false } }), /foreign key/i);
  assert.equal((await tx.firmaOfficeLicenca.findUniqueOrThrow({ where })).samo_pregled, true);

  for (const sifra of ["K1", "K2"]) {
    const unit = randomUUID();
    const register = await tx.posRegister.create({ data: {
      ...scope, sifra, naziv: sifra, fiscal_business_unit_id: unit, fiscal_device_id: randomUUID()
    } });
    const pos = { ...office, platilac: "AGENCIJA", platilac_agencija_id: direct.id,
      pos_register_id: register.id, fiscal_business_unit_id: unit };
    await reject(() => tx.posLicenca.create({ data: { ...pos, fiscal_business_unit_id: randomUUID() } }), { code: "P2003" });
    await tx.posLicenca.create({ data: pos });
    await reject(() => tx.posLicenca.create({ data: pos }), /pos_periodi/);
  }

  const request = await tx.firmaAgencyTransferRequest.create({ data: {
    firma_id: firm.id, source_agencija_id: direct.id, target_agencija_id: target.id,
    requested_by: actor.id, accounting_start_date: new Date("2027-01-10")
  } });
  await approveCompanyAgencyTransfer(tx, request.id, actor.id);
  assert.equal(await tx.posLicenca.count({ where: {
    firma_id: firm.id, agencija_id: target.id, platilac_agencija_id: direct.id, istice_at: terms.istice_at
  } }), 2);
  assert.equal((await tx.firmaOfficeLicenca.findUniqueOrThrow({ where })).agencija_id, target.id);
  assert.equal((await tx.auditLog.findUniqueOrThrow({ where: { id: log.id } })).agencija_id, direct.id);
  assert.equal(await tx.agencijaPretplataStavka.count({ where: scope }), 1);
  await purgeCompanyData(tx, { agencijaId: target.id, firmaId: firm.id, potvrdaNaziva: firm.naziv, korisnikId: actor.id });
  for (const model of [tx.posLicenca, tx.firmaOfficeLicenca, tx.agencijaPretplataStavka]) {
    assert.equal(await model.count({ where: { firma_id: firm.id } }), 0);
  }
  assert.equal(await tx.agencijaPretplataStavka.count({ where: { pretplata_id: sub.id } }), 2);
  assert.equal(await tx.pretplataPaketStavka.count({ where: { paket_id: paket.id } }), 1);
  assert.equal(await tx.firma.count({ where: { id: other.id } }), 1);
  throw rollback;
}

prisma.$transaction(verify, { timeout: 60000 }).catch(error => {
  if (error !== rollback) throw error;
  console.log("OK: periodi, GRATIS, kvote, izolacija, audit, prenos i trajno brisanje. Testna transakcija poništena.");
}).finally(() => prisma.$disconnect());
