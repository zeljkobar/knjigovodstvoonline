BEGIN;
CREATE TABLE seme_knjizenja (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 plan_id integer NOT NULL REFERENCES kontni_planovi(id) ON UPDATE CASCADE,
 agencija_id uuid REFERENCES agencije(id) ON UPDATE CASCADE ON DELETE RESTRICT,
 firma_id uuid,
 kljuc text NOT NULL CHECK (length(kljuc) BETWEEN 1 AND 150),
 vrijednost text NOT NULL CHECK (length(vrijednost) BETWEEN 1 AND 150),
 updated_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK (firma_id IS NULL OR agencija_id IS NOT NULL),
 CHECK (kljuc <> '@active' OR agencija_id IS NULL),
 FOREIGN KEY (agencija_id,firma_id) REFERENCES firme(agencija_id,id) ON UPDATE CASCADE ON DELETE RESTRICT
);
CREATE UNIQUE INDEX seme_knjizenja_opseg ON seme_knjizenja
 (plan_id,coalesce(agencija_id::text,''),coalesce(firma_id::text,''),kljuc);
CREATE INDEX seme_knjizenja_firma_id_idx ON seme_knjizenja(firma_id);

ALTER TABLE artikli ADD COLUMN proizvod boolean NOT NULL DEFAULT false,
 ADD COLUMN oslobodjeno boolean NOT NULL DEFAULT false, ADD CHECK (NOT (proizvod AND usluga));
ALTER TABLE stavke_izlaznih_faktura ADD COLUMN proizvod boolean NOT NULL DEFAULT false,
 ADD COLUMN oslobodjeno boolean NOT NULL DEFAULT false, ADD CHECK (NOT (proizvod AND usluga));
ALTER TABLE kif_entries ADD COLUMN oslobodjeno boolean NOT NULL DEFAULT false;
ALTER TABLE kuf_entries ADD COLUMN carinski_pdv_7 decimal(14,2) NOT NULL DEFAULT 0,
 ADD COLUMN carinski_pdv_15 decimal(14,2) NOT NULL DEFAULT 0,
 ADD CHECK (carinski_pdv_7 >= 0 AND carinski_pdv_15 >= 0 AND
  (carinski_pdv_7 + carinski_pdv_15 = 0 OR
    (is_import AND carinski_pdv_7 + carinski_pdv_15 <= customs_vat_amount)));
COMMIT;
