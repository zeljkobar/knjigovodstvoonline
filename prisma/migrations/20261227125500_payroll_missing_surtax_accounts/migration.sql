-- Naredba o načinu uplate javnih prihoda, opštinski prihodi (12/2025).
-- Preserve all accounts already entered by the administrator.
UPDATE plate_prirez_stope p
SET prirez_ziro_racun = m.racun, updated_at = CURRENT_TIMESTAMP
FROM (VALUES
  ('310','540-3108009-49'), ('418','535-4188009-74'), ('426','535-4268009-52'),
  ('515','520-5158009-70'), ('612','535-6128009-74'), ('620','510-6208009-13'),
  ('639','535-6398009-24'), ('710','535-7108009-47'), ('728','540-7288009-15'),
  ('914','510-9148009-29'), ('922','530-9228009-77')
) AS m(kod,racun)
WHERE p.djp_sifra = m.kod AND p.prirez_ziro_racun IS NULL AND p.aktivan
  AND p.valid_from <= DATE '2027-01-01'
  AND (p.valid_to IS NULL OR p.valid_to >= DATE '2026-01-01');
