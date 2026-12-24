'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';

type PermState = 'granted' | 'prompt' | 'denied' | 'unsupported' | 'unknown';
type RowKey = 'camera' | 'microphone' | 'notifications' | 'location';

const BROWSER_HELP =
  'If you blocked a permission earlier, tap the lock / tune icon in the address bar and set it back to “Allow” — then press the button again. Luminova never rejects a permission for you. On Android Chrome this is in ⋮ → Site settings → Camera/Microphone; granting there makes the next call connect with no extra steps.';

const OPEN_EVENT = 'luminova:open-permissions';

/**
 * Open the permissions modal from anywhere (call errors, voice-note errors,
 * camera errors in photo-to-avatar). It is a topmost portal, so it appears
 * above the call window and every other overlay and its buttons stay clickable.
 */
export function openPermissionsPanel(reason?: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { reason: reason ?? '' } }));
}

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

function permissionErrorCopy(error: unknown, kind: 'camera' | 'microphone' | 'media'): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return `${kind === 'camera' ? 'Camera' : kind === 'microphone' ? 'Microphone' : 'Camera and microphone'} permission was dismissed or blocked. ${BROWSER_HELP}`;
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return `No ${kind === 'media' ? 'camera or microphone' : kind} was found on this device.`;
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return `Another app is using your ${kind === 'media' ? 'camera or microphone' : kind}. Close it and try again.`;
  }
  if (name === 'OverconstrainedError') {
    return 'This device does not support the requested mode. We will retry with a simpler setting.';
  }
  return `Could not open the ${kind === 'media' ? 'camera/microphone' : kind}. Close any other app using it and try again.`;
}

/**
 * Central place to approve camera, microphone, notifications and location on
 * demand. Every request is tied to an explicit tap so the browser/OS shows its
 * real permission prompt — nothing is silently denied or self-rejected.
 */
