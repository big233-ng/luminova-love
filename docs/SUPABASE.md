# Supabase shared database

The web app and Android app use the same realtime service. The realtime service selects
Prisma/Postgres whenever `DATABASE_URL` is set; without it, it uses the local JSON fallback.
Production refuses to boot without `DATABASE_URL`, so a hosted deploy can never silently
store rooms in an ephemeral JSON file.

**Where do the credentials go?** `.env.example` is only a template and is never loaded.
Put the real values in one of these places (process env always wins):

- Local dev: `services/realtime/.env` (or `services/realtime/.env.local`, or a root `.env`)
- Render: Dashboard → `luminova-love` → Environment → `DATABASE_URL` and `DIRECT_URL`
  (both are declared `sync: false` in `render.yaml`; the one combined service runs web + realtime)

The browser and the Android app **never** talk to Supabase directly. They only talk to the
realtime service, which owns the database connection.

## Required environment variables

```env
# Supabase Dashboard → Connect → Transaction pooler (port 6543). Paste as-is.
DATABASE_URL="postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres"
# Session/direct connection (port 5432) for migrations. Optional: derived from
# DATABASE_URL by switching the port to 5432 when left blank.
DIRECT_URL="postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres"
```

Use the Supabase **transaction pooler** URL (port 6543) for `DATABASE_URL` and the
**session pooler** or direct connection URL (port 5432) for `DIRECT_URL`. Never commit
real values. For port `6543` the realtime service automatically appends
`?pgbouncer=true&connection_limit=5&pool_timeout=20`. The connection limit lets the
snapshot/state queries run in parallel over a few pooled connections instead of
serializing on one; it can be lowered with `PG_CONNECTION_LIMIT` (for example
`PG_CONNECTION_LIMIT=1` on a serverless host with tight connection limits). Placeholder
values containing `NEW_PASSWORD`, `<...>` or `YOUR_PASSWORD` are ignored with a warning so
a copied template can never masquerade as a working database.

### Region matters

Realtime actions (create/join room, chat, game taps) each wait on the database, so put the
Render service in a region close to the Supabase project. The bundled `render.yaml` uses
`region: frankfurt` on the combined `luminova-love` service to sit next to a Supabase `eu-west-1` (Ireland)
project. If your Supabase project is in another region, change the Render region (or
create a Supabase project closer to your players) — a far-away database shows up directly
as slower rooms.

## Verify the connection

```bash
cd luminova-love
npm run db:check          # loads env, prints DB host/port (never password), runs SELECT 1
```

`npm run db:check` exits 0 with `PostgreSQL connection OK` when the credentials work. It
prints `DATABASE_URL is not set` when only the JSON dev store will be used. The running
realtime service also reports its mode at `GET /health`:

```json
{ "ok": true, "service": "luminova-realtime", "db": "postgres", "dbOk": true }
```

If the database is unreachable, `/health` returns HTTP 503 with a sanitized `dbError`
(password stripped) so Render's health check and `npm run verify:deploy` surface it
instead of letting room joins fail silently.

## Apply the schema

```bash
cd luminova-love
npm install
npm run prisma:generate -w @luminova/realtime
npm run db:push -w @luminova/realtime
```

For production deployments, use `npm run db:migrate -w @luminova/realtime` after creating and
checking a migration in `services/realtime/prisma/migrations`. That runs
`services/realtime/src/migrate.ts`, which loads `src/env.ts` (normalizing `DATABASE_URL` and
deriving `DIRECT_URL` from a 6543 pooler URL when blank) and then runs `prisma migrate deploy`.
The Render blueprint runs this command as the combined service's pre-deploy step after the URLs
are configured. Do not use `db:push` on a production database — apply the checked-in migrations
instead.

The migrations create all 15 app tables (`User`, `Room`, `RoomMember`, `ChatMessage`,
`TimelineEntry`, `MovieState`, `MusicState`, `DrawingStroke`, `GameState`, `WorldState`,
`WaveState`, `PushSubscription`, `AiResponse`, `BiometricSample`, `BillingCheckout`) and
7 enums, add `Room.queue`, and turn on Row Level Security on every app table with no
permissive policies. The realtime service connects as the table owner through Prisma, so
it is unaffected; leaked Supabase `anon`/`authenticated` keys cannot read or modify any
app table through the Supabase Data API. Only the Prisma service (server-side) talks to
Postgres — the web app and Android app never use the Supabase client directly.

## Shared app behavior

- Web and Android both connect to the same realtime service.
- The realtime service reads/writes the same Supabase tables for both clients.
- Room, chat, timeline, media, games, world, waves, AI responses, samples and billing
  records are all persisted.
- `DATABASE_URL` is server-only; browser/mobile clients never receive database credentials.
