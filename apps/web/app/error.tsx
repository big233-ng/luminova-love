'use client';

import { useEffect, useState } from 'react';

const RETRY_KEY = 'luminova.errorRetries';

/**
 * Route-level safety net: a bad socket frame or a missing piece of room state
 * should never leave a couple staring at a blank page. The wobble is usually a
 * single bad frame, so the page now retries itself after a short countdown
 * instead of making both partners click "Try again" first.
 */
export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [countdown, setCountdown] = useState(3);
  const [autoRetry, setAutoRetry] = useState(false);

  useEffect(() => {
    console.error('[luminova] route error:', error);
  }, [error]);

  useEffect(() => {
    let retries = 0;
    try {
      const raw = JSON.parse(sessionStorage.getItem(RETRY_KEY) ?? 'null') as { count?: number; at?: number } | null;
      // Only recent failures count, so a loop never survives for long and a
      // later wobble still recovers on its own.
      if (raw && typeof raw.at === 'number' && Date.now() - raw.at < 60_000) retries = raw.count ?? 0;
    } catch {
      /* storage blocked */
    }
    if (retries >= 3) return;
    setAutoRetry(true);
    const tick = window.setInterval(() => setCountdown((value) => value - 1), 1000);
    const timer = window.setTimeout(() => {
      try {
        sessionStorage.setItem(RETRY_KEY, JSON.stringify({ count: retries + 1, at: Date.now() }));
      } catch {
        /* ignore */
      }
      reset();
    }, 3200);
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(timer);
    };
  }, [reset]);

  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-12">
      <div className="w-full max-w-md rounded-3xl border border-white/12 bg-white/[0.05] p-7 text-center shadow-2xl backdrop-blur-xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-400/15 text-3xl" aria-hidden="true">
          💔
        </div>
        <p className="mt-4 font-hand text-2xl text-rose-200/80">a tiny wobble</p>
        <h1 className="mt-1 font-heading text-2xl font-semibold">This page lost its footing</h1>
        <p className="mt-2 text-sm leading-relaxed text-white/60">
          Nothing was deleted — your room, saved spaces and encrypted history are still on this device.
          {autoRetry ? ' Reconnecting automatically…' : ' Try again, or head back home and reopen your space.'}
        </p>
        {autoRetry && (
          <p className="mt-2 text-xs text-emerald-200/70" role="status">
            Retrying in {Math.max(0, countdown)}s
          </p>
        )}
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={reset}
            className="rounded-full bg-gradient-to-r from-rose-500 to-fuchsia-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110"
          >
            {autoRetry ? 'Try again now' : 'Try again'}
          </button>
          <a
            href="/"
            className="rounded-full border border-white/15 bg-white/[0.06] px-5 py-2.5 text-sm font-medium text-white/80 transition hover:bg-white/10"
          >
            Back home
          </a>
        </div>
        {error.digest ? <p className="mt-4 text-[11px] text-white/30">Reference: {error.digest}</p> : null}
      </div>
    </main>
  );
}
