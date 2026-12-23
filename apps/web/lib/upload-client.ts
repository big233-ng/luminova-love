'use client';

import { getServerUrl } from './socket';
import { encryptMediaBlob } from './e2ee';

export type UploadKind = 'image' | 'audio' | 'snap' | 'video' | 'library';

/** Everything the upload endpoint needs to verify room membership. */
export interface UploadAuth {
  roomCode: string;
  roomId: string;
  inviteToken: string;
  userId: string;
}

interface TokenCache {
  key: string;
  token: string;
  expiresAt: number;
}

let tokenCache: TokenCache | null = null;

export function uploadAuthFor(
  room: { code: string; id: string; inviteToken: string } | null | undefined,
  userId: string | null | undefined,
): UploadAuth | null {
  if (!room || !userId || !room.inviteToken) return null;
  return {
    roomCode: room.code,
    roomId: room.id,
    inviteToken: room.inviteToken,
    userId,
  };
}

export function clearUploadTokenCache(): void {
  tokenCache = null;
}

export async function getUploadToken(auth: UploadAuth, force = false): Promise<string> {
  const key = `${auth.roomId}:${auth.userId}`;
  if (!force && tokenCache && tokenCache.key === key && tokenCache.expiresAt > Date.now() + 60_000) {
    return tokenCache.token;
  }
  const server = getServerUrl();
  const response = await fetch(
    `${server}/api/rooms/${encodeURIComponent(auth.roomCode)}/uploads/token`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({
        roomId: auth.roomId,
        token: auth.inviteToken,
        userId: auth.userId,
      }),
    },
  );
  const data = (await response.json().catch(() => null)) as {
    ok?: boolean;
    token?: string;
    expiresAt?: number;
    error?: string;
  } | null;
  if (!response.ok || !data?.token) {
    throw new Error(data?.error ?? 'Could not authorize this upload. Reopen the room and try again.');
  }
  tokenCache = {
    key,
    token: data.token,
    expiresAt: data.expiresAt ?? Date.now() + 60 * 60 * 1000,
  };
  return data.token;
}

function uploadFilename(name: string, encrypted: boolean): string {
  const base = (name || 'upload').replace(/\\/g, '/').split('/').pop() ?? 'upload';
  const cleaned = base.replace(/[^\w.\-]+/g, '_').replace(/^\.+/, '').slice(0, 120) || 'upload';
  if (!encrypted) return cleaned;
  return `${cleaned.replace(/\.enc$/i, '')}.enc`;
}

/**
 * Uploads chat / snap media. When a room key is available the blob is
 * encrypted on-device first, so the stored file is ciphertext even if a URL
 * ever leaked.
 */
export async function uploadMedia(options: {
  auth: UploadAuth;
  kind: Exclude<UploadKind, 'library'>;
  blob: Blob;
  filename: string;
  encryptKey?: CryptoKey | null;
}): Promise<{ url: string; encrypted: boolean }> {
  const { auth, kind, blob, filename, encryptKey } = options;
  const encrypted = Boolean(encryptKey);
  const body = encrypted && encryptKey ? await encryptMediaBlob(encryptKey, blob) : blob;
  const name = uploadFilename(filename, encrypted);

  const perform = async (forceToken: boolean) => {
    const token = await getUploadToken(auth, forceToken);
    return fetch('/api/uploads', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': encrypted ? 'application/octet-stream' : blob.type || 'application/octet-stream',
        'x-file-name': encodeURIComponent(name),
        'x-upload-kind': kind,
        ...(encrypted ? { 'x-content-encrypted': '1' } : {}),
      },
      body,
    });
  };

  let response = await perform(false);
  if (response.status === 401) {
    tokenCache = null;
    response = await perform(true);
  }
  const data = (await response.json().catch(() => null)) as {
    ok?: boolean;
    url?: string;
    error?: string;
  } | null;
  if (!response.ok || !data?.url) {
    throw new Error(data?.error ?? `Upload failed (${response.status})`);
  }
  return { url: data.url, encrypted };
}

/**
 * Streams a movie / episode / song to the shared library with progress and
 * cancel support. Library files stay plaintext (they can be multi-GB and are
 * streamed by the synced player); access is still gated by the room token and
 * signed download URL.
 */
export async function uploadLibraryFile(options: {
  auth: UploadAuth;
  file: File;
  filename?: string;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}): Promise<{ url: string }> {
  const { auth, file, onProgress, signal } = options;
  if (signal?.aborted) throw new DOMException('Upload cancelled', 'AbortError');
  const token = await getUploadToken(auth);
  const name = uploadFilename(options.filename ?? file.name, false);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const abort = () => {
      try {
        xhr.abort();
      } catch {
        /* already finished */
      }
    };
    signal?.addEventListener('abort', abort, { once: true });
    const cleanup = () => signal?.removeEventListener('abort', abort);
    xhr.open('POST', '/api/uploads');
    xhr.setRequestHeader('authorization', `Bearer ${token}`);
    xhr.setRequestHeader('x-file-name', encodeURIComponent(name));
    xhr.setRequestHeader('x-upload-kind', 'library');
    xhr.setRequestHeader('content-type', file.type || 'application/octet-stream');
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0 && onProgress) {
        onProgress(Math.max(1, Math.min(99, Math.round((event.loaded / event.total) * 100))));
      }
    };
    xhr.onload = () => {
      cleanup();
      try {
        const data = JSON.parse(xhr.responseText || '{}') as { ok?: boolean; url?: string; error?: string };
        if (xhr.status < 200 || xhr.status >= 300 || !data.ok || !data.url) {
          reject(new Error(data.error ?? 'The server could not save that file.'));
          return;
        }
        resolve({ url: data.url });
      } catch {
        reject(new Error('The server response was not readable. Try again.'));
      }
    };
    xhr.onerror = () => {
      cleanup();
      reject(new Error('Upload failed — check your connection and try again.'));
    };
    xhr.onabort = () => {
      cleanup();
      reject(new DOMException('Upload cancelled', 'AbortError'));
    };
    xhr.send(file);
  });
}
