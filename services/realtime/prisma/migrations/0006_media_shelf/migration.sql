-- Shared media shelf: titles/songs imported from YouTube, YT Music,
-- Spotify, MovieBox, Netflix and pasted links, kept per room so both
-- partners can continue them together on any device.
CREATE TABLE IF NOT EXISTS "MediaShelfEntry" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "addedBy" TEXT NOT NULL,
    "addedByName" TEXT NOT NULL DEFAULT '',
    "source" TEXT NOT NULL DEFAULT 'link',
    "kind" TEXT NOT NULL DEFAULT 'link',
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'wanted',
    "progress" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "positionSec" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "durationSec" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MediaShelfEntry_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MediaShelfEntry_roomId_url_key" ON "MediaShelfEntry"("roomId", "url");
CREATE INDEX IF NOT EXISTS "MediaShelfEntry_roomId_updatedAt_idx" ON "MediaShelfEntry"("roomId", "updatedAt");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'MediaShelfEntry_roomId_fkey'
  ) THEN
    ALTER TABLE "MediaShelfEntry"
      ADD CONSTRAINT "MediaShelfEntry_roomId_fkey"
      FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
