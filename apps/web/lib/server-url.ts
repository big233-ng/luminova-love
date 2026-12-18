/**
 * Resolves the realtime (Socket.IO) server URL at runtime in the browser.
 *
 * `NEXT_PUBLIC_SERVER_URL` is inlined at build time, so a build without it
 * used to send every browser/device to `http://localhost:4000` — which on a
 * phone means the phone itself. Resolution order:
 *
 *   1. `?server=` query parameter (then persisted to localStorage)
 *   2. manual override saved from the UI (localStorage)
 *   3. `NEXT_PUBLIC_SERVER_URL`, unless it points at loopback while the page
 *      itself is served from a non-local host
 *   4. derived from the current page:
 *        - `luminova-love-web.onrender.com` → `luminova-realtime.onrender.com`
 *        - `<name>-web.onrender.com`        → `<name>-realtime.onrender.com`
 *        - localhost / LAN IP               → same host on port 4000
 *        - anything else                    → same host on port 4000
 */
export const DEFAULT_HOSTED_SERVER_URL = 'https://luminova-realtime.onrender.com';
export const SERVER_URL_STORAGE_KEY = 'luminova.serverUrl';

const CONFIGURED_SERVER_URL = process.env.NEXT_PUBLIC_SERVER_URL;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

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

function deriveFallback(page: URL): string {
  const host = page.hostname.toLowerCase();
  if (host === 'luminova-love-web.onrender.com') return DEFAULT_HOSTED_SERVER_URL;
  const sibling = host.match(/^(.+)-web(\.onrender\.com)$/);
  if (sibling) return `${page.protocol}//${sibling[1]}-realtime${sibling[2]}`;
  if (host.endsWith('.onrender.com')) return DEFAULT_HOSTED_SERVER_URL;
  return `${page.protocol}//${page.hostname}:4000`;
}

let cached: string | null = null;

/** Computes the URL without reading or writing the one-time query override. */
export function resolveServerUrl(override?: string | null): string {
  const configured = normalizeServerUrl(CONFIGURED_SERVER_URL);
  if (typeof window === 'undefined') return configured ?? DEFAULT_HOSTED_SERVER_URL;

  const page = new URL(window.location.href);
  const saved = override !== undefined ? normalizeServerUrl(override) : normalizeServerUrl(storageGet(SERVER_URL_STORAGE_KEY));
  if (saved) return saved;

  if (configured) {
    const configuredIsLoopback = isLoopbackHost(new URL(configured).hostname);
    // Never tell a remote device to connect to its own localhost.
    if (!configuredIsLoopback || isLanHost(page.hostname)) return configured;
  }
  return deriveFallback(page);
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
  return normalizeServerUrl(storageGet(SERVER_URL_STORAGE_KEY));
}

/** Saves a manual server URL (or clears it with null) and returns the new active URL. */
export function setServerUrlOverride(raw: string | null): string {
  const normalized = normalizeServerUrl(raw);
  if (typeof window !== 'undefined') storageSet(SERVER_URL_STORAGE_KEY, normalized);
  cached = null;
  return getServerUrl();
}

export function clearServerUrlOverride(): string {
  return setServerUrlOverride(null);
}
