'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { MusicState } from '@luminova/types';
import type { CatalogItem } from '@/lib/catalog';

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
  onWatchTogether,
  onListenTogether,
}: {
  /** Load a URL into the shared movie player for both partners. */
  onWatchTogether: (url: string, title: string) => void;
  /** Load a track into the shared music queue for both partners. */
  onListenTogether: (url: string, kind: MusicState['kind'], title: string, artist: string) => void;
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
          let data = await fetchMusic('youtube');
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
      }
      return;
    }
    loadedTabsRef.current.add(tab);
    void load(tab, query);
  };

  const tabs: { id: BrowseTab; label: string; hint: string }[] = [
    { id: 'videos', label: '▶️ Videos', hint: 'YouTube — watch together in sync' },
    { id: 'music', label: '🎵 Music', hint: 'Full songs — listen together' },
    { id: 'movies', label: '🎬 Movies', hint: 'Catalogue films & dramas' },
    { id: 'news', label: '📰 News', hint: 'Top stories, read together' },
    { id: 'web', label: '🌐 Web', hint: 'Surf any site inside the app' },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Browse sections">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            title={item.hint}
            className={`rounded-full px-3.5 py-2 text-[13px] font-semibold transition ${
              tab === item.id
                ? 'bg-gradient-to-r from-[#FF4D67] to-[#FF5CF0] text-white shadow-lg shadow-[#FF4D67]/25'
                : 'border border-white/10 bg-white/5 text-white/60 hover:bg-white/10 hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <form onSubmit={submitSearch} className="flex gap-2">
        <input
          className="input h-10 min-w-0 flex-1 py-2 text-sm"
          value={tab === 'web' ? webDraft : query}
          onChange={(event) => (tab === 'web' ? setWebDraft(event.target.value) : setQuery(event.target.value))}
          placeholder={
            tab === 'web'
              ? 'Type a website or search the web…'
              : tab === 'news'
                ? 'Search headlines…'
                : 'Search videos, songs, movies…'
          }
          aria-label="Search or web address"
        />
        <button type="submit" className="btn-primary flex-none px-4 py-2 text-sm" disabled={loading}>
          {loading ? '…' : tab === 'web' ? 'Go ↗' : 'Search'}
        </button>
      </form>

      {tab === 'web' && (
        <div className="flex flex-wrap gap-1.5">
          {WEB_QUICK_LINKS.map((link) => (
            <button
              key={link.url}
              type="button"
              className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-white/70 transition hover:bg-white/10 hover:text-white"
              onClick={() => {
                setWebUrl(link.url);
                setWebDraft(link.url);
              }}
            >
              {link.label}
            </button>
          ))}
          <a
            href={webUrl}
            target="_blank"
            rel="noreferrer"
            className="rounded-full border border-[#FF5CF0]/40 bg-[#FF5CF0]/10 px-2.5 py-1 text-[11px] font-semibold text-pink-100 transition hover:bg-[#FF5CF0]/20"
          >
            Open in new tab ↗
          </a>
        </div>
      )}

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-300/30 bg-rose-400/10 px-3 py-2 text-xs text-rose-100" role="alert">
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
          <div className="overflow-hidden rounded-3xl border border-white/12 bg-white">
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
            Some sites (YouTube, banks, social apps…) refuse to load inside another app — that&apos;s their rule, not a bug.
            Use the video/music/movie tabs above to watch together in sync, or tap <strong>Open in new tab</strong> for anything else.
          </p>
        </div>
      ) : loading ? (
        <div className="grid place-items-center py-16 text-center">
          <p className="animate-pulse text-4xl" aria-hidden="true">💞</p>
          <p className="mt-2 text-sm text-white/60">Finding something lovely for you two…</p>
        </div>
      ) : tab === 'videos' ? (
        videos.length === 0 ? (
          <p className="py-10 text-center text-sm text-white/50">No videos yet — search above, e.g. “our song acoustic”.</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {videos.map((video) => (
              <article key={video.videoId} className="group overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04]">
                <div className="relative aspect-video bg-black">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={video.thumb} alt="" className="h-full w-full object-cover" loading="lazy" />
                  {video.duration > 0 && (
                    <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      {formatDuration(video.duration)}
                    </span>
                  )}
                </div>
                <div className="space-y-1.5 p-2.5">
                  <h3 className="line-clamp-2 text-[13px] font-semibold leading-snug text-white/90">{video.title}</h3>
                  <p className="truncate text-[11px] text-white/45">{video.channel}</p>
                  <div className="flex gap-1.5 pt-0.5">
                    <button
                      type="button"
                      className="btn-primary flex-1 px-2 py-1.5 text-[11px]"
                      onClick={() => onWatchTogether(video.url, video.title)}
                    >
                      ▶ Watch together
                    </button>
                    <button
                      type="button"
                      className="btn-ghost px-2 py-1.5 text-[11px]"
                      onClick={() => onListenTogether(video.url, 'youtube', video.title, video.channel)}
                      title="Listen together in the music room"
                    >
                      🎵 Listen
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )
      ) : tab === 'music' ? (
        music.length === 0 ? (
          <p className="py-10 text-center text-sm text-white/50">No songs yet — search an artist or song title above.</p>
        ) : (
          <ul className="divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
            {music.map((track) => (
              <li key={track.id} className="flex items-center gap-3 px-3 py-2.5 transition hover:bg-white/[0.04]">
                {track.album.cover_medium ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={track.album.cover_medium} alt="" className="h-11 w-11 flex-none rounded-lg object-cover" loading="lazy" />
                ) : (
                  <span className="grid h-11 w-11 flex-none place-items-center rounded-lg bg-white/5 text-lg" aria-hidden="true">🎵</span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-white/90">{track.title}</span>
                  <span className="block truncate text-[11px] text-white/45">
                    {track.artist.name}
                    {track.duration > 0 ? ` · ${formatDuration(track.duration)}` : ''}
                  </span>
                </span>
                <button
                  type="button"
                  className="btn-primary flex-none px-3 py-1.5 text-xs"
                  onClick={() =>
                    onListenTogether(track.preview, track.kind === 'youtube' ? 'youtube' : 'audio', track.title, track.artist.name)
                  }
                >
                  ▶ Play together
                </button>
              </li>
            ))}
          </ul>
        )
      ) : tab === 'movies' ? (
        movies.length === 0 ? (
          <p className="py-10 text-center text-sm text-white/50">No titles found — try a different search.</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {movies.map((item) => (
              <article key={`${item.source}-${item.id}`} className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04]">
                <div className="relative aspect-[2/3] bg-black/40">
                  {item.poster ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.poster} alt="" className="h-full w-full object-cover" loading="lazy" />
                  ) : (
                    <span className="grid h-full place-items-center text-4xl" aria-hidden="true">🎬</span>
                  )}
                  {item.rating != null && (
                    <span className="absolute left-1.5 top-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                      ★ {item.rating.toFixed(1)}
                    </span>
                  )}
                </div>
                <div className="space-y-1.5 p-2.5">
                  <h3 className="line-clamp-2 text-[13px] font-semibold leading-snug text-white/90">{item.title}</h3>
                  <p className="text-[11px] text-white/45">
                    {[item.year, item.format, item.genre[0]].filter(Boolean).join(' · ')}
                  </p>
                  {item.playUrl ? (
                    <button
                      type="button"
                      className="btn-primary w-full px-2 py-1.5 text-[11px]"
                      onClick={() => onWatchTogether(item.playUrl as string, item.title)}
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
              </article>
            ))}
          </div>
        )
      ) : news.length === 0 ? (
        <p className="py-10 text-center text-sm text-white/50">No headlines right now — try again in a moment.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {news.map((article) => (
            <article key={article.url} className="flex gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3 transition hover:bg-white/[0.06]">
              {article.thumb ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={article.thumb} alt="" className="h-20 w-24 flex-none rounded-xl object-cover" loading="lazy" />
              ) : (
                <span className="grid h-20 w-24 flex-none place-items-center rounded-xl bg-white/5 text-2xl" aria-hidden="true">📰</span>
              )}
              <div className="min-w-0 space-y-1">
                <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-white/90">{article.title}</h3>
                {article.excerpt && <p className="line-clamp-2 text-[11px] leading-snug text-white/50">{article.excerpt}</p>}
                <div className="flex gap-1.5 pt-0.5">
                  <button
                    type="button"
                    className="btn-primary px-2.5 py-1 text-[11px]"
                    onClick={() => {
                      setWebUrl(article.url);
                      setWebDraft(article.url);
                      setTab('web');
                    }}
                  >
                    Read together
                  </button>
                  <a href={article.url} target="_blank" rel="noreferrer" className="btn-ghost px-2.5 py-1 text-[11px]">
                    Open ↗
                  </a>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
