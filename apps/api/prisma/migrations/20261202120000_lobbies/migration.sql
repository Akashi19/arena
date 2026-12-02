-- Salas (lobbies): partidas de única vez entre 2 participantes, con chat
ALTER TABLE "tournaments" ADD COLUMN "is_lobby" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "lobby_messages" (
    "id" UUID NOT NULL,
    "tournament_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "body" VARCHAR(500) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lobby_messages_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "lobby_messages_tournament_id_created_at_idx" ON "lobby_messages"("tournament_id", "created_at");

CREATE INDEX "tournaments_is_lobby_status_idx" ON "tournaments"("is_lobby", "status");

ALTER TABLE "lobby_messages" ADD CONSTRAINT "lobby_messages_tournament_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "lobby_messages" ADD CONSTRAINT "lobby_messages_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
