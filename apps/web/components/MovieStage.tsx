'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import Hls from 'hls.js';
import type {
  MediaCategory,
  MediaType,
  MovieQueueItem,
  MovieSyncState,
  InteractionAction,
} from '@luminova/types';
import { MEDIA_CATEGORIES, MEDIA_TYPES } from '@luminova/types';
import { needsCorrection, parseMediaUrl, projectTime } from '@luminova/engines';
import type { CatalogItem } from '@/lib/catalog';
import {
  ANIME_LANES,
  MOVIE_LANES,
  formatRuntime,
} from '@/lib/catalog';
import { uploadLibraryFile, type UploadAuth } from '@/lib/upload-client';

const reactions = ['❤️', '😂', '😮', '🥺', '🔥'];
const SYNC_THRESHOLD_MS = 600;

/** Seek a native <video> without throwing before metadata is ready (a throw
 *  inside an effect trips the route error boundary — the "tiny wobble"). */
function safeSeekVideo(video: HTMLVideoElement | null, seconds: number): void {
  if (!video) return;
  try {
    video.currentTime = seconds;
  } catch {
    /* metadata not loaded yet; the element starts at zero anyway */
  }
}

async function fetchJsonTimeout(url: string, timeoutMs = 25000): Promise<unknown> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    return await response.json();
  } finally {
    window.clearTimeout(timer);
  }
}

interface YTPlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  setVolume: (value: number) => void;
  setPlaybackRate?: (rate: number) => void;
  setLoop?: (loop: boolean, playlist?: string) => void;
  loadModule?: (module: string) => void;
  setOption?: (module: string, option: string, value: unknown) => void;
  mute: () => void;
  unMute: () => void;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (element: HTMLElement, options: Record<string, unknown>) => YTPlayer;
}

type YouTubeWindow = Window & {
  YT?: YTNamespace;
  onYouTubeIframeAPIReady?: () => void;
};

function command(
  frame: HTMLIFrameElement | null,
  kind: 'youtube' | 'vimeo' | 'dailymotion',
  func: string,
  args: unknown[] = [],
): void {
  if (!frame?.contentWindow) return;
  try {
    // Post to the origin the iframe actually runs on. YouTube's privacy
    // embed lives on youtube-nocookie.com, so a hard-coded youtube.com
    // target silently drops every play/pause/seek command.
    let origin = '';
    try {
      origin = new URL(frame.src).origin;
    } catch {
      origin = '';
    }
    if (!origin || origin === 'null') {
      origin =
        kind === 'youtube'
          ? 'https://www.youtube.com'
          : kind === 'vimeo'
            ? 'https://player.vimeo.com'
            : 'https://www.dailymotion.com';
    }
    const message =
      kind === 'youtube'
        ? { event: 'command', func, args }
        : kind === 'vimeo'
          ? { method: func, value: args[0] }
          : { command: func, args };
    frame.contentWindow.postMessage(JSON.stringify(message), origin);
  } catch (error) {
    console.error('[MovieStage] Failed to send command to iframe:', error);
  }
}

function formatTime(total: number): string {
  if (!Number.isFinite(total) || total < 0) return '00:00';
  const seconds = Math.floor(total % 60);
  const minutes = Math.floor(total / 60);
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60);
    return `${hours}:${(minutes % 60).toString().padStart(2, '0')}:${seconds
      .toString()
      .padStart(2, '0')}`;
  }
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

function guidFor(item: CatalogItem): MediaCategory {
  if (item.kind === 'anime') return 'animation';
  const haystack = `${item.genre.join(' ')} ${item.title} ${item.overview}`.toLowerCase();
  if (/action|adventure/.test(haystack)) return 'action';
  if (/comedy/.test(haystack)) return 'comedy';
  if (/romance|love/.test(haystack)) return 'romance';
  if (/mystery|thriller|betrayal/.test(haystack)) return 'thriller';
  return 'drama';
}

