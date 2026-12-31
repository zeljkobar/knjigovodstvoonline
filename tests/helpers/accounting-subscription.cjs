/* eslint-disable @typescript-eslint/no-require-imports -- Local integration tests. */
const { randomUUID } = require("node:crypto");

exports.accountingSubscription = async function accountingSubscription(tx, agency, user) {
 const pkg=await tx.pretplataPaket.create({data:{created_by:user.id,sifra:randomUUID(),naziv:'Test',mjesecna_cijena:'29',godisnja_cijena:'290'}});
 await tx.agencijaPretplata.create({data:{
  agencija_id:agency.id,paket:pkg.naziv,paket_id:pkg.id,created_by:user.id,vrsta:'REDOVNA',period:'MJESECNI',
  redovna_cijena:'29',ugovorena_cijena:'29',pocinje_at:new Date(Date.now()-864000000),
  istice_at:new Date(Date.now()+1728000000),cijene_sa_pdv:false,status:'AKTIVNA'
 }});
};
