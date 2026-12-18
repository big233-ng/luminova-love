-- Chat upgrades: media kinds (GIF/photo), replies and soft deletes.
-- Additive only: existing messages keep kind=text and no reply/tombstone.

ALTER TYPE "ChatKind" ADD VALUE IF NOT EXISTS 'gif';
ALTER TYPE "ChatKind" ADD VALUE IF NOT EXISTS 'image';

ALTER TABLE "ChatMessage" ADD COLUMN IF NOT EXISTS "replyToId" TEXT;
ALTER TABLE "ChatMessage" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
