/**
 * Account linking for the shared media shelf.
 *
 * OAuth tokens never reach the browser as readable data: they live in an
 * httpOnly cookie encrypted with OAUTH_SECRET (AES-256-GCM). The import route
 * decrypts them server-side, refreshes them when needed and talks to YouTube /
 * Spotify directly.
 *
 * Required env vars (the feature hides itself when they are missing):
 *   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET   (YouTube likes/playlists)
 *   SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET (top + recently played tracks)
 *   OAUTH_SECRET                            (encrypts the token cookies)
 *
 * Register these redirect URIs at each provider:
 *   <your app origin>/api/link/google/callback
 *   <your app origin>/api/link/spotify/callback
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';

export type LinkProvider = 'google' | 'spotify';

type ProviderConfig = {
  name: string;
  emoji: string;
  clientId?: string;
  clientSecret?: string;
  authUrl: string;
  tokenUrl: string;
  scopes: string[];
  extraAuthParams?: Record<string, string>;
};

/** Reads env at call time so runtime values are never baked into the build. */
export function providerConfig(id: LinkProvider): ProviderConfig {
  if (id === 'spotify') {
    return {
      name: 'Spotify',
      emoji: '🎧',
      clientId: process.env.SPOTIFY_CLIENT_ID,
      clientSecret: process.env.SPOTIFY_CLIENT_SECRET,
      authUrl: 'https://accounts.spotify.com/authorize',
      tokenUrl: 'https://accounts.spotify.com/api/token',
      scopes: ['user-top-read', 'user-read-recently-played'],
    };
  }
  return {
    name: 'Google / YouTube',
    emoji: '▶️',
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scopes: ['https://www.googleapis.com/auth/youtube.readonly'],
    extraAuthParams: { access_type: 'offline', prompt: 'select_account consent', include_granted_scopes: 'true' },
  };
}

export function asProvider(raw: string | undefined): LinkProvider | null {
  return raw === 'google' || raw === 'spotify' ? raw : null;
}

function oauthSecret(): string {
  return (
    process.env.OAUTH_SECRET
    || process.env.GOOGLE_CLIENT_SECRET
    || process.env.SPOTIFY_CLIENT_SECRET
    || ''
  ).trim();
}

export function oauthConfigured(id: LinkProvider): boolean {
  return oauthSetup(id).configured;
}

/** Which env vars are still missing (names only - never values). */
export function oauthSetup(id: LinkProvider): { configured: boolean; missing: string[] } {
  const config = providerConfig(id);
  const prefix = id === 'google' ? 'GOOGLE' : 'SPOTIFY';
  const missing = [
    !config.clientId ? `${prefix}_CLIENT_ID` : null,
    !config.clientSecret ? `${prefix}_CLIENT_SECRET` : null,
    !oauthSecret() ? 'OAUTH_SECRET' : null,
  ].filter((name): name is string => Boolean(name));
  return { configured: missing.length === 0, missing };
}

export function publicOrigin(request: NextRequest): string {
  const configured = (process.env.PUBLIC_APP_URL || process.env.NEXT_PUBLIC_APP_URL || '').trim();
  if (configured) return configured.replace(/\/$/, '');
  const proto = request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol.replace(':', '');
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? request.nextUrl.host;
  return `${proto}://${host}`;
}

// ------------------------------------------------------------- crypto ------

function key(): Buffer {
  return createHash('sha256').update(oauthSecret()).digest();
}

/** Encrypts JSON into an opaque, tamper-proof string (AES-256-GCM). */
export function seal(value: unknown): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64url');
}

export function unseal<T>(token: string | undefined | null): T | null {
  if (!token || !oauthSecret()) return null;
  try {
    const raw = Buffer.from(token, 'base64url');
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const data = raw.subarray(28);
    const decipher = createDecipheriv('aes-256-gcm', key(), iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    return JSON.parse(plain) as T;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------- cookies -----

export type StoredLink = {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  scope?: string;
  name?: string;
};

export function linkCookie(id: LinkProvider): string {
  return `luminova_link_${id}`;
}

function jar() {
  return cookies();
}

export function getLink(id: LinkProvider): StoredLink | null {
  return unseal<StoredLink>(jar().get(linkCookie(id))?.value);
}

/** Cookie value for a link (set it on the NextResponse so redirects keep it). */
export function sealLink(link: StoredLink): string {
  return seal(link);
}

export function linkCookieOptions(secure: boolean, maxAge = 60 * 60 * 24 * 30) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure,
    path: '/',
    maxAge,
  };
}

export function isSecure(request: NextRequest): boolean {
  const proto = request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol.replace(':', '');
  return proto === 'https';
}

/** Refreshes an expired access token; returns null when it cannot be renewed. */
export async function refreshLink(id: LinkProvider, link: StoredLink): Promise<StoredLink | null> {
  if (link.expiresAt > Date.now() + 60_000) return link;
  if (!link.refreshToken) return null;
  const config = providerConfig(id);
  if (!config.clientId || !config.clientSecret) return null;
  try {
    const response = await fetch(config.tokenUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: link.refreshToken,
        client_id: config.clientId,
        client_secret: config.clientSecret,
      }),
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as { access_token?: string; expires_in?: number; refresh_token?: string };
    if (!payload.access_token) return null;
    return {
      ...link,
      accessToken: payload.access_token,
      refreshToken: payload.refresh_token ?? link.refreshToken,
      expiresAt: Date.now() + (payload.expires_in ?? 3600) * 1000,
    };
  } catch {
    return null;
  }
}
