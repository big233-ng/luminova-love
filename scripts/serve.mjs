#!/usr/bin/env node
/**
 * Combined single-service server: Next.js web app + Socket.IO realtime API
 * behind one public origin/port.
 *
 *   public :$PORT
 *     /socket.io/*, /health, /api/push/*, /api/billing/*, /api/rooms/*  -> realtime (internal port)
 *     everything else (pages, /_next/*, /api/uploads/*, ...)            -> Next.js (internal port)
 *
 * Both children bind 127.0.0.1 only; Render terminates TLS and forwards to
 * $PORT. WebSocket upgrades on /socket.io are tunnelled raw. This is what
 * `npm run start` (and render.yaml) runs, so the browser can use same-origin
 * realtime without CORS or a second hostname.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const publicPort = Number(process.env.PORT) || 3000;
const publicHost = process.env.HOST || '0.0.0.0';
const production = (process.env.NODE_ENV ?? 'production') === 'production';

const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

function firstExisting(candidates, label) {
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) {
    console.error(`[serve] Could not find ${label}. Run \`npm ci --include=dev\` from the repo root.`);
    process.exit(1);
  }
  return found;
}

const tsxCli = firstExisting(
  [
    resolve(repoRoot, 'services/realtime/node_modules/tsx/dist/cli.mjs'),
    resolve(repoRoot, 'node_modules/tsx/dist/cli.mjs'),
  ],
  'tsx (needed to start the realtime service)',
);
const nextBin = firstExisting(
  [
    resolve(repoRoot, 'apps/web/node_modules/next/dist/bin/next'),
    resolve(repoRoot, 'node_modules/next/dist/bin/next'),
  ],
  'Next.js (run `npm run build` first)',
);

/** Ask the OS for a free loopback port. */
function freePort() {
  return new Promise((resolvePromise, reject) => {
    const probe = net.createServer();
    probe.unref();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      probe.close(() => resolvePromise(port));
    });
  });
}

function isRealtimePath(rawUrl = '') {
  const path = rawUrl.split('?')[0];
  return (
    path === '/socket.io' ||
    path.startsWith('/socket.io/') ||
    path === '/health' ||
    path === '/api/push' ||
    path.startsWith('/api/push/') ||
    path === '/api/billing' ||
    path.startsWith('/api/billing/') ||
    path === '/api/rooms' ||
    path.startsWith('/api/rooms/')
  );
}

let realtimePort = 0;
let webPort = 0;
let shuttingDown = false;

/** @type {Map<string, { args: string[], cwd: string, env: NodeJS.ProcessEnv, restarts: number[] }>} */
const specs = new Map();
/** @type {Map<string, import('node:child_process').ChildProcess | null>} */
const children = new Map();
/** @type {Set<import('node:stream').Duplex>} */
const tunnels = new Set();

