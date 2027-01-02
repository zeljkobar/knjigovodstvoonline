BEGIN;
-- Reference data only. Keep existing agency types (including VAT) and prior years intact.
INSERT INTO vrste_naloga (sifra,naziv,opis,sistemska,prefiks,aktivan,updated_at)
VALUES ('PDV_RETURN','PDV prijava','Mjesečno zatvaranje PDV konta',true,'PDV',true,now());

INSERT INTO konta (plan_id,sifra,naziv,klasa,tip_konta,sinteticki_konto,normalni_saldo,analitika_obavezna,updated_at)
SELECT plan_id,'2731',naziv || ' · 15%',klasa,'analiticko',sifra,normalni_saldo,false,now()
FROM konta WHERE plan_id=2 AND sifra='273'
ON CONFLICT (plan_id,sifra) DO NOTHING;
COMMIT;
