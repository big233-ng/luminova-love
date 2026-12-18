'use client';

import { useEffect } from 'react';
import { detectServerUrl } from '@/lib/socket';

/** Registers the service worker so the app is installable and can receive push. */
export function ServiceWorker() {
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const register = () => {
      navigator.serviceWorker.register('/sw.js').catch((error) => {
        console.warn('[sw] registration failed', error);
      });
    };
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
    return () => window.removeEventListener('load', register);
  }, []);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      if ((event.data as { type?: string } | null)?.type !== 'LUMINOVA_VAPID_PUBLIC_KEY') return;
      void (async () => {
        const serverUrl = await detectServerUrl();
        try {
          const res = await fetch(`${serverUrl}/api/push/config`);
          const config = (await res.json()) as { enabled?: boolean; publicKey?: string | null };
          if (config.publicKey) {
            (event.source as ServiceWorker | null)?.postMessage({
              publicKey: config.publicKey,
              serverUrl,
            });
            return;
          }
        } catch {
          /* fall through */
        }
        (event.source as ServiceWorker | null)?.postMessage({ publicKey: null, serverUrl });
      })();
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);

  return null;
}
