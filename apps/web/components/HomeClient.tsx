'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { NeonButton } from '@luminova/ui';
import type { Character } from '@luminova/types';
import {
  clearServerUrlOverride,
  detectServerUrl,
  forgetRoom,
  getSocket,
  listRooms,
  normalizeServerUrl,
  rememberRoom,
  request,
  resetSocket,
  saveSession,
  setServerUrlOverride,
  type SavedRoom,
  type SessionUser,
} from '@/lib/socket';
import { Events } from '@/lib/events';
import { cryptoAvailable, generateRoomKey, keyFromHash, rememberKey, withKey } from '@/lib/e2ee';
import { CharacterStudio } from './CharacterStudio';
import { makeDefaultLook } from '@/lib/avatar-options';

interface ParsedInvite {
  code: string;
  token: string;
  key: string | null;
}

/** Accepts a full invite link, `CODE token [key]`, or the two separate fields. */
export function parseInvite(raw: string): ParsedInvite | null {
  const value = raw.trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      const match = url.pathname.match(/\/room\/([A-Za-z0-9]+)/i);
      const token = url.searchParams.get('token') ?? '';
      const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
      if (!match || !token) return null;
      return { code: match[1].toUpperCase(), token, key: hash.get('k') };
    } catch {
      return null;
    }
  }
  const parts = value.split(/[\s,|]+/).filter(Boolean);
  if (parts.length >= 2) {
    return { code: parts[0].toUpperCase(), token: parts[1], key: parts[2] ?? null };
  }
  return null;
}

interface RoomResponse {
  ok: boolean;
  error?: string;
  room?: {
    code: string;
    inviteToken: string;
    id: string;
    name: string;
  };
}

