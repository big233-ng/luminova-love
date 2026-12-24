'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { InteractionAction, MusicState } from '@luminova/types';
import type { CatalogItem } from '@/lib/catalog';
import { Events } from '@/lib/events';
import { request } from '@/lib/socket';
import { MAX_IMPORT, parseMediaImport, shelfSourceEmoji, shelfSourceLabel } from '@/lib/media-import';

type BrowseTab = 'videos' | 'music' | 'movies' | 'news' | 'web';

type VideoHit = { videoId: string; title: string; channel: string; duration: number; thumb: string; url: string };
type MusicHit = {
  id: number;
  title: string;
  artist: { name: string };
  album: { title: string; cover_medium?: string };
  preview: string;
  duration: number;
  kind?: string;
};
type NewsHit = { title: string; url: string; date: string; thumb?: string; excerpt: string };

const WEB_QUICK_LINKS = [
  { label: '▶️ YouTube', url: 'https://www.youtube.com' },
  { label: '🎵 YouTube Music', url: 'https://music.youtube.com' },
  { label: '📰 BBC News', url: 'https://www.bbc.com/news' },
  { label: '📚 Wikipedia', url: 'https://en.wikipedia.org' },
  { label: '🗺️ OpenStreetMap', url: 'https://www.openstreetmap.org' },
  { label: '🎬 IMDb', url: 'https://www.imdb.com' },
];

const TABS: { id: BrowseTab; label: string; hint: string; emoji: string; tint: string }[] = [
  { id: 'videos', label: 'Videos', hint: 'YouTube · watch in sync', emoji: '▶️', tint: '#ff2d55' },
  { id: 'music', label: 'Music', hint: 'Full songs · listen together', emoji: '🎵', tint: '#38bdf8' },
  { id: 'movies', label: 'Movies', hint: 'Catalogue films & dramas', emoji: '🎬', tint: '#1e40af' },
  { id: 'news', label: 'News', hint: 'Headlines · read together', emoji: '📰', tint: '#ffb020' },
  { id: 'web', label: 'Web', hint: 'Surf any site inside the app', emoji: '🌐', tint: '#38bdf8' },
];

const SUGGESTIONS: Record<BrowseTab, string[]> = {
  videos: ['romantic love songs', 'lofi love mix', 'cute couple challenge', 'acoustic covers'],
  music: ['romantic love songs', 'afrobeats hits', 'lofi sleep', 'acoustic covers'],
  movies: ['romantic comedy', 'studio ghibli', 'Interstellar', 'K-drama'],
  news: ['good news', 'space', 'feel good'],
  web: [],
};

function formatDuration(seconds: number): string {
  if (!seconds || !Number.isFinite(seconds)) return '';
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function normalizeWebUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[^\s]+\.[^\s]+$/.test(trimmed)) return `https://${trimmed}`;
  return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
}

