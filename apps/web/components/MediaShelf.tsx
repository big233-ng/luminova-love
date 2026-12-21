'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { InteractionAction, MediaShelfEntry } from '@luminova/types';
import { Events } from '@/lib/events';
import { getSocket, request } from '@/lib/socket';
import {
  MAX_IMPORT,
  parseMediaImport,
  shelfSourceEmoji,
  shelfSourceLabel,
} from '@/lib/media-import';

type Filter = 'all' | 'video' | 'music' | 'wanted' | 'watching' | 'finished';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'watching', label: 'Watching' },
  { id: 'wanted', label: 'Up next' },
  { id: 'finished', label: 'Finished' },
  { id: 'video', label: '🎬 Video' },
  { id: 'music', label: '🎵 Music' },
];

const SOURCE_TINT: Record<string, string> = {
  youtube: 'from-[#FF4D67]/25 to-[#FF4D67]/5 border-[#FF8FAB]/30',
  'youtube-music': 'from-[#FF3B5C]/25 to-[#FF7A45]/10 border-[#FF9A7A]/30',
  spotify: 'from-emerald-400/25 to-emerald-500/5 border-emerald-300/30',
  moviebox: 'from-amber-400/25 to-orange-500/5 border-amber-300/30',
  netflix: 'from-red-500/25 to-rose-600/5 border-red-300/30',
  archive: 'from-sky-400/25 to-indigo-500/5 border-sky-300/30',
  soundcloud: 'from-orange-400/25 to-amber-500/5 border-orange-300/30',
  link: 'from-fuchsia-400/25 to-violet-500/5 border-fuchsia-300/30',
};

type ShelfUiState = {
  open: boolean;
  importOpen: boolean;
  raw: string;
  status: string;
  filter: Filter;
};

// Panel state that survives layout swaps (phone <-> desktop, tab switches,
// Together <-> panel views). Without this, any remount collapses the shelf
// and flashes the loading state again.
const shelfEntriesCache = new Map<string, MediaShelfEntry[]>();
const shelfUiCache = new Map<string, ShelfUiState>();

function statusLabel(entry: MediaShelfEntry): string {
  if (entry.status === 'finished') return 'Finished ✓';
  if (entry.status === 'watching') return entry.progress > 0 ? `Continue · ${Math.round(entry.progress * 100)}%` : 'Watching together';
  return 'Up next';
}

function formatTime(ms: number): string {
  const diff = Date.now() - ms;
  if (diff < 60_000) return 'just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / 86_400_000)}d ago`;
}

