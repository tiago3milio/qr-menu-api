ALTER TABLE "restaurants"
ADD COLUMN "plan_locked" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "max_tables" INTEGER,
ADD COLUMN "shared_cart_enabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "smart_categories_enabled" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" TEXT,
    "payload" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");
CREATE INDEX "audit_logs_actor_id_idx" ON "audit_logs"("actor_id");
CREATE INDEX "audit_logs_target_type_target_id_idx" ON "audit_logs"("target_type", "target_id");

ALTER TABLE "audit_logs"
ADD CONSTRAINT "audit_logs_actor_id_fkey"
FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "platform_settings" (
    "id" TEXT NOT NULL,
    "default_timezone" TEXT NOT NULL DEFAULT 'Europe/Lisbon',
    "default_currency" TEXT NOT NULL DEFAULT 'EUR',
    "supported_languages" TEXT[] NOT NULL DEFAULT ARRAY['pt']::TEXT[],
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "platform_settings_pkey" PRIMARY KEY ("id")
);

INSERT INTO "platform_settings" ("id", "default_timezone", "default_currency", "supported_languages", "updated_at")
VALUES ('default', 'Europe/Lisbon', 'EUR', ARRAY['pt']::TEXT[], CURRENT_TIMESTAMP);