export default function HomeClient() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [look, setLook] = useState<Character>(() => makeDefaultLook('feminine'));
  const [code, setCode] = useState('');
  const [token, setToken] = useState('');
  const [inviteLink, setInviteLink] = useState('');
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const [connectionFailed, setConnectionFailed] = useState(false);
  const [serverUrl, setServerUrl] = useState('');
  const [serverDraft, setServerDraft] = useState('');
  const [serverReady, setServerReady] = useState(false);
  const [serverOpen, setServerOpen] = useState(false);
  const [serverError, setServerError] = useState('');
  const [socketEpoch, setSocketEpoch] = useState(0);
  const [spaces, setSpaces] = useState<SavedRoom[]>([]);
  // Default the Android download to the public GitHub releases page.
  const androidDownloadUrl =
    process.env.NEXT_PUBLIC_ANDROID_DOWNLOAD_URL ??
    'https://github.com/big233-ng/luminova-love/releases/latest';

  useEffect(() => {
    let cancelled = false;
    // Probe `/health` on the same origin first, then configured/derived hosts.
    // Only create the socket once a real realtime URL has been picked.
    void detectServerUrl().then((resolved) => {
      if (cancelled) return;
      setServerUrl(resolved);
      setServerDraft(resolved);
      setServerReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!serverReady || !serverUrl) return;
    const socket = getSocket();
    const onConnect = () => {
      setConnected(true);
      setConnectionFailed(false);
    };
    const onDisconnect = () => setConnected(false);
    const onConnectError = () => {
      if (!socket.connected) setConnectionFailed(true);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    setConnected(socket.connected);
    setConnectionFailed(false);
    // Socket.IO retries forever; without this the page would claim
    // "connecting" indefinitely when the server is unreachable.
    const timer = setTimeout(() => {
      if (!socket.connected) setConnectionFailed(true);
    }, 12000);

    return () => {
      clearTimeout(timer);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
    };
  }, [serverUrl, socketEpoch, serverReady]);

  const applyServer = useCallback((raw: string | null) => {
    if (raw !== null && !normalizeServerUrl(raw)) {
      setServerError('Enter a full http(s) address, e.g. https://luminova-love.onrender.com');
      return;
    }
    if (raw === null) clearServerUrlOverride();
    else setServerUrlOverride(raw);
    resetSocket();
    setServerReady(false);
    setServerOpen(false);
    setServerError('');
    setError('');
    setConnectionFailed(false);
    // Re-probe (Auto) or normalize the explicit override before reconnecting.
    void detectServerUrl({ force: true }).then((next) => {
      setServerUrl(next);
      setServerDraft(next);
      setServerReady(true);
      setSocketEpoch((value) => value + 1);
    });
  }, []);

  useEffect(() => {
    setSpaces(listRooms());
    if (keyFromHash()) setMode('join');
  }, []);

  const character = useMemo<Character>(
    () => ({ ...look, name: name.trim() || 'You' }),
    [look, name],
  );

  const updateLook = useCallback((patch: Partial<Character>) => {
    setLook((prev) => ({ ...prev, ...patch }));
  }, []);

  const identify = useCallback(async (): Promise<SessionUser> => {
    const response = await request<{ ok: boolean; user?: SessionUser; error?: string }>(
      Events.IDENTIFY,
      { name: name.trim() || 'Guest', character },
    );

    if (!response.ok || !response.user) {
      throw new Error(response.error ?? 'Could not start session');
    }

    saveSession(response.user);
    return response.user;
  }, [name, character]);

  const create = useCallback(async () => {
    setBusy(true);
    setError('');

    try {
      await identify();

      const result = await request<RoomResponse>(Events.ROOM_CREATE, {
        name: `${name || 'Our'}'s room`,
        activity: 'movie',
        season: 'spring',
      });

      if (!result.ok || !result.room) {
        throw new Error(result.error ?? 'Could not create room');
      }

      const key = cryptoAvailable() ? generateRoomKey() : null;
      if (key) rememberKey(result.room.code, key);
      rememberRoom({
        code: result.room.code,
        token: result.room.inviteToken,
        name: result.room.name,
        key: key ?? undefined,
      });
      const link = withKey(
        `/room/${result.room.code}?token=${result.room.inviteToken}`,
        key,
      );
      router.push(link);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }, [identify, name, router]);

  const join = useCallback(async () => {
    setBusy(true);
    setError('');

    try {
      const parsed = parseInvite(inviteLink) ?? {
        code: code.trim().toUpperCase(),
        token: token.trim(),
        key: keyFromHash(),
      };
      if (!parsed.code || !parsed.token) {
        throw new Error('Paste the invite link, or the room code and invite token.');
      }

      await identify();

      const result = await request<RoomResponse>(Events.ROOM_JOIN, {
        code: parsed.code,
        token: parsed.token,
      });

      if (!result.ok) {
        throw new Error(result.error ?? 'Invite not valid');
      }

      if (parsed.key) rememberKey(parsed.code, parsed.key);
      rememberRoom({
        code: parsed.code,
        token: parsed.token,
        name: result.room?.name ?? 'Our room',
        key: parsed.key ?? undefined,
      });
      router.push(
        withKey(`/room/${parsed.code}?token=${encodeURIComponent(parsed.token)}`, parsed.key),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }, [identify, inviteLink, code, token, router]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !busy) {
      if (mode === 'create') {
        void create();
      } else {
        void join();
      }
    }
  }, [busy, mode, create, join]);

  return (
    <main className="relative min-h-screen overflow-hidden px-4 py-6 sm:px-10 sm:py-9">
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -left-28 top-8 h-72 w-72 rounded-full bg-[#FF4D67]/20 blur-3xl" />
        <div className="absolute -right-24 top-36 h-80 w-80 rounded-full bg-[#8A2BE2]/25 blur-3xl" />
        <div className="absolute bottom-0 left-1/3 h-64 w-64 rounded-full bg-[#4DA6FF]/10 blur-3xl" />
        {Array.from({ length: 12 }).map((_, i) => (
          <motion.span
            key={i}
            className="absolute text-rose/40"
            style={{ left: `${(i * 37) % 100}%`, bottom: -20, fontSize: 14 + (i % 4) * 8 }}
            animate={{ y: [-20, -900], opacity: [0, 0.6, 0] }}
            transition={{ duration: 14 + (i % 5) * 3, repeat: Infinity, delay: i * 0.9 }}
          >
            ♥
          </motion.span>
        ))}
      </div>

      <div className="relative mx-auto max-w-6xl">
        <motion.header
          className="mb-8 flex flex-wrap items-center justify-between gap-3"
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
        >
          <Link href="/" className="flex items-center gap-2.5" aria-label="Luminova home">
            <span
              className="grid h-10 w-10 place-items-center rounded-2xl text-lg font-black text-white shadow-lg shadow-[#FF4D67]/30"
              style={{ background: 'linear-gradient(135deg,#FF4D67,#FF5CF0 58%,#8A2BE2)' }}
              aria-hidden="true"
            >
              ♥
            </span>
            <span>
              <span className="block font-heading text-base font-semibold leading-none tracking-tight">Luminova</span>
              <span className="mt-1 block text-[10px] uppercase tracking-[0.28em] text-white/40">for two</span>
            </span>
          </Link>
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium ${
                connected
                  ? 'border-emerald-300/30 bg-emerald-300/10 text-emerald-100'
                  : connectionFailed
                    ? 'border-[#FF8FAB]/40 bg-[#FF8FAB]/10 text-[#FFD3DE]'
                    : 'border-white/10 bg-white/5 text-white/60'
              }`}
              role="status"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  connected ? 'animate-pulse bg-emerald-300' : connectionFailed ? 'bg-[#FF8FAB]' : 'bg-amber-300'
                }`}
              />
              {connected ? 'Connected' : connectionFailed ? 'Server unreachable' : 'Connecting…'}
            </span>
            {androidDownloadUrl && (
              <a
                href={androidDownloadUrl}
                download
                className="hidden rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5 text-xs text-white/70 transition hover:bg-white/10 sm:inline-flex"
              >
                Android app ↓
              </a>
            )}
          </div>
        </motion.header>

        <div className="grid gap-8 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:items-start">
          <div>
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
            >
              {serverUrl && (
                <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-white/35">
                  <span className="break-all">Realtime: {serverUrl}</span>
                  <button
                    type="button"
                    className="underline decoration-dotted underline-offset-2 transition hover:text-white/70"
                    onClick={() => {
                      setServerDraft(serverUrl);
                      setServerError('');
                      setServerOpen((value) => !value);
                    }}
                  >
                    {serverOpen ? 'close' : 'change server'}
                  </button>
                </div>
              )}
              {serverOpen && (
                <form
                  className="surface-card mb-4 max-w-md p-3.5"
                  onSubmit={(event) => {
                    event.preventDefault();
                    applyServer(serverDraft);
                  }}
                >
                  <label htmlFor="realtime-server" className="eyebrow block">
                    Realtime server address
                  </label>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <input
                      id="realtime-server"
                      className="input min-w-0 flex-1 !py-2 text-xs"
                      value={serverDraft}
                      onChange={(event) => setServerDraft(event.target.value)}
                      placeholder="https://luminova-love.onrender.com"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                    />
                    <button type="submit" className="btn-primary px-4 py-2 text-xs">
                      Save &amp; connect
                    </button>
                    <button type="button" className="btn-ghost px-3 py-2 text-xs" onClick={() => applyServer(null)}>
                      Auto
                    </button>
                  </div>
                  {serverError && (
                    <p className="mt-2 text-xs text-[#FF8FAB]" role="alert">
                      {serverError}
                    </p>
                  )}
                  <p className="mt-2 text-[11px] leading-relaxed text-white/40">
                    Use the address of the realtime service (Socket.IO, usually port 4000). On a phone,
                    localhost means the phone itself — enter your computer&apos;s LAN address or the hosted URL.
                  </p>
                </form>
              )}
              {connectionFailed && !connected && (
                <div className="surface-card mb-4 flex flex-wrap items-center gap-2 p-3 text-xs text-white/65">
                  <span className="break-all">Can&apos;t reach {serverUrl}</span>
                  <button
                    type="button"
                    className="rounded-full border border-white/25 px-3 py-1 font-semibold text-white/85 transition hover:bg-white/10"
                    onClick={() => {
                      setConnectionFailed(false);
                      getSocket().connect();
                    }}
                  >
                    Retry
                  </button>
                  <button
                    type="button"
                    className="rounded-full border border-white/25 px-3 py-1 font-semibold text-white/85 transition hover:bg-white/10"
                    onClick={() => {
                      setServerDraft(serverUrl);
                      setServerOpen(true);
                    }}
                  >
                    Change server
                  </button>
                </div>
              )}

              <p className="eyebrow flex items-center gap-2">
                <span className="h-px w-6 bg-gradient-to-r from-[#FF4D67] to-transparent" aria-hidden="true" />
                A little universe for two
              </p>
              <h1
                className="mt-3 text-[clamp(2.35rem,9vw,4.1rem)] font-bold leading-[1.02] tracking-tight"
                style={{ fontFamily: "'Poppins', sans-serif" }}
              >
                Closer,
                <br />
                <span className="gradient-text">together.</span>
              </h1>
              <p className="mt-4 max-w-lg text-base leading-relaxed text-white/65 sm:text-lg">
                A shared room for the two of you. Watch movies in perfect sync, chat, call, play games
                that learn how you love, queue music — and let your little characters live it all with you.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                {['🎬 Watch in sync', '💬 Chat & calls', '🎮 Couple games', '🎵 Shared music'].map((label) => (
                  <span key={label} className="chip">{label}</span>
                ))}
              </div>
            </motion.div>

            <motion.section
              className="surface-card glow-rose mt-7 p-5 sm:p-6"
              initial={{ opacity: 0, y: 22 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
            >
              <div className="mb-5 grid grid-cols-2 gap-1.5 rounded-2xl border border-white/10 bg-black/25 p-1.5">
                {(['create', 'join'] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setMode(item)}
                    aria-pressed={mode === item}
                    className={`rounded-xl py-2.5 text-sm font-semibold transition ${
                      mode === item
                        ? 'bg-gradient-to-r from-[#FF4D67] to-[#FF5CF0] text-white shadow-lg shadow-[#FF4D67]/25'
                        : 'text-white/55 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    {item === 'create' ? '✨ Create a room' : '💌 Join with invite'}
                  </button>
                ))}
              </div>

              <label htmlFor="home-nickname" className="eyebrow mb-1.5 block">Your nickname</label>
              <input
                id="home-nickname"
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="What should your partner call you?"
                maxLength={40}
              />

              <AnimatePresence mode="wait">
                {mode === 'join' && (
                  <motion.div
                    key="join"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="mt-4 space-y-3 overflow-hidden"
                  >
                    <div>
                      <label htmlFor="home-invite" className="eyebrow mb-1.5 block">Invite link</label>
                      <input
                        id="home-invite"
                        className="input"
                        value={inviteLink}
                        onChange={(e) => setInviteLink(e.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder="Paste the invite link they sent you"
                        aria-label="Invite link"
                      />
                    </div>
                    <div className="flex items-center gap-3 text-[11px] uppercase tracking-[0.2em] text-white/30">
                      <span className="h-px flex-1 bg-white/10" />
                      or enter manually
                      <span className="h-px flex-1 bg-white/10" />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <input
                        className="input uppercase tracking-widest"
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder="Room code"
                        maxLength={12}
                        aria-label="Room code"
                      />
                      <input
                        className="input"
                        value={token}
                        onChange={(e) => setToken(e.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder="Invite token"
                        aria-label="Invite token"
                      />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {error && (
                <p className="mt-4 rounded-xl border border-[#FF8FAB]/25 bg-[#FF8FAB]/10 px-3 py-2 text-sm text-[#FFC7D5]" role="alert">
                  {error}
                </p>
              )}

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <NeonButton onClick={mode === 'create' ? create : join} disabled={busy || !connected}>
                  {busy ? 'One moment…' : mode === 'create' ? 'Create our room →' : 'Join them →'}
                </NeonButton>
                <span className="text-xs text-white/45">No signup. Just the two of you.</span>
              </div>

              <div className="mt-5 grid grid-cols-3 gap-2 text-center text-[11px] text-white/50">
                {[
                  { step: '1', copy: 'Name & avatar' },
                  { step: '2', copy: 'Get a room code' },
                  { step: '3', copy: 'Send the invite' },
                ].map((item) => (
                  <div key={item.step} className="rounded-xl border border-white/10 bg-white/[0.03] px-2 py-2.5">
                    <span className="mx-auto grid h-5 w-5 place-items-center rounded-full bg-white/10 text-[10px] font-bold text-white/80">
                      {item.step}
                    </span>
                    <span className="mt-1.5 block leading-snug">{item.copy}</span>
                  </div>
                ))}
              </div>
            </motion.section>

            {spaces.length > 0 && (
              <motion.div
                className="surface-card mt-5 p-4 sm:p-5"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.15 }}
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-heading text-sm font-semibold">Your spaces</h2>
                  <span className="text-[10px] uppercase tracking-wider text-white/35">saved on this device</span>
                </div>
                <ul className="mt-3 space-y-2">
                  {spaces.map((room) => (
                    <li
                      key={room.code}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-3 transition hover:border-white/20 hover:bg-white/[0.06]"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{room.name || 'Our room'}</p>
                        <p className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[11px] tracking-widest text-white/40">
                          <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-white/70">{room.code}</span>
                          · {room.key ? '🔒 encrypted' : 'not encrypted'}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          className="btn-primary px-4 py-2 text-xs"
                          onClick={() => {
                            if (room.key) rememberKey(room.code, room.key);
                            rememberRoom({ ...room });
                            router.push(
                              withKey(`/room/${room.code}?token=${encodeURIComponent(room.token)}`, room.key ?? null),
                            );
                          }}
                        >
                          Open
                        </button>
                        <button
                          className="btn-ghost px-3 py-2 text-xs text-white/45"
                          aria-label={`Forget ${room.name || room.code}`}
                          onClick={() => {
                            forgetRoom(room.code);
                            setSpaces(listRooms());
                          }}
                        >
                          Forget
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </motion.div>
            )}

            <div className="mt-5">
              <div className="surface-card flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="icon-tile" aria-hidden="true">📱</span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">Take Luminova with you</p>
                    <p className="mt-0.5 text-[11px] text-white/45">Install the Android app — it wraps this same room.</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {androidDownloadUrl ? (
                    <a
                      className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                      href={androidDownloadUrl}
                      download
                    >
                      Download the Android app <span aria-hidden="true">↓</span>
                    </a>
                  ) : (
                    <Link
                      className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                      href="/download"
                    >
                      Get the Android app <span aria-hidden="true">↓</span>
                    </Link>
                  )}
                  <Link href="/download" className="btn-ghost px-3.5 py-2 text-xs">
                    Install guide
                  </Link>
                </div>
              </div>
            </div>
          </div>

          <motion.div
            className="flex flex-col items-center lg:sticky lg:top-6"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.7, delay: 0.15 }}
          >
            <div className="mb-3 flex w-full items-center justify-between gap-3">
              <p className="font-hand text-2xl text-[#FFB3C7]">make them yours ♡</p>
              <span className="chip">✨ Live preview</span>
            </div>
            <div className="surface-card glow-violet w-full overflow-hidden p-2 sm:p-3">
              <div className="rounded-[22px] border border-white/10 bg-black/25 p-2 sm:p-3">
                <CharacterStudio value={{ ...look, name: name.trim() || 'You' }} onChange={updateLook} />
              </div>
            </div>
            <p className="mt-3 max-w-sm text-center text-xs leading-relaxed text-white/45">
              Your character is saved with your session and shows up in the room instantly — your partner
              sees every change live.
            </p>
          </motion.div>
        </div>

        <section className="mt-12">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="eyebrow">Made for the distance</p>
              <h2 className="mt-1 font-heading text-xl font-semibold sm:text-2xl">
                Everything you two need to <span className="gradient-text">feel close</span>
              </h2>
            </div>
            <span className="text-xs text-white/40">Works in the browser and the Android app</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { icon: '🎬', title: 'Watch together', copy: 'Real movie & anime catalogs, one shared player, perfectly in sync — plus your imported watch shelf.', tint: 'from-[#FF4D67]/30 to-[#FF5CF0]/10' },
              { icon: '💬', title: 'Chat that feels alive', copy: 'Instagram-style chat with replies, reactions, edits, voice notes, stickers and GIFs.', tint: 'from-[#FF5CF0]/30 to-[#8A2BE2]/10' },
              { icon: '🎮', title: 'Couple games', copy: 'Adaptive truth-or-dare, question ladder, boards and your own invented games — no repeats.', tint: 'from-[#8A2BE2]/30 to-[#4DA6FF]/10' },
              { icon: '🎵', title: 'Music room', copy: 'Queue songs and playlists together, take turns DJ-ing, and react in real time.', tint: 'from-[#34D399]/30 to-[#4DA6FF]/10' },
              { icon: '🧸', title: 'Living avatars', copy: 'Cuddle modes, reactions and animations that mirror everything you both do.', tint: 'from-[#FFD93D]/25 to-[#FF4D67]/10' },
              { icon: '🌍', title: 'A world of your own', copy: 'Decorate a shared space, keep a journal, send video notes and collect 70 little waves.', tint: 'from-[#4DA6FF]/30 to-[#8A2BE2]/10' },
            ].map((card, i) => (
              <motion.div
                key={card.title}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.3 }}
                transition={{ duration: 0.4, delay: i * 0.05 }}
                className="surface-card card-lift p-4 sm:p-5"
              >
                <span className={`grid h-11 w-11 place-items-center rounded-2xl border border-white/10 bg-gradient-to-br text-xl ${card.tint}`} aria-hidden="true">
                  {card.icon}
                </span>
                <h3 className="mt-3 font-heading text-base font-semibold">{card.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-white/55">{card.copy}</p>
              </motion.div>
            ))}
          </div>
        </section>

        <footer className="mt-12 flex flex-col items-center gap-2 border-t border-white/10 pt-5 text-center text-xs text-white/40">
          <p className="font-hand text-lg text-white/55">Made for two people who are tired of missing each other.</p>
          <nav className="flex flex-wrap items-center justify-center gap-3" aria-label="Legal">
            <Link href="/privacy" className="text-white/55 underline-offset-4 transition hover:text-white hover:underline">
              Privacy
            </Link>
            <span aria-hidden="true" className="text-white/20">·</span>
            <Link href="/terms" className="text-white/55 underline-offset-4 transition hover:text-white hover:underline">
              Terms
            </Link>
            <span aria-hidden="true" className="text-white/20">·</span>
            <span>Messages stay end-to-end encrypted</span>
            <span aria-hidden="true" className="text-white/20">·</span>
            <Link href="/download" className="text-white/55 underline-offset-4 transition hover:text-white hover:underline">
              Android app
            </Link>
          </nav>
        </footer>
      </div>
    </main>
  );
}
