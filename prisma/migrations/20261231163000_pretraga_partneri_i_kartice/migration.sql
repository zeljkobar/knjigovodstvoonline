-- Existing pg_trgm extension and name index from 20260628120000.
CREATE INDEX komitenti_pib_trgm_idx ON public.komitenti USING gin (pib public.gin_trgm_ops);
CREATE INDEX stavke_naloga_konto_id_idx ON public.stavke_naloga (konto_id);
CREATE INDEX stavke_naloga_komitent_id_idx ON public.stavke_naloga (komitent_id);
