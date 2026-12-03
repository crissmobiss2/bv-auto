-- Washington charges sales tax on labor as well as parts. Give every shop a
-- `laborTaxable` switch (default parts-only for shops elsewhere) and turn it on
-- for the WA / default shop.
ALTER TABLE "Shop" ADD COLUMN IF NOT EXISTS "laborTaxable" BOOLEAN NOT NULL DEFAULT false;

UPDATE "Shop"
SET "laborTaxable" = true
WHERE "state" = 'WA' OR "isDefault" = true;