export function PermissionsPanel({
  triggerClassName = 'btn-ghost text-sm',
  triggerLabel = '🔐 Permissions',
}: {
  triggerClassName?: string;
  triggerLabel?: string;
} = {}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [states, setStates] = useState<Record<RowKey, PermState>>({
    camera: 'unknown',
    microphone: 'unknown',
    notifications:
      typeof Notification === 'undefined'
        ? 'unsupported'
        : Notification.permission === 'default'
          ? 'prompt'
          : (Notification.permission as PermState),
    location: 'unknown',
  });
  const [busy, setBusy] = useState<RowKey | 'media' | 'screen' | null>(null);
  const [messages, setMessages] = useState<Partial<Record<RowKey | 'media' | 'screen', string>>>({});
  const [secureContext, setSecureContext] = useState(true);
  const [mounted, setMounted] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    const onRequest = (event: Event) => {
      const detail = (event as CustomEvent<{ reason?: string }>).detail;
      setReason(detail?.reason ?? '');
      setOpen(true);
    };
    window.addEventListener(OPEN_EVENT, onRequest);
    return () => window.removeEventListener(OPEN_EVENT, onRequest);
  }, []);

  const refresh = useCallback(async () => {
    const [cam, mic, loc] = await Promise.all([
      queryPermission('camera' as PermissionName),
      queryPermission('microphone' as PermissionName),
      queryPermission('geolocation' as PermissionName),
    ]);
    const notifications: PermState =
      typeof Notification === 'undefined'
        ? 'unsupported'
        : Notification.permission === 'default'
          ? 'prompt'
          : (Notification.permission as PermState);
    setStates((prev) => ({ ...prev, camera: cam, microphone: mic, notifications, location: loc }));
  }, []);

  useEffect(() => {
    setSecureContext(typeof window !== 'undefined' ? window.isSecureContext : true);
    if (open) void refresh();
  }, [open, refresh]);

  // Escape to dismiss and move focus into the modal when it opens.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    const timer = window.setTimeout(() => dialogRef.current?.focus(), 30);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(timer);
    };
  }, [open]);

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

  const requestCamera = useCallback(async () => {
    setBusy('camera');
    setMessages((m) => ({ ...m, camera: '' }));
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStates((s) => ({ ...s, camera: 'unsupported' }));
        setMessages((m) => ({ ...m, camera: 'This browser does not expose camera access. Open the site over HTTPS in Chrome, Edge, Firefox or Safari.' }));
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
      stream.getTracks().forEach((track) => track.stop());
      setStates((s) => ({ ...s, camera: 'granted' }));
      setMessages((m) => ({ ...m, camera: 'Camera approved — calls and photo-to-avatar are ready.' }));
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        setStates((s) => ({ ...s, camera: 'denied' }));
      }
      setMessages((m) => ({ ...m, camera: permissionErrorCopy(error, 'camera') }));
    } finally {
      setBusy(null);
      void refresh();
    }
  }, [refresh]);

  const requestMicrophone = useCallback(async () => {
    setBusy('microphone');
    setMessages((m) => ({ ...m, microphone: '' }));
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStates((s) => ({ ...s, microphone: 'unsupported' }));
        setMessages((m) => ({ ...m, microphone: 'This browser does not expose microphone access. Open the site over HTTPS in Chrome, Edge, Firefox or Safari.' }));
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      stream.getTracks().forEach((track) => track.stop());
      setStates((s) => ({ ...s, microphone: 'granted' }));
      setMessages((m) => ({ ...m, microphone: 'Microphone approved — calls and voice notes are ready.' }));
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        setStates((s) => ({ ...s, microphone: 'denied' }));
      }
      setMessages((m) => ({ ...m, microphone: permissionErrorCopy(error, 'microphone') }));
    } finally {
      setBusy(null);
      void refresh();
    }
  }, [refresh]);

  const requestMedia = useCallback(async () => {
    setBusy('media');
    setMessages((m) => ({ ...m, media: '' }));
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStates((s) => ({ ...s, camera: 'unsupported', microphone: 'unsupported' }));
        setMessages((m) => ({ ...m, media: 'This browser does not expose camera/microphone access. Open the site over HTTPS in Chrome, Edge, Firefox or Safari.' }));
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user' },
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      stream.getTracks().forEach((track) => track.stop());
      setStates((s) => ({ ...s, camera: 'granted', microphone: 'granted' }));
      setMessages((m) => ({ ...m, media: 'Camera and microphone approved — calls, photo-to-avatar and voice notes are ready.' }));
    } catch (error) {
      setMessages((m) => ({ ...m, media: permissionErrorCopy(error, 'media') }));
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

  const close = useCallback(() => setOpen(false), []);

  const rows: Array<{
    key: RowKey;
    icon: string;
    title: string;
    detail: string;
    action: () => Promise<void>;
    button: string;
  }> = [
    {
      key: 'camera',
      icon: '🎥',
      title: 'Camera',
      detail: 'Video calls, couple snaps and photo-to-avatar.',
      action: requestCamera,
      button: busy === 'camera' ? 'Asking…' : states.camera === 'granted' ? 'Check again' : 'Allow camera',
    },
    {
      key: 'microphone',
      icon: '🎙️',
      title: 'Microphone',
      detail: 'Voice/video calls and voice notes.',
      action: requestMicrophone,
      button: busy === 'microphone' ? 'Asking…' : states.microphone === 'granted' ? 'Check again' : 'Allow mic',
    },
    {
      key: 'notifications',
      icon: '🔔',
      title: 'Notifications',
      detail: 'Missed calls, snaps and messages when the tab is in the background.',
      action: requestNotifications,
      button: busy === 'notifications' ? 'Asking…' : states.notifications === 'granted' ? 'Send test' : 'Allow notifications',
    },
    {
      key: 'location',
      icon: '📍',
      title: 'Location',
      detail: 'Local weather, moon phase and distance cuddles.',
      action: requestLocation,
      button: busy === 'location' ? 'Asking…' : states.location === 'granted' ? 'Check again' : 'Allow location',
    },
  ];

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={triggerClassName}
        title="Approve camera, microphone, notifications and location"
      >
        {triggerLabel}
      </button>

      {mounted && createPortal(
        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              // Inline z-index beats every stacking context in the room and
              // call overlays; fixed inset-0 centres the dialog on all screens.
              style={{ position: 'fixed', inset: 0, zIndex: 2147483000 }}
              className="flex items-center justify-center bg-black/70 p-3 backdrop-blur-md"
              onClick={(event) => {
                if (event.target === event.currentTarget) close();
              }}
            >
              <motion.div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="permissions-title"
                tabIndex={-1}
                initial={{ opacity: 0, y: 12, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.97 }}
                transition={{ duration: 0.18 }}
                className="scroll-thin relative flex max-h-[min(86dvh,720px)] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#0a2148] text-left shadow-2xl outline-none"
              >
                <div className="flex items-start justify-between gap-3 border-b border-white/10 px-4 py-3.5 sm:px-5">
                  <div className="min-w-0">
                    <h2 id="permissions-title" className="font-heading text-lg font-semibold text-white">
                      Permissions
                    </h2>
                    <p className="text-[11px] leading-snug text-white/50">
                      Approve only what you want — each tap shows your browser&apos;s own prompt.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={close}
                    className="grid h-8 w-8 flex-none place-items-center rounded-full bg-white/10 text-white/70 transition hover:bg-white/20 hover:text-white"
                    aria-label="Close permissions"
                  >
                    ✕
                  </button>
                </div>

                <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4 py-3 sm:px-5">
                  {reason && (
                    <p className="mb-3 rounded-xl border border-amber-300/20 bg-amber-400/10 px-3 py-2 text-[11px] leading-relaxed text-amber-100" role="status">
                      {reason}
                    </p>
                  )}

                  {!secureContext && (
                    <p className="mb-3 rounded-xl bg-amber-400/10 px-3 py-2 text-[11px] leading-relaxed text-amber-100">
                      Camera, microphone and notifications need HTTPS (or localhost). Open the secure https link deployed on Render.
                    </p>
                  )}

                  <div className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-white/90">Quick approve camera + mic</p>
                      <p className="text-[10px] leading-snug text-white/45">One prompt for calls, snaps and voice notes.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void requestMedia()}
                      disabled={busy !== null}
                      className="btn-primary flex-none px-3 py-1.5 text-xs disabled:opacity-50"
                    >
                      {busy === 'media' ? 'Asking…' : 'Allow both'}
                    </button>
                  </div>
                  {messages.media && (
                    <p className="mb-3 text-[11px] leading-relaxed text-white/65" role="status">
                      {messages.media}
                    </p>
                  )}

                  <div className="space-y-2">
                    {rows.map((row) => (
                      <div key={row.key} className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 text-sm font-semibold text-white/90">
                              <span aria-hidden="true">{row.icon}</span> {row.title}
                            </p>
                            <p className="mt-0.5 text-[10px] leading-snug text-white/40">{row.detail}</p>
                            <p className="mt-1 flex items-center gap-1.5 text-[10px] text-white/50">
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
                          <p className="mt-2 rounded-xl bg-black/25 px-2.5 py-2 text-[11px] leading-relaxed text-white/65" role="status">
                            {messages[row.key]}
                          </p>
                        )}
                      </div>
                    ))}

                    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-white/90">📺 Screen share</p>
                          <p className="mt-0.5 text-[10px] text-white/45">Asked each time you host a watch party</p>
                        </div>
                        <button type="button" onClick={requestScreenInfo} className="btn-ghost flex-none px-2.5 py-1 text-[11px]">
                          How it works
                        </button>
                      </div>
                      {messages.screen && (
                        <p className="mt-2 text-[11px] leading-relaxed text-white/60">{messages.screen}</p>
                      )}
                    </div>
                  </div>

                  <p className="mt-3 text-[10px] leading-relaxed text-white/35">{BROWSER_HELP}</p>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
