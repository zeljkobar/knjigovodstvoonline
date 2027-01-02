BEGIN;

-- Only reference data. The global chart trigger propagates changes to inherited company accounts.
INSERT INTO vrste_naloga (sifra,naziv,opis,sistemska,prefiks,aktivan,updated_at)
VALUES ('ADVANCE_INVOICE','Avansni računi','Primljeni avansi i umanjenja iskorišćenih avansa.',true,'AV',true,now());

UPDATE konta SET analitika_obavezna=true, updated_at=now()
WHERE plan_id=2 AND sifra='4350' AND NOT analitika_obavezna;

UPDATE konta k SET naziv=p.naziv || CASE WHEN k.sifra='4720' THEN ' · 21%' ELSE ' · 7%' END,
  updated_at=now()
FROM konta p WHERE k.plan_id=2 AND p.plan_id=k.plan_id AND k.sifra IN ('4720','4730')
  AND p.sifra=k.sinteticki_konto AND k.naziv=p.naziv;

INSERT INTO konta (plan_id,sifra,naziv,klasa,tip_konta,sinteticki_konto,normalni_saldo,analitika_obavezna,updated_at)
SELECT plan_id,'4731',naziv || ' · 15%',klasa,'analiticko',sifra,normalni_saldo,false,now()
FROM konta WHERE plan_id=2 AND sifra='473'
ON CONFLICT (plan_id,sifra) DO NOTHING;

COMMIT;