function startChild(name) {
  const spec = specs.get(name);
  if (!spec || shuttingDown) return;
  const child = spawn(process.execPath, spec.args, {
    cwd: spec.cwd,
    env: spec.env,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  children.set(name, child);
  let handled = false;
  const onGone = (detail) => {
    if (handled) return;
    handled = true;
    if (children.get(name) === child) children.set(name, null);
    if (shuttingDown) return;
    console.error(`[serve] ${name} stopped (${detail}) — restarting shortly.`);
    scheduleRestart(name);
  };
  child.on('error', (error) => onGone(error.message));
  child.on('exit', (code, signal) => onGone(signal ? `signal ${signal}` : `code ${code}`));
}

function scheduleRestart(name) {
  if (shuttingDown) return;
  const spec = specs.get(name);
  if (!spec) return;
  const now = Date.now();
  spec.restarts = spec.restarts.filter((time) => now - time < 60_000);
  spec.restarts.push(now);
  const delay = spec.restarts.length > 5 ? 15_000 : Math.min(spec.restarts.length * 1000, 5000);
  const timer = setTimeout(() => {
    if (shuttingDown) return;
    if (!children.get(name)) startChild(name);
  }, delay);
  timer.unref?.();
}

// ---------------------------------------------------------------- HTTP proxy

const upstreamAgent = new http.Agent({ keepAlive: true, maxSockets: 256 });

function forwardedHeaders(req, targetPort) {
  const headers = {};
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    const lower = key.toLowerCase();
    if (HOP_BY_HOP.has(lower)) continue;
    headers[lower] = value;
  }
  const host = req.headers.host;
  if (host && !headers['x-forwarded-host']) headers['x-forwarded-host'] = host;
  // Render terminates TLS in front of us; keep the client-visible scheme.
  if (!headers['x-forwarded-proto']) {
    headers['x-forwarded-proto'] = String(req.headers['x-forwarded-proto'] ?? 'http');
  }
  const remote = req.socket.remoteAddress;
  if (remote) {
    headers['x-forwarded-for'] = headers['x-forwarded-for']
      ? `${headers['x-forwarded-for']}, ${remote}`
      : remote;
  }
  // Point Host at the loopback child; x-forwarded-host keeps the public name.
  headers.host = `127.0.0.1:${targetPort}`;
  return headers;
}

function forwardHttp(req, res, targetPort, realtime) {
  const proxyReq = http.request(
    {
      hostname: '127.0.0.1',
      port: targetPort,
      method: req.method,
      path: req.url,
      headers: forwardedHeaders(req, targetPort),
      agent: upstreamAgent,
    },
    (proxyRes) => {
      const headers = {};
      for (const [key, value] of Object.entries(proxyRes.headers)) {
        if (value === undefined) continue;
        const lower = key.toLowerCase();
        if (HOP_BY_HOP.has(lower)) continue;
        headers[lower] = value;
      }
      res.writeHead(proxyRes.statusCode ?? 502, proxyRes.statusMessage ?? '', headers);
      proxyRes.on('error', () => res.destroy());
      proxyRes.pipe(res);
    },
  );
  proxyReq.on('error', (error) => {
    if (res.headersSent) {
      res.destroy();
      return;
    }
    res.writeHead(502, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(
      JSON.stringify({
        ok: false,
        error: realtime
          ? 'Realtime service is starting or unavailable.'
          : 'Web service is starting or unavailable.',
        detail: error.code || error.message,
      }),
    );
  });
  req.on('error', () => proxyReq.destroy());
  res.on('close', () => {
    if (!res.writableEnded) proxyReq.destroy();
  });
  req.pipe(proxyReq);
}

const publicServer = http.createServer((req, res) => {
  const realtime = isRealtimePath(req.url ?? '/');
  if (!realtimePort || !webPort) {
    res.writeHead(503, { 'content-type': 'application/json; charset=utf-8', 'retry-after': '2' });
    res.end(JSON.stringify({ ok: false, error: 'Server is starting.' }));
    return;
  }
  forwardHttp(req, res, realtime ? realtimePort : webPort, realtime);
});

// Long movie uploads / long-polling must not be cut by the HTTP request timer.
publicServer.requestTimeout = 0;
publicServer.headersTimeout = 60_000;
publicServer.keepAliveTimeout = 65_000;

// ------------------------------------------------------- WebSocket / upgrade

function upgradeHead(req, targetPort) {
  const lines = [`${req.method || 'GET'} ${req.url || '/'} HTTP/1.1`];
  const raw = req.rawHeaders;
  let hasForwardedHost = false;
  for (let i = 0; i < raw.length; i += 2) {
    if (raw[i].toLowerCase() === 'x-forwarded-host') hasForwardedHost = true;
  }
  for (let i = 0; i < raw.length; i += 2) {
    const name = raw[i];
    const value = raw[i + 1];
    if (name.toLowerCase() === 'host') {
      lines.push(`Host: 127.0.0.1:${targetPort}`);
    } else {
      lines.push(`${name}: ${value}`);
    }
  }
  if (!hasForwardedHost && req.headers.host) lines.push(`X-Forwarded-Host: ${req.headers.host}`);
  return `${lines.join('\r\n')}\r\n\r\n`;
}

publicServer.on('upgrade', (req, socket, head) => {
  if (!realtimePort || !webPort) {
    socket.destroy();
    return;
  }
  const targetPort = isRealtimePath(req.url ?? '/') ? realtimePort : webPort;
  const upstream = net.connect({ host: '127.0.0.1', port: targetPort });
  tunnels.add(socket);
  tunnels.add(upstream);
  let connected = false;
  const cleanup = () => {
    tunnels.delete(socket);
    tunnels.delete(upstream);
    if (!socket.destroyed) socket.destroy();
    if (!upstream.destroyed) upstream.destroy();
  };
  socket.setNoDelay(true);
  upstream.setNoDelay(true);
  upstream.once('connect', () => {
    connected = true;
    upstream.write(upgradeHead(req, targetPort));
    if (head && head.length) upstream.write(head);
    upstream.pipe(socket);
    socket.pipe(upstream);
  });
  upstream.on('error', () => {
    if (!connected && socket.writable) {
      socket.write('HTTP/1.1 502 Bad Gateway\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\n');
    }
    cleanup();
  });
  upstream.on('close', cleanup);
  socket.on('error', cleanup);
  socket.on('close', cleanup);
});

// ------------------------------------------------------------------ startup

async function main() {
  realtimePort = Number(process.env.REALTIME_INTERNAL_PORT) || (await freePort());
  webPort = Number(process.env.WEB_INTERNAL_PORT) || (await freePort());
  while (webPort === realtimePort || webPort === publicPort) webPort = await freePort();
  while (realtimePort === publicPort) realtimePort = await freePort();

  const baseEnv = { ...process.env };
  if (production) {
    if (!baseEnv.DATABASE_URL && !existsSync(resolve(repoRoot, 'services/realtime/.env'))) {
      console.warn(
        '[serve] DATABASE_URL is not set — the realtime service will refuse to start in production. ' +
          'Add DATABASE_URL (and optionally DIRECT_URL) in the Render dashboard > Environment.',
      );
    }
  }

  specs.set('realtime', {
    args: [tsxCli, 'src/index.ts'],
    cwd: resolve(repoRoot, 'services/realtime'),
    env: {
      ...baseEnv,
      NODE_ENV: baseEnv.NODE_ENV || 'production',
      PORT: String(realtimePort),
      // Internal only: the public gateway above is the sole exposed port.
      HOST: '127.0.0.1',
    },
    restarts: [],
  });
  specs.set('web', {
    args: [nextBin, 'start', '-p', String(webPort), '-H', '127.0.0.1'],
    cwd: resolve(repoRoot, 'apps/web'),
    env: {
      ...baseEnv,
      NODE_ENV: baseEnv.NODE_ENV || 'production',
      PORT: String(webPort),
      HOSTNAME: '127.0.0.1',
    },
    restarts: [],
  });

  publicServer.on('error', (error) => {
    console.error(`[serve] public server error on ${publicHost}:${publicPort}:`, error.message);
    process.exit(1);
  });
  publicServer.listen(publicPort, publicHost, () => {
    console.log(
      `[serve] Luminova Love ready on http://${publicHost === '0.0.0.0' ? 'localhost' : publicHost}:${publicPort}` +
        ` (web :${webPort}, realtime :${realtimePort}, mode=${production ? 'production' : 'development'}).`,
    );
    console.log(
      `[serve] Same-origin realtime paths: /socket.io, /health, /api/push, /api/billing, /api/rooms.`,
    );
  });

  startChild('realtime');
  startChild('web');
}

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[serve] ${signal} received — stopping web and realtime...`);
  for (const tunnel of tunnels) {
    try {
      tunnel.destroy();
    } catch {
      /* ignore */
    }
  }
  tunnels.clear();
  try {
    publicServer.close();
  } catch {
    /* not listening yet */
  }
  let pending = 0;
  for (const child of children.values()) {
    if (child && child.exitCode === null) pending += 1;
  }
  if (pending === 0) {
    process.exit(0);
    return;
  }
  const done = () => {
    pending -= 1;
    if (pending <= 0) process.exit(0);
  };
  for (const child of children.values()) {
    if (!child || child.exitCode !== null) continue;
    child.once('exit', done);
    try {
      child.kill('SIGTERM');
    } catch {
      done();
    }
  }
  const timer = setTimeout(() => {
    for (const child of children.values()) {
      try {
        child?.kill('SIGKILL');
      } catch {
        /* ignore */
      }
    }
    process.exit(0);
  }, 4000);
  timer.unref?.();
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));

main().catch((error) => {
  console.error('[serve] failed to start:', error);
  process.exit(1);
});
