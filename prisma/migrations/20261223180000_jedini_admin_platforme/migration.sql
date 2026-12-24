BEGIN;
LOCK TABLE korisnici, korisnik_2fa IN SHARE ROW EXCLUSIVE MODE;

-- Never choose between multiple owners or silently discard a disabled owner.
CREATE UNIQUE INDEX korisnici_jedini_admin ON korisnici (rola) WHERE rola = 'admin';
ALTER TABLE korisnici ADD CONSTRAINT korisnici_admin_platforme CHECK (
  rola <> 'admin' OR (agencija_id IS NULL AND aktivan AND NOT is_deleted AND deleted_at IS NULL)
);
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM korisnici k WHERE k.rola = 'admin' AND NOT EXISTS (
      SELECT 1 FROM korisnik_2fa f WHERE f.korisnik_id = k.id
        AND f.aktivirano_at IS NOT NULL AND f.agencija_id IS NULL
    )
  ) THEN
    RAISE EXCEPTION 'Prije zaključavanja administrator mora imati aktivnu 2FA.';
  END IF;
END $$;

-- On a fresh database only the table owner can provision the initial row.
-- Its identity is permanent. The partial index arbitrates concurrent inserts.
CREATE FUNCTION cuvaj_admina_platforme() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.rola = 'admin' AND current_user <> pg_get_userbyid((SELECT relowner FROM pg_class WHERE oid = TG_RELID)) THEN
      RAISE EXCEPTION 'Samo vlasnik tabele može inicijalizovati administratora.';
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.rola = 'admin' THEN RAISE EXCEPTION 'Zabranjeno brisanje administratora.'; END IF;
    RETURN OLD;
  ELSIF (NEW.rola = 'admin' OR OLD.rola = 'admin') AND
    (NEW.id, NEW.rola, NEW.korisnicko_ime, NEW.email, NEW.agencija_id, NEW.aktivan, NEW.is_deleted, NEW.deleted_at)
    IS DISTINCT FROM
    (OLD.id, OLD.rola, OLD.korisnicko_ime, OLD.email, OLD.agencija_id, OLD.aktivan, OLD.is_deleted, OLD.deleted_at)
  THEN
    RAISE EXCEPTION 'Zabranjena promjena identiteta ili uloge administratora.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER cuvaj_admina_platforme BEFORE INSERT OR UPDATE OR DELETE ON korisnici
FOR EACH ROW EXECUTE FUNCTION cuvaj_admina_platforme();

-- Code consumption and replacement of recovery codes remain possible.
CREATE FUNCTION cuvaj_admin_2fa() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.korisnici WHERE id = OLD.korisnik_id AND rola = 'admin') THEN
    IF TG_OP = 'DELETE' OR
       (NEW.korisnik_id, NEW.agencija_id, NEW.aktivirano_at, NEW.tajna_sifrovana)
       IS DISTINCT FROM (OLD.korisnik_id, OLD.agencija_id, OLD.aktivirano_at, OLD.tajna_sifrovana)
       OR NEW.zadnji_korak < OLD.zadnji_korak THEN
      RAISE EXCEPTION 'Zabranjena izmjena zaštite administratora.';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER cuvaj_admin_2fa BEFORE UPDATE OR DELETE ON korisnik_2fa
FOR EACH ROW WHEN (OLD.aktivirano_at IS NOT NULL) EXECUTE FUNCTION cuvaj_admin_2fa();

CREATE FUNCTION cuvaj_admin_truncate() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Zabranjeno pražnjenje tabela identiteta.';
END $$;
CREATE TRIGGER cuvaj_admin_truncate BEFORE TRUNCATE ON korisnici
FOR EACH STATEMENT EXECUTE FUNCTION cuvaj_admin_truncate();
CREATE TRIGGER cuvaj_admin_truncate BEFORE TRUNCATE ON korisnik_2fa
FOR EACH STATEMENT EXECUTE FUNCTION cuvaj_admin_truncate();

DELETE FROM pouzdani_uredjaji p USING korisnici k WHERE p.korisnik_id = k.id AND k.rola = 'admin';
COMMIT;
