/**
 * Shared ICE servers for WebRTC calls and live snap co-hosting.
 * Fetches the server-side configuration (TURN credentials from Render env)
 * once per session and caches it; falls back to STUN + Open Relay when the
 * endpoint cannot be reached so calls never block on config.
 */
export const FALLBACK_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  {
    urls: [
      'turn:openrelay.metered.ca:80',
      'turn:openrelay.metered.ca:443',
      'turn:openrelay.metered.ca:443?transport=tcp',
    ],
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
];

let cached: RTCIceServer[] | null = null;
let pending: Promise<RTCIceServer[]> | null = null;

export async function getIceServers(): Promise<RTCIceServer[]> {
  if (cached) return cached;
  if (typeof window === 'undefined') return FALLBACK_ICE_SERVERS;
  if (!pending) {
    pending = fetch('/api/ice')
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { ok?: boolean; iceServers?: RTCIceServer[] } | null) => {
        if (data?.ok && Array.isArray(data.iceServers) && data.iceServers.length) {
          cached = data.iceServers;
          return cached;
        }
        return FALLBACK_ICE_SERVERS;
      })
      .catch(() => FALLBACK_ICE_SERVERS)
      .finally(() => {
        pending = null;
      });
  }
  return pending;
}

/** Synchronous best-available value for constructors; kicks off the fetch. */
export function iceServersNow(): RTCIceServer[] {
  if (!cached && typeof window !== 'undefined' && !pending) void getIceServers();
  return cached ?? FALLBACK_ICE_SERVERS;
}
