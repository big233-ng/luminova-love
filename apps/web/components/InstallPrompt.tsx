'use client';

import { useEffect, useState } from 'react';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};

/**
 * Captures the browser's `beforeinstallprompt` event and offers a one-tap
 * install banner. Android Chrome fires this for PWA installs; iOS Safari does
 * not, so the /download page explains the "Add to Home screen" path.
 */
export function InstallPrompt() {
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const handler = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  if (!installEvent || dismissed) return null;

  return (
    <div
      className="fixed bottom-4 left-1/2 z-[80] w-[min(92vw,420px)] -translate-x-1/2 rounded-3xl border border-white/20 bg-black/60 px-4 py-3 backdrop-blur-xl"
      role="dialog"
      aria-label="Install Luminova Love"
    >
      <div className="flex items-center gap-3">
        <span className="text-2xl" aria-hidden="true">📱</span>
        <div className="flex-1">
          <p className="text-sm font-semibold text-white">Install Luminova Love</p>
          <p className="text-xs text-white/60">
            Add the app to your home screen for full-screen, push-notification support.
          </p>
        </div>
        <button
          type="button"
          className="btn-ghost text-sm"
          onClick={async () => {
            await installEvent.prompt();
            const choice = await installEvent.userChoice;
            if (choice.outcome === 'accepted') setInstallEvent(null);
          }}
        >
          Install
        </button>
        <button
          type="button"
          className="btn-ghost text-sm"
          onClick={() => setDismissed(true)}
        >
          Not now
        </button>
      </div>
    </div>
  );
}
