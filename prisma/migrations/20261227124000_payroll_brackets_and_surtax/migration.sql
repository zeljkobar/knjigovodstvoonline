-- EPA 1275. Regular monthly earnings, cents. No change to posted snapshots.
BEGIN;
UPDATE plate_porez_razredi
SET bruto_do = 1200000, naziv = 'Euro model 2027: 9% od 700 do 12.000 EUR', updated_at = CURRENT_TIMESTAMP
WHERE sifra = 'REGULAR_SALARY' AND valid_from = DATE '2027-01-01'
  AND bruto_od = 70000 AND bruto_do IS NULL AND stopa = 0.09 AND aktivan;

INSERT INTO plate_porez_razredi (sifra,naziv,bruto_od,bruto_do,stopa,valid_from,valid_to,updated_at)
SELECT sifra,'Euro model 2027: 15% preko 12.000 EUR',1200000,NULL,0.15,valid_from,valid_to,CURRENT_TIMESTAMP
FROM plate_porez_razredi r
WHERE r.sifra='REGULAR_SALARY' AND r.valid_from=DATE '2027-01-01'
  AND r.bruto_od=70000 AND r.bruto_do=1200000 AND r.aktivan
  AND NOT EXISTS (SELECT 1 FROM plate_porez_razredi p WHERE p.sifra=r.sifra AND p.valid_from=r.valid_from AND p.bruto_od=1200000);

-- Naredba o načinu uplate javnih prihoda, opštinski prihodi.
INSERT INTO plate_prirez_stope (opstina,djp_sifra,stopa,prirez_ziro_racun,prirez_sifra_placanja,porez_ziro_racun,porez_sifra_placanja,aktivan,valid_from,updated_at)
SELECT naziv,kod,0.13,racun,'140','820-11111-93','127',true,DATE '2026-01-01',CURRENT_TIMESTAMP
FROM (VALUES ('GUSINJE','655','535-6558009-77'), ('PETNJICA','647','565-6478009-10'),
             ('TUZI','337','530-3378009-61'), ('ZETA','345','535-3458009-08')) AS m(naziv,kod,racun)
WHERE NOT EXISTS (SELECT 1 FROM plate_prirez_stope p WHERE (upper(p.opstina)=m.naziv OR p.djp_sifra=m.kod)
                  AND p.aktivan AND (p.valid_to IS NULL OR p.valid_to >= DATE '2026-01-01'));
COMMIT;
