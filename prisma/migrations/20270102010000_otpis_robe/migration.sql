BEGIN;
ALTER TABLE otpisi_robe ALTER COLUMN magacin_id DROP NOT NULL,
 ADD COLUMN zbirni jsonb,
 ADD COLUMN snimak jsonb,
 ADD COLUMN broj_zapisnika text,
 ADD COLUMN komisija text[] NOT NULL DEFAULT '{}',
 ADD COLUMN pdv_tretman text CHECK (pdv_tretman IN ('FULL','PARTIAL','NONE')),
 ADD COLUMN osnov_izuzeca text,
 ADD CONSTRAINT otpis_vrsta CHECK (
    (zbirni IS NULL AND magacin_id IS NOT NULL) OR
    (zbirni IS NOT NULL AND jsonb_typeof(zbirni)='object' AND magacin_id IS NULL AND poslovna_jedinica_id IS NULL)
 );
ALTER TABLE stavke_otpisa_robe ADD COLUMN snimak jsonb,
 ADD COLUMN oporeziva_kolicina numeric(18,3) CHECK (oporeziva_kolicina BETWEEN 0 AND kolicina);
CREATE TABLE kif_otpisi (
 otpis_id uuid NOT NULL REFERENCES otpisi_robe(id) ON DELETE CASCADE ON UPDATE CASCADE,
 stopa integer NOT NULL CHECK (stopa IN (7,15,21)),
 osnovica numeric(14,2) NOT NULL CHECK (osnovica>0),
 pdv numeric(14,2) NOT NULL CHECK (pdv=round(osnovica*stopa/100,2)),
 konto text NOT NULL,
 PRIMARY KEY (otpis_id,stopa)
);
COMMIT;
