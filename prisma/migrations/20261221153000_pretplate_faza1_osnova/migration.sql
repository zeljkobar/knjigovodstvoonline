BEGIN;

-- btree_gist je uveden migracijom 20260928150000_os_obracuni.
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TYPE "VrstaPretplate" AS ENUM ('REDOVNA', 'PROBNA', 'GRATIS_PRIVREMENO', 'GRATIS_TRAJNO');
CREATE TYPE "PeriodPretplate" AS ENUM ('MJESECNI', 'TROMJESECNI', 'POLUGODISNJI', 'GODISNJI', 'SEZONSKI');
CREATE TYPE "PlatilacLicence" AS ENUM ('FIRMA', 'AGENCIJA');

-- Ne pogađati cijene, pakete ili prava starih ugovora. Kod konflikta tražiti
-- sređivanje izvornih perioda prije ponovne primjene, bez brisanja istorije.
LOCK TABLE agencija_pretplate IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF EXISTS (SELECT FROM agencija_pretplate WHERE pocinje_at > istice_at OR max_firmi < 0 OR max_korisnika < 0)
    OR EXISTS (
      SELECT FROM agencija_pretplate a JOIN agencija_pretplate b
        ON a.agencija_id = b.agencija_id AND a.id < b.id
       AND a.pocinje_at <= b.istice_at AND b.pocinje_at <= a.istice_at
       AND a.status <> 'PONISTENA' AND b.status <> 'PONISTENA'
    ) THEN
    RAISE EXCEPTION 'Provjeriti datume, kvote i preklapanja postojećih pretplata prije migracije.';
  END IF;
END $$;

CREATE TABLE pretplata_paketi (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sifra TEXT NOT NULL UNIQUE CHECK (btrim(sifra) <> ''),
  naziv TEXT NOT NULL CHECK (btrim(naziv) <> ''),
  aktivan BOOLEAN NOT NULL DEFAULT true,
  mjesecna_cijena DECIMAL(14,2) NOT NULL CHECK (mjesecna_cijena >= 0),
  godisnja_cijena DECIMAL(14,2) NOT NULL CHECK (godisnja_cijena >= 0),
  cijene_sa_pdv BOOLEAN NOT NULL DEFAULT false,
  max_firmi INTEGER CHECK (max_firmi >= 0),
  max_korisnika INTEGER CHECK (max_korisnika >= 0),
  napomena TEXT,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by UUID NOT NULL,
  updated_at TIMESTAMP(3) NOT NULL,
  updated_by UUID
);

