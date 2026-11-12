-- Contas de dono, sala e cozinha passam a gestor do restaurante.
UPDATE "users" SET "role" = 'ADMIN' WHERE "role"::text IN ('OWNER', 'STAFF', 'KITCHEN');

ALTER TABLE "users" ALTER COLUMN "role" DROP DEFAULT;

CREATE TYPE "UserRole_new" AS ENUM ('SUPER_ADMIN', 'ADMIN');

ALTER TABLE "users"
  ALTER COLUMN "role" TYPE "UserRole_new"
  USING ("role"::text::"UserRole_new");

DROP TYPE "UserRole";

ALTER TYPE "UserRole_new" RENAME TO "UserRole";

ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'ADMIN';
