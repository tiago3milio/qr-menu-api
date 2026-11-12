-- AlterEnum
BEGIN;
CREATE TYPE "OrderStatus_new" AS ENUM ('PENDING', 'PREPARING', 'READY', 'DELIVERED');
ALTER TABLE "public"."orders" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "orders" ALTER COLUMN "status" TYPE "OrderStatus_new" USING (
  CASE "status"::text
    WHEN 'CONFIRMED' THEN 'PREPARING'
    WHEN 'SERVED' THEN 'DELIVERED'
    WHEN 'CANCELLED' THEN 'DELIVERED'
    ELSE "status"::text
  END::"OrderStatus_new"
);
ALTER TYPE "OrderStatus" RENAME TO "OrderStatus_old";
ALTER TYPE "OrderStatus_new" RENAME TO "OrderStatus";
DROP TYPE "public"."OrderStatus_old";
ALTER TABLE "orders" ALTER COLUMN "status" SET DEFAULT 'PENDING';
COMMIT;

-- AlterTable
ALTER TABLE "menu_categories" ADD COLUMN "sold_out" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "menu_items" ADD COLUMN "is_gluten_free" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "is_vegan" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "sold_out" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "restaurants" ADD COLUMN "accent_color" TEXT,
ADD COLUMN "opening_hours" TEXT,
ADD COLUMN "primary_color" TEXT,
ADD COLUMN "suspended" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "users" ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true;
