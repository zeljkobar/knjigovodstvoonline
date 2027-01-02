BEGIN;
ALTER TABLE popisi_robe ALTER COLUMN magacin_id DROP NOT NULL,
  ADD COLUMN zbirni jsonb, ADD COLUMN snimak jsonb, ADD COLUMN bez_pdv_razlog text,
  ADD CONSTRAINT popis_vrsta CHECK (
    (zbirni IS NULL AND magacin_id IS NOT NULL) OR
    (zbirni IS NOT NULL AND jsonb_typeof(zbirni)='object' AND magacin_id IS NULL AND poslovna_jedinica_id IS NULL)
  );
ALTER TABLE stavke_popisa_robe ADD COLUMN mp_cijena numeric(14,4), ADD COLUMN snimak jsonb;
CREATE TABLE kif_manjkovi (
  popis_id uuid NOT NULL REFERENCES popisi_robe(id) ON DELETE CASCADE ON UPDATE CASCADE,
  stopa integer NOT NULL CHECK (stopa IN (7,15,21)),
  osnovica numeric(14,2) NOT NULL CHECK (osnovica>0),
  pdv numeric(14,2) NOT NULL CHECK (pdv=round(osnovica*stopa/100,2)),
  konto text NOT NULL,
  PRIMARY KEY (popis_id,stopa)
);
UPDATE konta k SET naziv=p.naziv || CASE WHEN k.sifra='4740' THEN ' · 21%' ELSE ' · 7%' END,
  updated_at=now()
FROM konta p WHERE k.plan_id=2 AND p.plan_id=k.plan_id AND k.sifra IN ('4740','4750')
  AND p.sifra=k.sinteticki_konto AND k.naziv=p.naziv;

INSERT INTO konta (plan_id,sifra,naziv,klasa,tip_konta,sinteticki_konto,normalni_saldo,analitika_obavezna,updated_at)
SELECT plan_id,'4751',naziv || ' · 15%',klasa,'analiticko',sifra,normalni_saldo,false,now()
FROM konta WHERE plan_id=2 AND sifra='475'
ON CONFLICT (plan_id,sifra) DO NOTHING;

COMMIT;
