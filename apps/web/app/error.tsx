'use client';

import { useEffect } from 'react';

/**
 * Route-level safety net: a bad socket frame or a missing piece of room state
 * should never leave a couple staring at a blank page.
 */
export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[luminova] route error:', error);
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-12">
      <div className="w-full max-w-md rounded-3xl border border-white/12 bg-white/[0.05] p-7 text-center shadow-2xl backdrop-blur-xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-400/15 text-3xl" aria-hidden="true">
          💔
        </div>
        <p className="mt-4 font-hand text-2xl text-rose-200/80">a tiny wobble</p>
        <h1 className="mt-1 font-heading text-2xl font-semibold">This page lost its footing</h1>
        <p className="mt-2 text-sm leading-relaxed text-white/60">
          Nothing was deleted — your room, saved spaces and encrypted history are still on this device. Try again, or
          head back home and reopen your space.
        </p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={reset}
            className="rounded-full bg-gradient-to-r from-rose-500 to-fuchsia-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110"
          >
            Try again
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
