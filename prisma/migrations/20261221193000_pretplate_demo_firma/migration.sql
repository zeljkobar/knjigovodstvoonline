-- Only platform-provisioned training copies are exempt. Never infer this from the name or PIB.
ALTER TABLE "firme" ADD COLUMN "is_platform_demo" BOOLEAN NOT NULL DEFAULT false;