export function BrowsePanel({
  roomId,
  userId,
  onWatchTogether,
  onListenTogether,
  onAction,
}: {
  /** Active room id — imports land in the room's shared Continue-together shelf. */
  roomId?: string | null;
  userId?: string;
  /** Load a URL into the shared movie player for both partners. */
  onWatchTogether: (url: string, title: string) => void;
  /** Load a track into the shared music queue for both partners. */
  onListenTogether: (url: string, kind: MusicState['kind'], title: string, artist: string) => void;
  onAction?: (action: InteractionAction) => void;
}) {
  const [tab, setTab] = useState<BrowseTab>('videos');
  const [query, setQuery] = useState('romantic love songs');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [videos, setVideos] = useState<VideoHit[]>([]);
  const [music, setMusic] = useState<MusicHit[]>([]);
  const [movies, setMovies] = useState<CatalogItem[]>([]);
  const [news, setNews] = useState<NewsHit[]>([]);
  const [webUrl, setWebUrl] = useState('https://en.wikipedia.org/wiki/Love');
  const [webDraft, setWebDraft] = useState('https://en.wikipedia.org/wiki/Love');
  const loadedTabsRef = useRef<Set<BrowseTab>>(new Set());

  // Import into the shared shelf (playlists, watch-history exports, links)
  const [importOpen, setImportOpen] = useState(false);
  const [importRaw, setImportRaw] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState('');
  const [importStatus, setImportStatus] = useState('');
  const importFileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(
    async (nextTab: BrowseTab, term: string) => {
      setLoading(true);
      setError('');
      try {
        if (nextTab === 'videos') {
          const res = await fetch(`/api/browse?kind=videos&q=${encodeURIComponent(term)}&limit=24`);
          const data = (await res.json()) as { ok: boolean; videos?: VideoHit[]; error?: string };
          if (!data.ok) throw new Error(data.error ?? 'Video search failed.');
          setVideos(data.videos ?? []);
        } else if (nextTab === 'music') {
          const fetchMusic = async (source: string) => {
            const res = await fetch(`/api/music?q=${encodeURIComponent(term)}&source=${source}&limit=24`);
            return (await res.json().catch(() => null)) as { ok: boolean; tracks?: MusicHit[]; error?: string } | null;
          };
          const data = await fetchMusic('youtube');
          if (!data?.ok || !data.tracks?.length) {
            // Full-song source empty? Degrade to 30s previews instead of failing.
            const fallback = await fetchMusic('preview');
            if (fallback?.ok && fallback.tracks?.length) {
              setMusic(fallback.tracks);
              setError('Full songs are unavailable for that search right now — showing previews you can play together.');
              return;
            }
          }
          if (!data?.ok) throw new Error(data?.error ?? 'No songs matched. Try an artist name.');
          setMusic(data.tracks ?? []);
        } else if (nextTab === 'movies') {
          const params = new URLSearchParams({ kind: 'movie', lane: 'latest' });
          if (term.trim()) params.set('q', term.trim());
          const res = await fetch(`/api/catalog?${params.toString()}`);
          const data = (await res.json()) as { ok: boolean; items?: CatalogItem[]; error?: string };
          if (!data.ok) throw new Error(data.error ?? 'Movie catalogue unavailable.');
          setMovies(data.items ?? []);
        } else if (nextTab === 'news') {
          const res = await fetch(`/api/browse?kind=news&q=${encodeURIComponent(term)}`);
          const data = (await res.json()) as { ok: boolean; articles?: NewsHit[]; error?: string };
          if (!data.ok) throw new Error(data.error ?? 'News unavailable right now.');
          setNews(data.articles ?? []);
        }
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Something went wrong. Try again.');
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  // First visit to a tab loads something worth seeing straight away.
  useEffect(() => {
    if (tab === 'web' || loadedTabsRef.current.has(tab)) return;
    loadedTabsRef.current.add(tab);
    const term = tab === 'news' ? '' : tab === 'movies' ? '' : query;
    void load(tab, term);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    if (tab === 'web') {
      const next = normalizeWebUrl(webDraft);
      if (next) {
        setWebUrl(next);
        setWebDraft(next);
        onAction?.('TAP');
      }
      return;
    }
    loadedTabsRef.current.add(tab);
    void load(tab, query);
    onAction?.('TAP');
  };

  const searchSuggestion = (term: string) => {
    setQuery(term);
    loadedTabsRef.current.add(tab);
    void load(tab, term);
    onAction?.('TAP');
  };

  const runImport = useCallback(async () => {
    if (!roomId) {
      setImportError('The room is still connecting — try importing again in a moment.');
      return;
    }
    if (!importRaw.trim()) return;
    setImportError('');
    setImportStatus('');
    const parsed = parseMediaImport(importRaw);
    if (parsed.items.length === 0) {
      setImportError(
        'No links or songs found. Paste shared links, a playlist (.m3u), “Title | URL” lines, or upload a watch-history export (.json / .html / .txt).',
      );
      return;
    }
    setImportBusy(true);
    try {
      const result = await request<{ ok?: boolean; added?: number; error?: string }>(Events.SHELF_IMPORT, {
        roomId,
        items: parsed.items,
      });
      if (!result?.ok) {
        setImportError(result?.error ?? 'Import failed.');
        return;
      }
      const added = result.added ?? parsed.items.length;
      setImportStatus(
        `Saved ${added} item${added === 1 ? '' : 's'} to your shared Continue-together shelf` +
          (parsed.skipped ? ` · ${parsed.skipped} skipped` : '') +
          (parsed.truncated ? ` · capped at ${MAX_IMPORT}` : '') +
          '. Open Movie night or Music to play them together in sync.',
      );
      setImportRaw('');
      onAction?.('HEART_EMOJI');
    } catch {
      setImportError('Could not reach the server — try again once connected.');
    } finally {
      setImportBusy(false);
    }
  }, [importRaw, onAction, roomId]);

  const readImportFile = useCallback((file: File) => {
    if (file.size > 4 * 1024 * 1024) {
      setImportError('That export is over 4 MB — paste the part you want or use a smaller file.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setImportRaw(String(reader.result ?? ''));
      setImportError('');
      setImportStatus(`Loaded ${file.name} — press Import to save it to your shelf.`);
    };
    reader.onerror = () => setImportError('Could not read that file.');
    reader.readAsText(file);
  }, []);

  const activeTab = TABS.find((item) => item.id === tab) ?? TABS[0];

  return (
    <div className="space-y-3">
      {/* Hero search */}
      <section className="relative overflow-hidden rounded-[28px] border border-white/10 bg-gradient-to-br from-[#ff2d55]/15 via-[#1c1029]/70 to-[#1d7aff]/10 p-4 sm:p-5">
        <div
          className="pointer-events-none absolute -right-12 -top-16 h-44 w-44 rounded-full bg-[#1d7aff]/25 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow">browse together</p>
            <h2 className="mt-1.5 font-heading text-2xl font-bold sm:text-3xl">
              Find something for <span className="gradient-text">tonight</span>.
            </h2>
            <p className="mt-1 max-w-xl text-xs leading-relaxed text-white/55 sm:text-sm">
              Videos, songs, movies, headlines and any site — pick one and it opens in sync for both of you, with the room
              chat right beside it.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setImportOpen((value) => !value);
              setImportError('');
            }}
            aria-expanded={importOpen}
            className={`flex-none rounded-full border px-3.5 py-2 text-xs font-semibold transition ${
              importOpen
                ? 'border-[#ff9db0]/60 bg-[#ff2d55]/25 text-white'
                : 'border-white/15 bg-white/[0.06] text-white/75 hover:bg-white/10 hover:text-white'
            }`}
          >
            📥 {importOpen ? 'Close import' : 'Import playlist'}
          </button>
        </div>

        <form onSubmit={submitSearch} className="relative mt-4 flex gap-2">
          <div className="relative min-w-0 flex-1">
            <span
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-base"
              aria-hidden="true"
            >
              {tab === 'web' ? '🌐' : activeTab.emoji}
            </span>
            <input
              className="input h-12 w-full !rounded-2xl !py-2 !pl-10 pr-3 text-sm"
              value={tab === 'web' ? webDraft : query}
              onChange={(event) => (tab === 'web' ? setWebDraft(event.target.value) : setQuery(event.target.value))}
              placeholder={
                tab === 'web'
                  ? 'Type a website or search the web…'
                  : tab === 'news'
                    ? 'Search headlines…'
                    : tab === 'movies'
                      ? 'Search movies, genres, titles…'
                      : 'Search videos, songs, artists…'
              }
              aria-label="Search or web address"
            />
          </div>
          <button type="submit" className="btn-primary flex-none !rounded-2xl px-4 text-sm sm:px-6" disabled={loading}>
            {loading ? '…' : tab === 'web' ? 'Go ↗' : 'Search'}
          </button>
        </form>

        {tab === 'web' ? (
          <div className="relative mt-2.5 flex flex-wrap items-center gap-1.5">
            {WEB_QUICK_LINKS.map((link) => (
              <button
                key={link.url}
                type="button"
                className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-white/70 transition hover:border-white/25 hover:bg-white/10 hover:text-white"
                onClick={() => {
                  setWebUrl(link.url);
                  setWebDraft(link.url);
                  onAction?.('TAP');
                }}
              >
                {link.label}
              </button>
            ))}
            <a
              href={webUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-full border border-[#1d7aff]/40 bg-[#1d7aff]/10 px-2.5 py-1 text-[11px] font-semibold text-pink-100 transition hover:bg-[#1d7aff]/20"
            >
              Open in new tab ↗
            </a>
          </div>
        ) : (
          <div className="relative mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-[0.2em] text-white/35">Try</span>
            {SUGGESTIONS[tab].map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => searchSuggestion(term)}
                className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[11px] text-white/65 transition hover:border-white/25 hover:bg-white/10 hover:text-white"
              >
                {term}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Import panel */}
      {importOpen && (
        <section
          className="rounded-3xl border border-white/10 bg-white/[0.03] p-4"
          aria-label="Import a playlist or watch history"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[10px] uppercase tracking-[0.22em] text-white/40">Bring your watchlist here</p>
              <h3 className="mt-0.5 text-sm font-semibold text-white/90">Import a playlist, watch history or links</h3>
            </div>
            <span className="text-[10px] text-white/35">Saved to both of your rooms · up to {MAX_IMPORT} items</span>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-white/50">
            Paste links, an M3U/TXT playlist, <span className="text-white/75">Title | link</span> lines, CSV or JSON.
            You can also upload a YouTube Takeout <span className="text-white/75">watch-history.json / .html</span>, a
            Spotify streaming-history JSON, or a MovieBox / Netflix link dump. Items appear in the room&apos;s{' '}
            <span className="text-white/75">Continue together</span> shelf on Movie night and Music — account linking
            for Google &amp; Spotify lives there too.
          </p>
          <textarea
            className="input mt-2.5 min-h-[96px] w-full resize-y py-2 text-sm"
            value={importRaw}
            onChange={(event) => setImportRaw(event.target.value)}
            placeholder={
              '#EXTM3U\n#EXTINF:213,Artist - Song\nhttps://music.youtube.com/watch?v=…\nInterstellar | https://www.youtube.com/watch?v=…\nhttps://open.spotify.com/track/…'
            }
            aria-label="Links, playlist or history export to import"
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn-primary px-4 py-2 text-xs"
              onClick={() => void runImport()}
              disabled={importBusy || !importRaw.trim()}
            >
              {importBusy ? 'Importing…' : '📥 Import to our shelf'}
            </button>
            <button type="button" className="btn-ghost px-3 py-2 text-xs" onClick={() => importFileRef.current?.click()}>
              📄 Upload export file
            </button>
            <input
              ref={importFileRef}
              type="file"
              accept=".json,.html,.htm,.txt,.csv,.m3u,.m3u8,application/json,text/plain,text/html"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) readImportFile(file);
                event.target.value = '';
              }}
              aria-label="Upload playlist or watch history file"
            />
            <span className="text-[10px] text-white/35">Spotify · YouTube · YT Music · MovieBox · Netflix · archive links</span>
          </div>
          {importError && (
            <p className="mt-2 rounded-xl border border-rose-300/30 bg-rose-400/10 px-3 py-2 text-xs text-rose-100" role="alert">
              {importError}
            </p>
          )}
          {importStatus && !importError && (
            <p className="mt-2 rounded-xl border border-emerald-300/30 bg-emerald-400/10 px-3 py-2 text-xs text-emerald-100" role="status">
              {importStatus}
            </p>
          )}
        </section>
      )}

      {/* Section tabs */}
      <div className="scroll-thin flex gap-1.5 overflow-x-auto pb-1 sm:grid sm:grid-cols-5 sm:overflow-visible" role="tablist" aria-label="Browse sections">
        {TABS.map((item) => {
          const selected = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => {
                setTab(item.id);
                onAction?.('TAP');
              }}
              title={item.hint}
              className={`flex min-w-[130px] shrink-0 items-center gap-2 rounded-2xl border px-3 py-2 text-left transition sm:min-w-0 ${
                selected
                  ? 'border-white/25 text-white shadow-[0_14px_34px_-18px_rgba(255, 45, 85,0.9)]'
                  : 'border-white/10 bg-white/[0.04] text-white/60 hover:border-white/20 hover:bg-white/[0.07] hover:text-white'
              }`}
              style={selected ? { background: `linear-gradient(135deg, ${item.tint}cc, #1d7aff 150%)` } : undefined}
            >
              <span className="text-lg leading-none" aria-hidden="true">{item.emoji}</span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-semibold">{item.label}</span>
                <span className={`block truncate text-[10px] ${selected ? 'text-white/75' : 'text-white/35'}`}>{item.hint}</span>
              </span>
            </button>
          );
        })}
      </div>

      {error && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-300/30 bg-rose-400/10 px-3 py-2 text-xs text-rose-100"
          role="alert"
        >
          <span className="min-w-0 flex-1">{error}</span>
          {tab !== 'web' && (
            <button
              type="button"
              className="btn-ghost flex-none px-2.5 py-1 text-[11px]"
              disabled={loading}
              onClick={() => void load(tab, tab === 'news' || tab === 'movies' ? '' : query)}
            >
              Retry ↻
            </button>
          )}
        </div>
      )}

      {tab === 'web' ? (
        <div className="space-y-2">
          <div className="overflow-hidden rounded-3xl border border-white/12 bg-white shadow-[0_24px_60px_-30px_rgba(0,0,0,0.9)]">
            <iframe
              key={webUrl}
              src={webUrl}
              title="Shared web browser"
              className="h-[62dvh] w-full bg-white"
              sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
              referrerPolicy="no-referrer-when-downgrade"
            />
          </div>
          <p className="text-[11px] leading-relaxed text-white/45">
            Some sites (YouTube, banks, social apps…) refuse to load inside another app — that&apos;s their rule, not a
            bug. Use the video/music/movie tabs above to watch together in sync, or tap <strong>Open in new tab</strong>{' '}
            for anything else.
          </p>
        </div>
      ) : loading ? (
        <div className="grid place-items-center rounded-3xl border border-white/10 bg-white/[0.02] py-16 text-center">
          <p className="animate-pulse text-4xl" aria-hidden="true">💞</p>
          <p className="mt-2 text-sm text-white/60">Finding something lovely for you two…</p>
        </div>
      ) : tab === 'videos' ? (
        <section aria-label="Video results">
          <div className="mb-2 flex items-center justify-between gap-2 px-1">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.22em] text-white/40">
              YouTube · watch together in sync
            </h3>
            {videos.length > 0 && <span className="text-[10px] text-white/35">{videos.length} results</span>}
          </div>
          {videos.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-white/12 bg-white/[0.02] py-12 text-center">
              <p className="text-3xl" aria-hidden="true">🔍</p>
              <p className="mt-2 text-sm text-white/55">No videos yet — search above, e.g. “our song acoustic”.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              {videos.map((video) => (
                <article
                  key={video.videoId}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] transition duration-200 hover:-translate-y-0.5 hover:border-[#ff9db0]/40 hover:bg-white/[0.07] hover:shadow-[0_22px_50px_-24px_rgba(255, 45, 85,0.65)]"
                >
                  <div className="relative aspect-video overflow-hidden bg-black">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={video.thumb}
                      alt=""
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                      loading="lazy"
                    />
                    <span
                      className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent"
                      aria-hidden="true"
                    />
                    <span className="absolute left-2 top-2 rounded-full bg-black/65 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-white/85 backdrop-blur">
                      ▶ YouTube
                    </span>
                    {video.duration > 0 && (
                      <span className="absolute bottom-2 right-2 rounded-md bg-black/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                        {formatDuration(video.duration)}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col gap-1.5 p-2.5 sm:p-3">
                    <h3 className="line-clamp-2 text-[13px] font-semibold leading-snug text-white/90">{video.title}</h3>
                    <p className="truncate text-[11px] text-white/45">{video.channel}</p>
                    <div className="mt-auto flex gap-1.5 pt-1">
                      <button
                        type="button"
                        className="btn-primary flex-1 px-2 py-1.5 text-[11px]"
                        onClick={() => {
                          onWatchTogether(video.url, video.title);
                          onAction?.('TAP');
                        }}
                      >
                        ▶ Watch together
                      </button>
                      <button
                        type="button"
                        className="btn-ghost px-2 py-1.5 text-[11px]"
                        onClick={() => {
                          onListenTogether(video.url, 'youtube', video.title, video.channel);
                          onAction?.('TAP');
                        }}
                        title="Listen together in the music room"
                      >
                        🎵
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : tab === 'music' ? (
        <section aria-label="Music results">
          <div className="mb-2 flex items-center justify-between gap-2 px-1">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.22em] text-white/40">
              Full songs &amp; previews · listen together in sync
            </h3>
            {music.length > 0 && <span className="text-[10px] text-white/35">{music.length} songs</span>}
          </div>
          {music.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-white/12 bg-white/[0.02] py-12 text-center">
              <p className="text-3xl" aria-hidden="true">🎵</p>
              <p className="mt-2 text-sm text-white/55">No songs yet — search an artist or song title above.</p>
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {music.map((track) => {
                const kindLabel =
                  track.kind === 'youtube'
                    ? '▶ YouTube'
                    : track.kind === 'preview'
                      ? '30s preview'
                      : track.kind === 'archive'
                        ? 'archive · full'
                        : 'song';
                return (
                  <article
                    key={`${track.id}-${track.preview}`}
                    className="group flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-2.5 pr-3 transition hover:border-emerald-300/35 hover:bg-white/[0.07]"
                  >
                    <div className="relative h-16 w-16 flex-none overflow-hidden rounded-xl bg-black/40 shadow-lg">
                      {track.album.cover_medium ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={track.album.cover_medium}
                          alt=""
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          loading="lazy"
                        />
                      ) : (
                        <span className="grid h-full w-full place-items-center text-2xl" aria-hidden="true">🎵</span>
                      )}
                      <span
                        className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 text-xl text-white opacity-0 transition group-hover:bg-black/35 group-hover:opacity-100"
                        aria-hidden="true"
                      >
                        ▶
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-sm font-semibold text-white/90">{track.title}</h3>
                      <p className="truncate text-[11px] text-white/45">{track.artist.name}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-white/35">
                        <span className="rounded-full border border-white/10 bg-white/5 px-1.5 py-0.5 text-white/55">
                          {kindLabel}
                        </span>
                        {track.duration > 0 && <span>{formatDuration(track.duration)}</span>}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn-primary flex-none !rounded-full px-3.5 py-2 text-xs"
                      onClick={() => {
                        onListenTogether(
                          track.preview,
                          track.kind === 'youtube' ? 'youtube' : 'audio',
                          track.title,
                          track.artist.name,
                        );
                        onAction?.('TAP');
                      }}
                      title="Play together in the Music room"
                    >
                      ▶ Play
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : tab === 'movies' ? (
        <section aria-label="Movie results">
          <div className="mb-2 flex items-center justify-between gap-2 px-1">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.22em] text-white/40">
              Films, anime &amp; dramas · watch together
            </h3>
            {movies.length > 0 && <span className="text-[10px] text-white/35">{movies.length} titles</span>}
          </div>
          {movies.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-white/12 bg-white/[0.02] py-12 text-center">
              <p className="text-3xl" aria-hidden="true">🎬</p>
              <p className="mt-2 text-sm text-white/55">No titles found — try a different search.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {movies.map((item) => (
                <article
                  key={`${item.source}-${item.id}`}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] transition duration-200 hover:-translate-y-0.5 hover:border-[#C084FC]/40 hover:shadow-[0_22px_50px_-24px_rgba(30, 64, 175,0.7)]"
                >
                  <div className="relative aspect-[2/3] overflow-hidden bg-black/40">
                    {item.poster ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.poster}
                        alt=""
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                        loading="lazy"
                      />
                    ) : (
                      <span className="grid h-full place-items-center text-4xl" aria-hidden="true">🎬</span>
                    )}
                    <span
                      className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent"
                      aria-hidden="true"
                    />
                    {item.rating != null && (
                      <span className="absolute left-1.5 top-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 backdrop-blur">
                        ★ {item.rating.toFixed(1)}
                      </span>
                    )}
                    {item.source && (
                      <span className="absolute right-1.5 top-1.5 rounded-full bg-black/65 px-2 py-0.5 text-[9px] uppercase tracking-wide text-white/70 backdrop-blur">
                        {item.source}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col gap-1.5 p-2.5">
                    <h3 className="line-clamp-2 text-[13px] font-semibold leading-snug text-white/90">{item.title}</h3>
                    <p className="truncate text-[11px] text-white/45">
                      {[item.year, item.format, item.genre[0]].filter(Boolean).join(' · ')}
                    </p>
                    <div className="mt-auto pt-1">
                      {item.playUrl ? (
                        <button
                          type="button"
                          className="btn-primary w-full px-2 py-1.5 text-[11px]"
                          onClick={() => {
                            onWatchTogether(item.playUrl as string, item.title);
                            onAction?.('TAP');
                          }}
                        >
                          ▶ Watch together
                        </button>
                      ) : item.externalUrl ? (
                        <a
                          href={item.externalUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="btn-ghost block w-full px-2 py-1.5 text-center text-[11px]"
                        >
                          Details ↗
                        </a>
                      ) : (
                        <p className="text-[11px] text-white/35">Preview only in Movie night</p>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section aria-label="News results">
          <div className="mb-2 flex items-center justify-between gap-2 px-1">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.22em] text-white/40">Headlines · read together</h3>
            {news.length > 0 && <span className="text-[10px] text-white/35">{news.length} stories</span>}
          </div>
          {news.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-white/12 bg-white/[0.02] py-12 text-center">
              <p className="text-3xl" aria-hidden="true">📰</p>
              <p className="mt-2 text-sm text-white/55">No headlines right now — try again in a moment.</p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {news.map((article) => (
                <article
                  key={article.url}
                  className="flex gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3 transition hover:border-amber-200/35 hover:bg-white/[0.07]"
                >
                  {article.thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={article.thumb} alt="" className="h-24 w-28 flex-none rounded-xl object-cover" loading="lazy" />
                  ) : (
                    <span className="grid h-24 w-28 flex-none place-items-center rounded-xl bg-white/5 text-2xl" aria-hidden="true">📰</span>
                  )}
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-white/90">{article.title}</h3>
                    {article.excerpt && <p className="line-clamp-2 text-[11px] leading-snug text-white/50">{article.excerpt}</p>}
                    <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        className="btn-primary px-2.5 py-1 text-[11px]"
                        onClick={() => {
                          setWebUrl(article.url);
                          setWebDraft(article.url);
                          setTab('web');
                          onAction?.('TAP');
                        }}
                      >
                        Read together
                      </button>
                      <a href={article.url} target="_blank" rel="noreferrer" className="btn-ghost px-2.5 py-1 text-[11px]">
                        Open ↗
                      </a>
                      {article.date && <span className="ml-auto text-[10px] text-white/30">{article.date.slice(0, 10)}</span>}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
