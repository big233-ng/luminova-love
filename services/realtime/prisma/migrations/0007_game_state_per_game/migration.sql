-- One GameState row per room and game. Before this, all games in a room shared
-- a single row, so playing one game overwrote the others' state.
ALTER TABLE "GameState" DROP CONSTRAINT "GameState_pkey";
ALTER TABLE "GameState" ADD CONSTRAINT "GameState_pkey" PRIMARY KEY ("roomId", "game");
