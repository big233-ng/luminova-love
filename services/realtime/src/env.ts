import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Minimal .env loader. Looks in the current working directory, the realtime
 * package and the repository root (both `.env` and `.env.local`) so pasting
 * Supabase credentials into either a root `.env` or `services/realtime/.env`
 * just works. Existing process env always wins.
 */
const here = dirname(fileURLToPath(import.meta.url));
const packageDir = resolve(here, '..');
const repoRoot = resolve(packageDir, '..', '..');

const envFiles = [
  resolve(process.cwd(), '.env.local'),
  resolve(process.cwd(), '.env'),
  resolve(packageDir, '.env.local'),
  resolve(packageDir, '.env'),
  resolve(repoRoot, '.env.local'),
  resolve(repoRoot, '.env'),
];

const seen = new Set<string>();
for (const file of envFiles) {
  if (seen.has(file) || !existsSync(file)) continue;
  seen.add(file);
  let content = '';
  try {
    content = readFileSync(file, 'utf8');
  } catch {
    continue;
  }
  for (const line of content.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    let value = match[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    // Ignore shell-style trailing comments on unquoted values.
    if (!/^["']/.test(match[2])) value = value.replace(/\s+#.*$/, '');
    if (process.env[match[1]] === undefined || process.env[match[1]] === '') {
      process.env[match[1]] = value;
    }
  }
}

const PLACEHOLDER_PATTERNS = [
  /NEW_PASSWORD/i,
  /<[^>]+>/,
  /YOUR[-_]?(PASSWORD|PROJECT|REGION|HOST|USER)/i,
  /user:password@/i,
  /changeme/i,
  /your[-_]?password/i,
];

function isPlaceholder(value: string): boolean {
  return PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(value));
}

/** Appends the pgbouncer flags Prisma needs when talking to Supabase's transaction pooler. */
export function normalizePostgresUrl(raw: string): { url: string; pooled: boolean; port: string } {
  try {
    const url = new URL(raw.trim());
    const port = url.port || '5432';
    const pooled = port === '6543' || (url.hostname.toLowerCase().includes('pooler.supabase.com') && port === '6543');
    if (port === '6543') {
      if (!url.searchParams.has('pgbouncer')) url.searchParams.set('pgbouncer', 'true');
      // Supabase's transaction pooler recycles backend connections, which
      // invalidates Prisma's prepared statements ("prepared statement sN does
      // not exist"). Disabling the statement cache is the documented fix; the
      // pgbouncer flag alone was not enough with the client engine.
      if (!url.searchParams.has('statement_cache_size')) url.searchParams.set('statement_cache_size', '0');
      // Parallel snapshot/state queries run concurrently in one pool. A limit
      // of 1 serializes every query (each costing a full network round-trip to
      // Supabase), which made room create/join take many seconds. Long-running
      // Node servers can safely keep a small pool; serverless hosts can lower
      // this via PG_CONNECTION_LIMIT=1.
      if (!url.searchParams.has('connection_limit')) {
        url.searchParams.set('connection_limit', process.env.PG_CONNECTION_LIMIT ?? '5');
      }
      if (!url.searchParams.has('pool_timeout')) url.searchParams.set('pool_timeout', process.env.PG_POOL_TIMEOUT ?? '8');
    }
    return { url: url.toString(), pooled, port };
  } catch {
    return { url: raw.trim(), pooled: false, port: '' };
  }
}

/** Derives a direct/session connection (port 5432) for migrations from a transaction-pooler URL. */
export function deriveDirectUrl(pooledUrl: string): string | null {
  try {
    const url = new URL(pooledUrl);
    if (url.port !== '6543') return null;
    url.port = '5432';
    url.searchParams.delete('pgbouncer');
    url.searchParams.delete('connection_limit');
    return url.toString();
  } catch {
    return null;
  }
}

for (const key of ['DATABASE_URL', 'DIRECT_URL'] as const) {
  const raw = process.env[key]?.trim();
  if (raw && isPlaceholder(raw)) {
    console.warn(
      `[env] ${key} still contains the example placeholder, so it was ignored. ` +
        'Paste your real Supabase connection string into services/realtime/.env (or the Render dashboard).',
    );
    delete process.env[key];
  }
}

if (process.env.DATABASE_URL) {
  const normalized = normalizePostgresUrl(process.env.DATABASE_URL);
  process.env.DATABASE_URL = normalized.url;
  try {
    const parsed = new URL(normalized.url);
    console.log(
      `[env] DATABASE_URL → ${parsed.hostname}:${parsed.port || '5432'}${parsed.pathname}` +
        (normalized.pooled ? ' (transaction pooler)' : ''),
    );
  } catch {
    /* ignore unparseable URL; Prisma will report it */
  }
}

if (process.env.DATABASE_URL && !process.env.DIRECT_URL) {
  const derived = deriveDirectUrl(process.env.DATABASE_URL);
  if (derived) {
    process.env.DIRECT_URL = derived;
    try {
      const parsed = new URL(derived);
      console.log(`[env] DIRECT_URL not set — derived ${parsed.hostname}:${parsed.port} for migrations.`);
    } catch {
      /* ignore */
    }
  }
}
