-- Null disables transfer. Validate type, company and agency together on save and on each transfer.
ALTER TABLE firme
  ADD COLUMN fiskalno_auto_knjizenje BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN fiskalni_kif_vrsta_id UUID;
