-- Supabase exposes the public schema through its Data API to the anon and
-- authenticated roles, which receive default table grants. This app never uses
-- that API — only the realtime service talks to Postgres through Prisma as the
-- owner role, which bypasses RLS. Enable RLS with no permissive policies so a
-- leaked anon key cannot read or modify any table.
ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Room" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RoomMember" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ChatMessage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TimelineEntry" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MovieState" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MusicState" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DrawingStroke" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "GameState" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WorldState" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WaveState" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PushSubscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AiResponse" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BiometricSample" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BillingCheckout" ENABLE ROW LEVEL SECURITY;
