'use client';

import { useEffect, useState } from 'react';
import { detectServerUrl } from '@/lib/socket';

type PushState = 'checking' | 'unsupported' | 'unconfigured' | 'off' | 'on' | 'blocked';

function urlBase64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * Opt-in Web Push. Notifications only start after the couple taps the bell —
 * no permission prompt on first load, no silent subscriptions.
 */
export function PushSetup({ userId }: { userId?: string | null }) {
  const [state, setState] = useState<PushState>('checking');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      setState('unsupported');
      return;
    }
    if (Notification.permission === 'denied') {
      setState('blocked');
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const registration = await navigator.serviceWorker.ready;
        const existing = await registration.pushManager.getSubscription();
        if (!cancelled) setState(existing ? 'on' : 'off');
        // Re-register an existing subscription so it is attached to this user
        // and room notifications can be targeted to the partner only.
        if (existing && userId) {
          const serverUrl = await detectServerUrl();
          await fetch(`${serverUrl}/api/push/subscribe`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ subscription: existing.toJSON(), userId }),
          }).catch(() => undefined);
        }
      } catch {
        if (!cancelled) setState('unsupported');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  async function enable() {
    setBusy(true);
    const serverUrl = await detectServerUrl();
    try {
      const config = (await fetch(`${serverUrl}/api/push/config`).then((r) => r.json())) as {
        enabled?: boolean;
        publicKey?: string | null;
      };
      if (!config.enabled || !config.publicKey) {
        setState('unconfigured');
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'blocked' : 'off');
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToBytes(config.publicKey),
        }));
      await fetch(`${serverUrl}/api/push/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription: subscription.toJSON(), ...(userId ? { userId } : {}) }),
      });
      setState('on');
    } catch (error) {
      console.warn('[push] enable failed', error);
      setState('off');
    } finally {
      setBusy(false);
    }
  }

  if (state === 'checking' || state === 'unsupported') return null;

  if (state === 'on') {
    return (
      <span
        className="rounded-full border border-emerald-300/25 bg-emerald-300/10 px-3 py-1.5 text-xs text-emerald-100"
        title="Push notifications are on for this browser"
      >
        🔔 on
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void enable()}
      disabled={busy}
      className="btn-ghost text-sm"
      title={
        state === 'blocked'
          ? 'Notifications are blocked in this browser’s site settings.'
          : state === 'unconfigured'
            ? 'Add VAPID keys to the realtime service to enable push.'
            : 'Get notified when they message or call'
      }
    >
      {busy ? 'Turning on…' : state === 'blocked' ? '🔕 blocked' : state === 'unconfigured' ? '🔔 needs keys' : '🔔 Notify me'}
    </button>
  );
}
