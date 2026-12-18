/**
 * Resolves the realtime (Socket.IO) server URL at runtime in the browser.
 *
 * The app can be deployed in two shapes:
 *
 *   1. **Single service** (recommended, used by `npm run start` and the bundled
 *      render.yaml): one Node server proxies `/socket.io`, `/health` and the
 *      realtime REST routes to Socket.IO on the same origin as the web app.
 *      The browser talks to `window.location.origin` — no CORS, no second URL.
 *   2. **Split services**: a web service plus a separate realtime service
 *      (`NEXT_PUBLIC_SERVER_URL` or `<name>-web.onrender.com` → `<name>-realtime.onrender.com`).
 *
 * `NEXT_PUBLIC_SERVER_URL` is inlined at build time, so a build without it used
 * to send every browser/device to `http://localhost:4000` — which on a phone
 * means the phone itself. Resolution:
 *
 *   1. `?server=` query parameter (persisted to localStorage) or manual override
 *   2. same-origin `/health` answering as `luminova-realtime` (single service)
 *   3. `NEXT_PUBLIC_SERVER_URL`, unless it points at loopback while the page
 *      itself is served from a non-local host
 *   4. derived candidates:
 *        - `luminova-love-web.onrender.com` → `luminova-realtime.onrender.com`
 *        - `<name>-web.onrender.com`        → `<name>-realtime.onrender.com`
 *        - any other hosted host            → `DEFAULT_HOSTED_SERVER_URL`
 *        - localhost / LAN IP               → same host on port 4000
 *
 * Every candidate is probed with `GET /health`; the first live realtime server
 * wins, so a stale baked URL can never strand the app when the same-origin
 * server is up. If nothing answers, the UI shows the chosen URL and Retry.
 * Retired hostnames saved from older builds are dropped from storage.
 */
export const DEFAULT_HOSTED_SERVER_URL = 'https://luminova-love.onrender.com';
export const SERVER_URL_STORAGE_KEY = 'luminova.serverUrl';

const CONFIGURED_SERVER_URL = process.env.NEXT_PUBLIC_SERVER_URL;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const PROBE_TIMEOUT_MS = 3500;
// Retired hostnames from older deployments. A browser that saved one of these
// manually must fall back to auto-detection instead of retrying a dead host.
const RETIRED_SERVER_URLS = new Set([
  'https://luminova-realtime.onrender.com',
  'https://luminova-love-web.onrender.com',
  'http://luminova-love-web.onrender.com',
]);

export function normalizeServerUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let value = raw.trim();
  if (!value) return null;
  value = value.replace(/\/+$/, '');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    const isLocal = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?)(:|\/|$)/i.test(value);
    value = `${isLocal ? 'http' : 'https'}://${value}`;
  }
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname) return null;
    return url.origin;
  } catch {
    return null;
  }
}

function isLoopbackHost(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname.toLowerCase());
}

/** Localhost and private LAN hosts (where same-host :4000 dev servers live). */
export function isLanHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    isLoopbackHost(host) ||
    host.endsWith('.local') ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
}

function storageGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* storage blocked (private mode / WebView) — keep in-memory override */
  }
}

/** Manual override / `?server=` from storage, dropping retired dead hosts. */
function savedOverride(): string | null {
  const saved = normalizeServerUrl(storageGet(SERVER_URL_STORAGE_KEY));
  if (!saved) return null;
  if (RETIRED_SERVER_URLS.has(saved)) {
    storageSet(SERVER_URL_STORAGE_KEY, null);
    return null;
  }
  return saved;
}

function currentPage(): URL | null {
  if (typeof window === 'undefined') return null;
  try {
    return new URL(window.location.href);
  } catch {
    return null;
  }
}

/** The build-time URL, unless it is loopback while the page is remote. */
function configuredCandidate(page: URL): string | null {
  const configured = normalizeServerUrl(CONFIGURED_SERVER_URL);
  if (!configured) return null;
  const configuredHost = new URL(configured).hostname;
  if (!isLoopbackHost(configuredHost) || isLanHost(page.hostname)) return configured;
  return null;
}

function derivedCandidates(page: URL): string[] {
  const host = page.hostname.toLowerCase();
  const list: string[] = [];
  if (host === 'luminova-love-web.onrender.com') list.push(DEFAULT_HOSTED_SERVER_URL);
  const sibling = host.match(/^(.+)-web(\.onrender\.com)$/);
  if (sibling) list.push(`${page.protocol}//${sibling[1]}-realtime${sibling[2]}`);
  if (host.endsWith('.onrender.com') && !sibling) list.push(DEFAULT_HOSTED_SERVER_URL);
  if (isLanHost(host)) {
    list.push(`${page.protocol}//${host}:4000`);
  } else if (!host.endsWith('.onrender.com')) {
    list.push(DEFAULT_HOSTED_SERVER_URL);
  }
  return list.filter((value, index) => list.indexOf(value) === index);
}

