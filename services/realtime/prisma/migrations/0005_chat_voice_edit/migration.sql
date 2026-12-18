-- Chat: voice notes (audio kind) and edited-message tracking.
ALTER TYPE "ChatKind" ADD VALUE IF NOT EXISTS 'audio';

ALTER TABLE "ChatMessage" ADD COLUMN IF NOT EXISTS "editedAt" TIMESTAMP(3);
