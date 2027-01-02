ALTER TABLE poslovne_godine ADD COLUMN periodicno_razduzenje boolean NOT NULL DEFAULT false;
ALTER TABLE nalozi ADD COLUMN razduzenje_od date;
ALTER TABLE nalozi ADD CONSTRAINT razduzenje_period CHECK (
  (source_type IN ('STOCK_RETAIL','STOCK_WHOLESALE') AND razduzenje_od IS NOT NULL AND razduzenje_od <= datum)
  OR (source_type NOT IN ('STOCK_RETAIL','STOCK_WHOLESALE') AND razduzenje_od IS NULL)
);
