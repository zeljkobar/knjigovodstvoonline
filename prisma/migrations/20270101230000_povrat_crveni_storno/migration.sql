BEGIN;
ALTER TABLE povrati_dobavljacu ADD COLUMN korekcija_carine jsonb, ADD COLUMN snimak_lagera jsonb;

-- Preserve the original positive-rate constraint for all regular KUF entries.
ALTER TABLE kuf_entries DROP CONSTRAINT kuf_entries_check;
ALTER TABLE kuf_entries ADD CONSTRAINT kuf_carinski_pdv_stope CHECK (
 CASE WHEN source_type='SUPPLIER_RETURN' AND is_import THEN
   posting_mode='SOURCE_DOCUMENT' AND source_id IS NOT NULL AND vat_transaction_type='IMPORT'
   AND customs_vat_amount <= 0 AND carinski_pdv_7 <= 0 AND carinski_pdv_15 <= 0
   AND carinski_pdv_7 + carinski_pdv_15 >= customs_vat_amount
 ELSE carinski_pdv_7 >= 0 AND carinski_pdv_15 >= 0 AND
   (carinski_pdv_7 + carinski_pdv_15 = 0 OR
    (is_import AND carinski_pdv_7 + carinski_pdv_15 <= customs_vat_amount)) END
);
-- Direction is fixed by purpose in the legacy settings editor.
UPDATE firma_podrazumijevana_konta SET smjer=CASE WHEN namjena IN ('RETURN_SUPPLIER','RETURN_MARGIN','RETURN_INCLUDED_VAT') THEN 'P' ELSE 'D' END
WHERE dokument_tip='SUPPLIER_RETURN' AND namjena IN ('RETURN_SUPPLIER','RETURN_MARGIN','RETURN_INCLUDED_VAT','RETURN_INPUT_VAT','RETURN_INVENTORY');
COMMIT;
