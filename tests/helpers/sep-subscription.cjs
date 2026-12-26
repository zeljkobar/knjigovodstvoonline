/* eslint-disable @typescript-eslint/no-require-imports -- Shared rollback fixture. */
const {randomUUID}=require('node:crypto');

exports.sepSubscription=async function sepSubscription(tx,agency,user){
  const pkg=await tx.pretplataPaket.create({data:{created_by:user.id,sifra:randomUUID(),naziv:"SEP QA",mjesecna_cijena:"29",godisnja_cijena:"290",max_firmi:3,max_korisnika:2}});
  const terms={created_by:user.id,agencija_id:agency.id,cijene_sa_pdv:false,pocinje_at:new Date(Date.now()-2*86400000),istice_at:new Date(Date.now()+30*86400000),vrsta:"REDOVNA",period:"MJESECNI",redovna_cijena:"29",ugovorena_cijena:"29",status:"AKTIVNA"};
  const sub=await tx.agencijaPretplata.create({data:{...terms,paket_id:pkg.id,paket:pkg.naziv,max_firmi:3,max_korisnika:2}});
  await tx.agencijaPretplataStavka.create({data:{...terms,pretplata_id:sub.id,usluga:'SEP_NOCNI',ukljucena:true,kvota:2}});
};
