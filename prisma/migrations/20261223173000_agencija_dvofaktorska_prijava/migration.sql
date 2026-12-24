BEGIN;
-- Existing platform accounts keep their factor and have no agency.
ALTER TABLE korisnik_2fa ADD COLUMN agencija_id UUID
  REFERENCES agencije(id) ON UPDATE CASCADE ON DELETE RESTRICT;
CREATE INDEX korisnik_2fa_agencija_id_idx ON korisnik_2fa(agencija_id);

-- Suspension must also revoke second-step challenges and remembered browsers.
-- Keep active factors so that reactivation still requires the phone.
CREATE FUNCTION opozovi_2fa_povjerenje_agencije() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM provjere_prijave p USING korisnik_2fa f
    WHERE p.korisnik_id = f.korisnik_id AND f.agencija_id = NEW.id;
  DELETE FROM pouzdani_uredjaji u USING korisnik_2fa f
    WHERE u.korisnik_id = f.korisnik_id AND f.agencija_id = NEW.id;
  DELETE FROM korisnik_2fa WHERE agencija_id = NEW.id AND aktivirano_at IS NULL;
  RETURN NEW;
END;
$$;
CREATE TRIGGER opozovi_2fa_povjerenje_agencije AFTER UPDATE ON agencije
FOR EACH ROW WHEN (OLD.aktivan IS DISTINCT FROM NEW.aktivan OR OLD.is_deleted IS DISTINCT FROM NEW.is_deleted)
EXECUTE FUNCTION opozovi_2fa_povjerenje_agencije();
COMMIT;
