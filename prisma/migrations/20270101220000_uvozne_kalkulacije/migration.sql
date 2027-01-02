BEGIN;
INSERT INTO vrste_naloga(sifra,naziv,opis,sistemska,prefiks,aktivan,updated_at)
VALUES ('IMPORT_CALCULATION','Uvozna kalkulacija','Uvoz robe po carinskoj deklaraciji',true,'UK',true,now());

-- Keep the declaration, original currency invoices and allocation inputs together.
-- Ledger and stock amounts remain relational, in EUR.
ALTER TABLE kalkulacije ADD COLUMN uvoz jsonb;
CREATE UNIQUE INDEX kalkulacije_aktivna_jci ON kalkulacije
 (firma_id, poslovna_godina_id, upper(btrim(uvoz->>'jci')))
 WHERE tip='IMPORT' AND NOT is_deleted;
ALTER TABLE kuf_entries DROP CONSTRAINT kuf_entries_carinska_obaveza_check;
ALTER TABLE kuf_entries ADD CONSTRAINT kuf_entries_carinska_obaveza_check CHECK (
  (carinska_obaveza IS NULL AND spediter_id IS NULL)
  OR (carinska_obaveza IS NOT NULL AND is_import AND vat_transaction_type = 'IMPORT'
    AND (posting_mode = 'KUF_RULES' OR (source_type='CALCULATION' AND posting_mode='SOURCE_DOCUMENT' AND source_id IS NOT NULL))
    AND ((carinska_obaveza = 'CARINA' AND spediter_id IS NULL)
      OR (carinska_obaveza = 'SPEDITER' AND spediter_id IS NOT NULL AND spediter_id <> dobavljac_id)))
);
COMMIT;
