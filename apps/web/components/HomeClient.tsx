'use client';

import { useCallback, useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useRouter } from 'next/navigation';
import { CharacterView, GlassPanel, NeonButton } from '@luminova/ui';
import { colors, gradients, stylePacks, type StylePackId } from '@luminova/tokens';
import type { Character } from '@luminova/types';
import { getSocket, request, saveSession, type SessionUser } from '@/lib/socket';
import { Events } from '@/lib/events';

const skinTones = ['#FFD9BE', '#E8B58F', '#C68642', '#8D5524', '#F1C27D'];
const hairStyles = ['wave', 'bun', 'curly'] as const;
const accents = ['#FF4D67', '#FF5CF0', '#4DA6FF', '#7FFFD4', '#FFD93D'];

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
  const [stylePack, setStylePack] = useState<StylePackId>('cute');
  const [skin, setSkin] = useState(skinTones[0]);
  const [hair, setHair] = useState<(typeof hairStyles)[number]>('wave');
  const [accent, setAccent] = useState(accents[0]);
  const [code, setCode] = useState('');
  const [token, setToken] = useState('');
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const androidDownloadUrl = process.env.NEXT_PUBLIC_ANDROID_DOWNLOAD_URL;

  useEffect(() => {
    const socket = getSocket();
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    setConnected(socket.connected);
    
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, []);

  const character: Character = {
    id: 'preview',
    userId: 'preview',
    name: name || 'You',
    skinTone: skin,
    hairStyle: hair,
    outfit: 'cozy-hoodie',
    stylePack,
    accent,
  };

  const identify = useCallback(async (): Promise<SessionUser> => {
    const socket = getSocket();
    
    if (!socket.connected) {
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Connection timeout')), 10000);
        socket.once('connect', () => {
          clearTimeout(timeout);
          resolve();
        });
      });
    }
    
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
      
      router.push(`/room/${result.room.code}?token=${result.room.inviteToken}`);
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
      await identify();
      
      const result = await request<RoomResponse>(Events.ROOM_JOIN, {
        code: code.trim().toUpperCase(),
        token: token.trim(),
      });
      
      if (!result.ok) {
        throw new Error(result.error ?? 'Invite not valid');
      }
      
      router.push(`/room/${code.trim().toUpperCase()}?token=${encodeURIComponent(token.trim())}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }, [identify, code, token, router]);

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
    <main className="relative min-h-screen overflow-hidden px-5 py-10 sm:px-10">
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

      <div className="mx-auto grid max-w-6xl gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
        <div>
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-xs uppercase tracking-[0.2em] text-white/70">
              <span
                className="h-2 w-2 rounded-full"
                style={{ background: connected ? colors.success : colors.warning }}
              />
              {connected ? 'connected' : 'connecting'}
            </span>
            <h1
              className="mt-6 text-5xl font-bold leading-tight sm:text-6xl"
              style={{ fontFamily: "'Poppins', sans-serif" }}
            >
              Closer, <span style={{ background: gradients.button, WebkitBackgroundClip: 'text', color: 'transparent' }}>together.</span>
            </h1>
            <p className="mt-4 max-w-lg text-lg text-white/70">
              A shared room for the two of you. Watch, chat, play, and let your little characters
              mirror everything you do — even from thousands of miles apart.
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

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <p className="mb-2 text-xs uppercase tracking-wider text-white/55">Look & feel</p>
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(stylePacks) as StylePackId[]).map((id) => (
                    <button
                      key={id}
                      onClick={() => setStylePack(id)}
                      className={`rounded-xl px-3 py-2 text-sm transition ${
                        stylePack === id ? 'bg-white/20 text-white' : 'bg-white/5 text-white/60'
                      }`}
                    >
                      {stylePacks[id].label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-2 text-xs uppercase tracking-wider text-white/55">Accent glow</p>
                <div className="flex flex-wrap gap-2">
                  {accents.map((color) => (
                    <button
                      key={color}
                      aria-label={`Accent ${color}`}
                      onClick={() => setAccent(color)}
                      className="h-8 w-8 rounded-full border-2 transition hover:scale-110"
                      style={{
                        background: color,
                        borderColor: accent === color ? '#fff' : 'transparent',
                      }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <AnimatePresence mode="wait">
              {mode === 'join' && (
                <motion.div
                  key="join"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mt-5 grid gap-3 sm:grid-cols-2"
                >
                  <input
                    className="input uppercase"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Room code"
                    maxLength={12}
                  />
                  <input
                    className="input"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Invite token"
                  />
                </motion.div>
              )}
            </AnimatePresence>

            {error && (
              <p className="mt-4 text-sm text-[#FF8FAB]" role="alert">
                {error}
              </p>
            )}

            <div className="mt-6 flex items-center gap-3">
              <NeonButton onClick={mode === 'create' ? create : join} disabled={busy || !connected}>
                {busy ? 'One moment…' : mode === 'create' ? 'Create our room →' : 'Join them →'}
              </NeonButton>
              <span className="text-xs text-white/45">No signup. Just the two of you.</span>
            </div>
          </GlassPanel>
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
                <span
                  className="inline-flex cursor-not-allowed items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white/50"
                  aria-disabled="true"
                  title="Set NEXT_PUBLIC_ANDROID_DOWNLOAD_URL after publishing an Android APK."
                >
                  Android download coming soon <span aria-hidden="true">↓</span>
                </span>
                <p className="mt-2 text-xs text-white/40">The install link appears here after an APK is published.</p>
              </div>
            )}
          </div>
        </div>

        <motion.div
          className="flex flex-col items-center"
          initial={{ opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.7, delay: 0.2 }}
        >
          <div className="rounded-[40px] border border-white/20 bg-white/5 p-8 backdrop-blur-xl">
            <CharacterView character={{ ...character, name: name || 'You' }} animation="idle_breathe" size={210} online />
            <div className="mt-6 grid grid-cols-3 gap-3">
              <div>
                <p className="mb-1 text-[10px] uppercase tracking-wider text-white/45">Skin</p>
                <div className="flex gap-1.5">
                  {skinTones.map((tone) => (
                    <button
                      key={tone}
                      aria-label="Skin tone"
                      onClick={() => setSkin(tone)}
                      className="h-5 w-5 rounded-full border transition hover:scale-110"
                      style={{ background: tone, borderColor: skin === tone ? '#fff' : 'transparent' }}
                    />
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-1 text-[10px] uppercase tracking-wider text-white/45">Hair</p>
                <div className="flex gap-1.5">
                  {hairStyles.map((style) => (
                    <button
                      key={style}
                      onClick={() => setHair(style)}
                      className={`rounded-md px-2 py-1 text-[11px] transition ${
                        hair === style ? 'bg-white/20 text-white' : 'bg-white/5 text-white/60'
                      }`}
                    >
                      {style}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
          <p className="mt-4 font-hand text-2xl text-white/70">make them yours ♡</p>
        </motion.div>
      </div>
    </main>
  );
}
