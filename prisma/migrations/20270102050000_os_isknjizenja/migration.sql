BEGIN;
INSERT INTO vrste_naloga (sifra,naziv,opis,sistemska,prefiks,aktivan,updated_at)
VALUES ('ASSET_DISPOSAL','Prodaja i rashodovanje osnovnih sredstava','Isknjiženja i korekcije prodaje',true,'OS',true,now());

ALTER TABLE os_obracuni DROP CONSTRAINT os_obracuni_firma_id_poslovna_godina_id_period_od_period_do_key,
 ADD COLUMN obuhvat text NOT NULL DEFAULT '',
 ADD CONSTRAINT os_obracun_period_obuhvat UNIQUE(firma_id,poslovna_godina_id,period_od,period_do,obuhvat);

CREATE TABLE os_isknjizenja (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 agencija_id uuid NOT NULL REFERENCES agencije(id),
 firma_id uuid NOT NULL REFERENCES firme(id),
 poslovna_godina_id uuid NOT NULL REFERENCES poslovne_godine(id),
 kif_entry_id uuid REFERENCES kif_entries(id),
 nalog_id uuid NOT NULL REFERENCES nalozi(id),
 datum date NOT NULL, direktno boolean NOT NULL DEFAULT false,
 snapshot jsonb NOT NULL, prilog bytea, created_at timestamp(3) NOT NULL DEFAULT now(), created_by uuid NOT NULL,
 ponisteno_at timestamp(3), ponistio uuid, storno_id uuid REFERENCES nalozi(id)
);
CREATE UNIQUE INDEX os_jedna_prodaja_racuna ON os_isknjizenja(kif_entry_id) WHERE ponisteno_at IS NULL;
CREATE INDEX os_isknjizenja_firma_idx ON os_isknjizenja(firma_id,poslovna_godina_id);
ALTER TABLE os_promjene ADD COLUMN isknjizenje_id uuid REFERENCES os_isknjizenja(id);
CREATE UNIQUE INDEX os_jedno_isknjizenje_sredstva ON os_promjene(sredstvo_id)
 WHERE isknjizenje_id IS NOT NULL AND status='CONFIRMED' AND NOT is_deleted;
COMMIT;
