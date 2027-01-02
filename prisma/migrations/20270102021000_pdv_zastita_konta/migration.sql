-- Closing entries and KIF/KUF links remain protected by pdv_guard_record.
-- Settlement payments use the same effective plan as the posting service.
CREATE OR REPLACE FUNCTION pdv_account_protected(f uuid, a uuid)
RETURNS boolean LANGUAGE sql STABLE AS $$
 WITH account AS (
   SELECT k.plan_id,k.sifra,c.agencija_id
   FROM firma_konta k JOIN firme c ON c.id=k.firma_id
   WHERE k.id=a AND k.firma_id=f
 ), effective AS (
   SELECT DISTINCT ON (s.kljuc) s.kljuc,s.vrijednost
   FROM seme_knjizenja s JOIN account k ON k.plan_id=s.plan_id
   WHERE (s.agencija_id IS NULL OR s.agencija_id=k.agencija_id)
     AND (s.firma_id IS NULL OR s.firma_id=f)
     AND (s.kljuc IN ('@active','PDV.VAT_CREDIT','PDV.VAT_PAYABLE')
          OR s.kljuc LIKE 'PDV.%' OR s.kljuc LIKE 'VAT.%' OR s.kljuc LIKE 'ADVANCE_INVOICE.vat.%'
          OR s.kljuc LIKE 'STOCK_COUNT.STOCK_COUNT_VAT_%' OR s.kljuc LIKE 'WRITE_OFF.WRITE_OFF_VAT_%')
   ORDER BY s.kljuc, s.firma_id NULLS LAST, s.agencija_id NULLS LAST
 ), legacy AS (
   SELECT q.polje_sifra IN ('VAT_PAYABLE','VAT_CREDIT') AS settlement
   FROM pdv_podesavanja_pravila q JOIN pdv_podesavanja p ON p.id=q.pdv_podesavanja_id
   WHERE p.firma_id=f AND q.konto_id=a
 )
 SELECT COALESCE((SELECT CASE
   WHEN EXISTS (SELECT 1 FROM effective WHERE kljuc='@active' AND vrijednost='1') THEN
     EXISTS (SELECT 1 FROM effective WHERE kljuc NOT IN ('@active','PDV.kind','PDV.VAT_CREDIT','PDV.VAT_PAYABLE')
             AND vrijednost=k.sifra)
     OR (left(k.sifra,2) IN ('27','47') AND k.sifra NOT IN (
       COALESCE((SELECT vrijednost FROM effective WHERE kljuc='PDV.VAT_CREDIT'),'4790'),
       COALESCE((SELECT vrijednost FROM effective WHERE kljuc='PDV.VAT_PAYABLE'),'4790')))
   ELSE EXISTS (SELECT 1 FROM legacy WHERE NOT settlement)
     OR (left(k.sifra,2) IN ('27','47') AND NOT EXISTS (SELECT 1 FROM legacy WHERE settlement))
   END FROM account k), true);
$$;
