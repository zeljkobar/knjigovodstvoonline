BEGIN;
-- The audit record is the immutable source. No addresses, codes or message bodies.
CREATE TABLE admin_obavjestenja (
  audit_id UUID PRIMARY KEY REFERENCES audit_log(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  status TEXT NOT NULL CHECK (status IN ('PREGLED','CEKA','SLANJE','POSLATO','GRESKA')),
  primalac_hash TEXT,
  pokusaji INT NOT NULL DEFAULT 0 CHECK (pokusaji >= 0),
  naredni_pokusaj TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  poslato_at TIMESTAMP(3),
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ((status = 'PREGLED') = (primalac_hash IS NULL)),
  CHECK ((status = 'POSLATO') = (poslato_at IS NOT NULL))
);
CREATE INDEX admin_obavjestenja_status_naredni_pokusaj_idx ON admin_obavjestenja(status, naredni_pokusaj);
CREATE INDEX admin_obavjestenja_created_at_idx ON admin_obavjestenja(created_at);
COMMIT;
