# Supabase shared database

The web app and Android app use the same realtime service. The realtime service selects
Prisma/Postgres whenever `DATABASE_URL` is set; without it, it uses the local JSON fallback.

## Required environment variables

```env
DATABASE_URL="postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres?pgbouncer=true"
DIRECT_URL="postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres"
```

Use the Supabase **transaction pooler** URL for `DATABASE_URL` and the **direct/session**
connection URL for `DIRECT_URL`. Never commit real values.

## Apply the schema

```bash
cd luminova-love
npm install
npm run prisma:generate -w @luminova/realtime
npm run db:push -w @luminova/realtime
```

For production deployments, use `npm run db:migrate -w @luminova/realtime` after creating
and checking a migration in `services/realtime/prisma/migrations`. The Render blueprint runs
this command as the realtime service's pre-deploy step after both URLs are configured.

## Shared app behavior

- Web and Android both connect to the same realtime service.
- The realtime service reads/writes the same Supabase tables for both clients.
- Room, chat, timeline, media, games, world, waves, AI responses, samples and billing
  records are all persisted.
- `DATABASE_URL` is server-only; browser/mobile clients never receive database credentials.
- Production realtime startup fails explicitly if `DATABASE_URL` is missing; JSON persistence
  is only the local development fallback and is not suitable for Render's ephemeral filesystem.