export function MediaShelf({
  roomId,
  userId,
  defaultKind,
  onPlay,
  onAction,
}: {
  roomId: string | null;
  userId: string;
  /** Pre-filters the default view when opened from the Music or Movie tab. */
  defaultKind?: 'video' | 'music';
  onPlay: (entry: MediaShelfEntry) => void;
  onAction?: (action: InteractionAction) => void;
}) {
  const uiKey = `${roomId ?? ''}:${defaultKind ?? 'all'}`;
  const cachedEntries = roomId ? shelfEntriesCache.get(roomId) : undefined;
  const cachedUi = roomId ? shelfUiCache.get(uiKey) : undefined;
  const [entries, setEntries] = useState<MediaShelfEntry[]>(cachedEntries ?? []);
  const [loaded, setLoaded] = useState(Boolean(cachedEntries));
  const [open, setOpen] = useState(cachedUi?.open ?? false);
  const [importOpen, setImportOpen] = useState(cachedUi?.importOpen ?? false);
  const [raw, setRaw] = useState(cachedUi?.raw ?? '');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(cachedUi?.status ?? '');
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>(cachedUi?.filter ?? defaultKind ?? 'all');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [links, setLinks] = useState<Record<'google' | 'spotify', { configured: boolean; linked: boolean }>>({
    google: { configured: false, linked: false },
    spotify: { configured: false, linked: false },
  });
  const [linkBusy, setLinkBusy] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);
  const returnTo = typeof window === 'undefined' ? '/' : window.location.pathname + window.location.search;

  // Real account linking (OAuth) - status is fetched when the panel opens.
  useEffect(() => {
    if (!importOpen) return;
    let cancelled = false;
    (['google', 'spotify'] as const).forEach((id) => {
      void fetch(`/api/link/${id}/status`)
        .then((response) => response.json())
        .then((data: { ok?: boolean; configured?: boolean; linked?: boolean }) => {
          if (cancelled || !data?.ok) return;
          setLinks((prev) => ({
            ...prev,
            [id]: { configured: Boolean(data.configured), linked: Boolean(data.linked) },
          }));
        })
        .catch(() => undefined);
    });
    return () => {
      cancelled = true;
    };
  }, [importOpen]);

  useEffect(() => {
    if (roomId) shelfEntriesCache.set(roomId, entries);
  }, [roomId, entries]);

  useEffect(() => {
    if (!roomId) return;
    shelfUiCache.set(uiKey, { open, importOpen, raw, status, filter });
  }, [roomId, uiKey, open, importOpen, raw, status, filter]);

  useEffect(() => {
    if (!roomId) return;
    let cancelled = false;
    const socket = getSocket();
    const onState = (payload: { entries?: MediaShelfEntry[] }) => {
      if (Array.isArray(payload?.entries)) {
        setEntries(payload.entries);
        setLoaded(true);
      }
    };
    socket.on(Events.SHELF_STATE, onState);
    void request<{ ok?: boolean; entries?: MediaShelfEntry[] }>(Events.SHELF_REQUEST, { roomId })
      .then((result) => {
        if (!cancelled && result?.ok && Array.isArray(result.entries)) {
          setEntries(result.entries);
          setLoaded(true);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      socket.off(Events.SHELF_STATE, onState);
    };
  }, [roomId]);

  const counts = useMemo(() => {
    const by: Record<Filter, number> = { all: entries.length, video: 0, music: 0, wanted: 0, watching: 0, finished: 0 };
    for (const entry of entries) {
      by[entry.kind === 'video' || entry.kind === 'link' ? 'video' : 'music'] += 1;
      by[entry.status] += 1;
    }
    return by;
  }, [entries]);

  const visible = useMemo(() => {
    return entries.filter((entry) => {
      if (filter === 'all') return true;
      if (filter === 'video') return entry.kind === 'video' || entry.kind === 'link';
      if (filter === 'music') return entry.kind === 'music';
      return entry.status === filter;
    });
  }, [entries, filter]);

  const runImport = useCallback(async () => {
    if (!roomId || !raw.trim()) return;
    setError('');
    setStatus('');
    const parsed = parseMediaImport(raw);
    if (parsed.items.length === 0) {
      setError('No links or titles found. Paste shared links, a playlist, or upload a watch-history export (.json / .html).');
      return;
    }
    setBusy(true);
    try {
      const result = await request<{ ok?: boolean; entries?: MediaShelfEntry[]; added?: number; error?: string }>(
        Events.SHELF_IMPORT,
        { roomId, items: parsed.items },
      );
      if (!result?.ok) {
        setError(result?.error ?? 'Import failed.');
        return;
      }
      if (Array.isArray(result.entries)) setEntries(result.entries);
      const musicCount = parsed.items.filter((item) => item.kind === 'music').length;
      setStatus(
        `Imported ${result.added ?? parsed.items.length} item${(result.added ?? parsed.items.length) === 1 ? '' : 's'}` +
          (musicCount ? ` · ${musicCount} music` : '') +
          (parsed.skipped ? ` · ${parsed.skipped} skipped` : '') +
          (parsed.truncated ? ` · capped at ${MAX_IMPORT}` : ''),
      );
      setRaw('');
      setOpen(true);
      setImportOpen(false);
      if (defaultKind) setFilter(defaultKind);
      onAction?.('HEART_EMOJI');
    } catch {
      setError('Could not reach the server — try again once connected.');
    } finally {
      setBusy(false);
    }
  }, [defaultKind, onAction, raw, roomId]);

  const readFile = useCallback((file: File) => {
    const limit = 4 * 1024 * 1024;
    if (file.size > limit) {
      setError('That export is huge — paste the part you want or a smaller file (under 4 MB).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setRaw(String(reader.result ?? ''));
      setImportOpen(true);
      setError('');
      setStatus(`Loaded ${file.name} — press Import to add it to your shelf.`);
    };
    reader.onerror = () => setError('Could not read that file.');
    reader.readAsText(file);
  }, []);

  const update = useCallback(
    async (id: string, patch: Partial<Pick<MediaShelfEntry, 'status' | 'progress' | 'note' | 'title'>>) => {
      if (!roomId) return;
      setEntries((prev) => prev.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)));
      try {
        const result = await request<{ ok?: boolean; entries?: MediaShelfEntry[] }>(Events.SHELF_UPDATE, {
          roomId,
          id,
          patch,
        });
        if (result?.ok && Array.isArray(result.entries)) setEntries(result.entries);
      } catch {
        /* the broadcast or next request will resync */
      }
    },
    [roomId],
  );

  const remove = useCallback(
    async (id: string) => {
      if (!roomId) return;
      setEntries((prev) => prev.filter((entry) => entry.id !== id));
      setConfirmId(null);
      try {
        const result = await request<{ ok?: boolean; entries?: MediaShelfEntry[] }>(Events.SHELF_REMOVE, {
          roomId,
          id,
        });
        if (result?.ok && Array.isArray(result.entries)) setEntries(result.entries);
      } catch {
        /* resync on next request */
      }
    },
    [roomId],
  );

  const play = useCallback(
    (entry: MediaShelfEntry) => {
      if (entry.status === 'wanted') void update(entry.id, { status: 'watching' });
      onPlay(entry);
    },
    [onPlay, update],
  );

  const unlink = useCallback(async (id: 'google' | 'spotify') => {
    try {
      await fetch(`/api/link/${id}/unlink`, { method: 'POST' });
    } catch {
      // The cookie may still be cleared on the next visit.
    }
    setLinks((prev) => ({ ...prev, [id]: { ...prev[id], linked: false } }));
  }, []);

  const importLinked = useCallback(async (id: 'google' | 'spotify') => {
    if (!roomId) return;
    setLinkBusy(id);
    setError('');
    setStatus('');
    try {
      const response = await fetch(`/api/link/${id}/import`);
      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        items?: Array<Record<string, unknown>>;
        error?: string;
      } | null;
      if (!response.ok || !data?.ok) {
        setError(data?.error ?? 'Could not read that account.');
        return;
      }
      const items = data.items ?? [];
      if (items.length === 0) {
        setStatus('Nothing new found in that account yet.');
        return;
      }
      const result = await request<{ ok?: boolean; entries?: MediaShelfEntry[]; added?: number; error?: string }>(
        Events.SHELF_IMPORT,
        { roomId, items },
      );
      if (!result?.ok) {
        setError(result?.error ?? 'Import failed.');
        return;
      }
      if (Array.isArray(result.entries)) setEntries(result.entries);
      setStatus(`Imported ${result.added ?? items.length} item${(result.added ?? items.length) === 1 ? '' : 's'} from your linked account · synced for both of you`);
      setOpen(true);
      onAction?.('HEART_EMOJI');
    } catch {
      setError('Could not reach your linked account right now.');
    } finally {
      setLinkBusy('');
    }
  }, [onAction, roomId]);

  return (
    <section
      className="relative overflow-hidden rounded-[26px] border border-white/10 bg-gradient-to-br from-white/[0.07] via-white/[0.03] to-transparent p-3 sm:p-4"
      aria-label="Continue together shelf"
    >
      <div
        className="pointer-events-none absolute -right-16 -top-20 h-48 w-48 rounded-full opacity-40 blur-3xl"
        style={{ background: defaultKind === 'music' ? '#34d399' : '#FF5CF0' }}
        aria-hidden="true"
      />
      <div className="relative flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            setOpen((value) => !value);
            onAction?.('TAP');
          }}
          className="flex min-w-0 items-center gap-2.5 text-left"
          aria-expanded={open}
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#FF4D67]/40 to-[#FF5CF0]/25 text-lg shadow-lg shadow-[#FF4D67]/20">
            {defaultKind === 'music' ? '🎧' : '🍿'}
          </span>
          <span className="min-w-0">
            <span className="block font-heading text-sm font-semibold text-white sm:text-base">
              Continue together
            </span>
            <span className="block truncate text-[11px] text-white/50">
              {loaded
                ? entries.length > 0
                  ? `${entries.length} saved from your other apps · synced for both of you`
                  : 'Bring what you watched or listened to elsewhere — pick it up together here'
                : 'Loading your shared shelf…'}
            </span>
          </span>
          {entries.length > 0 && (
            <span className="rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-white/75">
              {entries.length}
            </span>
          )}
          <span className={`text-xs text-white/45 transition ${open ? 'rotate-180' : ''}`}>▾</span>
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setImportOpen((value) => !value);
              setOpen(true);
              setError('');
            }}
            className="btn-primary !rounded-full px-3.5 py-2 text-xs"
          >
            + Link apps &amp; import
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {(open || importOpen) && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22 }}
            className="relative overflow-hidden"
          >
            {importOpen && (
              <div className="mt-3 rounded-2xl border border-white/10 bg-black/25 p-3">
                <p className="text-[11px] uppercase tracking-[0.2em] text-white/40">Bring your watch history here</p>
                <p className="mt-1 text-xs leading-relaxed text-white/55">
                  Paste links, a playlist, or lines like <span className="text-white/80">Title | link</span> from
                  YouTube, YouTube Music, Spotify, MovieBox or Netflix. You can also upload a Google Takeout{' '}
                  <span className="text-white/80">watch-history.json / .html</span>, a Spotify streaming-history JSON, or
                  a plain text/CSV list. Or link your account below and import the real thing. Everything is saved to
                  your shared room DB so your partner sees it too.
                </p>
                <textarea
                  className="input mt-2 min-h-[92px] w-full resize-y py-2 text-sm"
                  value={raw}
                  onChange={(event) => setRaw(event.target.value)}
                  placeholder={'https://music.youtube.com/playlist?list=…\nInterstellar | https://www.youtube.com/watch?v=…\nhttps://open.spotify.com/track/…'}
                  aria-label="Links or history export to import"
                />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="btn-primary px-4 py-2 text-xs"
                    onClick={() => void runImport()}
                    disabled={busy || !raw.trim()}
                  >
                    {busy ? 'Importing…' : 'Import to our shelf'}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost px-3 py-2 text-xs"
                    onClick={() => fileRef.current?.click()}
                  >
                    📄 Upload export file
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".json,.html,.htm,.txt,.csv,application/json,text/plain,text/html"
                    className="hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) readFile(file);
                      event.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    className="text-xs text-white/40 underline-offset-2 hover:text-white/75 hover:underline"
                    onClick={() => {
                      setImportOpen(false);
                      setRaw('');
                      setError('');
                      setStatus('');
                    }}
                  >
                    close
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] text-white/45">
                  {['YouTube history', 'YT Music playlists', 'Spotify links & history', 'MovieBox links', 'Netflix links'].map((tag) => (
                    <span key={tag} className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5">
                      {tag}
                    </span>
                  ))}
                </div>
                {error && (
                  <p className="mt-2 text-xs text-[#FF8FAB]" role="alert">
                    {error}
                  </p>
                )}
                {status && !error && (
                  <p className="mt-2 text-xs text-emerald-200/90" role="status">
                    {status}
                  </p>
                )}
                <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
                  <p className="text-[10px] uppercase tracking-[0.2em] text-white/40">Link your accounts · real history</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-white/45">
                    Sign in once and import what you actually liked or played, instead of pasting links. Tokens stay on the server.
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {([
                      ['google', '▶️ YouTube'],
                      ['spotify', '🎧 Spotify'],
                    ] as const).map(([id, label]) => {
                      const info = links[id];
                      if (!info.configured) {
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setStatus(`${label.replace(/^[^ ]+ /, '')} linking is not set up on this server yet.`)}
                            className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-white/40 transition hover:bg-white/10"
                          >
                            {label} · needs setup
                          </button>
                        );
                      }
                      if (!info.linked) {
                        return (
                          <a
                            key={id}
                            href={`/api/link/${id}/start?returnTo=${encodeURIComponent(returnTo)}`}
                            className="rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white/80 transition hover:bg-white/20"
                          >
                            Link {label}
                          </a>
                        );
                      }
                      return (
                        <span key={id} className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void importLinked(id)}
                            disabled={linkBusy !== ''}
                            className="rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-bold text-[#1a0b24] transition hover:bg-white disabled:opacity-50"
                          >
                            {linkBusy === id ? 'Importing…' : `Import my ${id === 'google' ? 'YouTube' : 'Spotify'} data`}
                          </button>
                          <button
                            type="button"
                            onClick={() => void unlink(id)}
                            className="text-[10px] text-white/40 underline-offset-2 hover:text-white/75 hover:underline"
                          >
                            unlink
                          </button>
                        </span>
                      );
                    })}
                  </div>
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-white/35">
                  Streaming services only allow licensed playback, so Spotify/Netflix/MovieBox links open in their own
                  app or site (or our synced web player where supported); YouTube, YT Music, SoundCloud and open
                  archives play right here together. Your saved list lives in the room database, not just this device.
                </p>
              </div>
            )}

            {open && (
              <div className="mt-3">
                <div className="scroll-thin flex gap-1.5 overflow-x-auto pb-1">
                  {FILTERS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setFilter(item.id)}
                      className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${
                        filter === item.id
                          ? 'bg-gradient-to-r from-[#FF4D67] to-[#FF5CF0] text-white shadow-md shadow-[#FF4D67]/25'
                          : 'border border-white/10 bg-white/5 text-white/55 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      {item.label}
                      {counts[item.id] > 0 && <span className="ml-1 opacity-70">{counts[item.id]}</span>}
                    </button>
                  ))}
                </div>

                {!loaded ? (
                  <p className="mt-3 text-xs text-white/40">Loading saved titles…</p>
                ) : visible.length === 0 ? (
                  <div className="mt-3 rounded-2xl border border-dashed border-white/[0.12] bg-black/15 p-4 text-center">
                    <p className="text-2xl" aria-hidden="true">🎬🎧</p>
                    <p className="mt-2 text-sm text-white/70">
                      {entries.length === 0
                        ? 'Nothing saved yet — import a playlist or your watch history above.'
                        : 'Nothing in this filter yet.'}
                    </p>
                    <p className="mt-1 text-[11px] text-white/40">
                      Whatever you add appears for your partner instantly and stays saved in your room.
                    </p>
                  </div>
                ) : (
                  <ul className="mt-3 grid gap-2 lg:grid-cols-2">
                    {visible.map((entry) => (
                      <motion.li
                        key={entry.id}
                        layout
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        className={`group relative overflow-hidden rounded-2xl border bg-gradient-to-br p-3 ${
                          SOURCE_TINT[entry.source] ?? SOURCE_TINT.link
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-black/30 text-lg backdrop-blur">
                            {shelfSourceEmoji(entry.source)}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-white">{entry.title}</p>
                            <p className="mt-0.5 truncate text-[11px] text-white/55">
                              {shelfSourceLabel(entry.source)} · {entry.addedBy === userId ? 'added by you' : 'added by them'} · {formatTime(entry.updatedAt)}
                            </p>
                            {entry.note && <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-white/45">{entry.note}</p>}
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              entry.status === 'finished'
                                ? 'bg-emerald-400/15 text-emerald-200'
                                : entry.status === 'watching'
                                  ? 'bg-[#FF5CF0]/20 text-pink-100'
                                  : 'bg-white/10 text-white/65'
                            }`}
                          >
                            {statusLabel(entry)}
                          </span>
                        </div>

                        {entry.progress > 0 && entry.status !== 'finished' && (
                          <div className="mt-2 h-1 overflow-hidden rounded-full bg-black/30">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#FF4D67] to-[#FF5CF0]"
                              style={{ width: `${Math.max(4, Math.round(entry.progress * 100))}%` }}
                            />
                          </div>
                        )}

                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => play(entry)}
                            className="rounded-full bg-white/90 px-3 py-1.5 text-[11px] font-bold text-[#1a0b24] transition hover:bg-white active:scale-95"
                          >
                            {entry.status === 'finished' ? '↺ Watch again' : entry.kind === 'music' ? '▶ Play together' : '▶ Watch together'}
                          </button>
                          {entry.status !== 'finished' ? (
                            <button
                              type="button"
                              onClick={() => {
                                void update(entry.id, { status: 'finished', progress: 1 });
                                onAction?.('HEART_EMOJI');
                              }}
                              className="rounded-full border border-white/15 bg-black/20 px-2.5 py-1.5 text-[11px] text-white/75 transition hover:bg-white/10"
                            >
                              ✓ Finished
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void update(entry.id, { status: 'wanted', progress: 0 })}
                              className="rounded-full border border-white/15 bg-black/20 px-2.5 py-1.5 text-[11px] text-white/75 transition hover:bg-white/10"
                            >
                              ↺ Reopen
                            </button>
                          )}
                          <a
                            href={entry.url}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="rounded-full border border-white/10 bg-black/15 px-2.5 py-1.5 text-[11px] text-white/55 transition hover:bg-white/10 hover:text-white"
                          >
                            Open ↗
                          </a>
                          {confirmId === entry.id ? (
                            <span className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void remove(entry.id)}
                                className="rounded-full bg-[#FF4D67] px-2.5 py-1.5 text-[11px] font-semibold text-white"
                              >
                                Remove
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmId(null)}
                                className="rounded-full border border-white/15 px-2 py-1.5 text-[11px] text-white/60"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmId(entry.id)}
                              aria-label={`Remove ${entry.title}`}
                              className="ml-auto rounded-full px-2 py-1.5 text-[11px] text-white/40 transition hover:bg-white/10 hover:text-white/80"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      </motion.li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
