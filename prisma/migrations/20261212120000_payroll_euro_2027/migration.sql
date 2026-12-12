-- Euro model proposal, EPA 1275 / 1278, checked 2026-12-12.
-- Prepared for salary periods from January 2027 at the user's request.
-- Publication and statutory transition rules still require confirmation before production deployment.
-- Data-only migration: existing global tables, no company relations or stored payroll results change.
BEGIN;
LOCK TABLE plate_porez_razredi, plate_doprinos_stope, plate_osnova_stope IN SHARE ROW EXCLUSIVE MODE;

UPDATE plate_porez_razredi
SET valid_to = DATE '2026-12-31', updated_at = CURRENT_TIMESTAMP
WHERE sifra = 'REGULAR_SALARY' AND aktivan
  AND valid_from < DATE '2027-01-01'
  AND (valid_to IS NULL OR valid_to >= DATE '2027-01-01');

INSERT INTO plate_porez_razredi (sifra, naziv, bruto_od, bruto_do, stopa, valid_from, updated_at)
SELECT 'REGULAR_SALARY', v.naziv, v.bruto_od, v.bruto_do, v.stopa, DATE '2027-01-01', CURRENT_TIMESTAMP
FROM (VALUES
  ('Euro model 2027 (predlog): porez 0% do 700 EUR', 0, 70000, 0.000000),
  ('Euro model 2027 (predlog): porez 9% preko 700 EUR', 70000, NULL::integer, 0.090000)
) v(naziv, bruto_od, bruto_do, stopa)
WHERE NOT EXISTS (
  SELECT 1 FROM plate_porez_razredi p
  WHERE p.sifra = 'REGULAR_SALARY' AND p.valid_from = DATE '2027-01-01' AND p.bruto_od = v.bruto_od
);

INSERT INTO plate_doprinos_stope (sifra, naziv, payer_type, stopa, valid_from, updated_at)
SELECT v.sifra, v.naziv, v.payer_type, 0, DATE '2027-01-01', CURRENT_TIMESTAMP
FROM (VALUES
  ('EMPLOYEE_PIO', 'Euro model 2027 (predlog): PIO zaposlenog', 'EMPLOYEE'),
  ('EMPLOYER_PIO', 'Euro model 2027 (predlog): PIO poslodavca', 'EMPLOYER'),
  ('EMPLOYEE_UNEMPLOYMENT', 'Euro model 2027 (predlog): nezaposlenost zaposlenog', 'EMPLOYEE'),
  ('EMPLOYER_UNEMPLOYMENT', 'Euro model 2027 (predlog): nezaposlenost poslodavca', 'EMPLOYER')
) v(sifra, naziv, payer_type)
ON CONFLICT (sifra, valid_from) DO NOTHING;

UPDATE plate_doprinos_stope
SET valid_to = DATE '2026-12-31', updated_at = CURRENT_TIMESTAMP
WHERE sifra IN ('EMPLOYEE_PIO', 'EMPLOYER_PIO', 'EMPLOYEE_UNEMPLOYMENT', 'EMPLOYER_UNEMPLOYMENT')
  AND aktivan AND valid_from < DATE '2027-01-01'
  AND (valid_to IS NULL OR valid_to >= DATE '2027-01-01');

-- Special bases (including 048/079 and additional PIO) use their own rate rows.
-- Preserve their tax/base rules; only PIO and unemployment become zero.
INSERT INTO plate_osnova_stope
  (pravilo_id, tip, teret, stopa, osnovica_tip, aktivan, valid_from, valid_to, napomena, updated_at)
SELECT s.pravilo_id, s.tip, s.teret, 0, s.osnovica_tip, true,
  DATE '2027-01-01', s.valid_to, 'Euro model 2027 (predlog): EPA 1278, PIO/ZZZ 0%.', CURRENT_TIMESTAMP
FROM plate_osnova_stope s
WHERE s.aktivan AND s.tip IN ('PIO', 'ZZZ') AND s.valid_from < DATE '2027-01-01'
  AND (s.valid_to IS NULL OR s.valid_to >= DATE '2027-01-01')
  AND NOT EXISTS (
    SELECT 1 FROM plate_osnova_stope n
    WHERE n.pravilo_id = s.pravilo_id AND n.tip = s.tip AND n.teret = s.teret
      AND n.osnovica_tip IS NOT DISTINCT FROM s.osnovica_tip AND n.valid_from = DATE '2027-01-01'
  );

UPDATE plate_osnova_stope
SET valid_to = DATE '2026-12-31', updated_at = CURRENT_TIMESTAMP
WHERE aktivan AND tip IN ('PIO', 'ZZZ') AND valid_from < DATE '2027-01-01'
  AND (valid_to IS NULL OR valid_to >= DATE '2027-01-01');
COMMIT;
