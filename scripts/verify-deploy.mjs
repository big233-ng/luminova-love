#!/usr/bin/env node
/**
 * Deployment smoke test: checks that the hosted web + realtime services are
 * actually alive and wired together.
 *
 *   node scripts/verify-deploy.mjs
 *   WEB_URL=https://my-web.example REALTIME_URL=https://my-rt.example node scripts/verify-deploy.mjs
 */
const WEB_URL = (process.env.WEB_URL ?? 'https://luminova-love-web.onrender.com').replace(/\/+$/, '');
const REALTIME_URL = (process.env.REALTIME_URL ?? 'https://luminova-realtime.onrender.com').replace(/\/+$/, '');
const TIMEOUT_MS = Number(process.env.VERIFY_TIMEOUT_MS ?? 45000);

const results = [];

async function check(name, fn) {
  const started = Date.now();
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail, ms: Date.now() - started });
  } catch (error) {
    results.push({ name, ok: false, detail: error.message, ms: Date.now() - started });
  }
}

async function get(url, init = {}) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const routing = res.headers.get('x-render-routing');
  if (routing === 'no-server') {
    throw new Error('no server behind this URL (Render: service suspended or not deployed)');
  }
  return res;
}

await check('web app responds', async () => {
  const res = await get(WEB_URL + '/');
  if (res.status !== 200) throw new Error('HTTP ' + res.status);
  const html = await res.text();
  return `200, ${html.length} bytes`;
});

await check('realtime /health', async () => {
  const res = await get(REALTIME_URL + '/health');
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error('HTTP ' + res.status + ' (non-JSON body: ' + text.slice(0, 80) + ')');
  }
  if (res.status !== 200) {
    throw new Error(
      'HTTP ' + res.status + ' — db=' + body.db + ' ' + (body.dbError ?? text.slice(0, 120)),
    );
  }
  if (body.dbOk === false) throw new Error('database unreachable: ' + (body.dbError ?? 'unknown'));
  return '200 db=' + (body.db ?? 'unknown');
});

await check('realtime socket.io handshake', async () => {
  const res = await get(REALTIME_URL + '/socket.io/?EIO=4&transport=polling');
  if (res.status !== 200) throw new Error('HTTP ' + res.status);
  const body = await res.text();
  if (!body.startsWith('0')) throw new Error('unexpected handshake payload: ' + body.slice(0, 60));
  return 'engine.io v4 handshake ok';
});

await check('download page links the APK', async () => {
  const res = await get(WEB_URL + '/download');
  if (res.status !== 200) throw new Error('HTTP ' + res.status);
  const html = await res.text();
  if (!html.includes('luminova-love.apk')) throw new Error('/download does not link luminova-love.apk');
  return '200, APK link present';
});

await check('APK is downloadable', async () => {
  const res = await get(WEB_URL + '/luminova-love.apk', { method: 'HEAD' });
  if (res.status !== 200) throw new Error('HTTP ' + res.status);
  const length = Number(res.headers.get('content-length') ?? 0);
  if (length < 10 * 1024 * 1024) throw new Error('suspiciously small APK: ' + length + ' bytes');
  return `${(length / 1048576).toFixed(1)} MB, ${res.headers.get('content-type')}`;
});

const width = Math.max(...results.map((r) => r.name.length));
for (const r of results) {
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(width)}  ${r.detail}  (${r.ms} ms)`);
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) {
  console.log(`\nHints:`);
  console.log(`- Web:      ${WEB_URL}`);
  console.log(`- Realtime: ${REALTIME_URL}`);
  console.log('- "no server behind this URL": resume/redeploy the service in the Render dashboard.');
  console.log('- Socket handshake failing: check CLIENT_ORIGIN on the realtime service matches the web origin.');
  process.exit(1);
}
