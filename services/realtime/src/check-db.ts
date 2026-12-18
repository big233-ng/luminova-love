import './env';
import { dbMode, dbPing } from './database';

/**
 * Verifies the realtime service can reach its database.
 *
 *   npm run db:check
 *
 * Reads DATABASE_URL from the process env, services/realtime/.env(.local) or
 * the repository root .env(.local), prints what it parsed (host/port only —
 * never the password) and exits non-zero if Postgres is unreachable.
 */
const result = await dbPing();
if (result.mode === 'json') {
  console.log(
    '[db:check] DATABASE_URL is not set — the realtime service will use the local JSON store (development only).',
  );
  console.log('[db:check] Paste your Supabase transaction-pooler URL into services/realtime/.env to use Postgres.');
  process.exit(0);
}

if (result.ok) {
  console.log('[db:check] PostgreSQL connection OK — schema and pooler credentials work.');
  process.exit(0);
}

console.error(`[db:check] PostgreSQL connection FAILED: ${result.error ?? 'unknown error'}`);
console.error('[db:check] Checklist:');
console.error('  1. DATABASE_URL uses the Supabase transaction pooler (host *.pooler.supabase.com, port 6543)');
console.error('  2. The password / project ref match the current Supabase database credentials');
console.error('  3. DIRECT_URL is set (or derivable) for migrations, port 5432');
console.error('  4. The schema was pushed: npm run db:push -w @luminova/realtime');
process.exit(1);
