-- Niveles por victorias: el jugador ya no elige su nivel; sube solo según sus victorias oficiales
ALTER TABLE "platform_settings"
  ADD COLUMN "level_intermediate_wins" INTEGER NOT NULL DEFAULT 10,
  ADD COLUMN "level_advanced_wins" INTEGER NOT NULL DEFAULT 25,
  ADD COLUMN "level_expert_wins" INTEGER NOT NULL DEFAULT 50,
  ADD COLUMN "level_professional_wins" INTEGER NOT NULL DEFAULT 100;

-- Todos los perfiles (salvo los validados externamente por SUPERADMIN) pasan al nivel que respaldan
-- sus victorias: Principiante si no tienen.
CREATE TEMP TABLE "_level_by_wins" AS
SELECT p."id", p."player_id", p."game_id", p."competitive_level" AS "previous_level", r."rank_name",
       COALESCE(s."wins", 0) AS "wins",
       (CASE
          WHEN COALESCE(s."wins", 0) >= 100 THEN 'PROFESSIONAL'
          WHEN COALESCE(s."wins", 0) >= 50 THEN 'EXPERT'
          WHEN COALESCE(s."wins", 0) >= 25 THEN 'ADVANCED'
          WHEN COALESCE(s."wins", 0) >= 10 THEN 'INTERMEDIATE'
          ELSE 'BEGINNER'
        END)::"CompetitiveLevel" AS "new_level"
FROM "player_game_profiles" p
LEFT JOIN "player_game_statistics" s ON s."player_id" = p."player_id" AND s."game_id" = p."game_id"
LEFT JOIN "game_ranks" r ON r."id" = p."game_rank_id"
WHERE p."verification_type" <> 'EXTERNAL_VERIFIED';

INSERT INTO "player_game_history" ("id", "player_id", "game_id", "previous_rank", "new_rank", "previous_level", "new_level", "source", "recorded_at")
SELECT gen_random_uuid(), "player_id", "game_id", "rank_name", "rank_name", "previous_level", "new_level", 'PLATFORM_VERIFIED', CURRENT_TIMESTAMP
FROM "_level_by_wins"
WHERE "previous_level" <> "new_level";

UPDATE "player_game_profiles" p
SET "competitive_level" = l."new_level",
    "verification_type" = 'PLATFORM_VERIFIED',
    "verification_source" = l."wins" || CASE WHEN l."wins" = 1 THEN ' victoria oficial' ELSE ' victorias oficiales' END,
    "verified_at" = CURRENT_TIMESTAMP
FROM "_level_by_wins" l
WHERE p."id" = l."id";

DROP TABLE "_level_by_wins";
