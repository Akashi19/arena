-- Tiempo límite de las salas
ALTER TABLE "tournaments" ADD COLUMN "lobby_closes_at" TIMESTAMP(3);

DROP INDEX IF EXISTS "tournaments_is_lobby_status_idx";
CREATE INDEX "tournaments_is_lobby_status_lobby_closes_at_idx" ON "tournaments"("is_lobby", "status", "lobby_closes_at");

CREATE TABLE "platform_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "lobby_individual_minutes" INTEGER NOT NULL DEFAULT 30,
    "lobby_team_minutes" INTEGER NOT NULL DEFAULT 90,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "platform_settings_pkey" PRIMARY KEY ("id")
);

INSERT INTO "platform_settings" ("id", "updated_at") VALUES ('default', CURRENT_TIMESTAMP) ON CONFLICT DO NOTHING;

-- Salas existentes: 30 min (1 vs 1) o 90 min (equipos) desde la hora de inicio
UPDATE "tournaments"
SET "lobby_closes_at" = "starts_at" + (CASE WHEN "mode" = 'TEAM' THEN INTERVAL '90 minutes' ELSE INTERVAL '30 minutes' END)
WHERE "is_lobby" = true;
