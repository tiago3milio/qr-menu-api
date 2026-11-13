CREATE TABLE "order_reviews" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "food" INTEGER NOT NULL,
    "service" INTEGER NOT NULL,
    "venue" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_reviews_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "order_reviews_order_id_key" ON "order_reviews"("order_id");

ALTER TABLE "order_reviews"
ADD CONSTRAINT "order_reviews_order_id_fkey"
FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
