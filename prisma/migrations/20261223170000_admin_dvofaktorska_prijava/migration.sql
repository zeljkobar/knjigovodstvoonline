BEGIN;
CREATE TABLE korisnik_2fa (
  korisnik_id UUID PRIMARY KEY REFERENCES korisnici(id) ON DELETE CASCADE ON UPDATE CASCADE,
  tajna_sifrovana TEXT NOT NULL,
  aktivirano_at TIMESTAMP(3),
  priprema_sesija TEXT,
  priprema_istice_at TIMESTAMP(3),
  zadnji_korak INTEGER,
  rezervni_kodovi TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  CHECK ((aktivirano_at IS NULL AND priprema_sesija IS NOT NULL AND priprema_istice_at IS NOT NULL AND zadnji_korak IS NULL)
      OR (aktivirano_at IS NOT NULL AND priprema_sesija IS NULL AND priprema_istice_at IS NULL AND zadnji_korak IS NOT NULL))
);

CREATE TABLE provjere_prijave (
  token_hash TEXT PRIMARY KEY,
  korisnik_id UUID NOT NULL REFERENCES korisnik_2fa(korisnik_id) ON DELETE CASCADE ON UPDATE CASCADE,
  expires_at TIMESTAMP(3) NOT NULL
);
CREATE INDEX provjere_prijave_korisnik_id_idx ON provjere_prijave(korisnik_id);

CREATE TABLE pouzdani_uredjaji (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  korisnik_id UUID NOT NULL REFERENCES korisnik_2fa(korisnik_id) ON DELETE CASCADE ON UPDATE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  opis TEXT NOT NULL,
  expires_at TIMESTAMP(3) NOT NULL
);
CREATE INDEX pouzdani_uredjaji_korisnik_id_idx ON pouzdani_uredjaji(korisnik_id);

ALTER TABLE korisnicke_sesije ADD COLUMN id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  ADD COLUMN opis TEXT NOT NULL DEFAULT 'Preglednik';

-- Keep the enrolled factor through a password reset, but revoke all shortcuts.
CREATE FUNCTION opozovi_2fa_povjerenje() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM provjere_prijave WHERE korisnik_id = NEW.id;
  DELETE FROM pouzdani_uredjaji WHERE korisnik_id = NEW.id;
  DELETE FROM korisnik_2fa WHERE korisnik_id = NEW.id AND aktivirano_at IS NULL;
  RETURN NEW;
END;
$$;
CREATE TRIGGER opozovi_2fa_povjerenje AFTER UPDATE ON korisnici FOR EACH ROW WHEN (
  (OLD.lozinka_hash, OLD.aktivan, OLD.is_deleted, OLD.rola, OLD.agencija_id, OLD.email, OLD.korisnicko_ime)
  IS DISTINCT FROM
  (NEW.lozinka_hash, NEW.aktivan, NEW.is_deleted, NEW.rola, NEW.agencija_id, NEW.email, NEW.korisnicko_ime)
) EXECUTE FUNCTION opozovi_2fa_povjerenje();
COMMIT;
