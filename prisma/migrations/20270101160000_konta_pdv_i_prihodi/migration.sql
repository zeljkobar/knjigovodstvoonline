BEGIN;

-- Domaći promet. Posljednja cifra jednako označava stopu u sve četiri grupe.
-- Oslobođeni promet ostaje odvojen od prometa po stopi 0%.
WITH stope(cifra, oznaka) AS (VALUES
  ('3','21%'), ('4','15%'), ('5','7%'), ('6','0%'), ('7','oslobođeni promet')
), prihodi(prefiks, predmet) AS (VALUES
  ('612', 'proizvoda i usluga'),
  ('6028', 'robe'),
  ('6128', 'proizvoda'),
  ('6129', 'usluga')
), dopuna(sifra, naziv) AS (
  VALUES
    ('0115', 'Softver'),
    ('0231', 'Oprema za proizvodnju'),
    ('2421', 'Biznis kartica'),
    ('2751', 'Porez na dodatu vrijednost plaćen pri uvozu po sniženoj stopi · 15%'),
    ('5557', 'Troškovi administrativnih, sudskih i drugih taksi')
  UNION ALL
  SELECT prefiks || cifra, 'Prihodi od prodaje ' || predmet || ' na domaćem tržištu · ' || oznaka
  FROM prihodi CROSS JOIN stope
)
INSERT INTO konta (plan_id, sifra, naziv, klasa, tip_konta, sinteticki_konto,
                   normalni_saldo, analitika_obavezna, koristi_radnu_jedinicu, updated_at)
SELECT p.plan_id, d.sifra, d.naziv, p.klasa, 'analiticko', p.sifra,
       p.normalni_saldo, false, false, now()
FROM dopuna d
JOIN konta p ON p.plan_id = 2 AND p.sifra = left(d.sifra, 3)
WHERE p.tip_konta = 'sinteticko' AND p.aktivan
ON CONFLICT (plan_id, sifra) DO NOTHING;

-- Sačuvati ručno izmijenjene nazive, statuse i veze sa firmama.
WITH pdv(sifra, prvobitni_naziv, stopa) AS (VALUES
  ('2740', 'Porez na dodatu vrijednost plaćen pri uvozu po opštoj stopi', '21%'),
  ('2750', 'Porez na dodatu vrijednost plaćen pri uvozu po sniženoj stopi', '7%')
)
UPDATE konta k
SET naziv = pdv.prvobitni_naziv || ' · ' || pdv.stopa, updated_at = now()
FROM pdv
WHERE k.plan_id = 2 AND k.sifra = pdv.sifra AND k.aktivan
  AND k.tip_konta = 'analiticko' AND k.sinteticki_konto = left(pdv.sifra, 3)
  AND k.naziv = pdv.prvobitni_naziv;

-- Dogovorena pravila su odvojena od Priloga 2. Šifra 2421 se pojavljuje
-- samo u podešavanjima izvoda. Ostala izvorna imena preuzimamo iz CG 2026.
WITH veza(sifra, cilj, opis) AS (VALUES
  ('02311','0115','Softver se vodi odvojeno od opreme.'),
  ('2421','2421','Biznis kartica iz podešavanja izvoda.'),
  ('274','2740','PDV plaćen pri uvozu po stopi 21%.'),
  ('4398','4391','Naknade šteta u okviru ostalih obaveza iz poslovanja.'),
  ('522','5220','Naknade po ugovoru o djelu.'),
  ('5507','5557','Administrativne, sudske i druge takse.')
)
INSERT INTO preslikavanja_konta (iz_plan_id, u_plan_id, sifra, naziv, ciljevi, vrsta, opis, automatski)
SELECT 1, 2, v.sifra, coalesce(s.naziv, 'Biznis kartica'), ARRAY[v.cilj], 'Analitika', v.opis, true
FROM veza v
LEFT JOIN konta s ON s.plan_id = 1 AND s.sifra = v.sifra
JOIN konta k ON k.plan_id = 2 AND k.sifra = v.cilj
WHERE (s.id IS NOT NULL OR v.sifra = '2421') AND k.aktivan AND k.tip_konta = 'analiticko'
ON CONFLICT DO NOTHING;

-- Za 0231 i dalje važi podjela 023/051 iz Priloga 2. Za 6112 i 6113
-- stari nazivi i lokalne šeme po stopama nisu jednoznačni.
INSERT INTO preslikavanja_konta (iz_plan_id, u_plan_id, sifra, naziv, ciljevi, vrsta, opis, automatski)
SELECT 1, 2, s.sifra, s.naziv, ARRAY['600','601','602','603','610','611','612','613'], 'Izbor prihoda',
       'Provjerite povezanost sa kupcem i tržište. Za domaći promet po stopama izaberite robu (60283–60287), proizvode (61283–61287), usluge (61293–61297) ili proizvode i usluge zajedno (6123–6127). Posljednja cifra 3 označava 21%, 4 je 15%, 5 je 7%, 6 je 0%, a 7 oslobođeni promet.', false
FROM konta s
WHERE s.plan_id = 1 AND s.sifra IN ('6112','6113')
ON CONFLICT DO NOTHING;

COMMIT;
