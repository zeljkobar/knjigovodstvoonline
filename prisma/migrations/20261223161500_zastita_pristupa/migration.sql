BEGIN;

CREATE TABLE korisnicke_sesije (
  token_hash TEXT PRIMARY KEY,
  korisnik_id UUID NOT NULL REFERENCES korisnici(id) ON DELETE CASCADE ON UPDATE CASCADE,
  expires_at TIMESTAMP(3) NOT NULL
);
CREATE INDEX korisnicke_sesije_korisnik_id_idx ON korisnicke_sesije(korisnik_id);
CREATE INDEX korisnicke_sesije_expires_at_idx ON korisnicke_sesije(expires_at);
CREATE INDEX pozivnice_korisnik_id_created_at_idx ON pozivnice(korisnik_id, created_at);

CREATE TABLE pokusaji_prijave (
  kljuc TEXT PRIMARY KEY,
  broj INTEGER NOT NULL,
  expires_at TIMESTAMP(3) NOT NULL
);
CREATE INDEX pokusaji_prijave_expires_at_idx ON pokusaji_prijave(expires_at);

-- Applies to all identity changes, including agency transfers and administrative resets.
CREATE FUNCTION opozovi_pristup_korisnika() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM korisnicke_sesije WHERE korisnik_id = NEW.id;
  UPDATE pozivnice SET expires_at = timezone('UTC', clock_timestamp())
    WHERE korisnik_id = NEW.id AND iskorisceno_at IS NULL
      AND expires_at > timezone('UTC', clock_timestamp());
  RETURN NEW;
END;
$$;
CREATE TRIGGER opozovi_pristup_korisnika AFTER UPDATE ON korisnici
FOR EACH ROW WHEN (
  (OLD.lozinka_hash, OLD.aktivan, OLD.is_deleted, OLD.rola, OLD.agencija_id, OLD.email, OLD.korisnicko_ime)
  IS DISTINCT FROM
  (NEW.lozinka_hash, NEW.aktivan, NEW.is_deleted, NEW.rola, NEW.agencija_id, NEW.email, NEW.korisnicko_ime)
) EXECUTE FUNCTION opozovi_pristup_korisnika();

CREATE FUNCTION opozovi_pristup_agencije() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM korisnicke_sesije s USING korisnici k
    WHERE s.korisnik_id = k.id AND k.agencija_id = NEW.id;
  UPDATE pozivnice p SET expires_at = timezone('UTC', clock_timestamp())
    FROM korisnici k WHERE p.korisnik_id = k.id AND k.agencija_id = NEW.id
      AND p.iskorisceno_at IS NULL AND p.expires_at > timezone('UTC', clock_timestamp());
  RETURN NEW;
END;
$$;
CREATE TRIGGER opozovi_pristup_agencije AFTER UPDATE ON agencije
FOR EACH ROW WHEN (OLD.aktivan IS DISTINCT FROM NEW.aktivan OR OLD.is_deleted IS DISTINCT FROM NEW.is_deleted)
EXECUTE FUNCTION opozovi_pristup_agencije();

COMMIT;
