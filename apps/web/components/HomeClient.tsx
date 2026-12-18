'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { GlassPanel, NeonButton } from '@luminova/ui';
import { colors, gradients } from '@luminova/tokens';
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
    <main className="relative min-h-screen overflow-hidden px-4 py-8 sm:px-10 sm:py-10">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {Array.from({ length: 14 }).map((_, i) => (
          <motion.span
            key={i}
            className="absolute text-rose/50"
            style={{ left: `${(i * 37) % 100}%`, bottom: -20, fontSize: 14 + (i % 4) * 8 }}
            animate={{ y: [-20, -900], opacity: [0, 0.7, 0] }}
            transition={{ duration: 12 + (i % 5) * 3, repeat: Infinity, delay: i * 0.7 }}
          >
            ♥
          </motion.span>
        ))}
      </div>

      <div className="mx-auto grid max-w-6xl gap-8 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:items-start">
        <div>
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-xs uppercase tracking-[0.2em] text-white/70">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ background: connected ? colors.success : connectionFailed ? colors.danger : colors.warning }}
                />
                {connected ? 'connected' : connectionFailed ? 'server unreachable' : 'connecting'}
              </span>
              {serverUrl && (
                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-white/35">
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
                  className="mt-3 max-w-md rounded-2xl border border-white/15 bg-black/25 p-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    applyServer(serverDraft);
                  }}
                >
                  <label htmlFor="realtime-server" className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-white/45">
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
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-white/60">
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
            </div>
            <h1
              className="mt-6 text-[clamp(2.1rem,9vw,3.75rem)] font-bold leading-[1.08]"
              style={{ fontFamily: "'Poppins', sans-serif" }}
            >
              Closer,{' '}
              <span style={{ background: gradients.button, WebkitBackgroundClip: 'text', color: 'transparent' }}>
                together.
              </span>
            </h1>
            <p className="mt-4 max-w-lg text-base text-white/70 sm:text-lg">
              A shared room for the two of you. Watch real movies together, chat, play, and let your
              little characters mirror everything you do — even from thousands of miles apart.
            </p>
          </motion.div>

          <GlassPanel className="mt-8" delay={0.1}>
            <div className="mb-5 flex gap-2 rounded-2xl bg-black/20 p-1.5">
              {(['create', 'join'] as const).map((item) => (
                <button
                  key={item}
                  onClick={() => setMode(item)}
                  className={`flex-1 rounded-xl py-2.5 text-sm font-semibold transition ${
                    mode === item ? 'bg-white/15 text-white' : 'text-white/55 hover:text-white'
                  }`}
                >
                  {item === 'create' ? 'Create a room' : 'Join with invite'}
                </button>
              ))}
            </div>

            <label className="mb-1.5 block text-xs uppercase tracking-wider text-white/55">Your nickname</label>
            <input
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
                  className="mt-4 space-y-3"
                >
                  <input
                    className="input"
                    value={inviteLink}
                    onChange={(e) => setInviteLink(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Paste the invite link they sent you"
                    aria-label="Invite link"
                  />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      className="input uppercase"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      onKeyDown={handleKeyDown}
                      placeholder="or room code"
                      maxLength={12}
                      aria-label="Room code"
                    />
                    <input
                      className="input"
                      value={token}
                      onChange={(e) => setToken(e.target.value)}
                      onKeyDown={handleKeyDown}
                      placeholder="or invite token"
                      aria-label="Invite token"
                    />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {error && (
              <p className="mt-4 text-sm text-[#FF8FAB]" role="alert">
                {error}
              </p>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <NeonButton onClick={mode === 'create' ? create : join} disabled={busy || !connected}>
                {busy ? 'One moment…' : mode === 'create' ? 'Create our room →' : 'Join them →'}
              </NeonButton>
              <span className="text-xs text-white/45">No signup. Just the two of you.</span>
            </div>
          </GlassPanel>

          {spaces.length > 0 && (
            <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <div className="flex items-center justify-between">
                <h2 className="font-heading text-sm font-semibold">Your spaces</h2>
                <span className="text-[10px] uppercase tracking-wider text-white/35">saved on this device</span>
              </div>
              <ul className="mt-3 space-y-2">
                {spaces.map((room) => (
                  <li key={room.code} className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{room.name || 'Our room'}</p>
                      <p className="font-mono text-[11px] tracking-widest text-white/40">
                        {room.code} · {room.key ? 'encrypted' : 'not encrypted'}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        className="btn-ghost text-xs"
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
                        className="btn-ghost text-xs text-white/40"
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
            </div>
          )}

          <div className="mt-5">
            {androidDownloadUrl ? (
              <a
                className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-white/15"
                href={androidDownloadUrl}
                download
              >
                Download the Android app <span aria-hidden="true">↓</span>
              </a>
            ) : (
              <div>
                <Link
                  className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-white/15"
                  href="/download"
                >
                  Get the Android app <span aria-hidden="true">↓</span>
                </Link>
                <p className="mt-2 text-xs text-white/40">
                  Install as a PWA right now, or grab the APK from the download page once it is published.
                </p>
              </div>
            )}
          </div>
        </div>

        <motion.div
          className="flex flex-col items-center"
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.7, delay: 0.15 }}
        >
          <p className="mb-2 self-start font-hand text-2xl text-white/70">make them yours ♡</p>
          <CharacterStudio value={{ ...look, name: name.trim() || 'You' }} onChange={updateLook} />
          <p className="mt-3 text-center text-xs text-white/40">
            Your character is saved with your session and shows up in the room instantly.
          </p>
        </motion.div>
      </div>

      <div className="mx-auto mt-10 max-w-6xl">
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { icon: '🎬', title: 'Watch together', copy: 'Real movie & anime catalogs, one shared player, perfectly in sync.' },
            { icon: '🤗', title: 'Cuddle mode', copy: 'Tap cuddle and your two avatars snuggle up in the middle.' },
            { icon: '💌', title: 'Little moments', copy: 'Chat, journal, games and 70 shared waves — kept just for you.' },
          ].map((card) => (
            <div
              key={card.title}
              className="rounded-2xl border border-white/10 bg-white/[0.04] p-4"
            >
              <span className="text-2xl" aria-hidden="true">{card.icon}</span>
              <h3 className="mt-2 font-heading text-sm font-semibold">{card.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-white/55">{card.copy}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Keeps the layout stable on very short screens. */}
      <div className="h-4" />

      <footer className="mt-6 flex flex-col items-center gap-2 border-t border-white/10 pt-5 text-center text-xs text-white/40">
        <p>Made for two people who are tired of missing each other.</p>
        <nav className="flex items-center gap-4" aria-label="Legal">
          <Link href="/legal" className="text-white/55 underline-offset-4 transition hover:text-white hover:underline">
            Privacy &amp; terms
          </Link>
          <span aria-hidden="true" className="text-white/20">·</span>
          <span>Messages stay end-to-end encrypted</span>
        </nav>
      </footer>
    </main>
  );
}
