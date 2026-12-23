'use client';

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';

type PermState = 'granted' | 'prompt' | 'denied' | 'unsupported' | 'unknown';
type RowKey = 'media' | 'notifications' | 'location';

const BROWSER_HELP =
  'If you blocked a permission earlier, tap the lock / tune icon in the address bar and set it back to “Allow” — then press the button again. Luminova never rejects a permission for you.';

async function queryPermission(name: PermissionName): Promise<PermState> {
  try {
    if (!navigator.permissions?.query) return 'unknown';
    const status = await navigator.permissions.query({ name });
    return status.state as PermState;
  } catch {
    return 'unknown';
  }
}

function Dot({ state }: { state: PermState }) {
  const color =
    state === 'granted'
      ? 'bg-emerald-400'
      : state === 'denied'
        ? 'bg-rose-400'
        : state === 'prompt'
          ? 'bg-amber-300'
          : 'bg-white/30';
  return <span className={`inline-block h-2 w-2 rounded-full ${color}`} aria-hidden="true" />;
}

function labelFor(state: PermState): string {
  if (state === 'granted') return 'Allowed';
  if (state === 'denied') return 'Blocked in browser';
  if (state === 'prompt') return 'Will ask';
  if (state === 'unsupported') return 'Not available here';
  return 'Not asked yet';
}

/**
 * Central place to approve camera, microphone, notifications and location on
 * demand. Every request is tied to an explicit tap so the browser/OS shows its
 * real permission prompt — nothing is silently denied or self-rejected.
 */