CREATE TABLE pretplata_paket_stavke (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  paket_id UUID NOT NULL REFERENCES pretplata_paketi(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  usluga TEXT NOT NULL CHECK (usluga = btrim(usluga) AND usluga <> ''),
  ukljucena BOOLEAN NOT NULL DEFAULT true,
  kvota INTEGER CHECK (kvota >= 0),
  CHECK (ukljucena OR kvota IS NOT DISTINCT FROM 0),
  mjesecna_cijena DECIMAL(14,2) NOT NULL CHECK (mjesecna_cijena >= 0),
  godisnja_cijena DECIMAL(14,2) CHECK (godisnja_cijena >= 0),
  cijene_sa_pdv BOOLEAN NOT NULL DEFAULT false,
  napomena TEXT,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by UUID NOT NULL,
  updated_at TIMESTAMP(3) NOT NULL,
  updated_by UUID,
  UNIQUE (paket_id, usluga)
);

-- paket je ugovoreni naziv. NULL u novim poljima označava raniji ugovor
-- čije uslove treba pojedinačno uskladiti. Takav ugovor nije automatski GRATIS.
ALTER TABLE agencija_pretplate
  ALTER COLUMN istice_at DROP NOT NULL,
  ADD COLUMN paket_id UUID REFERENCES pretplata_paketi(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD COLUMN vrsta "VrstaPretplate",
  ADD COLUMN period "PeriodPretplate",
  ADD COLUMN redovna_cijena DECIMAL(14,2) CHECK (redovna_cijena >= 0),
  ADD COLUMN ugovorena_cijena DECIMAL(14,2) CHECK (ugovorena_cijena >= 0),
  ADD COLUMN iznos_za_naplatu DECIMAL(14,2) GENERATED ALWAYS AS
    (CASE WHEN vrsta = 'REDOVNA' OR vrsta IS NULL THEN ugovorena_cijena ELSE 0 END) STORED,
  ADD COLUMN cijene_sa_pdv BOOLEAN,
  ADD COLUMN samo_pregled BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT pretplata_limiti CHECK (max_firmi >= 0 AND max_korisnika >= 0),
  ADD CONSTRAINT pretplata_potpuni_uslovi CHECK (
    num_nonnulls(paket_id, vrsta, period, redovna_cijena, ugovorena_cijena, cijene_sa_pdv) IN (0, 6)
  ),
  ADD CONSTRAINT pretplata_datumi CHECK (
    (istice_at IS NULL) = (vrsta IS NOT DISTINCT FROM 'GRATIS_TRAJNO')
    AND (istice_at IS NULL OR istice_at >= pocinje_at)
  ),
  ADD CONSTRAINT pretplata_periodi EXCLUDE USING gist
    (agencija_id WITH =, daterange(pocinje_at, istice_at, '[]') WITH &&)
    WHERE (status <> 'PONISTENA');

CREATE UNIQUE INDEX agencija_pretplate_agencija_id_id_key ON agencija_pretplate(agencija_id, id);
CREATE INDEX agencija_pretplate_paket_id_idx ON agencija_pretplate(paket_id);
CREATE INDEX agencija_pretplate_istice_at_idx ON agencija_pretplate(istice_at);

CREATE TABLE agencija_pretplata_stavke (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agencija_id UUID NOT NULL,
  pretplata_id UUID NOT NULL,
  firma_id UUID REFERENCES firme(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (agencija_id, pretplata_id) REFERENCES agencija_pretplate(agencija_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  usluga TEXT NOT NULL CHECK (usluga = btrim(usluga) AND usluga <> ''),
  ukljucena BOOLEAN NOT NULL DEFAULT true,
  kvota INTEGER CHECK (kvota >= 0),
  CHECK (ukljucena OR kvota IS NOT DISTINCT FROM 0),
  vrsta "VrstaPretplate" NOT NULL,
  period "PeriodPretplate" NOT NULL,
  status TEXT NOT NULL DEFAULT 'AKTIVNA',
  samo_pregled BOOLEAN NOT NULL DEFAULT false,
  pocinje_at DATE NOT NULL,
  istice_at DATE,
  CHECK ((istice_at IS NULL) = (vrsta = 'GRATIS_TRAJNO') AND (istice_at IS NULL OR istice_at >= pocinje_at)),
  redovna_cijena DECIMAL(14,2) NOT NULL CHECK (redovna_cijena >= 0),
  ugovorena_cijena DECIMAL(14,2) NOT NULL CHECK (ugovorena_cijena >= 0),
  iznos_za_naplatu DECIMAL(14,2) GENERATED ALWAYS AS
    (CASE WHEN vrsta = 'REDOVNA' AND ukljucena THEN ugovorena_cijena ELSE 0 END) STORED NOT NULL,
  cijene_sa_pdv BOOLEAN NOT NULL DEFAULT false,
  napomena TEXT,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by UUID NOT NULL,
  updated_at TIMESTAMP(3) NOT NULL,
  updated_by UUID,
  -- Dvije posebne zabrane jer NULL za firmu označava uslov na nivou agencije.
  CONSTRAINT pretplata_stavka_agencija_periodi EXCLUDE USING gist
    (agencija_id WITH =, usluga WITH =, daterange(pocinje_at, istice_at, '[]') WITH &&)
    WHERE (firma_id IS NULL AND status <> 'PONISTENA'),
  CONSTRAINT pretplata_stavka_firma_periodi EXCLUDE USING gist
    (agencija_id WITH =, firma_id WITH =, usluga WITH =, daterange(pocinje_at, istice_at, '[]') WITH &&)
    WHERE (firma_id IS NOT NULL AND status <> 'PONISTENA')
);

CREATE INDEX agencija_pretplata_stavke_agencija_id_pretplata_id_idx ON agencija_pretplata_stavke(agencija_id, pretplata_id);
CREATE INDEX agencija_pretplata_stavke_firma_id_idx ON agencija_pretplata_stavke(firma_id);
CREATE INDEX agencija_pretplata_stavke_istice_at_idx ON agencija_pretplata_stavke(istice_at);

-- Agencija u obuhvatu firme prati prenos preko FK. Platilac ostaje na ugovoru.
CREATE TABLE firma_office_licence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agencija_id UUID NOT NULL,
  firma_id UUID NOT NULL,
  FOREIGN KEY (agencija_id, firma_id) REFERENCES firme(agencija_id, id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  platilac "PlatilacLicence" NOT NULL,
  platilac_agencija_id UUID REFERENCES agencije(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK ((platilac = 'AGENCIJA') = (platilac_agencija_id IS NOT NULL)),
  CHECK (vrsta <> 'PROBNA'),
  vrsta "VrstaPretplate" NOT NULL,
  period "PeriodPretplate" NOT NULL,
  status TEXT NOT NULL DEFAULT 'AKTIVNA',
  samo_pregled BOOLEAN NOT NULL DEFAULT false,
  pocinje_at DATE NOT NULL,
  istice_at DATE,
  CHECK ((istice_at IS NULL) = (vrsta = 'GRATIS_TRAJNO') AND (istice_at IS NULL OR istice_at >= pocinje_at)),
  redovna_cijena DECIMAL(14,2) NOT NULL CHECK (redovna_cijena >= 0),
  ugovorena_cijena DECIMAL(14,2) NOT NULL CHECK (ugovorena_cijena >= 0),
  iznos_za_naplatu DECIMAL(14,2) GENERATED ALWAYS AS
    (CASE WHEN vrsta = 'REDOVNA' THEN ugovorena_cijena ELSE 0 END) STORED NOT NULL,
  cijene_sa_pdv BOOLEAN NOT NULL DEFAULT false,
  napomena TEXT,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by UUID NOT NULL,
  updated_at TIMESTAMP(3) NOT NULL,
  updated_by UUID,
  CONSTRAINT office_periodi EXCLUDE USING gist
    (firma_id WITH =, daterange(pocinje_at, istice_at, '[]') WITH &&)
    WHERE (status <> 'PONISTENA')
);

CREATE INDEX firma_office_licence_agencija_id_firma_id_idx ON firma_office_licence(agencija_id, firma_id);
CREATE INDEX firma_office_licence_platilac_agencija_id_idx ON firma_office_licence(platilac_agencija_id);
CREATE INDEX firma_office_licence_istice_at_idx ON firma_office_licence(istice_at);

CREATE UNIQUE INDEX pos_registers_firma_id_id_key ON pos_registers(firma_id, id);

CREATE TABLE pos_licence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agencija_id UUID NOT NULL,
  firma_id UUID NOT NULL,
  FOREIGN KEY (agencija_id, firma_id) REFERENCES firme(agencija_id, id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  platilac "PlatilacLicence" NOT NULL,
  platilac_agencija_id UUID REFERENCES agencije(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK ((platilac = 'AGENCIJA') = (platilac_agencija_id IS NOT NULL)),
  CHECK (vrsta <> 'PROBNA'),
  pos_register_id UUID NOT NULL,
  fiscal_business_unit_id UUID NOT NULL,
  FOREIGN KEY (firma_id, pos_register_id) REFERENCES pos_registers(firma_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  vrsta "VrstaPretplate" NOT NULL,
  period "PeriodPretplate" NOT NULL,
  status TEXT NOT NULL DEFAULT 'AKTIVNA',
  samo_pregled BOOLEAN NOT NULL DEFAULT false,
  pocinje_at DATE NOT NULL,
  istice_at DATE,
  CHECK ((istice_at IS NULL) = (vrsta = 'GRATIS_TRAJNO') AND (istice_at IS NULL OR istice_at >= pocinje_at)),
  redovna_cijena DECIMAL(14,2) NOT NULL CHECK (redovna_cijena >= 0),
  ugovorena_cijena DECIMAL(14,2) NOT NULL CHECK (ugovorena_cijena >= 0),
  iznos_za_naplatu DECIMAL(14,2) GENERATED ALWAYS AS
    (CASE WHEN vrsta = 'REDOVNA' THEN ugovorena_cijena ELSE 0 END) STORED NOT NULL,
  cijene_sa_pdv BOOLEAN NOT NULL DEFAULT false,
  napomena TEXT,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by UUID NOT NULL,
  updated_at TIMESTAMP(3) NOT NULL,
  updated_by UUID,
  CONSTRAINT pos_periodi EXCLUDE USING gist
    (pos_register_id WITH =, daterange(pocinje_at, istice_at, '[]') WITH &&)
    WHERE (status <> 'PONISTENA')
);

CREATE INDEX pos_licence_agencija_id_firma_id_idx ON pos_licence(agencija_id, firma_id);
CREATE INDEX pos_licence_firma_id_pos_register_id_idx ON pos_licence(firma_id, pos_register_id);
CREATE INDEX pos_licence_platilac_agencija_id_idx ON pos_licence(platilac_agencija_id);
CREATE INDEX pos_licence_istice_at_idx ON pos_licence(istice_at);

-- Pri prenosu firme ugovoreni dodatak ostaje uz izvornu pretplatu.
-- Zaključavanje firme sprečava dodjelu drugoj agenciji usred prenosa.
CREATE FUNCTION pretplate_provjeri_veze() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status NOT IN ('AKTIVNA', 'PAUZIRANA', 'BLOKIRANA', 'DEAKTIVIRANA', 'ISTEKLA', 'ISTICE_USKORO', 'PONISTENA') THEN
    RAISE EXCEPTION 'Nepoznat status pretplate' USING ERRCODE = '23514';
  END IF;
  IF TG_TABLE_NAME = 'agencija_pretplate' THEN
    IF NEW.paket_id IS NULL THEN
      RAISE EXCEPTION 'Potrebno je povezati paket i potvrditi ugovorene uslove' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'agencija_pretplata_stavke' THEN
    IF NEW.firma_id IS NOT NULL THEN
      PERFORM 1 FROM firme WHERE id = NEW.firma_id AND agencija_id = NEW.agencija_id FOR KEY SHARE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Firma nije u agenciji pretplate' USING ERRCODE = '23503';
      END IF;
    END IF;
  ELSE
    -- Promjena firme ili kase traži novu licencu. Prenos iste firme
    -- mijenja samo njenu agenciju, bez promjene identiteta licence.
    IF TG_OP = 'UPDATE' AND NEW.firma_id <> OLD.firma_id THEN
      RAISE EXCEPTION 'Licenca pripada drugoj firmi' USING ERRCODE = '23514';
    END IF;
    IF (TG_OP = 'INSERT' OR NEW.platilac_agencija_id IS DISTINCT FROM OLD.platilac_agencija_id)
       AND NEW.platilac_agencija_id <> NEW.agencija_id THEN
      RAISE EXCEPTION 'Pogrešna agencija platioca' USING ERRCODE = '23503';
    END IF;
    IF TG_TABLE_NAME = 'pos_licence' THEN
      IF TG_OP = 'UPDATE' AND NEW.pos_register_id <> OLD.pos_register_id THEN
        RAISE EXCEPTION 'Licenca pripada drugoj kasi' USING ERRCODE = '23514';
      END IF;
      IF TG_OP = 'INSERT' OR NEW.fiscal_business_unit_id <> OLD.fiscal_business_unit_id THEN
        PERFORM 1 FROM pos_registers
          WHERE id = NEW.pos_register_id AND firma_id = NEW.firma_id
            AND agencija_id = NEW.agencija_id AND fiscal_business_unit_id = NEW.fiscal_business_unit_id
          FOR SHARE;
        IF NOT FOUND THEN
          RAISE EXCEPTION 'Kasa ne pripada firmi i poslovnoj jedinici' USING ERRCODE = '23503';
        END IF;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- Istorija je u postojećem audit_log, zajedno sa datumom primjene i snimcima
-- cijena, platioca, usluge i perioda. AFTER vidi i izračunati iznos za naplatu.
CREATE FUNCTION pretplate_audit() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  prije JSONB := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END;
  poslije JSONB := to_jsonb(NEW);
  izvrsilac UUID := CASE WHEN TG_OP = 'INSERT' THEN NEW.created_by ELSE NEW.updated_by END;
BEGIN
  IF TG_OP = 'UPDATE' AND TG_TABLE_NAME IN ('firma_office_licence','pos_licence')
     AND prije->>'agencija_id' IS DISTINCT FROM poslije->>'agencija_id' THEN
    SELECT updated_by INTO izvrsilac FROM firme WHERE id = (poslije->>'firma_id')::uuid;
  END IF;
  IF izvrsilac IS NULL THEN
    RAISE EXCEPTION 'Potrebno je evidentirati izvršioca promjene pretplate' USING ERRCODE = '23502';
  END IF;
  INSERT INTO audit_log (korisnik_id, agencija_id, firma_id, modul, akcija, tip_entiteta,
                         entitet_id, stara_vrijednost, nova_vrijednost, napomena)
  VALUES (izvrsilac, (poslije->>'agencija_id')::uuid, (poslije->>'firma_id')::uuid,
          'admin.pretplate', lower(TG_OP), TG_ARGV[0], NEW.id, prije, poslije, NEW.napomena);
  RETURN NEW;
END $$;

CREATE TRIGGER evidentiraj_uslove AFTER INSERT OR UPDATE ON pretplata_paketi
  FOR EACH ROW EXECUTE FUNCTION pretplate_audit('PretplataPaket');

CREATE TRIGGER evidentiraj_uslove AFTER INSERT OR UPDATE ON pretplata_paket_stavke
  FOR EACH ROW EXECUTE FUNCTION pretplate_audit('PretplataPaketStavka');

CREATE TRIGGER provjeri_uslove BEFORE INSERT OR UPDATE ON agencija_pretplate
  FOR EACH ROW EXECUTE FUNCTION pretplate_provjeri_veze();
CREATE TRIGGER evidentiraj_uslove AFTER INSERT OR UPDATE ON agencija_pretplate
  FOR EACH ROW EXECUTE FUNCTION pretplate_audit('AgencijaPretplata');

CREATE TRIGGER provjeri_uslove BEFORE INSERT OR UPDATE ON agencija_pretplata_stavke
  FOR EACH ROW EXECUTE FUNCTION pretplate_provjeri_veze();
CREATE TRIGGER evidentiraj_uslove AFTER INSERT OR UPDATE ON agencija_pretplata_stavke
  FOR EACH ROW EXECUTE FUNCTION pretplate_audit('AgencijaPretplataStavka');

CREATE TRIGGER provjeri_uslove BEFORE INSERT OR UPDATE ON firma_office_licence
  FOR EACH ROW EXECUTE FUNCTION pretplate_provjeri_veze();
CREATE TRIGGER evidentiraj_uslove AFTER INSERT OR UPDATE ON firma_office_licence
  FOR EACH ROW EXECUTE FUNCTION pretplate_audit('FirmaOfficeLicenca');

CREATE TRIGGER provjeri_uslove BEFORE INSERT OR UPDATE ON pos_licence
  FOR EACH ROW EXECUTE FUNCTION pretplate_provjeri_veze();
CREATE TRIGGER evidentiraj_uslove AFTER INSERT OR UPDATE ON pos_licence
  FOR EACH ROW EXECUTE FUNCTION pretplate_audit('PosLicenca');

-- Ugovoreni period ostaje u istoriji i poslije poništenja. Jedini izuzetak
-- je trajno brisanje konkretne testne firme iz company-purge.ts.
CREATE FUNCTION pretplate_sacuvaj_istoriju() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('app.purge_company', true) = (to_jsonb(OLD)->>'firma_id') THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Ugovoreni period se poništava promjenom statusa' USING ERRCODE = '23514';
END $$;

CREATE TRIGGER sacuvaj_istoriju BEFORE DELETE ON agencija_pretplate
  FOR EACH ROW EXECUTE FUNCTION pretplate_sacuvaj_istoriju();
CREATE TRIGGER sacuvaj_istoriju BEFORE DELETE ON agencija_pretplata_stavke
  FOR EACH ROW EXECUTE FUNCTION pretplate_sacuvaj_istoriju();
CREATE TRIGGER sacuvaj_istoriju BEFORE DELETE ON firma_office_licence
  FOR EACH ROW EXECUTE FUNCTION pretplate_sacuvaj_istoriju();
CREATE TRIGGER sacuvaj_istoriju BEFORE DELETE ON pos_licence
  FOR EACH ROW EXECUTE FUNCTION pretplate_sacuvaj_istoriju();

COMMIT;
