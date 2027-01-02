BEGIN;
INSERT INTO konta (plan_id,sifra,naziv,klasa,tip_konta,sinteticki_konto,normalni_saldo,analitika_obavezna,updated_at)
SELECT k.plan_id,v.code,v.name,k.klasa,'analiticko',k.sifra,k.normalni_saldo,false,now()
FROM konta k JOIN (VALUES
  ('4519','Porez i doprinosi – zbirni račun Poreske uprave'),
  ('4655','Obaveze prema fizičkim licima po osnovu zakupa'),
  ('4695','Obaveza za doprinos SSCG')
) v(code,name) ON k.sifra=left(v.code,3)
WHERE k.plan_id=2
ON CONFLICT (plan_id,sifra) DO NOTHING;

-- Monthly employer expense, independent of workers and instalments.
ALTER TABLE plate_obracuni ADD COLUMN zbirni_virmani boolean NOT NULL DEFAULT false,
  ADD COLUMN invalidi_cent integer NOT NULL DEFAULT 0
  CHECK (invalidi_cent=0 OR (invalidi_cent>0 AND kategorija='REDOVAN_RAD'));
CREATE UNIQUE INDEX plate_jedan_doprinos_invalidi
  ON plate_obracuni(firma_id,godina,mjesec)
  WHERE invalidi_cent>0 AND NOT is_deleted;
COMMIT;
