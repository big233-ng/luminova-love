'use client';

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { ActivityType } from '@luminova/types';

export interface RoomTabMeta {
  id: ActivityType;
  emoji: string;
  label: string;
  sub: string;
  tint: string;
}

const SLIDE_GLOWS = [
  'rgba(255, 45, 85, 0.46)',
  'rgba(29, 122, 255, 0.52)',
  'rgba(255, 176, 32, 0.4)',
  'rgba(96, 165, 250, 0.5)',
];

/** Four big "Create Memories" shortcuts from the hand-drawn dashboard sketch. */
const MEMORY_TILES: Array<{ id: ActivityType; emoji: string; title: string; note: string; glow: string }> = [
  { id: 'movie', emoji: '🎬', title: 'Movie night', note: 'Watch together in sync', glow: 'rgba(255, 45, 85, 0.55)' },
  { id: 'music', emoji: '🎧', title: 'Listen together', note: 'Shared queue & full songs', glow: 'rgba(29, 122, 255, 0.6)' },
  { id: 'games', emoji: '🎮', title: 'Play together', note: 'Games, dares & trivia', glow: 'rgba(255, 176, 32, 0.45)' },
  { id: 'snap', emoji: '📸', title: 'Couple snap', note: 'Filters & live snaps', glow: 'rgba(96, 165, 250, 0.55)' },
];

const HOME_TAB_IDS: ActivityType[] = [
  'movie',
  'anime',
  'music',
  'games',
  'drawing',
  'snap',
  'dates',
  'studio',
  'browse',
  'world',
  'waves',
  'characters',
];

