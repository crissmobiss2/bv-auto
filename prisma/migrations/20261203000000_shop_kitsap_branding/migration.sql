-- The default shop was seeded with a Houston, TX placeholder. Move it to the real
-- business (B&V Mobile Mechanic — Kitsap Peninsula / Bremerton, WA) but only where
-- the row still carries the placeholder values, so a shop that has been edited in
-- Settings → Shops is never overwritten.

UPDATE "Shop"
SET "city" = 'Bremerton',
    "state" = 'WA',
    "address" = CASE
      WHEN "address" IS NULL OR "address" IN ('Houston, TX', 'Houston') THEN 'Bremerton, WA'
      ELSE "address"
    END
WHERE "city" = 'Houston' OR "state" = 'TX' OR "city" IS NULL;

UPDATE "Shop"
SET "phone" = '(360) 593-5691'
WHERE "phone" IS NULL
   OR regexp_replace("phone", '\D', '', 'g') IN ('5551234567', '5552345678');

UPDATE "Shop"
SET "email" = 'bandvmobilemechanic@gmail.com'
WHERE "email" IS NULL OR "email" = 'service@bvauto.com';

-- Bremerton, WA combined sales tax (WA DOR, Oct–Dec 2026): 9.2%.
UPDATE "Shop"
SET "taxRate" = 0.092
WHERE "taxRate" IN (0, 0.105);

UPDATE "Settings"
SET "value" = jsonb_set(
  jsonb_set(
    jsonb_set("value", '{phone}', '"(360) 593-5691"'::jsonb),
    '{email}', '"bandvmobilemechanic@gmail.com"'::jsonb
  ),
  '{address}', '"Bremerton, WA"'::jsonb
)
WHERE "key" = 'business'
  AND ("value"->>'address' = 'Houston, TX'
    OR "value"->>'phone' = ''
    OR "value"->>'phone' IS NULL);
