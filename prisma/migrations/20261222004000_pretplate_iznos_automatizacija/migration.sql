-- PostgreSQL 16: zamjena izraza generisane kolone u jednoj naredbi.
-- Neograničeni dodatak ima jednu paušalnu cijenu za period.
ALTER TABLE agencija_pretplata_stavke
  DROP COLUMN iznos_za_naplatu,
  ADD COLUMN iznos_za_naplatu DECIMAL(14,2) GENERATED ALWAYS AS (
    CASE
      WHEN vrsta <> 'REDOVNA' OR NOT ukljucena THEN 0
      WHEN usluga IN ('DODATNO_SEP_NOCNI', 'DODATNO_AUTO_IZVODI',
                      'DODATNO_AUTO_DOKUMENTACIJA', 'DODATNO_ONEDRIVE')
        THEN ugovorena_cijena * COALESCE(kvota, 1)
      ELSE ugovorena_cijena
    END
  ) STORED NOT NULL;
