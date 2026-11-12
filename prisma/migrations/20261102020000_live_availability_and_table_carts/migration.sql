-- AlterTable
ALTER TABLE "restaurants" ADD COLUMN "timezone" TEXT NOT NULL DEFAULT 'Europe/Lisbon';

-- AlterTable
ALTER TABLE "menu_categories" ADD COLUMN "available_from" VARCHAR(5),
ADD COLUMN "available_until" VARCHAR(5);

-- AlterTable
ALTER TABLE "menu_items" ADD COLUMN "stock_count" INTEGER;

-- CreateEnum
CREATE TYPE "SuggestionKind" AS ENUM ('PAIR', 'EXTRA');

-- CreateTable
CREATE TABLE "menu_suggestions" (
    "id" TEXT NOT NULL,
    "restaurant_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "suggested_item_id" TEXT NOT NULL,
    "kind" "SuggestionKind" NOT NULL,

    CONSTRAINT "menu_suggestions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "table_carts" (
    "id" TEXT NOT NULL,
    "restaurant_id" TEXT NOT NULL,
    "table_id" TEXT NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "table_carts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "table_cart_lines" (
    "id" TEXT NOT NULL,
    "cart_id" TEXT NOT NULL,
    "menu_item_id" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "notes" TEXT,

    CONSTRAINT "table_cart_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "menu_suggestions_restaurant_id_idx" ON "menu_suggestions"("restaurant_id");

-- CreateIndex
CREATE UNIQUE INDEX "menu_suggestions_item_id_suggested_item_id_kind_key" ON "menu_suggestions"("item_id", "suggested_item_id", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "table_carts_table_id_key" ON "table_carts"("table_id");

-- CreateIndex
CREATE UNIQUE INDEX "table_carts_restaurant_id_table_id_key" ON "table_carts"("restaurant_id", "table_id");

-- CreateIndex
CREATE UNIQUE INDEX "table_cart_lines_cart_id_menu_item_id_key" ON "table_cart_lines"("cart_id", "menu_item_id");

-- AddForeignKey
ALTER TABLE "menu_suggestions" ADD CONSTRAINT "menu_suggestions_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "menu_suggestions" ADD CONSTRAINT "menu_suggestions_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "menu_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "menu_suggestions" ADD CONSTRAINT "menu_suggestions_suggested_item_id_fkey" FOREIGN KEY ("suggested_item_id") REFERENCES "menu_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "table_carts" ADD CONSTRAINT "table_carts_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "table_carts" ADD CONSTRAINT "table_carts_table_id_fkey" FOREIGN KEY ("table_id") REFERENCES "tables"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "table_cart_lines" ADD CONSTRAINT "table_cart_lines_cart_id_fkey" FOREIGN KEY ("cart_id") REFERENCES "table_carts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "table_cart_lines" ADD CONSTRAINT "table_cart_lines_menu_item_id_fkey" FOREIGN KEY ("menu_item_id") REFERENCES "menu_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