/** All candidate URLs for this page, in probe order (same origin first). */
export function serverUrlCandidates(page: URL): string[] {
  const list: string[] = [];
  const add = (value: string | null | undefined) => {
    const normalized = normalizeServerUrl(value);
    if (normalized && !list.includes(normalized)) list.push(normalized);
  };
  if (page.protocol === 'http:' || page.protocol === 'https:') add(page.origin);
  add(configuredCandidate(page));
  for (const derived of derivedCandidates(page)) add(derived);
  return list;
}

/** Returns true when `url` answers `/health` as the Luminova realtime service. */
export async function probeRealtime(url: string, timeoutMs = PROBE_TIMEOUT_MS): Promise<boolean> {
  if (typeof fetch === 'undefined') return false;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(`${url}/health`, {
      method: 'GET',
      cache: 'no-store',
      mode: 'cors',
      signal: controller?.signal,
    });
    // 503 = realtime service is there but its database is not ready yet.
    if (!res.ok && res.status !== 503) return false;
    const data = (await res.json()) as { service?: string };
    return data?.service === 'luminova-realtime';
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

let cached: string | null = null;
let detected: Promise<string> | null = null;

/** Computes the best URL synchronously without probing (used for SSR / first paint). */
export function resolveServerUrl(override?: string | null): string {
  const configured = normalizeServerUrl(CONFIGURED_SERVER_URL);
  if (typeof window === 'undefined') return configured ?? DEFAULT_HOSTED_SERVER_URL;
  const page = currentPage();
  if (!page) return configured ?? DEFAULT_HOSTED_SERVER_URL;

  const saved = override !== undefined ? normalizeServerUrl(override) : savedOverride();
  if (saved && !RETIRED_SERVER_URLS.has(saved)) return saved;

  const candidates = serverUrlCandidates(page);
  return candidates[0] ?? configured ?? DEFAULT_HOSTED_SERVER_URL;
}

/**
 * Picks the realtime server that actually answers. Results are memoized; pass
 * `{ force: true }` after the user changes the server to re-probe.
 */
export function detectServerUrl(options?: { force?: boolean }): Promise<string> {
  if (detected && !options?.force) return detected;
  detected = (async () => {
    if (typeof window === 'undefined') return resolveServerUrl();
    const page = currentPage();
    if (!page) return resolveServerUrl();

    // Explicit `?server=` or a manual override always wins — never overridden by probing.
    try {
      const query = new URLSearchParams(window.location.search).get('server');
      const fromQuery = normalizeServerUrl(query);
      if (fromQuery) {
        storageSet(SERVER_URL_STORAGE_KEY, fromQuery);
        cached = fromQuery;
        return cached;
      }
    } catch {
      /* ignore malformed location */
    }
    const saved = savedOverride();
    if (saved) {
      cached = saved;
      return cached;
    }

    const candidates = serverUrlCandidates(page);
    for (const candidate of candidates) {
      if (await probeRealtime(candidate)) {
        cached = candidate;
        return cached;
      }
    }

    // Nothing answered; choose the most useful URL to show in the retry UI.
    const lan = isLanHost(page.hostname);
    const configured = configuredCandidate(page);
    const derived = derivedCandidates(page);
    let fallback: string | null;
    if (lan) {
      fallback = configured ?? normalizeServerUrl(`${page.protocol}//${page.hostname}:4000`) ?? derived[0] ?? candidates[0] ?? null;
    } else if (/^(.+)-web\.onrender\.com$/i.test(page.hostname)) {
      // Split deployment: point at the sibling realtime service that is down.
      fallback = configured ?? derived[0] ?? candidates[0] ?? null;
    } else {
      // Single-service host (e.g. luminova-love.onrender.com): same-origin is the realtime address.
      fallback = configured ?? candidates[0] ?? derived[0] ?? null;
    }
    cached = fallback ?? DEFAULT_HOSTED_SERVER_URL;
    return cached;
  })();
  return detected;
}

export function getServerUrl(): string {
  if (cached) return cached;
  if (typeof window !== 'undefined') {
    try {
      const query = new URLSearchParams(window.location.search).get('server');
      const fromQuery = normalizeServerUrl(query);
      if (fromQuery) {
        storageSet(SERVER_URL_STORAGE_KEY, fromQuery);
        cached = fromQuery;
        return cached;
      }
    } catch {
      /* ignore malformed location */
    }
  }
  cached = resolveServerUrl();
  return cached;
}

export function getServerUrlOverride(): string | null {
  if (typeof window === 'undefined') return null;
  return savedOverride();
}

/** Saves a manual server URL (or clears it with null) and returns the new active URL. */
export function setServerUrlOverride(raw: string | null): string {
  const normalized = normalizeServerUrl(raw);
  if (typeof window !== 'undefined') storageSet(SERVER_URL_STORAGE_KEY, normalized);
  cached = null;
  detected = null;
  return getServerUrl();
}

export function clearServerUrlOverride(): string {
  return setServerUrlOverride(null);
}
