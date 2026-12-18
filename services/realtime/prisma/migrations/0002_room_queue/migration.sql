-- AlterTable
ALTER TABLE "Room" ADD COLUMN     "queue" JSONB NOT NULL DEFAULT '[]';
