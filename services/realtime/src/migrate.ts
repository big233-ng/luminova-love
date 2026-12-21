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

/** Blocks the script between retries (preDeploy has no event loop to spare). */
function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * `migrate deploy` is idempotent, so a transient pooler/network failure must
 * not abort the whole Render deploy. Retry a few times before giving up - a
 * flaky Supabase connection used to leave the live site on an old build.
 */
let status = 1;
for (let attempt = 1; attempt <= 4; attempt += 1) {
  const result = spawnSync(
    process.execPath,
    [cli, 'migrate', 'deploy', ...process.argv.slice(2)],
    { cwd: packageDir, env: process.env, encoding: 'utf8' },
  );
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) {
    console.error('[migrate] Failed to run Prisma:', result.error.message);
    status = 1;
  } else {
    status = result.status ?? 1;
  }
  if (status === 0) break;
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  const transient = /P1001|P1002|P1008|P1017|P2024|Can't reach database|timed out|timeout|ECONNRESET|ETIMEDOUT/i.test(output);
  if (!transient || attempt === 4) break;
  const wait = attempt * 5000;
  console.warn(`[migrate] transient database error on attempt ${attempt} - retrying in ${wait / 1000}s`);
  sleepSync(wait);
}
process.exit(status);
