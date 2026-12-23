'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import { decryptMediaBlob, isEncryptedMediaUrl } from '@/lib/e2ee';

type MediaKind = 'image' | 'gif' | 'video' | 'audio';

/**
 * Renders a chat / snap media URL. Plain URLs render directly (legacy
 * uploads, external GIFs); `.enc` uploads are fetched, decrypted with the
 * room key in the browser, and shown from a short-lived object URL.
 */
export function SecureMedia({
  src,
  kind,
  cryptoKey,
  className,
  style,
  alt,
  controls = true,
  muted,
  loop,
  playsInline = true,
  loading = 'lazy',
  compact = false,
}: {
  src: string;
  kind: MediaKind;
  cryptoKey?: CryptoKey | null;
  className?: string;
  style?: CSSProperties;
  alt?: string;
  controls?: boolean;
  muted?: boolean;
  loop?: boolean;
  playsInline?: boolean;
  loading?: 'lazy' | 'eager';
  compact?: boolean;
}) {
  const encrypted = isEncryptedMediaUrl(src);
  const [resolved, setResolved] = useState<string | null>(encrypted ? null : src);
  const [failed, setFailed] = useState('');

  useEffect(() => {
    if (!encrypted) {
      setResolved(src);
      setFailed('');
      return;
    }
    if (!cryptoKey) {
      setResolved(null);
      setFailed('locked');
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    setResolved(null);
    setFailed('');
    void (async () => {
      try {
        const response = await fetch(src, { credentials: 'same-origin', cache: 'no-store' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const buffer = await response.arrayBuffer();
        const blob = await decryptMediaBlob(cryptoKey, buffer);
        objectUrl = URL.createObjectURL(blob);
        if (cancelled) {
          URL.revokeObjectURL(objectUrl);
          return;
        }
        setResolved(objectUrl);
      } catch {
        if (!cancelled) setFailed('error');
      }
    })();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src, encrypted, cryptoKey]);

  if (failed) {
    return (
      <span
        className={
          compact
            ? 'flex h-full w-full flex-col items-center justify-center gap-1 bg-black/50 p-1 text-center text-[9px] text-white/55'
            : 'flex min-h-[96px] w-full flex-col items-center justify-center gap-1 rounded-xl border border-white/10 bg-black/25 px-3 py-3 text-center text-[11px] text-white/60'
        }
        role="img"
        aria-label={failed === 'locked' ? 'Locked private media' : 'Private media could not be unlocked'}
      >
        <span className="text-base" aria-hidden="true">🔒</span>
        {compact ? null : (
          <span>
            {failed === 'locked'
              ? 'Locked — open the original invite link on this device to unlock it.'
              : 'Could not unlock this private media. Try reloading the room.'}
          </span>
        )}
      </span>
    );
  }

  if (!resolved) {
    return (
      <span
        className={
          compact
            ? 'block h-full w-full animate-pulse bg-white/10'
            : 'flex min-h-[96px] w-full items-center justify-center rounded-xl border border-white/10 bg-black/20 px-3 py-3 text-[11px] text-white/50'
        }
        aria-label="Unlocking private media"
      >
        {compact ? '' : '🔓 Unlocking…'}
      </span>
    );
  }

  if (kind === 'video') {
    return (
      <video
        src={resolved}
        controls={controls}
        muted={muted}
        loop={loop}
        playsInline={playsInline}
        preload="metadata"
        className={className}
        style={style}
        aria-label={alt ?? 'Video'}
      />
    );
  }

  if (kind === 'audio') {
    return (
      <audio
        src={resolved}
        controls={controls}
        preload="metadata"
        className={className}
        style={style}
        aria-label={alt ?? 'Voice note'}
      />
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={resolved}
      alt={alt ?? (kind === 'gif' ? 'GIF' : 'Photo')}
      loading={loading}
      className={className}
      style={style}
      draggable={false}
    />
  );
}
