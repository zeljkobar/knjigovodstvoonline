BEGIN;
ALTER TABLE firma_mail_podesavanja ADD COLUMN prijem_dokumenata BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN dokumenti_od DATE;
ALTER TABLE firma_mail_podesavanja ADD CONSTRAINT firma_mail_dokumenti_od_check
  CHECK (NOT prijem_dokumenata OR (dokumenti_od IS NOT NULL AND folder IS NOT NULL AND upper(folder) <> 'INBOX'));
ALTER TABLE primljeni_dokumenti ADD COLUMN mail_kljuc TEXT, ADD COLUMN mail_podaci JSONB;
ALTER TABLE primljeni_dokumenti DROP CONSTRAINT primljeni_dokumenti_izvor_check;
ALTER TABLE primljeni_dokumenti ADD CONSTRAINT primljeni_dokumenti_izvor_check CHECK (izvor IN ('PORTAL','ONEDRIVE','MAIL'));
CREATE UNIQUE INDEX primljeni_dokumenti_mail_kljuc_key ON primljeni_dokumenti(mail_kljuc);
CREATE TABLE mail_dokument_prijemi (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 agencija_id UUID NOT NULL REFERENCES agencije(id),
 firma_id UUID NOT NULL REFERENCES firme(id),
 poslovna_godina_id UUID REFERENCES poslovne_godine(id),
 mail_nalog_id UUID NOT NULL,
 poruka_kljuc TEXT NOT NULL,
 podaci JSONB,
 status TEXT NOT NULL CHECK (status IN ('DONE','RETRY')),
 greska TEXT,
 primljeno INTEGER NOT NULL DEFAULT 0,
 izvodi INTEGER NOT NULL DEFAULT 0,
 preskoceno INTEGER NOT NULL DEFAULT 0,
 created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_by UUID NOT NULL,
 UNIQUE(firma_id,poruka_kljuc)
);
CREATE INDEX mail_dokument_prijemi_agencija_id_firma_id_status_updated_at_idx
 ON mail_dokument_prijemi(agencija_id,firma_id,status,updated_at);
COMMIT;
