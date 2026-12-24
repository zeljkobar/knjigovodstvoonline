/* eslint-disable @typescript-eslint/no-require-imports -- Rollback-only integration fixtures. */
const { randomUUID } = require("node:crypto");

module.exports = async function platformOwner(tx) {
  const url = new URL(process.env.DATABASE_URL);
  if (!["127.0.0.1", "localhost"].includes(url.hostname) || !/_(test|check)(_|$)/i.test(url.pathname)) {
    throw Error("Za ovu provjeru potrebna je lokalna testna baza.");
  }
  const select = { id: true, rola: true, agencija_id: true, korisnicko_ime: true };
  return await tx.korisnik.findFirst({ where: { rola: "admin" }, select }) ??
    tx.korisnik.create({ data: { korisnicko_ime: randomUUID(), lozinka_hash: "disabled", rola: "admin" }, select });
};
