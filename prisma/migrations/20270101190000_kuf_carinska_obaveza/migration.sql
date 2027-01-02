-- NULL čuva zatečene račune i ranije šeme, bez promjene njihovog knjiženja.
ALTER TABLE kuf_entries
  ADD COLUMN carinska_obaveza text,
  ADD COLUMN spediter_id uuid,
  ADD CONSTRAINT kuf_entries_carinska_obaveza_check CHECK (
    (carinska_obaveza IS NULL AND spediter_id IS NULL)
    OR (carinska_obaveza IS NOT NULL AND is_import AND vat_transaction_type = 'IMPORT'
      AND posting_mode = 'KUF_RULES' AND (
        (carinska_obaveza = 'CARINA' AND spediter_id IS NULL)
        OR (carinska_obaveza = 'SPEDITER' AND spediter_id IS NOT NULL AND spediter_id <> dobavljac_id)
      ))
  ),
  ADD CONSTRAINT kuf_entries_firma_id_spediter_id_fkey
    FOREIGN KEY (firma_id, spediter_id) REFERENCES firma_komitent(firma_id, komitent_id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE INDEX kuf_entries_firma_id_spediter_id_idx ON kuf_entries(firma_id, spediter_id);
