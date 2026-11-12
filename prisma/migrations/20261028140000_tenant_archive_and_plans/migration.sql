CREATE TYPE "PlanCode" AS ENUM ('ESSENCIAL', 'PROFISSIONAL', 'REDE');

CREATE TYPE "SubscriptionStatus" AS ENUM ('NONE', 'INCOMPLETE', 'ACTIVE', 'PAST_DUE', 'CANCELED');

ALTER TABLE "restaurants"
ADD COLUMN "archived_at" TIMESTAMP(3),
ADD COLUMN "plan" "PlanCode" NOT NULL DEFAULT 'ESSENCIAL',
ADD COLUMN "subscription_status" "SubscriptionStatus" NOT NULL DEFAULT 'NONE',
ADD COLUMN "stripe_customer_id" TEXT,
ADD COLUMN "stripe_subscription_id" TEXT;

CREATE UNIQUE INDEX "restaurants_stripe_customer_id_key" ON "restaurants"("stripe_customer_id");

CREATE UNIQUE INDEX "restaurants_stripe_subscription_id_key" ON "restaurants"("stripe_subscription_id");
