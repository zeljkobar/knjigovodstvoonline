ALTER TABLE kuf_entries
  ADD COLUMN automatski_placen boolean NOT NULL DEFAULT false,
  ADD COLUMN razrada_troskova jsonb,
  ADD CONSTRAINT kuf_auto_placen_check CHECK (
    NOT automatski_placen OR (payment_status = 'PAID' AND NOT is_import AND posting_mode = 'KUF_RULES')
  );

INSERT INTO konta (plan_id, sifra, naziv, klasa, tip_konta, sinteticki_konto, normalni_saldo,
                   analitika_obavezna, koristi_radnu_jedinicu, updated_at)
SELECT p.plan_id, '6128', 'Prihodi od prodaje van PDV-a', p.klasa, 'analiticko', p.sifra,
       p.normalni_saldo, false, false, now()
FROM konta p WHERE p.plan_id = 2 AND p.sifra = '612' AND p.aktivan
ON CONFLICT (plan_id, sifra) DO NOTHING;