export function PermissionsPanel() {
  const [open, setOpen] = useState(false);
  const [states, setStates] = useState<Record<RowKey, PermState>>({
    media: 'unknown',
    notifications: typeof Notification === 'undefined' ? 'unsupported' : Notification.permission === 'default' ? 'prompt' : (Notification.permission as PermState),
    location: 'unknown',
  });
  const [busy, setBusy] = useState<RowKey | 'screen' | null>(null);
  const [messages, setMessages] = useState<Partial<Record<RowKey | 'screen', string>>>({});
  const [secureContext, setSecureContext] = useState(true);
  // The popover is portaled to <body>: the header's backdrop-blur creates a
  // stacking context that would otherwise paint it behind the room layout.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const refresh = useCallback(async () => {
    const [cam, mic, loc] = await Promise.all([
      queryPermission('camera' as PermissionName),
      queryPermission('microphone' as PermissionName),
      queryPermission('geolocation' as PermissionName),
    ]);
    const media: PermState =
      cam === 'granted' || mic === 'granted'
        ? 'granted'
        : cam === 'denied' || mic === 'denied'
          ? 'denied'
          : cam === 'prompt' || mic === 'prompt'
            ? 'prompt'
            : 'unknown';
    const notifications: PermState =
      typeof Notification === 'undefined'
        ? 'unsupported'
        : Notification.permission === 'default'
          ? 'prompt'
          : (Notification.permission as PermState);
    setStates((prev) => ({ ...prev, media, notifications, location: loc }));
  }, []);

  useEffect(() => {
    setSecureContext(typeof window !== 'undefined' ? window.isSecureContext : true);
    if (open) void refresh();
  }, [open, refresh]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) return;
    let cancelled = false;
    const watchers: PermissionStatus[] = [];
    const names: PermissionName[] = ['camera', 'microphone', 'geolocation'].map((n) => n as PermissionName);
    for (const name of names) {
      navigator.permissions
        .query({ name })
        .then((status) => {
          if (cancelled) return;
          watchers.push(status);
          status.onchange = () => { void refresh(); };
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
      for (const status of watchers) status.onchange = null;
    };
  }, [refresh]);

  const requestMedia = useCallback(async () => {
    setBusy('media');
    setMessages((m) => ({ ...m, media: '' }));
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStates((s) => ({ ...s, media: 'unsupported' }));
        setMessages((m) => ({ ...m, media: 'This browser does not expose camera/microphone access. Open the site over HTTPS in Chrome, Edge, Firefox or Safari.' }));
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user' },
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      stream.getTracks().forEach((track) => track.stop());
      setStates((s) => ({ ...s, media: 'granted' }));
      setMessages((m) => ({ ...m, media: 'Camera and microphone approved — calls, photo-to-avatar and live face are ready.' }));
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        setStates((s) => ({ ...s, media: 'denied' }));
        setMessages((m) => ({ ...m, media: 'The browser reported the prompt was dismissed/blocked. ' + BROWSER_HELP }));
      } else if (name === 'NotFoundError') {
        setMessages((m) => ({ ...m, media: 'No camera or microphone was found on this device.' }));
      } else {
        setMessages((m) => ({ ...m, media: 'Could not open the camera/microphone. Close any other app using it and try again.' }));
      }
    } finally {
      setBusy(null);
      void refresh();
    }
  }, [refresh]);

  const requestNotifications = useCallback(async () => {
    setBusy('notifications');
    setMessages((m) => ({ ...m, notifications: '' }));
    try {
      if (typeof Notification === 'undefined') {
        setStates((s) => ({ ...s, notifications: 'unsupported' }));
        setMessages((m) => ({ ...m, notifications: 'Notifications are not available in this browser. On Android, install the app or add Luminova to your home screen for push alerts.' }));
        return;
      }
      const permission = await Notification.requestPermission();
      setStates((s) => ({ ...s, notifications: permission as PermState }));
      if (permission === 'granted') {
        setMessages((m) => ({ ...m, notifications: 'Notifications allowed — you will hear about messages, calls and watch parties even when the tab is in the background.' }));
        try {
          new Notification('Luminova Love', { body: 'Notifications are on 💗', tag: 'luminova-test' });
        } catch {
          /* some browsers require a service worker; permission is still granted */
        }
      } else if (permission === 'denied') {
        setMessages((m) => ({ ...m, notifications: 'Notifications were blocked. ' + BROWSER_HELP }));
      } else {
        setMessages((m) => ({ ...m, notifications: 'No answer yet — press the button again to show the browser prompt.' }));
      }
    } finally {
      setBusy(null);
    }
  }, []);

  const requestLocation = useCallback(async () => {
    setBusy('location');
    setMessages((m) => ({ ...m, location: '' }));
    if (!navigator.geolocation) {
      setStates((s) => ({ ...s, location: 'unsupported' }));
      setMessages((m) => ({ ...m, location: 'Location is not available in this browser.' }));
      setBusy(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setStates((s) => ({ ...s, location: 'granted' }));
        setMessages((m) => ({
          ...m,
          location: `Location approved (~${position.coords.latitude.toFixed(2)}, ${position.coords.longitude.toFixed(2)}) — used for local weather, moon phase and distance cuddles.`,
        }));
        setBusy(null);
        void refresh();
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          setStates((s) => ({ ...s, location: 'denied' }));
          setMessages((m) => ({ ...m, location: 'Location was blocked. ' + BROWSER_HELP }));
        } else {
          setMessages((m) => ({ ...m, location: 'Location is unavailable right now (GPS/timeout). You can try again.' }));
        }
        setBusy(null);
        void refresh();
      },
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 },
    );
  }, [refresh]);

  const requestScreenInfo = useCallback(() => {
    setMessages((m) => ({
      ...m,
      screen: 'Screen sharing asks for approval every time you tap “Share screen” or “Start watch party” — the browser will show a picker where you choose the tab/window (pick the movie tab for privacy). Nothing is shared until you approve.',
    }));
  }, []);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="btn-ghost text-sm"
        title="Approve camera, microphone, notifications and location"
      >
        🔐 Permissions
      </button>

      {mounted && createPortal(
        <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            className="scroll-thin fixed right-3 top-16 z-[120] max-h-[calc(100dvh-5rem)] w-[min(380px,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-white/15 bg-[#1a0f2b]/95 p-3 text-left shadow-2xl backdrop-blur-xl"
          >
            <div className="mb-2 flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-white">Permissions</p>
                <p className="text-[11px] leading-snug text-white/50">
                  Approve only what you want — each tap shows your browser&apos;s own prompt.
                </p>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="text-white/50 hover:text-white" aria-label="Close permissions">
                ✕
              </button>
            </div>

            {!secureContext && (
              <p className="mb-2 rounded-xl bg-amber-400/10 px-2.5 py-2 text-[11px] leading-relaxed text-amber-100">
                Camera, microphone and notifications need HTTPS (or localhost). Open the secure https link deployed on Render.
              </p>
            )}

            <div className="space-y-2">
              {([
                { key: 'media' as const, icon: '🎥', title: 'Camera & microphone', action: requestMedia, button: busy === 'media' ? 'Asking…' : states.media === 'granted' ? 'Check again' : 'Allow' },
                { key: 'notifications' as const, icon: '🔔', title: 'Notifications', action: requestNotifications, button: busy === 'notifications' ? 'Asking…' : states.notifications === 'granted' ? 'Send test' : 'Allow' },
                { key: 'location' as const, icon: '📍', title: 'Location', action: requestLocation, button: busy === 'location' ? 'Asking…' : states.location === 'granted' ? 'Check again' : 'Allow' },
              ]).map((row) => (
                <div key={row.key} className="rounded-xl border border-white/10 bg-white/[0.04] p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-white/90">
                        <span aria-hidden="true">{row.icon}</span> {row.title}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-[10px] text-white/45">
                        <Dot state={states[row.key]} /> {labelFor(states[row.key])}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void row.action()}
                      disabled={busy !== null || states[row.key] === 'unsupported'}
                      className="btn-primary flex-none px-3 py-1.5 text-xs disabled:opacity-50"
                    >
                      {row.button}
                    </button>
                  </div>
                  {messages[row.key] && (
                    <p className="mt-1.5 text-[11px] leading-relaxed text-white/60" role="status">
                      {messages[row.key]}
                    </p>
                  )}
                </div>
              ))}

              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-white/90">📺 Screen share</p>
                    <p className="mt-0.5 text-[10px] text-white/45">Asked each time you host a watch party</p>
                  </div>
                  <button type="button" onClick={requestScreenInfo} className="btn-ghost flex-none px-2.5 py-1 text-[11px]">
                    How it works
                  </button>
                </div>
                {messages.screen && (
                  <p className="mt-1.5 text-[11px] leading-relaxed text-white/60">{messages.screen}</p>
                )}
              </div>
            </div>

            <p className="mt-2 text-[10px] leading-relaxed text-white/35">{BROWSER_HELP}</p>
          </motion.div>
        )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
}
