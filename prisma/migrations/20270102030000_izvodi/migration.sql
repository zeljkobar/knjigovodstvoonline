BEGIN;
INSERT INTO vrste_naloga (sifra,naziv,opis,sistemska,prefiks,aktivan,updated_at)
SELECT 'BANK_STATEMENT_' || n, 'Izvodi banke ' || n, 'Posebna numeracija izvoda', true, 'IZV' || n, true, now()
FROM generate_series(2,4) n;

INSERT INTO konta (plan_id,sifra,naziv,klasa,tip_konta,sinteticki_konto,normalni_saldo,analitika_obavezna,updated_at)
SELECT k.plan_id,v.code,v.name,k.klasa,'analiticko',k.sifra,k.normalni_saldo,false,now()
FROM konta k CROSS JOIN (VALUES
  ('24101','Tekući račun banke 2'), ('24102','Tekući račun banke 3'), ('24103','Tekući račun banke 4'),
  ('24191','Prilivi sa POS terminala'), ('24192','Prenos između sopstvenih bankovnih računa')
) v(code,name)
WHERE k.plan_id=2 AND k.sifra='241'
ON CONFLICT (plan_id,sifra) DO NOTHING;

ALTER TABLE bank_statement_account_settings ADD COLUMN plan_id integer NOT NULL DEFAULT 1
  REFERENCES kontni_planovi(id) ON UPDATE CASCADE ON DELETE RESTRICT;
UPDATE bank_statement_account_settings s SET plan_id=k.plan_id
FROM firma_konta k WHERE k.id=s.bank_account_konto_id AND k.plan_id<>1;
DROP INDEX "bank_statement_account_settings_firma_id_company_bank_account_id_key";
CREATE UNIQUE INDEX bank_settings_firm_plan_bank_key
  ON bank_statement_account_settings(firma_id,plan_id,company_bank_account_id);
COMMIT;
