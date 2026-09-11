/*
  Warnings:

  - A unique constraint covering the columns `[restaurant_id,category_id,name]` on the table `menu_items` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "menu_items_restaurant_id_category_id_name_key" ON "menu_items"("restaurant_id", "category_id", "name");
