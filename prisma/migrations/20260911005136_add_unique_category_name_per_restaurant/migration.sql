/*
  Warnings:

  - A unique constraint covering the columns `[restaurant_id,name]` on the table `menu_categories` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "menu_categories_restaurant_id_name_key" ON "menu_categories"("restaurant_id", "name");
