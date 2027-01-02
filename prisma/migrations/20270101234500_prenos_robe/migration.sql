BEGIN;
ALTER TABLE magacini ADD COLUMN konto_prenosa text;
ALTER TABLE prenosi_robe
  ALTER COLUMN izvorni_magacin_id DROP NOT NULL,
  ALTER COLUMN odredisni_magacin_id DROP NOT NULL,
  ADD COLUMN zbirni jsonb,
  ADD COLUMN snimak jsonb,
  ADD CONSTRAINT prenos_vrsta CHECK (
   (zbirni IS NULL AND izvorni_magacin_id IS NOT NULL AND odredisni_magacin_id IS NOT NULL)
    OR (zbirni IS NOT NULL AND jsonb_typeof(zbirni)='object' AND zbirni ? 'smjer'
     AND zbirni->>'smjer' IN ('VP_MP','MP_VP') AND izvorni_magacin_id IS NULL AND odredisni_magacin_id IS NULL
     AND izvorna_poslovna_jedinica_id IS NULL AND odredisna_poslovna_jedinica_id IS NULL)
  );
ALTER TABLE stavke_prenosa_robe ADD COLUMN obracun jsonb;
COMMIT;