export function RoomDashboard({
  roomName,
  roomCode,
  partnerName,
  partnerOnline,
  partnerTyping,
  partnerActivity,
  tabs,
  lastActivity,
  onOpen,
  onOpenChat,
  chatUnread,
  onInvite,
  onCopyInvite,
  copied,
  onSurprise,
  secureFingerprint,
  messageCount,
}: {
  roomName: string;
  roomCode: string;
  partnerName: string;
  partnerOnline: boolean;
  partnerTyping: boolean;
  partnerActivity: ActivityType | null;
  tabs: RoomTabMeta[];
  lastActivity: ActivityType | null;
  onOpen: (id: ActivityType) => void;
  onOpenChat: () => void;
  chatUnread: number;
  onInvite: () => void;
  onCopyInvite: () => void;
  copied: boolean;
  onSurprise: () => void;
  secureFingerprint: string | null;
  messageCount: number;
}) {
  const [slide, setSlide] = useState(0);
  const deck = tabs.length ? tabs : [];
  const safeSlide = deck.length ? slide % deck.length : 0;
  const activeSlide = deck[safeSlide];
  const gridTabs = HOME_TAB_IDS.map((id) => tabs.find((tab) => tab.id === id)).filter(
    (tab): tab is RoomTabMeta => Boolean(tab),
  );
  const partnerTab = partnerActivity ? tabs.find((tab) => tab.id === partnerActivity) : null;
  const lastTab = lastActivity ? tabs.find((tab) => tab.id === lastActivity) : null;

  useEffect(() => {
    if (deck.length < 2) return;
    const reduce =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;
    const timer = window.setInterval(() => setSlide((value) => (value + 1) % deck.length), 4600);
    return () => window.clearInterval(timer);
  }, [deck.length]);

  return (
    <div className="space-y-4">
      {/* Hero / welcome */}
      <section className="dash-hero">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-hand text-2xl leading-none text-[#ffd6de]">welcome back, lovebirds</p>
            <h2 className="mt-1.5 font-heading text-2xl font-bold leading-tight text-white sm:text-3xl">
              {roomName || 'Our little world'}
            </h2>
            <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-white/70">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                  partnerOnline
                    ? 'border-white/25 bg-white/15 text-white'
                    : 'border-white/15 bg-white/5 text-white/65'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    partnerOnline ? 'animate-pulse bg-emerald-300' : 'bg-white/40'
                  }`}
                />
                {partnerTyping
                  ? `${partnerName} is typing…`
                  : partnerOnline
                    ? `${partnerName} is here with you`
                    : `waiting for ${partnerName}`}
              </span>
              {partnerTab && (
                <button
                  type="button"
                  onClick={() => onOpen(partnerTab.id)}
                  className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-[#ff2d55]/30 px-2.5 py-1 text-[11px] font-semibold text-white transition active:scale-95"
                >
                  {partnerTab.emoji} {partnerName} is in {partnerTab.label} — join
                </button>
              )}
            </p>
          </div>
          <span className="rounded-2xl border border-white/20 bg-white/10 px-3 py-2 font-mono text-xs tracking-[0.24em] text-white/85">
            {roomCode}
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenChat}
            className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold text-white shadow-lg transition active:scale-95"
            style={{ background: 'linear-gradient(135deg,#ff2d55,#e11d48)' }}
          >
            💬 Open our chat
            {chatUnread > 0 && (
              <span className="grid min-w-5 place-items-center rounded-full bg-white px-1.5 text-[10px] font-extrabold text-[#c4123a]">
                {chatUnread > 99 ? '99+' : chatUnread}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={onInvite}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20 active:scale-95"
          >
            📷 QR invite
          </button>
          <button
            type="button"
            onClick={onCopyInvite}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20 active:scale-95"
          >
            {copied ? '✓ Copied' : '🔗 Copy invite'}
          </button>
          <button
            type="button"
            onClick={onSurprise}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20 active:scale-95"
          >
            🎲 Surprise me
          </button>
          {secureFingerprint && (
            <span
              className="inline-flex items-center gap-1 rounded-full border border-emerald-300/35 bg-emerald-400/15 px-2.5 py-1.5 text-[10px] font-semibold text-emerald-100"
              title={`End-to-end encrypted · key fingerprint ${secureFingerprint}`}
            >
              🔒 e2ee
            </span>
          )}
        </div>
      </section>

      {/* Continue / slide deck */}
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <section className="dash-card flex flex-col justify-between p-4">
          <div>
            <p className="section-eyebrow">
              {lastTab ? 'Continue where you left off' : 'Start tonight’s story'}
            </p>
            {lastTab ? (
              <>
                <div className="mt-3 flex items-center gap-3">
                  <span className="tab-card-emoji !h-12 !w-12 !text-2xl">{lastTab.emoji}</span>
                  <div className="min-w-0">
                    <h3 className="section-heading truncate text-lg">{lastTab.label}</h3>
                    <p className="truncate text-xs text-white/55">{lastTab.sub}</p>
                  </div>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-white/55">
                  {messageCount > 0
                    ? `${messageCount} message${messageCount === 1 ? '' : 's'} in your story so far — pick it right back up.`
                    : 'Your first memory is one tap away.'}
                </p>
              </>
            ) : (
              <>
                <div className="mt-3 flex items-center gap-3">
                  <span className="tab-card-emoji !h-12 !w-12 !text-2xl">🎬</span>
                  <div className="min-w-0">
                    <h3 className="section-heading truncate text-lg">Movie night</h3>
                    <p className="truncate text-xs text-white/55">Pick a film and press play in sync</p>
                  </div>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-white/55">
                  Snacks ready? Choose a film or show from the shelf and it starts on both screens together.
                </p>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => onOpen(lastTab?.id ?? 'movie')}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold text-white shadow-lg transition active:scale-[0.98]"
            style={{ background: 'linear-gradient(135deg,#1d7aff,#1e40af)' }}
          >
            {lastTab ? `Resume ${lastTab.label}` : 'Start movie night'} <span aria-hidden="true">→</span>
          </button>
        </section>

        <section className="slide-deck" aria-label="Things to do together">
          {activeSlide && (
            <button
              type="button"
              key={activeSlide.id}
              onClick={() => onOpen(activeSlide.id)}
              className="slide-card text-left"
              style={{ ['--slide-glow' as string]: SLIDE_GLOWS[safeSlide % SLIDE_GLOWS.length] } as CSSProperties}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="rounded-full border border-white/25 bg-white/12 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-white/75">
                  For the two of you
                </span>
                <span className="text-3xl" aria-hidden="true">{activeSlide.emoji}</span>
              </div>
              <div>
                <h3 className="font-heading text-2xl font-bold text-white">{activeSlide.label}</h3>
                <p className="mt-1 max-w-xs text-xs leading-relaxed text-white/70">{activeSlide.sub}</p>
                <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[11px] font-bold text-[#0a2350]">
                  Open together <span aria-hidden="true">→</span>
                </span>
              </div>
            </button>
          )}
          {deck.length > 1 && (
            <div className="absolute bottom-4 right-4 z-10 flex items-center gap-1.5">
              <span className="slide-dots" aria-hidden="true">
                {deck.map((tab, index) => (
                  <span key={tab.id} className={`slide-dot ${index === safeSlide ? 'active' : ''}`} />
                ))}
              </span>
              <button
                type="button"
                onClick={() => setSlide((value) => (value + 1) % deck.length)}
                className="grid h-8 w-8 place-items-center rounded-full border border-white/25 bg-white/10 text-sm text-white transition hover:bg-white/20 active:scale-90"
                aria-label="Next suggestion"
              >
                ›
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Create memories */}
      <section className="dash-card p-4">
        <div className="flex items-end justify-between gap-2">
          <div>
            <p className="section-eyebrow">Create memories</p>
            <h3 className="section-heading mt-1 text-lg">Pick a little adventure</h3>
          </div>
          <span className="text-[11px] text-white/40">always in sync</span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2.5 md:grid-cols-4">
          {MEMORY_TILES.map((tile) => (
            <button
              key={tile.id}
              type="button"
              onClick={() => onOpen(tile.id)}
              className="dash-tile"
              style={{ ['--tile-glow' as string]: tile.glow } as CSSProperties}
            >
              <span className="grid h-10 w-10 place-items-center rounded-2xl bg-white/15 text-xl" aria-hidden="true">
                {tile.emoji}
              </span>
              <span className="mt-1.5 text-sm font-bold text-white">{tile.title}</span>
              <span className="text-[11px] leading-snug text-white/60">{tile.note}</span>
              {partnerActivity === tile.id && (
                <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-200">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-300" /> {partnerName} is here
                </span>
              )}
            </button>
          ))}
        </div>
      </section>

      {/* All tabs */}
      <section className="dash-card p-4" id="dash-tabs">
        <div className="flex items-end justify-between gap-2">
          <div>
            <p className="section-eyebrow">Everything in our room</p>
            <h3 className="section-heading mt-1 text-lg">Tabs</h3>
          </div>
          <span className="text-[11px] text-white/40">tap to open</span>
        </div>
        <div className="tab-grid mt-3">
          {gridTabs.map((tab) => {
            const partnerHere = partnerActivity === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onOpen(tab.id)}
                className={`tab-card ${partnerHere ? '!border-emerald-300/50' : ''}`}
              >
                <span
                  className="tab-card-emoji"
                  style={{ background: `linear-gradient(135deg, ${tab.tint}, #1d7aff)` }}
                  aria-hidden="true"
                >
                  {tab.emoji}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-bold text-white">{tab.label}</span>
                  <span className="mt-0.5 line-clamp-1 block text-[10px] leading-snug text-white/50">{tab.sub}</span>
                  {partnerHere && (
                    <span className="mt-0.5 inline-flex items-center gap-1 text-[9px] font-semibold text-emerald-200">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-300" /> {partnerName} is here
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

export function RoomSidebar({
  roomName,
  roomCode,
  partnerName,
  partnerOnline,
  tabs,
  active,
  homeOpen,
  onHome,
  onOpen,
  onOpenChat,
  chatUnread,
  onMenu,
}: {
  roomName: string;
  roomCode: string;
  partnerName: string;
  partnerOnline: boolean;
  tabs: RoomTabMeta[];
  active: ActivityType;
  homeOpen: boolean;
  onHome: () => void;
  onOpen: (id: ActivityType) => void;
  onOpenChat: () => void;
  chatUnread: number;
  onMenu: () => void;
}) {
  const navTabs = HOME_TAB_IDS.map((id) => tabs.find((tab) => tab.id === id)).filter(
    (tab): tab is RoomTabMeta => Boolean(tab),
  );
  return (
    <aside className="room-sidebar" aria-label="Room navigation">
      <button type="button" onClick={onHome} className="flex items-center gap-2.5 rounded-2xl p-1.5 text-left transition hover:bg-white/10">
        <span
          className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl text-lg font-black text-white"
          style={{ background: 'linear-gradient(135deg,#ff2d55,#1d7aff 60%,#1e40af)' }}
          aria-hidden="true"
        >
          ♥
        </span>
        <span className="min-w-0">
          <span className="block truncate font-heading text-sm font-bold text-white">{roomName || 'Our space'}</span>
          <span className="block font-mono text-[10px] tracking-[0.2em] text-white/50">{roomCode}</span>
        </span>
      </button>

      <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.05] px-2.5 py-2 text-[11px]">
        <span className={`h-2 w-2 rounded-full ${partnerOnline ? 'animate-pulse bg-emerald-300' : 'bg-white/30'}`} />
        <span className="min-w-0 flex-1 truncate text-white/70">
          {partnerOnline ? `${partnerName} is here` : `waiting for ${partnerName}`}
        </span>
      </div>

      <nav className="flex flex-col gap-1">
        <button type="button" onClick={onHome} className={`side-nav-item ${homeOpen ? 'active' : ''}`} aria-current={homeOpen ? 'page' : undefined}>
          <span className="side-nav-emoji" aria-hidden="true">🏠</span> Home
        </button>
        <button
          type="button"
          onClick={onOpenChat}
          className="side-nav-item relative"
        >
          <span className="side-nav-emoji" aria-hidden="true">💬</span> Our chat
          {chatUnread > 0 && (
            <span className="ml-auto grid min-w-5 place-items-center rounded-full bg-[#ff2d55] px-1.5 py-0.5 text-[10px] font-extrabold text-white">
              {chatUnread > 99 ? '99+' : chatUnread}
            </span>
          )}
        </button>
      </nav>

      <p className="px-1 pt-1 text-[9px] font-bold uppercase tracking-[0.22em] text-white/35">Together</p>
      <nav className="flex flex-col gap-1">
        {navTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onOpen(tab.id)}
            className={`side-nav-item ${!homeOpen && active === tab.id ? 'active' : ''}`}
            aria-current={!homeOpen && active === tab.id ? 'page' : undefined}
          >
            <span className="side-nav-emoji" aria-hidden="true">{tab.emoji}</span>
            <span className="min-w-0 flex-1 truncate">{tab.label}</span>
          </button>
        ))}
      </nav>

      <button type="button" onClick={onMenu} className="side-nav-item mt-1">
        <span className="side-nav-emoji" aria-hidden="true">☰</span> Room menu
      </button>
      <p className="px-1 pb-1 text-[10px] leading-relaxed text-white/35">
        Everything you do here is shared live with {partnerName}.
      </p>
    </aside>
  );
}

export function RoomMenu({
  open,
  onClose,
  roomName,
  roomCode,
  partnerName,
  partnerOnline,
  tabs,
  active,
  homeOpen,
  onHome,
  onOpen,
  onOpenChat,
  chatUnread,
  onInvite,
  onCopyInvite,
  copied,
  secureFingerprint,
  notifySlot,
}: {
  open: boolean;
  onClose: () => void;
  roomName: string;
  roomCode: string;
  partnerName: string;
  partnerOnline: boolean;
  tabs: RoomTabMeta[];
  active: ActivityType;
  homeOpen: boolean;
  onHome: () => void;
  onOpen: (id: ActivityType) => void;
  onOpenChat: () => void;
  chatUnread: number;
  onInvite: () => void;
  onCopyInvite: () => void;
  copied: boolean;
  secureFingerprint: string | null;
  notifySlot?: ReactNode;
}) {
  const navTabs = HOME_TAB_IDS.map((id) => tabs.find((tab) => tab.id === id)).filter(
    (tab): tab is RoomTabMeta => Boolean(tab),
  );
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="menu-sheet"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          role="dialog"
          aria-modal="true"
          aria-label="Room menu"
        >
          <button type="button" className="absolute inset-0 cursor-default" aria-label="Close room menu" onClick={onClose} />
          <motion.div
            className="menu-sheet-panel relative text-white"
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'spring', damping: 26, stiffness: 260 }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-xl font-black text-white"
                  style={{ background: 'linear-gradient(135deg,#ff2d55,#1d7aff 60%,#1e40af)' }}
                  aria-hidden="true"
                >
                  ♥
                </span>
                <div className="min-w-0">
                  <p className="font-hand text-xl leading-none text-[#ffd6de]">our room</p>
                  <h2 className="truncate font-heading text-base font-bold">{roomName || 'Our space'}</h2>
                  <p className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] tracking-[0.2em] text-white/55">
                    <span className={`h-1.5 w-1.5 rounded-full ${partnerOnline ? 'animate-pulse bg-emerald-300' : 'bg-white/30'}`} />
                    {roomCode} · {partnerOnline ? `${partnerName} online` : `${partnerName} away`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/15 bg-white/10 text-white transition active:scale-90"
                aria-label="Close menu"
              >
                ✕
              </button>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onOpenChat}
                className="relative flex items-center gap-2 rounded-2xl border border-white/15 bg-white/10 px-3 py-2.5 text-left text-xs font-semibold transition active:scale-95"
              >
                <span className="text-lg" aria-hidden="true">💬</span> Our chat
                {chatUnread > 0 && (
                  <span className="ml-auto grid min-w-5 place-items-center rounded-full bg-[#ff2d55] px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                    {chatUnread > 99 ? '99+' : chatUnread}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={onCopyInvite}
                className="flex items-center gap-2 rounded-2xl border border-white/15 bg-white/10 px-3 py-2.5 text-left text-xs font-semibold transition active:scale-95"
              >
                <span className="text-lg" aria-hidden="true">{copied ? '✓' : '🔗'}</span> {copied ? 'Copied' : 'Copy invite'}
              </button>
              <button
                type="button"
                onClick={onInvite}
                className="flex items-center gap-2 rounded-2xl border border-white/15 bg-white/10 px-3 py-2.5 text-left text-xs font-semibold transition active:scale-95"
              >
                <span className="text-lg" aria-hidden="true">📷</span> Invite &amp; QR
              </button>
              <button
                type="button"
                onClick={onHome}
                className="flex items-center gap-2 rounded-2xl border border-white/15 bg-white/10 px-3 py-2.5 text-left text-xs font-semibold transition active:scale-95"
              >
                <span className="text-lg" aria-hidden="true">🏠</span> Home dashboard
              </button>
            </div>

            {notifySlot && (
              <div className="mt-3 rounded-2xl border border-white/10 bg-white/[0.05] p-2.5">
                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-white/45">Notifications</p>
                <div className="notify-slot">{notifySlot}</div>
              </div>
            )}

            <div className="mt-3 rounded-2xl border border-white/10 bg-white/[0.05] p-3 text-[11px] leading-relaxed text-white/65">
              <p className="flex items-center gap-2 font-semibold text-white">
                <span aria-hidden="true">🔐</span> Room key &amp; privacy
              </p>
              <p className="mt-1">
                {secureFingerprint
                  ? `End-to-end encrypted. Key fingerprint ${secureFingerprint}.`
                  : 'Messages are private to your room. Unlock the room key on both devices for end-to-end encryption.'}
              </p>
            </div>

            <p className="mt-4 px-1 text-[10px] font-bold uppercase tracking-[0.22em] text-white/40">Go to tab</p>
            <nav className="mt-1.5 flex flex-col gap-1">
              {navTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onOpen(tab.id)}
                  className={`side-nav-item ${!homeOpen && active === tab.id ? 'active' : ''}`}
                >
                  <span className="side-nav-emoji" aria-hidden="true">{tab.emoji}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{tab.label}</span>
                    <span className="block truncate text-[10px] font-normal text-white/45">{tab.sub}</span>
                  </span>
                </button>
              ))}
            </nav>
            <p className="mt-auto pt-4 text-center text-[10px] text-white/35">
              Luminova Love · closer, together
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
