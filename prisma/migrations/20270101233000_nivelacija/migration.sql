ALTER TABLE nivelacije_cijena
  ALTER COLUMN magacin_id DROP NOT NULL,
  ADD COLUMN zbirna jsonb,
  ADD COLUMN vrsta text NOT NULL DEFAULT 'RETAIL',
  ADD CONSTRAINT nivelacija_vrsta CHECK (
    (vrsta IN ('RETAIL','WHOLESALE') AND magacin_id IS NOT NULL AND zbirna IS NULL)
    OR (vrsta = 'FINANCIAL' AND magacin_id IS NULL AND poslovna_jedinica_id IS NULL
        AND zbirna IS NOT NULL AND jsonb_typeof(zbirna)='array')
  );
ALTER TABLE stavke_nivelacije_cijena
  ADD COLUMN snimak_cijena jsonb,
  ADD COLUMN samo_cjenovnik boolean NOT NULL DEFAULT false,
  DROP CONSTRAINT stavke_nivelacije_cijena_kolicina_check,
  DROP CONSTRAINT stavke_nivelacije_cijena_stara_cijena_check,
  ADD CONSTRAINT nivelacija_kolicina CHECK (knjigovodstvena_kolicina > 0 OR (samo_cjenovnik AND knjigovodstvena_kolicina = 0)),
  ADD CONSTRAINT nivelacija_stara_cijena CHECK (stara_prodajna_cijena_sa_pdv > 0 OR (samo_cjenovnik AND stara_prodajna_cijena_sa_pdv = 0));
