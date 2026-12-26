BEGIN;
ALTER TABLE sep_automatika_podesavanja ADD COLUMN office_bez_naloga BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE sep_automatika_obrade
  ADD COLUMN sljedeci_pokusaj TIMESTAMP(3),
  ADD COLUMN rucno BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN obavjestenje TEXT,
  ADD COLUMN mail_pokusaji INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN mail_nakon TIMESTAMP(3),
  ADD CONSTRAINT sep_obavjestenje_status CHECK (obavjestenje IN ('READY','SENT','FAILED','NO_EMAIL')),
  ADD CONSTRAINT sep_cekanje CHECK (sljedeci_pokusaj IS NULL OR (status='PENDING' AND NOT rucno));
COMMIT;
