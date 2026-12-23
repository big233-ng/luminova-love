'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { makeQrMatrix } from '@/lib/qr';

type NdefWriter = {
  write: (message: { records: Array<{ recordType: string; data: string }> }) => Promise<void>;
};

/**
 * Invite card with three ways to bring your partner in:
 *  - QR code: point the other phone's camera at it,
 *  - tap to connect: the system share sheet (Nearby Share / AirDrop / Messages),
 *  - NFC: write the invite to a tag, then tap the other phone on it.
 */
export function InviteCard({
  code,
  token,
  roomKey,
  onClose,
}: {
  code: string;
  token: string;
  roomKey?: string | null;
  onClose?: () => void;
}) {
  const [url, setUrl] = useState('');
  const [status, setStatus] = useState('');
  const [nfcSupported, setNfcSupported] = useState(false);

  useEffect(() => {
    const invite = `${window.location.origin}/room/${code}?token=${encodeURIComponent(token)}`;
    setUrl(roomKey ? `${invite}#k=${roomKey}` : invite);
  }, [code, roomKey, token]);

  useEffect(() => {
    setNfcSupported(typeof window !== 'undefined' && 'NDEFReader' in window);
  }, []);

  const matrix = useMemo(() => {
    if (!url) return null;
    try {
      return makeQrMatrix(url, 'M');
    } catch {
      return null;
    }
  }, [url]);

  const copy = useCallback(async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setStatus('Link copied - paste it on the other device.');
    } catch {
      setStatus('Could not copy automatically. Select the link text below instead.');
    }
  }, [url]);

  const share = useCallback(async () => {
    if (!url) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Join my Luminova room',
          text: `Join me in Luminova Love · room ${code}`,
          url,
        });
        setStatus('Sent! Open the link on the other device to connect.');
        return;
      } catch {
        // The user dismissed the share sheet - fall through to copying.
      }
    }
    await copy();
  }, [code, copy, url]);

  const writeNfc = useCallback(async () => {
    if (!url) return;
    try {
      setStatus('Hold your phone near an NFC tag…');
      const Reader = (window as unknown as { NDEFReader: new () => NdefWriter }).NDEFReader;
      const writer = new Reader();
      await writer.write({ records: [{ recordType: 'url', data: url }] });
      setStatus('Tag written! Tap the other phone on the tag to open the room.');
    } catch (error) {
      setStatus(`Could not write the tag: ${error instanceof Error ? error.message : 'try again'}`);
    }
  }, [url]);

  const count = matrix?.length ?? 0;
  const quiet = 2;
  const size = count + quiet * 2;

  return (
    <div className="basis-full rounded-2xl border border-white/15 bg-white/[0.04] p-3" aria-label="Invite your partner">
      <div className="flex flex-wrap items-start gap-3">
        {matrix ? (
          <svg
            viewBox={`0 0 ${size} ${size}`}
            width={148}
            height={148}
            className="flex-none rounded-xl bg-white p-1"
            role="img"
            aria-label={`QR code to join room ${code}`}
            shapeRendering="crispEdges"
          >
            <rect width={size} height={size} fill="#ffffff" />
            {matrix.map((row, y) =>
              row.map((dark, x) =>
                dark ? <rect key={`${x}-${y}`} x={x + quiet} y={y + quiet} width={1} height={1} fill="#120b1e" /> : null,
              ),
            )}
          </svg>
        ) : (
          <div className="h-[148px] w-[148px] flex-none animate-pulse rounded-xl bg-white/10" aria-hidden="true" />
        )}
        <div className="min-w-[180px] flex-1 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-sm font-semibold">Invite your partner</p>
              <p className="text-xs text-white/55">Scan the code with the other phone&apos;s camera, or connect in one tap.</p>
            </div>
            {onClose && (
              <button type="button" onClick={onClose} className="btn-ghost px-2 py-0.5 text-[11px]">
                Close
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => void share()} className="btn-primary px-3 py-1.5 text-xs">
              📲 Tap to connect
            </button>
            <button type="button" onClick={() => void copy()} className="btn-ghost px-3 py-1.5 text-xs">
              Copy link
            </button>
            {nfcSupported && (
              <button type="button" onClick={() => void writeNfc()} className="btn-ghost px-3 py-1.5 text-xs">
                🏷️ Write NFC tag
              </button>
            )}
          </div>
          <p className="break-all rounded-lg bg-black/25 px-2 py-1 font-mono text-[10px] text-white/45">{url || '…'}</p>
          {status && <p className="text-[11px] text-emerald-200/80" role="status">{status}</p>}
          <p className="text-[10px] text-white/35">
            Keep this link private: anyone who opens it can join your room{roomKey ? ' and read its messages' : ''}.
          </p>
        </div>
      </div>
    </div>
  );
}
