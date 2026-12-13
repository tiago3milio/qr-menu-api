-- AlterTable
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "token_version" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "users_restaurant_id_idx" ON "users"("restaurant_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "menu_items_restaurant_id_active_idx" ON "menu_items"("restaurant_id", "active");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "orders_restaurant_id_created_at_idx" ON "orders"("restaurant_id", "created_at");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "orders_restaurant_id_status_idx" ON "orders"("restaurant_id", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "order_items_order_id_idx" ON "order_items"("order_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "order_items_menu_item_id_idx" ON "order_items"("menu_item_id");