function ControlButton({
  label,
  onClick,
  children,
  disabled,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="grid h-9 w-9 place-items-center rounded-full text-white/85 transition hover:bg-white/15 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  );
}

export function MovieStage({
  state,
  queue = [],
  onQueue,
  onSync,
  onLoad,
  onReaction,
  onAction,
  mode,
  uploadAuth = null,
}: {
  state: MovieSyncState | null;
  queue?: MovieQueueItem[];
  onQueue?: (queue: MovieQueueItem[]) => void;
  onSync: (playing: boolean, time: number) => void;
  onLoad: (url: string, mediaType: MediaType, category: MediaCategory, title?: string) => void;
  onReaction: (emoji: string) => void;
  onAction: (action: InteractionAction) => void;
  mode: 'movie' | 'anime';
  uploadAuth?: UploadAuth | null;
}) {
  const [url, setUrl] = useState('');
  const [localTime, setLocalTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(0.9);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [loop, setLoop] = useState(false);
  const [repeatAll, setRepeatAll] = useState(false);
  const repeatAllRef = useRef(false);
  const historyRef = useRef<MovieQueueItem[]>([]);
  const stateUrlRef = useRef('');
  const [theater, setTheater] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [subUrlInput, setSubUrlInput] = useState('');
  const [subTrackUrl, setSubTrackUrl] = useState<string | null>(null);
  const [subName, setSubName] = useState('');
  const [subSize, setSubSize] = useState<'small' | 'medium' | 'large'>('medium');
  const [subBg, setSubBg] = useState<'dark' | 'pink' | 'white' | 'transparent'>('dark');
  const [subPosition, setSubPosition] = useState<'bottom' | 'center' | 'top'>('bottom');
  const [hlsLevels, setHlsLevels] = useState<Array<{ height?: number; bitrate?: number }>>([]);
  const [hlsLevel, setHlsLevel] = useState(-1);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const loopRef = useRef(false);
  const subBlobRef = useRef<string | null>(null);
  const [error, setError] = useState('');
  const [mediaType, setMediaType] = useState<MediaType>(mode === 'anime' ? 'anime' : 'movie');
  const [category, setCategory] = useState<MediaCategory>('romance');
  const [tab, setTab] = useState<'catalog' | 'link' | 'upload'>('catalog');
  const [query, setQuery] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [uploadDragging, setUploadDragging] = useState(false);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const [lane, setLane] = useState('latest');
  const [catalogSource, setCatalogSource] = useState<string | null>(null);
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [selected, setSelected] = useState<CatalogItem | null>(null);
  const [episodesOpen, setEpisodesOpen] = useState(false);
  const [episodesLoading, setEpisodesLoading] = useState(false);
  const [episodeList, setEpisodeList] = useState<Array<{ season: number | null; number: number | null; title: string; airdate: string | null; runtime: number | null; summary: string; url: string | null; site: string | null }>>([]);

  const frameRef = useRef<HTMLIFrameElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const playerRef = useRef<HTMLDivElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const lastStateRef = useRef<MovieSyncState | null>(null);
  const lastEmitRef = useRef(0);
  const pendingEmitRef = useRef<{ playing: boolean; time: number } | null>(null);
  const emitTimerRef = useRef<number | null>(null);
  const ytLastTimeRef = useRef<number | null>(null);

  /**
   * Broadcast a local player change (seek / native play controls) to the
   * partner, throttled so a drag does not flood the socket. Throttled events
   * are NOT dropped: the latest state is sent on a trailing timer, so a quick
   * play→pause or drag never leaves the partner stuck on the wrong state.
   */
  const emitSync = useCallback(
    (nextPlaying: boolean, time: number) => {
      const now = Date.now();
      const wait = 800 - (now - lastEmitRef.current);
      if (wait <= 0) {
        lastEmitRef.current = now;
        pendingEmitRef.current = null;
        onSync(nextPlaying, time);
        return;
      }
      pendingEmitRef.current = { playing: nextPlaying, time };
      if (emitTimerRef.current === null) {
        emitTimerRef.current = window.setTimeout(() => {
          emitTimerRef.current = null;
          const pending = pendingEmitRef.current;
          if (!pending) return;
          pendingEmitRef.current = null;
          lastEmitRef.current = Date.now();
          onSync(pending.playing, pending.time);
        }, wait);
      }
    },
    [onSync],
  );

  useEffect(
    () => () => {
      if (emitTimerRef.current !== null) window.clearTimeout(emitTimerRef.current);
    },
    [],
  );

  /**
   * True when a local player event already matches the shared frame - i.e. it
   * is the echo of a remote play/pause/seek that we just applied, so it must
   * NOT be re-broadcast (that would make both players fight each other).
   */
  const matchesShared = useCallback((time: number, playingNow?: boolean) => {
    const shared = lastStateRef.current;
    if (!shared) return false;
    if (playingNow !== undefined && shared.playing !== playingNow) return false;
    return Math.abs(time - projectTime(shared)) < 1.6;
  }, []);
  const ytHostRef = useRef<HTMLDivElement>(null);
  const ytPlayerRef = useRef<YTPlayer | null>(null);
  const onSyncRef = useRef(onSync);
  const [ytReady, setYtReady] = useState(false);
  const [ytFailed, setYtFailed] = useState(false);
  const [ytBlocked, setYtBlocked] = useState(false);
  const [videoReloadKey, setVideoReloadKey] = useState(0);
  const [ytTick, setYtTick] = useState(0);
  const [pageOrigin, setPageOrigin] = useState('');

  useEffect(() => {
    onSyncRef.current = onSync;
  }, [onSync]);

  useEffect(() => {
    setPageOrigin(window.location.origin);
  }, []);

  const source = state ? parseMediaUrl(state.url) : null;
  const supportsSync = source?.supportsSync ?? false;
  const isNativeVideo = source?.kind === 'mp4' || source?.kind === 'file' || source?.kind === 'hls';

  // YouTube only accepts the iframe API commands when the embed declares
  // the host origin. Without it, play/pause/seek are silently ignored.
  const embedSrc = useMemo(() => {
    if (!source?.embedUrl) return '';
    if (source.kind !== 'youtube' || !pageOrigin) return source.embedUrl;
    try {
      const url = new URL(source.embedUrl);
      url.searchParams.set('origin', pageOrigin);
      return url.toString();
    } catch {
      return source.embedUrl;
    }
  }, [source?.embedUrl, source?.kind, pageOrigin]);
  const kind = mode === 'anime' ? 'anime' : 'movie';
  const lanes = kind === 'anime' ? ANIME_LANES : MOVIE_LANES;
  const isYouTube = source?.kind === 'youtube';

  const youtubeId = useMemo(() => {
    if (!isYouTube || !source?.embedUrl) return null;
    const match = source.embedUrl.match(/\/embed\/([^?/]+)/);
    return match ? decodeURIComponent(match[1]) : null;
  }, [isYouTube, source?.embedUrl]);

  // Load the official IFrame API once. It gives us reliable play/pause/seek
  // commands plus a real duration, so anime trailers get a proper scrub bar.
  useEffect(() => {
    const win = window as YouTubeWindow;
    if (win.YT?.Player) {
      setYtReady(true);
      return;
    }
    const previous = win.onYouTubeIframeAPIReady;
    win.onYouTubeIframeAPIReady = () => {
      previous?.();
      setYtReady(true);
    };
    if (!document.querySelector('script[data-yt-api]')) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.dataset.ytApi = 'true';
      document.head.appendChild(script);
    }
    return () => {
      if (win.onYouTubeIframeAPIReady) win.onYouTubeIframeAPIReady = previous;
    };
  }, []);

  // If the IFrame API script is blocked or slow, fall back to the plain embed
  // iframe so the player never stays blank.
  useEffect(() => {
    if (ytReady) return;
    const timer = window.setTimeout(() => setYtFailed(true), 6000);
    return () => window.clearTimeout(timer);
  }, [ytReady]);

  // Same fallback if the API loads but the player never becomes ready.
  useEffect(() => {
    if (!youtubeId) return;
    setYtFailed(false);
    setYtBlocked(false);
    const timer = window.setTimeout(() => {
      if (!ytPlayerRef.current) setYtFailed(true);
    }, 10000);
    return () => window.clearTimeout(timer);
  }, [youtubeId]);

  // Mount a fresh player per video. The API replaces the mount node with its
  // own iframe, so it lives inside a child div React never re-renders.
  useEffect(() => {
    const win = window as YouTubeWindow;
    const host = ytHostRef.current;
    if (!ytReady || !youtubeId || !win.YT?.Player || !host) return;

    host.innerHTML = '';
    const mount = document.createElement('div');
    host.appendChild(mount);

    let player: YTPlayer;
    try {
      player = new win.YT.Player(mount, {
        videoId: youtubeId,
        host: 'https://www.youtube-nocookie.com',
        width: '100%',
        height: '100%',
        playerVars: {
          playsinline: 1,
          rel: 0,
          enablejsapi: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (event: { target: YTPlayer }) => {
            ytPlayerRef.current = event.target;
            try {
              setDuration(event.target.getDuration() || 0);
              const current = lastStateRef.current;
              if (current) {
                const target = projectTime(current);
                event.target.seekTo(target, true);
                if (current.playing) event.target.playVideo();
                else event.target.pauseVideo();
              }
            } catch {
              /* not ready yet */
            }
            setYtTick((value) => value + 1);
          },
          onError: (event: { data: number }) => {
            // 100 = not found/private, 101/150 = embedding disabled by owner.
            if ([100, 101, 150].includes(event.data)) {
              setYtBlocked(true);
              setYtFailed(true);
              setError('This video cannot be embedded by its owner. Watch it together via Share screen above, or pick another title.');
            } else {
              // A transient embed hiccup (e.g. 2/5) — fall back to the plain
              // iframe embed instead of giving up on the title.
              setYtFailed(true);
            }
          },
          onStateChange: (event: { data: number; target: YTPlayer }) => {
            if (event.data === 1) {
              setPlaying(true);
              try {
                setDuration(event.target.getDuration() || 0);
              } catch {
                /* player between states */
              }
              try {
                const time = event.target.getCurrentTime();
                if (!matchesShared(time, true)) emitSync(true, time);
              } catch {
                /* player between states */
              }
            } else if (event.data === 2) {
              setPlaying(false);
              try {
                const time = event.target.getCurrentTime();
                if (!matchesShared(time, false)) emitSync(false, time);
              } catch {
                /* player between states */
              }
            } else if (event.data === 0) {
              if (loopRef.current) {
                try { event.target.seekTo(0, true); event.target.playVideo(); } catch { /* ignore */ }
              } else {
                setPlaying(false);
                setLocalTime(0);
                onSyncRef.current(false, 0);
                playNextRef.current();
              }
            }
          },
        },
      });
    } catch {
      setError('The YouTube player could not start. Open it in a new tab instead.');
      return;
    }

    return () => {
      ytPlayerRef.current = null;
      try {
        player.destroy();
      } catch {
        /* already gone */
      }
      host.innerHTML = '';
    };
  }, [ytReady, youtubeId]);

  // Read the real clock straight from the YouTube player while it runs.
  useEffect(() => {
    if (!isYouTube || !playing) return;
    const timer = setInterval(() => {
      const player = ytPlayerRef.current;
      if (!player) return;
      try {
        const time = player.getCurrentTime();
        const length = player.getDuration();
        if (Number.isFinite(length) && length > 0) setDuration(length);
        if (Number.isFinite(time) && time >= 0) {
          setLocalTime(time);
          // A jump far from normal playback means the user dragged YouTube's
          // own seek bar - broadcast it so the partner follows.
          const last = ytLastTimeRef.current;
          ytLastTimeRef.current = time;
          if (last !== null && Math.abs(time - last) > 2.5 && !matchesShared(time)) {
            emitSync(playing, time);
          }
        }
      } catch {
        /* player is between states */
      }
    }, 500);
    return () => clearInterval(timer);
  }, [isYouTube, playing, matchesShared, emitSync]);

  useEffect(() => {
    setMediaType(mode === 'anime' ? 'anime' : 'movie');
    setLane('latest');
  }, [mode]);

  // ------------------------------------------------------------ catalog ----
  const loadCatalog = useCallback(
    async (term: string, laneOverride = lane) => {
      setCatalogLoading(true);
      setCatalogError('');
      try {
        const effectiveKind = laneOverride === 'kdrama' || laneOverride === 'cdrama' ? 'drama' : kind;
        const params = new URLSearchParams({ kind: effectiveKind, lane: laneOverride });
        if (term.trim()) params.set('q', term.trim());
        const data = (await fetchJsonTimeout(`/api/catalog?${params.toString()}`)) as {
          ok: boolean;
          source?: string;
          items?: CatalogItem[];
          error?: string;
        };
        if (!data.ok) {
          throw new Error(data.error ?? 'The catalog did not answer.');
        }
        setItems(data.items ?? []);
        setCatalogSource(data.source ?? null);
      } catch (err) {
        setItems([]);
        setCatalogError(err instanceof Error ? err.message : 'Could not load the catalog.');
      } finally {
        setCatalogLoading(false);
      }
    },
    [kind, lane],
  );

  useEffect(() => {
    setEpisodeList([]);
    setEpisodesLoading(false);
  }, [selected?.id]);

  const toggleEpisodes = useCallback(async () => {
    if (!selected) return;
    if (episodesOpen) { setEpisodesOpen(false); return; }
    setEpisodesOpen(true);
    if (episodeList.length) return;
    setEpisodesLoading(true);
    try {
      const data = (await fetchJsonTimeout(`/api/catalog?episodes=${encodeURIComponent(selected.id)}`)) as { ok: boolean; episodes?: typeof episodeList };
      setEpisodeList(data.episodes ?? []);
    } catch {
      setEpisodeList([]);
    } finally {
      setEpisodesLoading(false);
    }
  }, [episodeList.length, episodesOpen, selected]);

  // Browse feed whenever the room switches between movies/anime or lane.
  useEffect(() => {
    void loadCatalog('', lane);
    // Lane/mode changes reload the browse feed; explicit searches load themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, lane]);

  const submitSearch = useCallback(
    (term: string, laneOverride?: string) => {
      setQuery(term);
      if (laneOverride) setLane(laneOverride);
      void loadCatalog(term, laneOverride ?? lane);
      onAction('TAP');
    },
    [lane, loadCatalog, onAction],
  );

  const playItem = useCallback(
    async (item: CatalogItem) => {
      setSelected(item);
      setError('');
      setCatalogError('');
      onAction('TAP');

      let target = item.playUrl;
      if (!target && item.archiveId) {
        setResolvingId(item.id);
        try {
          const data = (await fetchJsonTimeout(`/api/catalog?resolve=${encodeURIComponent(item.archiveId)}`)) as { ok: boolean; url?: string; error?: string };
          if (!data.ok || !data.url) {
            throw new Error(data.error ?? 'No playable file for this title.');
          }
          target = data.url;
        } catch (err) {
          setCatalogError(err instanceof Error ? err.message : 'Could not open that title.');
          setResolvingId(null);
          return;
        }
        setResolvingId(null);
      }

      if (!target) {
        if (['tvmaze', 'anilist', 'kitsu', 'tmdb'].includes(item.source)) {
          // Metadata-only title (e.g. a drama): open its episodes right away instead of a dead end.
          setEpisodesOpen(true);
          setEpisodesLoading(true);
          try {
            const data = (await fetchJsonTimeout(`/api/catalog?episodes=${encodeURIComponent(item.id)}`)) as { ok: boolean; episodes?: typeof episodeList };
            setEpisodeList(data.episodes ?? []);
          } catch {
            setEpisodeList([]);
          } finally {
            setEpisodesLoading(false);
          }
        }

        // Official-page title: share the page itself with the room so both of
        // you get the same watch-party card, then start the call + screen share
        // from inside Luminova instead of losing each other off-site.
        if (item.externalUrl) {
          const label = `${item.title}${item.year ? ` (${item.year})` : ''}`;
          onLoad(item.externalUrl, item.kind === 'anime' ? 'anime' : 'movie', guidFor(item), label);
          setCatalogError('Loaded on both screens as an official-page watch party. Press “Start watch party” to call + share it together.');
          return;
        }

        setCatalogError('No playable stream found for this title yet.');
        return;
      }

      const label = `${item.title}${item.year ? ` (${item.year})` : ''}`;
      onLoad(target, item.kind === 'anime' ? 'anime' : 'movie', guidFor(item), label);
    },
    [onAction, onLoad],
  );

  // --------------------------------------------------------- watch queue ----
  const playNextRef = useRef<() => boolean>(() => false);

  const playNext = useCallback(() => {
    const [next, ...rest] = queue;
    if (!next) {
      // Repeat all: when the queue runs out, restart from what you watched.
      if (repeatAllRef.current) {
        const history = historyRef.current.filter((item) => item.url !== stateUrlRef.current);
        const [first, ...historyRest] = history;
        if (first) {
          onQueue?.(historyRest);
          setSelected(null);
          onLoad(first.url, first.mediaType, first.category, first.title);
          onAction('TAP');
          return true;
        }
      }
      return false;
    }
    onQueue?.(rest);
    setSelected(null);
    onLoad(next.url, next.mediaType, next.category, next.title);
    onAction('TAP');
    return true;
  }, [queue, onQueue, onLoad, onAction]);

  useEffect(() => {
    playNextRef.current = playNext;
  }, [playNext]);

  const enqueue = useCallback(async (item: CatalogItem) => {
    if (!onQueue) return;
    let target = item.playUrl;
    if (!target && item.archiveId) {
      setResolvingId(item.id);
      try {
        const data = (await fetchJsonTimeout(`/api/catalog?resolve=${encodeURIComponent(item.archiveId)}`)) as { ok: boolean; url?: string; error?: string };
        if (data.ok && data.url) target = data.url;
      } catch {
        setCatalogError('Could not prepare that title for the queue.');
      } finally {
        setResolvingId(null);
      }
    }
    if (!target) {
      setCatalogError('That title has no playable copy to queue — try one with a trailer or an open film.');
      return;
    }
    if (queue.some((entry) => entry.url === target)) {
      setCatalogError('Already waiting in your queue.');
      return;
    }
    const label = `${item.title}${item.year ? ` (${item.year})` : ''}`;
    onQueue([
      ...queue,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        url: target,
        title: label,
        mediaType: item.kind === 'anime' ? 'anime' : 'movie',
        category: guidFor(item),
        addedBy: '',
        addedAt: Date.now(),
      },
    ]);
    setCatalogError('');
    onAction('TAP');
  }, [queue, onQueue, onAction]);

  // ------------------------------------------------------------- playback --
  useEffect(() => {
    if (!state) return;

    const previous = lastStateRef.current;
    const timeChanged =
      previous === null || Math.abs(state.time - previous.time) > SYNC_THRESHOLD_MS / 1000;

    if (timeChanged) setLocalTime(projectTime(state));
    setPlaying(state.playing);
    lastStateRef.current = state;

    const target = projectTime(state);
    if (source?.kind === 'youtube') {
      const player = ytPlayerRef.current;
      if (player) {
        try {
          if (state.playing) player.playVideo();
          else player.pauseVideo();
          if (timeChanged) player.seekTo(target, true);
        } catch {
          /* player not ready */
        }
      } else {
        // IFrame API unavailable — drive the plain embed via postMessage.
        command(frameRef.current, 'youtube', state.playing ? 'playVideo' : 'pauseVideo');
        if (timeChanged) command(frameRef.current, 'youtube', 'seekTo', [target, true]);
      }
    } else if (source?.kind === 'vimeo') {
      command(frameRef.current, 'vimeo', state.playing ? 'play' : 'pause');
      command(frameRef.current, 'vimeo', 'setCurrentTime', [target]);
    } else if (source?.kind === 'dailymotion') {
      command(frameRef.current, 'dailymotion', state.playing ? 'play' : 'pause');
      command(frameRef.current, 'dailymotion', 'seek', [target]);
    } else if ((source?.kind === 'mp4' || source?.kind === 'file' || source?.kind === 'hls') && videoRef.current) {
      const video = videoRef.current;
      if (Math.abs(video.currentTime - target) > 0.9) safeSeekVideo(video, target);
      if (state.playing) void video.play().catch(() => setPlaying(false));
      else video.pause();
    }
  }, [state, source?.kind]);

  // Clock drift: both players run independently between sync events, so a
  // long movie slowly desyncs. Correct the local player toward the shared
  // frame every 2.5s WITHOUT re-emitting (that would fight the partner).
  // projected time keeps the correction accurate between heartbeats.
  useEffect(() => {
    if (!state?.playing) return;
    const timer = setInterval(() => {
      const target = projectTime(state);
      let actual: number | null = null;
      if (ytPlayerRef.current) {
        try {
          actual = ytPlayerRef.current.getCurrentTime();
        } catch {
          actual = null;
        }
      } else if (videoRef.current) {
        actual = videoRef.current.currentTime;
      }
      if (actual === null || !needsCorrection(actual, state)) return;
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.seekTo(target, true);
        } catch {
          /* player not ready */
        }
      } else if (videoRef.current) {
        safeSeekVideo(videoRef.current, target);
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [state]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || source?.kind !== 'hls' || !source.embedUrl) return;
    // A bad stream URL must degrade to a message, never throw out of the
    // effect into the route error boundary (the switch-track "wobble").
    try {
      if (Hls.isSupported()) {
        const hls = new Hls();
        hlsRef.current = hls;
        hls.loadSource(source.embedUrl);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          setHlsLevels(hls.levels.map((level) => ({ height: level.height, bitrate: level.bitrate })));
          // Use the latest shared state instead of re-running this effect on
          // every play/pause (which would reload the stream from 0 and break
          // sync). The state effect below drives play/pause/seek after mount.
          if (lastStateRef.current?.playing) void video.play().catch(() => undefined);
        });
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal) setError('The HLS stream failed. Check the URL and CORS policy.');
        });
        return () => {
          try {
            hls.destroy();
          } catch {
            /* already gone */
          }
          hlsRef.current = null;
        };
      }
      video.src = source.embedUrl;
      return () => {
        try {
          video.removeAttribute('src');
          video.load();
        } catch {
          /* element already detached */
        }
      };
    } catch {
      setError('This stream could not start in the player. Try another title, or watch it via screen share.');
      return undefined;
    }
  }, [source?.kind, source?.embedUrl]);

  // Keep volume in sync with the element and the YouTube player.
  useEffect(() => {
    const video = videoRef.current;
    if (video) {
      video.volume = volume;
      video.muted = muted;
    }
    const player = ytPlayerRef.current;
    if (player) {
      try {
        if (muted) player.mute();
        else player.unMute();
        player.setVolume(Math.round(volume * 100));
      } catch {
        /* player not ready */
      }
    } else if (source?.kind === 'youtube') {
      command(frameRef.current, 'youtube', muted ? 'mute' : 'unMute');
      command(frameRef.current, 'youtube', 'setVolume', [Math.round(volume * 100)]);
    }
    if (source?.kind === 'vimeo') {
      command(frameRef.current, 'vimeo', 'setVolume', [muted ? 0 : volume]);
      command(frameRef.current, 'vimeo', 'setMuted', [muted]);
    }
  }, [volume, muted, source?.kind, ytTick]);

  // Local clock between authoritative sync frames.
  useEffect(() => {
    if (!playing || isYouTube) return;
    const timer = setInterval(() => {
      setLocalTime((t) => t + 0.25);
    }, 250);
    return () => clearInterval(timer);
  }, [playing, isYouTube]);

  useEffect(() => { loopRef.current = loop; }, [loop]);

  useEffect(() => { repeatAllRef.current = repeatAll; }, [repeatAll]);

  // Remember what played so repeat-all can wrap the whole watch queue.
  useEffect(() => {
    stateUrlRef.current = state?.url ?? '';
    if (!state?.url) return;
    const entry: MovieQueueItem = {
      id: `hist-${state.url}`,
      url: state.url,
      title: state.title,
      mediaType: state.mediaType,
      category: state.category,
      addedBy: '',
      addedAt: Date.now(),
    };
    const previous = historyRef.current;
    if (previous[previous.length - 1]?.url !== state.url) {
      historyRef.current = [...previous, entry].slice(-50);
    }
  }, [state?.url, state?.title, state?.mediaType, state?.category]);

  // Browsers block programmatic unmuted autoplay; retry once on the first tap.
  useEffect(() => {
    if (!state?.playing) return;
    const retry = () => {
      try {
        if (ytPlayerRef.current) ytPlayerRef.current.playVideo();
        else if (source?.kind === 'youtube') command(frameRef.current, 'youtube', 'playVideo');
      } catch { /* player not ready */ }
      if (videoRef.current) void videoRef.current.play().catch(() => undefined);
    };
    window.addEventListener('pointerdown', retry, { once: true });
    return () => window.removeEventListener('pointerdown', retry);
  }, [state?.playing, state?.updatedAt, source?.kind]);

  // Remember player preferences on this device.
  useEffect(() => {
    try {
      const raw = localStorage.getItem('luminova-player-settings');
      if (!raw) return;
      const saved = JSON.parse(raw) as Record<string, unknown>;
      if (typeof saved.rate === 'number') setRate(saved.rate);
      if (typeof saved.captionsOn === 'boolean') setCaptionsOn(saved.captionsOn);
      if (saved.subSize === 'small' || saved.subSize === 'large') setSubSize(saved.subSize);
      if (saved.subBg === 'pink' || saved.subBg === 'white' || saved.subBg === 'transparent') setSubBg(saved.subBg);
      if (saved.subPosition === 'center' || saved.subPosition === 'top') setSubPosition(saved.subPosition);
    } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    try { localStorage.setItem('luminova-player-settings', JSON.stringify({ rate, captionsOn, subSize, subBg, subPosition })); } catch { /* ignore */ }
  }, [rate, captionsOn, subSize, subBg, subPosition]);

  // Playback speed across native, YouTube and Vimeo players.
  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = rate;
    try { ytPlayerRef.current?.setPlaybackRate?.(rate); } catch { /* not ready */ }
    if (source?.kind === 'vimeo') command(frameRef.current, 'vimeo', 'setPlaybackRate', [rate]);
  }, [rate, source?.kind, ytTick]);

  // Captions on/off + size/colour for native tracks and the YouTube captions module.
  useEffect(() => {
    const video = videoRef.current;
    if (video && video.textTracks.length > 0) {
      Array.from(video.textTracks).forEach((track) => { track.mode = captionsOn ? 'showing' : 'hidden'; });
    }
    const player = ytPlayerRef.current;
    if (player) {
      try {
        player.loadModule?.('captions');
        player.setOption?.('captions', 'fontSize', subSize === 'small' ? 0.5 : subSize === 'large' ? 2 : 1);
        player.setOption?.('captions', 'backgroundColor', subBg === 'transparent' ? 'rgba(0,0,0,0)' : subBg === 'white' ? 'rgba(255,255,255,0.9)' : subBg === 'pink' ? 'rgba(255, 45, 85,0.85)' : 'rgba(0,0,0,0.75)');
        player.setOption?.('captions', 'opacity', captionsOn ? 1 : 0);
      } catch { /* captions module unavailable for this embed */ }
    }
    if (source?.kind === 'vimeo') {
      command(frameRef.current, 'vimeo', captionsOn ? 'enableTextTrack' : 'disableTextTrack', [captionsOn ? 'en' : undefined]);
    }
  }, [captionsOn, subSize, subBg, source?.kind, ytTick, subTrackUrl]);

  // HLS quality selection.
  useEffect(() => {
    const hls = hlsRef.current;
    if (hls) hls.currentLevel = hlsLevel;
  }, [hlsLevel, hlsLevels]);

  useEffect(() => () => { if (subBlobRef.current) URL.revokeObjectURL(subBlobRef.current); }, []);

  const setSubtitleBlob = useCallback((blob: Blob, name: string) => {
    if (subBlobRef.current) URL.revokeObjectURL(subBlobRef.current);
    const url = URL.createObjectURL(blob);
    subBlobRef.current = url;
    setSubTrackUrl(url);
    setSubName(name);
    setCaptionsOn(true);
  }, []);

  const loadSubtitleUrl = useCallback(async () => {
    const target = subUrlInput.trim();
    if (!target) return;
    try {
      const response = await fetch(target);
      if (!response.ok) throw new Error(`Subtitle URL responded ${response.status}`);
      const text = await response.text();
      const isSrt = /\.srt(\?|$)/i.test(target) || !text.trimStart().startsWith('WEBVTT');
      const vtt = isSrt
        ? `WEBVTT\n\n${text.replace(/^\uFEFF/, '').replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')}`
        : text;
      setSubtitleBlob(new Blob([vtt], { type: 'text/vtt' }), target.split('/').pop()?.split('?')[0] ?? 'Subtitles');
      setError('');
    } catch {
      setError('Could not load those subtitles. Check the .vtt/.srt link and CORS, or upload the file instead.');
    }
  }, [setSubtitleBlob, subUrlInput]);

  const loadSubtitleFile = useCallback(async (file: File) => {
    try {
      const text = await file.text();
      const isSrt = /\.srt$/i.test(file.name) || !text.trimStart().startsWith('WEBVTT');
      const vtt = isSrt
        ? `WEBVTT\n\n${text.replace(/^\uFEFF/, '').replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')}`
        : text;
      setSubtitleBlob(new Blob([vtt], { type: 'text/vtt' }), file.name);
      setError('');
    } catch {
      setError('That subtitle file could not be read. Use a .vtt or .srt file.');
    }
  }, [setSubtitleBlob]);

  const togglePlay = useCallback(() => {
    const next = !playing;
    setPlaying(next);
    if (source?.kind === 'youtube') {
      const player = ytPlayerRef.current;
      try {
        if (player) {
          if (next) player.playVideo();
          else player.pauseVideo();
        } else {
          command(frameRef.current, 'youtube', next ? 'playVideo' : 'pauseVideo');
        }
      } catch {
        /* player not ready */
      }
    }
    onSync(next, localTime);
    onAction('TAP');
  }, [playing, localTime, onSync, onAction, source?.kind]);

  const seekTo = useCallback(
    (seconds: number) => {
      const next = Math.max(0, seconds);
      setLocalTime(next);
      onSync(playing, next);
      if (source?.kind === 'youtube') {
        try {
          if (ytPlayerRef.current) ytPlayerRef.current.seekTo(next, true);
          else command(frameRef.current, 'youtube', 'seekTo', [next, true]);
        } catch {
          /* player not ready */
        }
      }
      if (source?.kind === 'vimeo') command(frameRef.current, 'vimeo', 'setCurrentTime', [next]);
      if (source?.kind === 'dailymotion') command(frameRef.current, 'dailymotion', 'seek', [next]);
      if (isNativeVideo && videoRef.current) safeSeekVideo(videoRef.current, next);
    },
    [playing, onSync, source?.kind, isNativeVideo],
  );

  const seekBy = useCallback((delta: number) => seekTo(localTime + delta), [seekTo, localTime]);

  const canScrub = duration > 0 && (isNativeVideo || isYouTube);

  const scrub = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!canScrub) return;
      const rect = event.currentTarget.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      seekTo(ratio * duration);
    },
    [canScrub, duration, seekTo],
  );

  const togglePip = useCallback(async () => {
    const video = videoRef.current as (HTMLVideoElement & { requestPictureInPicture?: () => Promise<PictureInPictureWindow> }) | null;
    if (!video) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else if (video.requestPictureInPicture) await video.requestPictureInPicture();
    } catch { /* PiP unavailable */ }
  }, []);

  const toggleFullscreen = useCallback(() => {
    const node = playerRef.current;
    if (!node) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else {
      void node.requestFullscreen?.().catch(() => {
        // Fullscreen API blocked (iOS Safari / WebView): use theater overlay.
        setTheater(true);
      });
    }
    onAction('TAP');
  }, [onAction]);

  // Escape exits theater mode even when focus is on body / the video.
  useEffect(() => {
    if (!theater) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTheater(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [theater]);

  const handleLoadMedia = useCallback(() => {
    const trimmedUrl = url.trim();
    if (!trimmedUrl) return;

    const parsed = parseMediaUrl(trimmedUrl);
    if (!parsed) {
      setError('That URL is not valid. Use a public video link or direct MP4.');
      return;
    }

    setError('');
    setSelected(null);
    onLoad(trimmedUrl, mediaType, category);
    setUrl('');
  }, [url, onLoad, mediaType, category]);

  // ------------------------------------------------- device uploads ------
  const pickUpload = useCallback((file: File) => {
    if (!file) return;
    setUploadFile(file);
    setUploadTitle(file.name.replace(/\.[^.]+$/, '').replace(/[._-]+/g, ' ').slice(0, 120));
    setUploadProgress(0);
    setUploadError('');
  }, []);

  const cancelUpload = useCallback(() => {
    uploadAbortRef.current?.abort();
    uploadAbortRef.current = null;
    setUploading(false);
    setUploadProgress(0);
  }, []);

  const startUpload = useCallback(() => {
    const file = uploadFile;
    if (!file) {
      setUploadError('Choose a movie, episode or song from your device first.');
      return;
    }
    if (!file.size) {
      setUploadError('That file is empty.');
      return;
    }
    if (!uploadAuth) {
      setUploadError('Still connecting to your room — try uploading that file again in a second.');
      return;
    }
    const isAudio = file.type.startsWith('audio/') || /\.(mp3|m4a|wav|flac|ogg|aac|opus)$/i.test(file.name);
    const controller = new AbortController();
    uploadAbortRef.current = controller;
    setUploading(true);
    setUploadProgress(0);
    setUploadError('');
    void uploadLibraryFile({
      auth: uploadAuth,
      file,
      onProgress: setUploadProgress,
      signal: controller.signal,
    })
      .then(({ url }) => {
        if (uploadAbortRef.current === controller) uploadAbortRef.current = null;
        const absolute = new URL(url, window.location.origin).toString();
        const title = (uploadTitle.trim() || file.name.replace(/\.[^.]+$/, '')).slice(0, 140);
        setUploading(false);
        setUploadProgress(100);
        setUploadFile(null);
        setUploadTitle('');
        setCatalogError('');
        onLoad(absolute, isAudio ? 'movie' : kind, category, title);
        onAction('TAP');
      })
      .catch((err: unknown) => {
        if (uploadAbortRef.current === controller) uploadAbortRef.current = null;
        setUploading(false);
        setUploadProgress(0);
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setUploadError(
          err instanceof Error ? err.message : 'Upload failed — check your connection and try again.',
        );
      });
  }, [category, kind, onAction, onLoad, uploadAuth, uploadFile, uploadTitle]);

  useEffect(() => () => uploadAbortRef.current?.abort(), []);

  // --------------------------------------------------- watch party -------
  const startWatchParty = useCallback(() => {
    const target = state?.url;
    if (!target) return;
    const inApp = Boolean(source?.supportsSync);
    if (inApp) {
      // The shared player already syncs this title for both of you - no
      // screen share needed (Android cannot capture the screen anyway).
      if (!playing) {
        setPlaying(true);
        onSync(true, localTime);
      }
    } else {
      // External page: open it synchronously so pop-up blockers allow it,
      // then let the call panel start/join the call and host the screen share
      // where the browser supports it.
      try {
        window.open(target, '_blank', 'noopener,noreferrer');
      } catch {
        /* the visible link below still opens it */
      }
    }
    window.dispatchEvent(
      new CustomEvent('luminova:start-watch-party', {
        detail: { url: target, mode: inApp ? 'player' : 'external' },
      }),
    );
    // Drop the link into the chat too, so the partner can open the exact same
    // page/title even if their player is on another tab.
    window.dispatchEvent(
      new CustomEvent('luminova:share-to-chat', {
        detail: { text: target, title: inApp ? 'Watch together:' : 'Watch party page:' },
      }),
    );
    onAction('TAP');
  }, [state?.url, source?.supportsSync, playing, onSync, localTime, onAction]);

  const handleReaction = useCallback(
    (emoji: string) => {
      onReaction(emoji);
      onAction(emoji === '❤️' ? 'HEART_EMOJI' : emoji === '😂' ? 'LAUGH_EMOJI' : 'TAP');
    },
    [onReaction, onAction],
  );

  const progress = duration > 0 ? Math.min(100, (localTime / duration) * 100) : 0;
  const bufferedProgress = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;
  const cueFontPx = subSize === 'small' ? 14 : subSize === 'large' ? 24 : 18;
  const cueBg = subBg === 'pink' ? 'rgba(255, 45, 85,0.85)' : subBg === 'white' ? 'rgba(255,255,255,0.92)' : subBg === 'transparent' ? 'transparent' : 'rgba(0,0,0,0.78)';
  const cueColor = subBg === 'white' ? '#0a2148' : '#ffffff';
  const cueLine = subPosition === 'top' ? '8%' : subPosition === 'center' ? '48%' : '88%';
  const cueStyle = `video::cue{background:${cueBg};color:${cueColor};font-size:${cueFontPx}px;line-height:1.35;line:${cueLine};padding:0.12em 0.35em;border-radius:0.35em;}`;
  const nowPlayingTitle = state?.title ?? (selected ? selected.title : null);

  const posterGrid = useMemo(() => {
    if (catalogLoading) {
      return Array.from({ length: 12 }).map((_, index) => (
        <div
          key={`skeleton-${index}`}
          className="animate-pulse rounded-xl border border-white/5 bg-white/5"
        >
          <div
            className={`w-full rounded-t-xl bg-white/10 ${
              kind === 'anime' ? 'aspect-[2/3]' : 'aspect-[4/3]'
            }`}
          />
          <div className="space-y-1 p-2">
            <div className="h-2.5 w-4/5 rounded bg-white/10" />
            <div className="h-2 w-1/2 rounded bg-white/5" />
          </div>
        </div>
      ));
    }

    return items.map((item) => (
      <button
        key={item.id}
        type="button"
        onClick={() => void playItem(item)}
        className="group relative overflow-hidden rounded-xl border border-white/10 bg-white/[0.04] text-left transition hover:border-white/30 hover:shadow-lg hover:shadow-black/30"
        aria-label={`Play ${item.title}`}
      >
        <div
          className={`relative w-full overflow-hidden bg-[#081d40] ${
            item.kind === 'anime' ? 'aspect-[2/3]' : 'aspect-[4/3]'
          }`}
        >
          {item.poster ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={item.poster}
              alt=""
              loading="lazy"
              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
            />
          ) : (
            <div className="grid h-full w-full place-items-center text-3xl">
              {item.kind === 'anime' ? '🌸' : '🎞️'}
            </div>
          )}
          <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-t from-black/80 via-black/25 to-transparent opacity-0 transition group-hover:opacity-100">
            <span className="rounded-full bg-white px-3 py-1.5 text-[11px] font-bold text-[#0f2c5c] shadow">
              {resolvingId === item.id ? 'opening…' : item.trailerOnly ? '▶ Trailer' : item.playUrl || item.archiveId ? '▶ Watch' : 'Official page'}
            </span>
          </div>
          {item.rating !== null && (
            <span className="absolute right-1.5 top-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-[#ffb020]">
              ★ {item.rating}
            </span>
          )}
          {(item.format || item.trailerOnly) && (
            <span className="absolute left-1.5 top-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-white/80">
              {item.trailerOnly ? 'Trailer' : item.format}
            </span>
          )}
        </div>
        <div className="p-2">
          <p className="line-clamp-2 text-[11px] font-semibold leading-snug text-white/90">{item.title}</p>
          <p className="mt-0.5 truncate text-[10px] text-white/40">{formatRuntime(item)}</p>
        </div>
      </button>
    ));
  }, [catalogLoading, items, playItem, resolvingId, kind]);

  return (
    <div className="flex flex-col gap-4">
      {/* ------------------------------------------------------ heading ---- */}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <p className="font-hand text-xl leading-none text-white/60">
            {mode === 'anime' ? 'anime night' : 'movie night'}
          </p>
          <h2 className="mt-1 truncate font-heading text-lg font-semibold">
            {nowPlayingTitle ?? 'Pick something for the two of you'}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[10px] uppercase tracking-wider text-white/65">
            {source?.siteName ?? (kind === 'anime' ? 'anime' : 'movies')}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-medium ${
              supportsSync
                ? 'border-[#7dd3fc]/40 bg-[#7dd3fc]/10 text-[#9CFFE4]'
                : 'border-white/15 bg-white/5 text-white/50'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${supportsSync ? 'bg-[#7dd3fc]' : 'bg-white/40'}`} />
            {supportsSync ? 'perfectly in sync' : 'open together'}
          </span>
        </div>
      </div>

      {/* ------------------------------------------------------- player ---- */}
      <div
        ref={playerRef}
        tabIndex={0}
        aria-label="Shared video player. Keyboard: space play or pause, arrows seek, F fullscreen, M mute, C captions, T theater."
        onKeyDown={(event) => {
          const target = event.target as HTMLElement;
          if (target.getAttribute('role') === 'slider') return;
          if (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA') return;
          if (event.key === ' ' || event.key.toLowerCase() === 'k') { event.preventDefault(); togglePlay(); }
          else if (event.key === 'ArrowRight') seekBy(5);
          else if (event.key === 'ArrowLeft') seekBy(-5);
          else if (event.key.toLowerCase() === 'f') toggleFullscreen();
          else if (event.key.toLowerCase() === 'm') setMuted((value) => !value);
          else if (event.key.toLowerCase() === 'c') setCaptionsOn((value) => !value);
          else if (event.key.toLowerCase() === 't') setTheater((value) => !value);
        }}
        className={`relative w-full overflow-hidden border border-white/15 bg-black shadow-2xl ${
          theater
            ? 'fixed inset-0 z-[90] h-[100dvh] w-screen rounded-none border-0'
            : 'aspect-video rounded-2xl sm:aspect-[16/9]'
        }`}
      >
        <style>{cueStyle}</style>
        {theater && (
          <button
            type="button"
            className="absolute right-3 top-3 z-50 rounded-full border border-white/20 bg-black/70 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur transition hover:bg-black/90"
            onClick={() => setTheater(false)}
          >
            ✕ Exit theater
          </button>
        )}
        {state && isNativeVideo && source?.embedUrl ? (
          <video
            key={`${source.embedUrl}-${videoReloadKey}`}
            ref={videoRef}
            src={source.embedUrl}
            className="h-full w-full bg-black object-contain"
            playsInline
            preload="metadata"
            loop={loop}
            onClick={togglePlay}
            onTimeUpdate={(event) => setLocalTime(event.currentTarget.currentTime)}
            onProgress={(event) => {
              const buffered = event.currentTarget.buffered;
              if (buffered.length > 0) setBufferedEnd(buffered.end(buffered.length - 1));
            }}
            onLoadedMetadata={(event) => {
              setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0);
              event.currentTarget.playbackRate = rate;
            }}
            onPlay={(event) => {
              setPlaying(true);
              const time = event.currentTarget.currentTime;
              if (!matchesShared(time, true)) emitSync(true, time);
            }}
            onPause={(event) => {
              if (!loop) setPlaying(false);
              if (loop || event.currentTarget.ended) return;
              const time = event.currentTarget.currentTime;
              if (!matchesShared(time, false)) emitSync(false, time);
            }}
            onSeeked={(event) => {
              // Manual seek (progress bar drag, Android controls, PiP): share it.
              const time = event.currentTarget.currentTime;
              if (!matchesShared(time)) emitSync(playing, time);
            }}
            onError={() => setError(source?.note ?? 'This video format could not be decoded by this browser. Try an MP4, WebM or HLS link, or open the source.')}
            onEnded={() => {
              if (loop) return;
              setPlaying(false);
              onSync(false, 0);
              playNextRef.current();
            }}
          >
            {subTrackUrl && (
              <track key={subTrackUrl} kind="subtitles" src={subTrackUrl} label={subName || 'Subtitles'} srcLang="en" default={captionsOn} />
            )}
          </video>
        ) : state && isYouTube && !ytFailed ? (
          <div key={youtubeId ?? 'yt'} ref={ytHostRef} className="h-full w-full" />
        ) : state && isYouTube && ytFailed && ytBlocked ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 overflow-y-auto bg-[radial-gradient(circle_at_50%_20%,rgba(29, 122, 255,0.18),transparent_65%)] p-6 text-center">
            <span className="text-5xl" aria-hidden="true">🎬</span>
            <div>
              <p className="text-sm font-semibold text-white/90">This video cannot be embedded by its owner</p>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-white/60">
                YouTube blocks third-party players for this upload. Watch it together via screen share, or open it on
                YouTube — the room, call and chat stay right here.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                className="btn-primary px-4 py-2 text-sm"
                onClick={() => {
                  window.dispatchEvent(new Event('luminova:share-screen'));
                  onAction('TAP');
                }}
              >
                📺 Watch together via screen share
              </button>
              <a href={state.url} target="_blank" rel="noreferrer" className="btn-ghost px-4 py-2 text-sm">
                Open on YouTube ↗
              </a>
            </div>
          </div>
        ) : state && source?.embedUrl ? (
          <iframe
            ref={frameRef}
            src={embedSrc}
            className="h-full w-full"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            title="Shared player"
          />
        ) : state ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 overflow-y-auto p-6 text-center">
            <span className="text-5xl">{mode === 'anime' ? '🎌' : '🎬'}</span>
            <div>
              <p className="text-sm font-semibold text-white/90">{state.title || source?.title || 'Official page'}</p>
              <p className="mt-1 max-w-md text-xs leading-relaxed text-white/65">
                {source?.note ?? 'This title plays on its official page. Keep the watch party inside Luminova: call, share the page, and keep chat, reactions and games around you both.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                className="btn-primary px-4 py-2 text-sm"
                onClick={startWatchParty}
              >
                {source?.supportsSync ? '💞 Watch together · start the call' : '🎬 Start watch party · call + share'}
              </button>
              <a
                href={state.url}
                target="_blank"
                rel="noreferrer"
                className="btn-ghost text-sm"
                onClick={() => onAction('TAP')}
              >
                Open official page ↗
              </a>
            </div>
            <p className="max-w-md text-[11px] leading-relaxed text-white/45">
              Both of you stay in this room. Whoever presses first starts the call and hosts the screen; the other presses
              “Answer”, then “Join watch party” on their own card. Works for Netflix, Disney+, Prime, iQIYI, WeTV or any
              site — the Luminova room, chat and reactions never close.
            </p>
            <button
              type="button"
              className="btn-ghost px-3 py-1.5 text-xs"
              onClick={() => { window.dispatchEvent(new Event('luminova:share-screen')); onAction('TAP'); }}
            >
              📺 Share this screen without opening a page
            </button>
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 bg-[radial-gradient(circle_at_50%_20%,rgba(29, 122, 255,0.18),transparent_65%)] text-center">
            <motion.span
              className="text-6xl"
              animate={{ y: [0, -6, 0], rotate: [-3, 3, -3] }}
              transition={{ duration: 4, repeat: Infinity }}
            >
              {mode === 'anime' ? '🌸' : '🍿'}
            </motion.span>
            <p className="text-lg font-semibold">Your shared screen is ready</p>
            <p className="max-w-sm text-sm text-white/55">
              Pick a title below — it opens on both of your screens at the same second.
            </p>
          </div>
        )}

        {state && showSettings && (
          <div className="absolute right-3 top-3 z-30 max-h-[calc(100%-7rem)] w-[320px] max-w-[calc(100%-1.5rem)] overflow-y-auto rounded-2xl border border-white/20 bg-black/90 p-3 text-white shadow-2xl backdrop-blur-xl">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-semibold">Player & subtitles</p>
              <button type="button" className="text-white/60 hover:text-white" onClick={() => setShowSettings(false)} aria-label="Close player settings">✕</button>
            </div>
            <label className="mb-2 flex items-center justify-between text-xs text-white/75">
              <span>Subtitles / captions</span>
              <input type="checkbox" checked={captionsOn} onChange={(event) => setCaptionsOn(event.target.checked)} className="h-4 w-4 accent-[#1d7aff]" />
            </label>
            <div className="mb-2 flex gap-1.5">
              <input
                className="input h-8 min-w-0 flex-1 py-1 text-xs"
                value={subUrlInput}
                onChange={(event) => setSubUrlInput(event.target.value)}
                placeholder="Subtitle .vtt/.srt URL…"
                aria-label="Subtitle URL"
              />
              <button type="button" className="btn-primary px-2 py-1 text-xs" onClick={() => void loadSubtitleUrl()}>Load</button>
            </div>
            <label className="mb-2 block text-xs text-white/75">
              <span className="mb-1 block">Upload subtitle file</span>
              <input
                type="file"
                accept=".vtt,.srt,text/vtt,text/plain"
                className="block w-full text-[11px] text-white/60 file:mr-2 file:rounded-full file:border-0 file:bg-white/15 file:px-2 file:py-1 file:text-[11px] file:text-white"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void loadSubtitleFile(file);
                  event.target.value = '';
                }}
              />
              {subName && <span className="mt-1 block truncate text-[10px] text-white/45">Loaded: {subName}</span>}
            </label>
            <div className="grid grid-cols-3 gap-1.5 text-xs">
              <label className="block">
                <span className="mb-1 block text-white/50">Size</span>
                <select className="input h-8 w-full py-1 text-xs" value={subSize} onChange={(event) => setSubSize(event.target.value as typeof subSize)}>
                  <option value="small">Small</option><option value="medium">Medium</option><option value="large">Large</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-white/50">Background</span>
                <select className="input h-8 w-full py-1 text-xs" value={subBg} onChange={(event) => setSubBg(event.target.value as typeof subBg)}>
                  <option value="dark">Dark</option><option value="pink">Pink</option><option value="white">White</option><option value="transparent">None</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-white/50">Position</span>
                <select className="input h-8 w-full py-1 text-xs" value={subPosition} onChange={(event) => setSubPosition(event.target.value as typeof subPosition)}>
                  <option value="bottom">Bottom</option><option value="center">Centre</option><option value="top">Top</option>
                </select>
              </label>
            </div>
            {hlsLevels.length > 0 && (
              <label className="mt-2 block text-xs text-white/75">
                <span className="mb-1 block">Stream quality</span>
                <select className="input h-8 w-full py-1 text-xs" value={hlsLevel} onChange={(event) => setHlsLevel(Number(event.target.value))}>
                  <option value={-1}>Auto</option>
                  {hlsLevels.map((level, index) => (
                    <option key={`${level.height ?? index}-${level.bitrate ?? index}`} value={index}>
                      {level.height ? `${level.height}p` : `Quality ${index + 1}`}{level.bitrate ? ` · ${Math.round(level.bitrate / 1000)} kbps` : ''}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <p className="mt-2 text-[10px] leading-relaxed text-white/40">
              Direct files use your uploaded subtitle track. YouTube uses the video&apos;s own caption tracks. Each partner keeps their own subtitle style; playback stays in sync.
            </p>
          </div>
        )}

        {/* controls scrim */}
        {state && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent pb-2 pt-10">
            <div className="pointer-events-auto px-3">
              {canScrub ? (
                <div
                  className="group mb-1.5 cursor-pointer py-1.5"
                  onPointerDown={scrub}
                  role="slider"
                  aria-label="Seek"
                  aria-valuemin={0}
                  aria-valuemax={Math.round(duration)}
                  aria-valuenow={Math.round(localTime)}
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.key === 'ArrowRight') seekBy(5);
                    if (event.key === 'ArrowLeft') seekBy(-5);
                  }}
                >
                  <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/25 transition group-hover:h-2">
                    <div className="absolute inset-y-0 left-0 bg-white/30" style={{ width: `${bufferedProgress}%` }} />
                    <div
                      className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#ff2d55] to-[#1d7aff]"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
              ) : (
                <div className="mb-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/20">
                  <motion.div
                    className="h-full w-1/3 rounded-full bg-gradient-to-r from-[#ff2d55] to-[#1d7aff] opacity-70"
                    animate={{ x: ['-100%', '300%'] }}
                    transition={{ duration: 3.4, repeat: Infinity, ease: 'linear' }}
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1.5">
                <ControlButton label={playing ? 'Pause' : 'Play'} onClick={togglePlay}>
                  <span className="text-base">{playing ? '⏸' : '▶'}</span>
                </ControlButton>
                <ControlButton label="Back 10 seconds" onClick={() => seekBy(-10)}>
                  <span className="text-sm">⏪</span>
                </ControlButton>
                <ControlButton label="Forward 10 seconds" onClick={() => seekBy(10)}>
                  <span className="text-sm">⏩</span>
                </ControlButton>

                <span className="ml-1 font-mono text-[11px] tabular-nums text-white/80">
                  {formatTime(localTime)}
                  {canScrub && (
                    <span className="text-white/40"> / {formatTime(duration)}</span>
                  )}
                </span>

                <div className="ml-auto flex flex-wrap items-center gap-1.5">
                  <select
                    value={rate}
                    onChange={(event) => setRate(Number(event.target.value))}
                    aria-label="Playback speed"
                    title="Playback speed"
                    className="h-9 rounded-full bg-white/10 px-1.5 text-[11px] text-white/85 outline-none transition hover:bg-white/15"
                  >
                    {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((value) => (
                      <option key={value} value={value} className="bg-black text-white">{value}×</option>
                    ))}
                  </select>
                  <ControlButton label={loop ? 'Loop on — tap to turn off' : 'Loop off — tap to loop'} onClick={() => setLoop((value) => !value)}>
                    <span className={`text-sm ${loop ? 'text-[#ff9db0]' : ''}`}>🔁</span>
                  </ControlButton>
                  <ControlButton label={repeatAll ? 'Repeat all on — queue loops from the first title' : 'Repeat all off — tap to loop the whole queue'} onClick={() => setRepeatAll((value) => !value)}>
                    <span className={`text-[10px] font-bold ${repeatAll ? 'text-[#ff9db0]' : 'text-white/70'}`}>🔁 ALL</span>
                  </ControlButton>
                  <ControlButton label={captionsOn ? 'Hide subtitles' : 'Show subtitles'} onClick={() => setCaptionsOn((value) => !value)}>
                    <span className={`text-xs font-bold ${captionsOn ? 'text-[#ff9db0]' : 'text-white/70'}`}>CC</span>
                  </ControlButton>
                  <ControlButton
                    label="Send this title to the chat"
                    onClick={() => {
                      if (!state) return;
                      window.dispatchEvent(
                        new CustomEvent('luminova:share-to-chat', {
                          detail: { text: state.url, title: state.title },
                        }),
                      );
                      onAction('TAP');
                    }}
                  >
                    <span className="text-sm">💬</span>
                  </ControlButton>
                  <ControlButton label="Player and subtitle settings" onClick={() => setShowSettings((value) => !value)}>
                    <span className="text-base">⚙</span>
                  </ControlButton>
                  <ControlButton label={theater ? 'Exit theater mode' : 'Theater mode'} onClick={() => setTheater((value) => !value)}>
                    <span className="text-base">{theater ? '▭' : '▬'}</span>
                  </ControlButton>
                  {isNativeVideo && (
                    <ControlButton label="Picture in picture" onClick={() => void togglePip()}>
                      <span className="text-sm">⧉</span>
                    </ControlButton>
                  )}
                  {(isNativeVideo || isYouTube || source?.kind === 'vimeo') && (
                    <>
                      <ControlButton
                        label={muted ? 'Unmute' : 'Mute'}
                        onClick={() => setMuted((value) => !value)}
                      >
                        <span className="text-sm">{muted ? '🔇' : '🔊'}</span>
                      </ControlButton>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={muted ? 0 : volume}
                        aria-label="Volume"
                        onChange={(event) => {
                          setVolume(Number(event.target.value));
                          setMuted(Number(event.target.value) === 0);
                        }}
                        className="hidden h-1 w-20 cursor-pointer accent-[#1d7aff] sm:block"
                      />
                    </>
                  )}
                  <ControlButton label="Fullscreen" onClick={toggleFullscreen}>
                    <span className="text-sm">⛶</span>
                  </ControlButton>
                </div>
              </div>
            </div>
          </div>
        )}

        {error && state && (
          <div className="absolute inset-x-3 top-3 z-40 flex items-center justify-between gap-2 rounded-xl border border-[#ff9db0]/40 bg-black/85 px-3 py-2 backdrop-blur" role="alert">
            <p className="text-xs text-[#ffc2ce]">{error}</p>
            <div className="flex flex-none items-center gap-1.5">
              <button type="button" className="btn-ghost px-2.5 py-1 text-xs" onClick={() => { setError(''); setVideoReloadKey((k) => k + 1); }}>
                ↺ Retry
              </button>
              <button type="button" className="btn-primary px-2.5 py-1 text-xs" onClick={() => window.dispatchEvent(new Event('luminova:share-screen'))}>
                📺 Share screen
              </button>
              <a href={state.url} target="_blank" rel="noreferrer" className="btn-ghost flex-none px-2.5 py-1 text-xs" onClick={() => onAction('TAP')}>
                Open source ↗
              </a>
            </div>
          </div>
        )}

        <AnimatePresence>
          {selected && !state && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 grid place-items-center bg-black/60 text-sm text-white/80"
            >
              loading {selected.title}…
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ---------------------------------------------------- watch queue -- */}
      {onQueue && (
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] uppercase tracking-wider text-white/40">
              Watch queue{queue.length ? ` · ${queue.length}` : ''}
            </p>
            {queue.length > 0 && (
              <button
                type="button"
                onClick={() => playNext()}
                className="rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] text-white/80 transition hover:bg-white/20"
              >
                ▶ Play next
              </button>
            )}
          </div>
          {queue.length === 0 ? (
            <p className="mt-1 text-[11px] text-white/35">
              Nothing queued yet — open a title and press “Queue” to line up the next one.
            </p>
          ) : (
            <ul className="mt-2 flex gap-2 overflow-x-auto pb-1">
              {queue.map((item) => (
                <li
                  key={item.id}
                  className="flex-none rounded-xl border border-white/10 bg-black/20 px-3 py-2"
                >
                  <p className="max-w-[190px] truncate text-[11px] font-medium text-white/85">{item.title}</p>
                  <div className="mt-1 flex gap-2 text-[10px]">
                    <button
                      type="button"
                      className="text-white/60 hover:text-white"
                      onClick={() => {
                        onQueue(queue.filter((entry) => entry.id !== item.id));
                        onLoad(item.url, item.mediaType, item.category, item.title);
                      }}
                    >
                      Play now
                    </button>
                    <button
                      type="button"
                      className="text-white/35 hover:text-white/70"
                      onClick={() => onQueue(queue.filter((entry) => entry.id !== item.id))}
                    >
                      Remove
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* ------------------------------------------------------ reactions -- */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2">
        <div className="flex items-center gap-1">
          {reactions.map((emoji) => (
            <motion.button
              key={emoji}
              whileHover={{ scale: 1.2 }}
              whileTap={{ scale: 0.9 }}
              onClick={() => handleReaction(emoji)}
              className="grid h-9 w-9 place-items-center rounded-full text-xl transition hover:bg-white/10"
              aria-label={`React with ${emoji}`}
            >
              {emoji}
            </motion.button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-white/75 transition hover:bg-white/[0.12]"
            onClick={() => onAction('CUDDLE')}
          >
            🤗 Cuddle
          </button>
          {selected?.externalUrl && (
            <a
              href={selected.externalUrl}
              target="_blank"
              rel="noreferrer"
              className="text-xs text-white/45 underline-offset-2 hover:text-white/80 hover:underline"
            >
              details ↗
            </a>
          )}
        </div>
      </div>

      {/* -------------------------------------------------------- catalog -- */}
      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="flex gap-1 rounded-xl bg-black/25 p-1">
            {(['catalog', 'link', 'upload'] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setTab(item)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  tab === item ? 'bg-white/15 text-white' : 'text-white/50 hover:text-white/80'
                }`}
              >
                {item === 'catalog' ? (kind === 'anime' ? 'Anime catalog' : 'Movie catalog') : item === 'link' ? 'Paste a link' : '📁 Upload from device'}
              </button>
            ))}
          </div>

          {tab === 'catalog' && (
            <div className="flex flex-1 items-center gap-2">
              <input
                className="input h-9 flex-1 py-1.5 text-sm"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') submitSearch(query);
                }}
                placeholder={kind === 'anime' ? 'Search current & classic anime…' : 'Search titles, genres, K/C-drama…'}
                aria-label="Search the catalog"
              />
              <button type="button" className="btn-primary px-3 py-1.5 text-xs" onClick={() => submitSearch(query)}>
                Search
              </button>
            </div>
          )}
        </div>

        {tab === 'catalog' ? (
          <>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {lanes.map((laneItem) => (
                <button
                  key={laneItem.id}
                  type="button"
                  onClick={() => submitSearch(laneItem.query, laneItem.id)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] transition ${
                    lane === laneItem.id
                      ? 'border-white/40 bg-white/20 text-white'
                      : 'border-white/10 bg-white/5 text-white/55 hover:bg-white/10 hover:text-white/85'
                  }`}
                >
                  {laneItem.label}
                </button>
              ))}
            </div>

            {catalogError && (
              <p className="mb-2 text-xs text-[#ff9db0]" role="alert">
                {catalogError}
              </p>
            )}

            {!catalogLoading && !items.length && !catalogError && (
              <p className="py-6 text-center text-sm text-white/50">
                Nothing matched that in the free catalog. Try another title, or paste a link.
              </p>
            )}

            <div
              className={`grid gap-2 ${
                kind === 'anime'
                  ? 'grid-cols-3 sm:grid-cols-4 lg:grid-cols-6'
                  : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'
              }`}
            >
              {posterGrid}
            </div>

            {selected && (
              <div className="mt-3 flex gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-2.5">
                {selected.poster && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={selected.poster}
                    alt=""
                    className="h-20 w-14 flex-none rounded-lg object-cover"
                  />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white/90">
                    {selected.title}
                    {selected.year ? ` · ${selected.year}` : ''}
                  </p>
                  <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-white/50">
                    {selected.overview || 'No synopsis yet — press watch to start it together.'}
                  </p>
                  <p className="mt-1 text-[10px] text-white/40">
                    {[selected.genre.join(' · '), selected.country, selected.language, selected.status].filter(Boolean).join(' · ')}
                    {selected.trailerOnly ? ' · Trailer plays in the shared player' : ''}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {['tvmaze', 'anilist', 'kitsu', 'tmdb'].includes(selected.source) && (
                      <button type="button" onClick={() => void toggleEpisodes()} className="rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] text-white/80 transition hover:bg-white/20">
                        📺 {episodesOpen ? 'Hide episodes' : 'Seasons & episodes'}
                      </button>
                    )}
                    {onQueue && resolvingId !== selected.id && (
                      <button
                        type="button"
                        onClick={() => void enqueue(selected)}
                        className="rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] text-white/80 transition hover:bg-white/20"
                        aria-label={`Queue ${selected.title}`}
                      >
                        ＋ Queue
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {selected && episodesOpen && (
              <div className="mt-2 max-h-72 overflow-y-auto rounded-xl border border-white/10 bg-black/25 p-3">
                {episodesLoading ? <p className="text-xs text-white/50">Loading episodes…</p>
                  : episodeList.length === 0 ? <p className="text-xs text-white/50">No episode data available for this title yet.</p>
                  : [...new Set(episodeList.map((ep) => ep.season))].sort((a, b) => (a ?? 0) - (b ?? 0)).map((season) => (
                    <div key={String(season)} className="mb-3 last:mb-0">
                      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-pink-200/80">Season {season ?? '—'}</p>
                      <div className="space-y-1">
                        {episodeList.filter((ep) => ep.season === season).slice(0, 60).map((ep, i) => {
                          const parsed = ep.url ? parseMediaUrl(ep.url) : null;
                          const playable = parsed?.mode === 'embed';
                          return (
                            <div key={`${season}-${ep.number ?? i}`} className="flex items-center gap-2 rounded-lg bg-white/[0.04] px-2.5 py-1.5 text-xs">
                              <span className="w-8 flex-none text-white/45">{ep.number ?? i + 1}.</span>
                              <span className="min-w-0 flex-1 truncate text-white/85" title={ep.summary || ep.title}>{ep.title}{ep.airdate ? <span className="text-white/35"> · {ep.airdate}</span> : ''}{ep.runtime ? <span className="text-white/35"> · {ep.runtime}m</span> : ''}</span>
                              {playable && ep.url && (
                                <button type="button" onClick={() => onLoad(ep.url as string, selected.kind === 'anime' ? 'anime' : 'series', guidFor(selected), `${selected.title} · S${season ?? '?'}E${ep.number ?? i + 1}`)} className="flex-none rounded-full bg-white/15 px-2 py-0.5 text-[10px] text-white/85 transition hover:bg-white/25">▶ play</button>
                              )}
                              {ep.url && !playable && (
                                <a href={ep.url} target="_blank" rel="noreferrer" className="flex-none rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-white/65 transition hover:bg-white/20" title={ep.site ?? 'Episode page'}>{ep.site ?? 'open'} ↗</a>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
              </div>
            )}

            <p className="mt-2 text-[10px] leading-relaxed text-white/30">
              {catalogSource ? `Source: ${catalogSource}. ` : ''}
              {kind === 'anime'
                ? 'Current anime & official trailers from AniList (Kitsu fallback). Full episodes only where an official embed is available.'
                : 'Latest lanes use official trailers and licensed/open catalogues; full films play in-app where rights allow. K/C-drama cards without an embed link to the official page.'}
            </p>
          </>
        ) : tab === 'link' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                className="input w-auto py-1.5 text-xs"
                value={mediaType}
                onChange={(event) => setMediaType(event.target.value as MediaType)}
                aria-label="Media type"
              >
                {MEDIA_TYPES.map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </select>
              <select
                className="input w-auto py-1.5 text-xs"
                value={category}
                onChange={(event) => setCategory(event.target.value as MediaCategory)}
                aria-label="Media category"
              >
                {MEDIA_CATEGORIES.map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </select>
            </div>
            <div className="flex gap-2">
              <input
                className="input flex-1 py-2 text-sm"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="Paste any link: YouTube, Vimeo, Spotify, SoundCloud, MP4/WebM/MOV/MKV/HLS…"
                onKeyDown={(event) => event.key === 'Enter' && handleLoadMedia()}
              />
              <button type="button" className="btn-primary text-sm" onClick={handleLoadMedia}>
                Load for both
              </button>
            </div>
            {url.trim() && (
              <p className="text-[11px] text-white/50">
                {(() => {
                  const parsed = parseMediaUrl(url);
                  if (!parsed) return 'Not a link yet — paste a full http(s) URL.';
                  return parsed.supportsSync
                    ? `▶ ${parsed.siteName} · plays synced in the shared player`
                    : `↗ ${parsed.siteName} · opens together with a shared clock (this site has no embed)`;
                })()}
              </p>
            )}
            <p className="text-[11px] leading-relaxed text-white/40">
              Already have something you both own or a public stream? Drop the link and it plays in the
              shared player, synced to the second.
            </p>
            <div>
              <p className="mb-1.5 text-[10px] uppercase tracking-wider text-white/35">Official free episode channels — open one, copy a video link, paste it above</p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  ['Muse Asia · anime', 'https://www.youtube.com/results?search_query=muse+asia+full+episode+anime'],
                  ['Ani-One Asia · anime', 'https://www.youtube.com/results?search_query=ani-one+asia+full+episode'],
                  ['KBS World TV · K-drama', 'https://www.youtube.com/results?search_query=kbs+world+tv+drama+eng+sub'],
                  ['iQIYI · C-drama', 'https://www.youtube.com/results?search_query=iqiyi+official+drama+eng+sub'],
                  ['WeTV English · C-drama', 'https://www.youtube.com/results?search_query=wetv+english+drama'],
                  ['Blender Studio · open films', 'https://www.youtube.com/results?search_query=blender+studio+open+movie'],
                ].map(([label, href]) => (
                  <a key={label} href={href} target="_blank" rel="noreferrer" className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-white/65 transition hover:bg-white/10 hover:text-white/90">
                    {label} ↗
                  </a>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div
              onDragOver={(event) => { event.preventDefault(); setUploadDragging(true); }}
              onDragLeave={() => setUploadDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setUploadDragging(false);
                const file = event.dataTransfer.files?.[0];
                if (file) pickUpload(file);
              }}
              className={`rounded-2xl border-2 border-dashed p-5 text-center transition ${
                uploadDragging ? 'border-[#1d7aff]/70 bg-[#1d7aff]/10' : 'border-white/20 bg-black/20'
              }`}
            >
              <p className="text-3xl">📁</p>
              <p className="mt-1 text-sm font-semibold">Upload a movie, episode or song from this device</p>
              <p className="mx-auto mt-1 max-w-md text-[11px] leading-relaxed text-white/50">
                Works on Android (Files, Downloads or camera roll), iPhone, tablet and laptop — any device. The file is
                stored on your shared server, then opens on both of your screens at the same second.
              </p>
              <label className="btn-primary mt-3 inline-flex cursor-pointer items-center gap-2 px-4 py-2 text-sm">
                Choose file
                <input
                  type="file"
                  className="hidden"
                  accept="video/*,audio/*,.mp4,.m4v,.webm,.mov,.mkv,.avi,.mpg,.mpeg,.3gp,.ts,.mp3,.m4a,.wav,.flac,.ogg,.aac"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) pickUpload(file);
                    event.target.value = '';
                  }}
                />
              </label>
            </div>

            {uploadFile && (
              <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.04] p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-white/85">{uploadFile.name}</p>
                    <p className="text-[10px] text-white/40">
                      {(uploadFile.size / 1024 / 1024).toFixed(1)} MB · {uploadFile.type || 'video'}
                    </p>
                  </div>
                  {!uploading && (
                    <button
                      type="button"
                      className="flex-none text-[10px] text-white/45 hover:text-white/80"
                      onClick={() => { setUploadFile(null); setUploadError(''); setUploadProgress(0); }}
                    >
                      Remove
                    </button>
                  )}
                </div>
                <input
                  className="input w-full py-1.5 text-xs"
                  value={uploadTitle}
                  onChange={(event) => setUploadTitle(event.target.value)}
                  placeholder="Title both of you will see"
                  aria-label="Upload title"
                />
                {uploading ? (
                  <div>
                    <div className="h-2 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#ff2d55] to-[#1d7aff] transition-all"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[10px] text-white/50">
                      <span>Uploading… {uploadProgress}%</span>
                      <button type="button" className="text-white/60 hover:text-white" onClick={cancelUpload}>
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button type="button" className="btn-primary w-full py-2 text-sm" onClick={startUpload}>
                    Upload & watch together
                  </button>
                )}
              </div>
            )}

            {uploadError && (
              <p className="rounded-xl bg-[#ff9db0]/10 px-3 py-2 text-xs text-[#ffc2ce]" role="alert">
                {uploadError}
              </p>
            )}

            <p className="text-[11px] leading-relaxed text-white/35">
              Tip: movies already downloaded in Android&apos;s “Downloads” or “Files” app are perfect here. MP4/WebM
              decode smoothest in every browser; MKV/AVI may need a different player, so keep the original file as a
              fallback. Large films are fine — the transfer is streamed, not held in memory.
            </p>
          </div>
        )}

        {error && (
          <p className="mt-2 text-xs text-[#ff9db0]" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
