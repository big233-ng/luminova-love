/**
 * `prisma migrate deploy` with the same .env loading / pooler URL
 * normalization the realtime server uses.
 *
 * Loading Prisma's own CLI from package.json scripts would not run
 * `src/env.ts`, so on Render a missing `DIRECT_URL` or a transaction-pooler
 * `DATABASE_URL` without `?pgbouncer=true` would fail the pre-deploy step.
 * Importing `./env` here derives `DIRECT_URL` from `DATABASE_URL` and prints
 * which database is being migrated (credentials are never logged).
 */
import './env';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const packageDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

if (!process.env.DATABASE_URL) {
  console.error(
    '[migrate] DATABASE_URL is not set. Add it to the service environment ' +
      '(Render > Environment) or services/realtime/.env — see docs/SUPABASE.md.',
  );
  process.exit(1);
}

if (!process.env.DIRECT_URL) {
  // `env.ts` derives the 5432 session URL from a 6543 transaction-pooler URL.
  // For direct/session URLs (or unusual hosts) fall back to DATABASE_URL.
  process.env.DIRECT_URL = process.env.DATABASE_URL;
  console.warn('[migrate] DIRECT_URL not set — using DATABASE_URL for the migration connection.');
}

function resolvePrismaCli(): string | null {
  try {
    const require = createRequire(import.meta.url);
    return require.resolve('prisma/build/index.js');
  } catch {
    /* fall through to manual lookup */
  }
  const candidates = [
    resolve(packageDir, 'node_modules/prisma/build/index.js'),
    resolve(packageDir, '..', '..', 'node_modules/prisma/build/index.js'),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

const cli = resolvePrismaCli();
if (!cli) {
  console.error('[migrate] Could not find the Prisma CLI. Run `npm install` from the repo root.');
  process.exit(1);
}

const result = spawnSync(
  process.execPath,
  [cli, 'migrate', 'deploy', ...process.argv.slice(2)],
  { stdio: 'inherit', cwd: packageDir, env: process.env },
);

if (result.error) {
  console.error('[migrate] Failed to run Prisma:', result.error.message);
  process.exit(1);
}
process.exit(result.status ?? 1);
