BEGIN;

-- Nova ponuda ima zaseban ID. Postojeći ugovori ostaju na prvobitnom paketu.
ALTER TABLE pretplata_paketi
  ADD COLUMN primjena_od date NOT NULL DEFAULT ((CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Podgorica')::date),
  ADD COLUMN agencija_id uuid REFERENCES agencije(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  DROP CONSTRAINT pretplata_paketi_sifra_key,
  ADD UNIQUE(sifra, primjena_od);
CREATE INDEX pretplata_paketi_agencija_id_idx ON pretplata_paketi(agencija_id);

COMMIT;
