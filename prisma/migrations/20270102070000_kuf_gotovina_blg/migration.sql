-- CG 2027 (plan 2). Preserve existing global choices and all tenant overrides.
-- Activation is a separate administrator action.
INSERT INTO seme_knjizenja (plan_id, agencija_id, firma_id, kljuc, vrijednost)
VALUES (2, NULL, NULL, 'KUF.GOTOVINA.kind', 'CASH_REGISTER')
ON CONFLICT DO NOTHING;
