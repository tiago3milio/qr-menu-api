ALTER TABLE "orders" ADD COLUMN "public_token" TEXT;

UPDATE "orders"
SET "public_token" = gen_random_uuid()::text
WHERE "public_token" IS NULL;

ALTER TABLE "orders" ALTER COLUMN "public_token" SET NOT NULL;
ALTER TABLE "orders" ALTER COLUMN "public_token" SET DEFAULT gen_random_uuid();

CREATE UNIQUE INDEX "orders_public_token_key" ON "orders"("public_token");
