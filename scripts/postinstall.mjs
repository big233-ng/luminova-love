// Generate the Prisma client after `npm install` so the TypeScript build has
// the generated enums/models even on fresh CI or Render checkouts.
// Failures are non-fatal (e.g. when installing with --omit=dev).
import { spawnSync } from 'node:child_process';

const result = spawnSync(
  'npm',
  ['run', 'prisma:generate', '-w', '@luminova/realtime'],
  { stdio: 'inherit', shell: process.platform === 'win32' },
);

if (result.status !== 0) {
  console.warn('[postinstall] prisma generate skipped (exit ' + (result.status ?? 'unknown') + ')');
}
process.exit(0);
