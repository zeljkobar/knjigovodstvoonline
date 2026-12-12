-- Datirana kvalifikacija radnog mjesta i auditirana mjesečna kontrola minimalca.
-- Postojeće tabele; nema novih FK niti izmjene ranijih rezultata.
ALTER TABLE radna_mjesta ADD COLUMN kvalifikacije JSONB NOT NULL DEFAULT '[]';
ALTER TABLE radna_mjesta ADD CONSTRAINT radna_mjesta_kvalifikacije_array CHECK (jsonb_typeof(kvalifikacije) = 'array');
ALTER TABLE plate_obracun_radnici ADD COLUMN minimalac_podaci JSONB;
ALTER TABLE plate_obracun_radnici ADD COLUMN minimalac_kontrola JSONB;
