'use client';

/**
 * End-to-end encryption for room chat.
 *
 * The AES-GCM key is generated in the browser and travels only inside the
 * invite link's fragment (`/room/CODE?token=...#k=<key>`). Browsers never send
 * the fragment to a server, so the realtime service stores and relays
 * ciphertext it cannot read. Losing the key means losing history — that is the
 * point, and the invite link doubles as the recovery artefact.
 */

const PREFIX = 'e2ee1.';
const KEY_STORAGE_PREFIX = 'luminova.key.';
const KEY_BYTES = 32;

type KeyCache = { b64: string; key: CryptoKey };
let cache: KeyCache | null = null;

export function cryptoAvailable(): boolean {
  return typeof window !== 'undefined' && Boolean(window.crypto?.subtle);
}

function bytesToB64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Fresh 256-bit room key, base64url encoded. */
export function generateRoomKey(): string {
  const bytes = new Uint8Array(KEY_BYTES);
  window.crypto.getRandomValues(bytes);
  return bytesToB64Url(bytes);
}

export async function importRoomKey(b64: string): Promise<CryptoKey> {
  if (cache?.b64 === b64) return cache.key;
  const key = await window.crypto.subtle.importKey(
    'raw',
    b64UrlToBytes(b64),
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt'],
  );
  cache = { b64, key };
  return key;
}

export function isEncryptedText(text: string | null | undefined): boolean {
  return typeof text === 'string' && text.startsWith(PREFIX);
}

/** Encrypts chat text; safe to call on already-encrypted values. */
export async function encryptText(key: CryptoKey, plaintext: string): Promise<string> {
  if (isEncryptedText(plaintext)) return plaintext;
  const iv = new Uint8Array(new ArrayBuffer(12));
  window.crypto.getRandomValues(iv);
  const data = new TextEncoder().encode(plaintext);
  const cipher = await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data);
  return `${PREFIX}${bytesToB64Url(iv)}.${bytesToB64Url(new Uint8Array(cipher))}`;
}

/**
 * Decrypts a payload. Returns null when the key is wrong or the payload is
 * malformed, so callers can render a "locked" bubble instead of throwing.
 */
export async function decryptText(key: CryptoKey, payload: string): Promise<string | null> {
  if (!isEncryptedText(payload)) return payload;
  const body = payload.slice(PREFIX.length);
  const [ivPart, dataPart] = body.split('.');
  if (!ivPart || !dataPart) return null;
  try {
    const plain = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: b64UrlToBytes(ivPart) },
      key,
      b64UrlToBytes(dataPart),
    );
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

/** Human-checkable short fingerprint, e.g. `7F2C 91AB 04DE`. */
export async function keyFingerprint(b64: string): Promise<string> {
  const digest = await window.crypto.subtle.digest('SHA-256', b64UrlToBytes(b64));
  const hex = Array.from(new Uint8Array(digest))
    .slice(0, 6)
    .map((byte) => byte.toString(16).padStart(2, '0').toUpperCase())
    .join('');
  return `${hex.slice(0, 4)} ${hex.slice(4, 8)} ${hex.slice(8, 12)}`;
}

// ----------------------------------------------------------- persistence ---

export function rememberKey(roomCode: string, key: string): void {
  try {
    localStorage.setItem(KEY_STORAGE_PREFIX + roomCode.toUpperCase(), key);
  } catch {
    /* storage full or blocked */
  }
  cache = null;
}

export function recallKey(roomCode: string): string | null {
  try {
    return localStorage.getItem(KEY_STORAGE_PREFIX + roomCode.toUpperCase());
  } catch {
    return null;
  }
}

export function forgetKey(roomCode: string): void {
  try {
    localStorage.removeItem(KEY_STORAGE_PREFIX + roomCode.toUpperCase());
  } catch {
    /* ignore */
  }
  cache = null;
}

/** Reads `#k=...` from the current URL without ever handing it to the server. */
export function keyFromHash(): string | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash) return null;
  const params = new URLSearchParams(hash);
  const key = params.get('k');
  return key && key.length >= 20 ? key : null;
}

/** Removes the key from the address bar (keeps token/room intact). */
export function stripHash(): void {
  if (typeof window === 'undefined') return;
  if (!window.location.hash) return;
  const { pathname, search } = window.location;
  window.history.replaceState(window.history.state, '', `${pathname}${search}`);
}

export function withKey(link: string, key: string | null): string {
  if (!key) return link;
  const clean = link.split('#')[0];
  return `${clean}#k=${encodeURIComponent(key)}`;
}
