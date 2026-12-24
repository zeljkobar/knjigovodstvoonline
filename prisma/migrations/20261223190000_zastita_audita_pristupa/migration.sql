BEGIN;
-- Company purge and transfer still operate on the company's own audit rows.
CREATE FUNCTION cuvaj_audit_pristupa() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Zabranjena izmjena istorije pristupa i administracije.';
END $$;
CREATE TRIGGER cuvaj_audit_pristupa BEFORE UPDATE OR DELETE ON audit_log
FOR EACH ROW WHEN (OLD.firma_id IS NULL AND (OLD.modul = 'auth' OR OLD.modul LIKE 'admin.%'))
EXECUTE FUNCTION cuvaj_audit_pristupa();
COMMIT;
