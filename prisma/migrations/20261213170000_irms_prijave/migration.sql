CREATE TABLE "irms_prijave" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "agencija_id" UUID NOT NULL REFERENCES "agencije"("id"),
  "firma_id" UUID NOT NULL REFERENCES "firme"("id"),
  "pib" VARCHAR(8) NOT NULL CHECK (pib ~ '^[0-9]{8}$'),
  "irms_id" VARCHAR(18) NOT NULL CHECK (irms_id ~ '^[0-9]{1,18}$'),
  "taxpayer_id" VARCHAR(18) NOT NULL,
  "podaci" JSONB NOT NULL,
  "preuzeto_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "irms_prijave_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "irms_prijave_agencija_id_firma_id_pib_irms_id_key" ON "irms_prijave"("agencija_id", "firma_id", "pib", "irms_id");
CREATE INDEX "irms_prijave_firma_id_idx" ON "irms_prijave"("firma_id");
CREATE TABLE "irms_sinhronizacije" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "agencija_id" UUID NOT NULL REFERENCES "agencije"("id"),
  "firma_id" UUID NOT NULL REFERENCES "firme"("id"),
  "pib" VARCHAR(8) NOT NULL,
  "ukupno" INTEGER NOT NULL CHECK (ukupno >= 0 AND ukupno <= 10000),
  "preuzeto_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "irms_sinhronizacije_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "irms_sinhronizacije_agencija_id_firma_id_pib_key" ON "irms_sinhronizacije"("agencija_id", "firma_id", "pib");
CREATE INDEX "irms_sinhronizacije_firma_id_idx" ON "irms_sinhronizacije"("firma_id");
