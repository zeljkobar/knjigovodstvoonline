-- A mapped folder or shared mailbox alone does not allocate a subscription seat.
CREATE TABLE firma_automatizacije (
  agencija_id UUID NOT NULL,
  firma_id UUID NOT NULL,
  usluga TEXT NOT NULL CHECK (usluga IN ('SEP_NOCNI', 'AUTO_IZVODI', 'AUTO_DOKUMENTACIJA', 'ONEDRIVE')),
  ukljucena BOOLEAN NOT NULL DEFAULT FALSE,
  ukljuceno_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP(3) NOT NULL,
  PRIMARY KEY (firma_id, usluga),
  FOREIGN KEY (agencija_id, firma_id) REFERENCES firme(agencija_id, id)
    ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX firma_automatizacije_kvota_idx
  ON firma_automatizacije(agencija_id, usluga, ukljucena, ukljuceno_at);
