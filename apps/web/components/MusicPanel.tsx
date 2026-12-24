'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { parseMusicUrl } from '@luminova/engines';
import type { InteractionAction, MusicQueueItem, MusicState } from '@luminova/types';

interface SoundCloudWidget {
  bind: (event: string, callback: () => void) => void;
  play: () => void;
  pause: () => void;
  seekTo: (milliseconds: number) => void;
  getPosition: (callback: (milliseconds: number) => void) => void;
  getDuration: (callback: (milliseconds: number) => void) => void;
}

interface SoundCloudApi {
  Widget: {
    (frame: HTMLIFrameElement): SoundCloudWidget;
    Events: { READY: string; PLAY: string; PAUSE: string; FINISH: string };
  };
}

interface YouTubePlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  destroy: () => void;
}

interface YouTubeEvent {
  target: YouTubePlayer;
  data: number;
}

interface YouTubeApi {
  Player: new (
    element: HTMLElement,
    options: {
      videoId?: string;
      playerVars: Record<string, string | number>;
      events: {
        onReady: (event: YouTubeEvent) => void;
        onStateChange: (event: YouTubeEvent) => void;
        onError: (event: YouTubeEvent) => void;
      };
    },
  ) => YouTubePlayer;
  PlayerState: {
    ENDED: number;
    PAUSED: number;
    PLAYING: number;
  };
}

declare global {
  interface Window {
    SC?: SoundCloudApi;
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

/**
 * Safe YouTube reads. During a track switch the old iframe player is torn
 * down while effects from the previous track may still run; calling
 * getCurrentTime()/seekTo() on the dead player throws, and a throw inside an
 * effect trips the route error boundary ("a tiny wobble"). Never let a dying
 * player take the page down: failed reads return 0, failed commands no-op.
 */
function ytTime(player: YouTubePlayer | null | undefined): number {
  if (!player) return 0;
  try {
    const value = player.getCurrentTime();
    return Number.isFinite(value) ? Math.max(0, value) : 0;
  } catch {
    return 0;
  }
}

function ytDuration(player: YouTubePlayer | null | undefined): number {
  if (!player) return 0;
  try {
    const value = player.getDuration();
    return Number.isFinite(value) ? Math.max(0, value) : 0;
  } catch {
    return 0;
  }
}

function ytCall(player: YouTubePlayer | null | undefined, action: () => void): void {
  if (!player) return;
  try {
    action();
  } catch {
    /* player mid-teardown (track switch): the fresh player applies state */
  }
}

let soundCloudApiPromise: Promise<SoundCloudApi> | null = null;
let youtubeApiPromise: Promise<YouTubeApi> | null = null;

function loadYouTubeApi(): Promise<YouTubeApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (youtubeApiPromise) return youtubeApiPromise;

  youtubeApiPromise = new Promise<YouTubeApi>((resolve, reject) => {
    let script = document.querySelector<HTMLScriptElement>('script[data-youtube-iframe-api]');
    if (!script) {
      script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.dataset.youtubeIframeApi = 'true';
    }

    const previousReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previousReady?.();
      if (window.YT?.Player) resolve(window.YT);
      else reject(new Error('YouTube player API did not initialize.'));
    };
    script.addEventListener('error', () => reject(new Error('Could not load the YouTube player API.')), { once: true });
    if (!script.isConnected) document.head.append(script);
  }).catch((error: unknown) => {
    youtubeApiPromise = null;
    throw error;
  });

  return youtubeApiPromise as Promise<YouTubeApi>;
}

function YouTubePlayerView({
  videoId,
  playlistId,
  onReady,
  onStateChange,
  onError,
}: {
  videoId?: string;
  playlistId?: string;
  onReady: (player: YouTubePlayer) => void;
  onStateChange: (player: YouTubePlayer, state: number) => void;
  onError: (code: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const callbacksRef = useRef({ onReady, onStateChange, onError });

  useEffect(() => {
    callbacksRef.current = { onReady, onStateChange, onError };
  }, [onError, onReady, onStateChange]);

  useEffect(() => {
    let disposed = false;
    let player: YouTubePlayer | null = null;

    void loadYouTubeApi()
      .then((api) => {
        if (disposed || !containerRef.current) return;
        player = new api.Player(containerRef.current, {
          ...(videoId ? { videoId } : {}),
          playerVars: {
            playsinline: 1,
            controls: 1,
            rel: 0,
            origin: window.location.origin,
            ...(playlistId ? { listType: 'playlist', list: playlistId } : {}),
          },
          events: {
            onReady: (event) => {
              if (!disposed) callbacksRef.current.onReady(event.target);
            },
            onStateChange: (event) => {
              if (!disposed) callbacksRef.current.onStateChange(event.target, event.data);
            },
            onError: (event) => {
              if (!disposed) callbacksRef.current.onError(event.data);
            },
          },
        });
      })
      .catch((cause: unknown) => {
        if (!disposed) {
          callbacksRef.current.onError(-1);
          console.error('[music:youtube] Player setup failed:', cause);
        }
      });

    return () => {
      disposed = true;
      try {
        player?.destroy();
      } catch {
        /* player already torn down by a track switch */
      }
    };
  }, [videoId, playlistId]);

  return <div ref={containerRef} className="h-full w-full rounded-2xl" />;
}

function formatTime(total: number): string {
  const seconds = Math.max(0, Math.floor(total % 60));
  const minutes = Math.max(0, Math.floor(total / 60));
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

function loadSoundCloudApi(): Promise<SoundCloudApi> {
  if (window.SC) return Promise.resolve(window.SC);
  if (soundCloudApiPromise) return soundCloudApiPromise;

  soundCloudApiPromise = new Promise<SoundCloudApi>((resolve, reject) => {
    let script = document.querySelector<HTMLScriptElement>('script[data-soundcloud-widget]');
    if (!script) {
      script = document.createElement('script');
      script.src = 'https://w.soundcloud.com/player/api.js';
      script.async = true;
      script.dataset.soundcloudWidget = 'true';
      document.head.append(script);
    }

    script.addEventListener('load', () => {
      if (window.SC) resolve(window.SC);
      else reject(new Error('SoundCloud player API did not initialize.'));
    }, { once: true });
    script.addEventListener('error', () => reject(new Error('Could not load the SoundCloud player API.')), { once: true });
  }).catch((error: unknown) => {
    soundCloudApiPromise = null;
    throw error;
  });

  return soundCloudApiPromise as Promise<SoundCloudApi>;
}

function soundcloudEmbedUrl(url: string): string {
  return `https://w.soundcloud.com/player/?url=${encodeURIComponent(url)}&auto_play=false&visual=true`;
}

/** Spotify embed path, or null when the URL is not a usable Spotify link. */
function spotifyEmbedPath(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (!/(^|\.)spotify\.com$/i.test(parsed.hostname)) return null;
    return parsed.pathname.replace(/\/+$/, '') || null;
  } catch {
    return null;
  }
}

function canAnalyzeAudio(url: string): boolean {
  try {
    return new URL(url).origin === window.location.origin;
  } catch {
    return false;
  }
}

type DeezerTrack = {
  id: number;
  title: string;
  artist: { name: string };
  album: { title: string; cover_medium?: string };
  preview: string;
  duration: number;
  /** Whole song (Internet Archive / YouTube) instead of a 30s catalogue preview. */
  full?: boolean;
  /** YouTube video id, when the full song comes from YouTube. */
  youtubeId?: string;
  kind?: 'preview' | 'archive' | 'youtube';
};

type MusicSearchResult = {
  tracks: DeezerTrack[];
  source: 'deezer' | 'deezer-artist' | 'itunes' | 'archive' | 'youtube' | 'unknown';
  error?: string;
};

function queueItemFromTrack(track: DeezerTrack): MusicQueueItem {
  return {
    id: String(track.id),
    title: track.title,
    artist: track.artist?.name ?? 'Unknown artist',
    ...(track.album?.cover_medium ? { cover: track.album.cover_medium } : {}),
    preview: track.preview,
    ...(track.duration > 0 ? { duration: track.duration } : {}),
    ...(track.full || track.youtubeId ? { full: true } : {}),
    ...(track.youtubeId ? { youtubeId: track.youtubeId, kind: 'youtube' as const } : {}),
  };
}

const MUSIC_SHELVES = [
  // Modern romance artists (2023 → today)
  { id: 'howell', label: 'John Michael Howell', query: 'John Michael Howell' },
  { id: 'vaultboy', label: 'Vaultboy', query: 'Vaultboy' },
  { id: 'titiana', label: 'Titiana', query: 'Titiana' },
  { id: 'keshi', label: 'keshi', query: 'keshi' },
  { id: 'lauv', label: 'Lauv', query: 'Lauv' },
  { id: 'gracie', label: 'Gracie Abrams', query: 'Gracie Abrams' },
  { id: 'sabrina', label: 'Sabrina Carpenter', query: 'Sabrina Carpenter' },
  { id: 'd4vd', label: 'd4vd', query: 'd4vd' },
  { id: 'taylor', label: 'Taylor Swift', query: 'Taylor Swift' },
  { id: 'billie', label: 'Billie Eilish', query: 'Billie Eilish' },
  { id: 'olivia', label: 'Olivia Rodrigo', query: 'Olivia Rodrigo' },
  { id: 'sza', label: 'SZA', query: 'SZA' },
  { id: 'weeknd', label: 'The Weeknd', query: 'The Weeknd' },
  { id: 'ariana', label: 'Ariana Grande', query: 'Ariana Grande' },
  { id: 'bruno', label: 'Bruno Mars', query: 'Bruno Mars' },
  { id: 'bieber', label: 'Justin Bieber', query: 'Justin Bieber' },
  { id: 'laufey', label: 'Laufey', query: 'Laufey' },
  { id: 'pederelias', label: 'Peder Elias', query: 'Peder Elias' },
  { id: 'conangray', label: 'Conan Gray', query: 'Conan Gray' },
  { id: 'cas', label: 'Cigarettes After Sex', query: 'Cigarettes After Sex' },
  { id: 'khalid', label: 'Khalid', query: 'Khalid' },
  { id: 'troye', label: 'Troye Sivan', query: 'Troye Sivan' },
  { id: 'shawn', label: 'Shawn Mendes', query: 'Shawn Mendes' },
  { id: 'ed', label: 'Ed Sheeran', query: 'Ed Sheeran' },
  { id: 'charlie', label: 'Charlie Puth', query: 'Charlie Puth' },
  { id: 'tate', label: 'Tate McRae', query: 'Tate McRae' },
  { id: 'niki', label: 'NIKI', query: 'NIKI' },
  { id: 'zayn', label: 'Zayn', query: 'Zayn' },
  // K-pop & K-drama OSTs
  { id: 'bts', label: 'BTS', query: 'BTS' },
  { id: 'jungkook', label: 'Jung Kook', query: 'Jung Kook' },
  { id: 'newjeans', label: 'NewJeans', query: 'NewJeans' },
  { id: 'aespa', label: 'aespa', query: 'aespa' },
  { id: 'seventeen', label: 'SEVENTEEN', query: 'SEVENTEEN' },
  { id: 'straykids', label: 'Stray Kids', query: 'Stray Kids' },
  { id: 'twice', label: 'TWICE', query: 'TWICE' },
  { id: 'iu', label: 'IU', query: 'IU' },
  { id: 'kdrama', label: 'K-Drama OST', query: 'kdrama ost romance 2024 2025' },
  { id: 'kdrama2026', label: 'K-Drama OST 2025–26', query: 'korean drama ost 2025 2026' },
  // C-drama & Mandopop
  { id: 'cdrama', label: 'C-Drama OST', query: 'chinese drama ost romance 2024 2025' },
  { id: 'cdrama2026', label: 'C-Drama OST 2025–26', query: 'cdrama ost 2025 2026' },
  { id: 'mandopop', label: 'Mandopop love', query: 'mandopop love songs' },
  // Anime & J-pop
  { id: 'anime', label: 'Anime romance', query: 'anime romance soundtrack 2024 2025' },
  { id: 'animeost', label: 'Anime OST', query: 'anime ost opening ending 2024 2025' },
  { id: 'jpop', label: 'J-Pop & city pop', query: 'jpop city pop love songs' },
  // Dedicated modern & genre shelves
  { id: 'love', label: 'Love songs', query: 'love songs 2025' },
  { id: 'modern', label: '2024–26 hits', query: 'popular love songs 2024 2025 2026' },
  { id: 'rising', label: 'New romance 2025–26', query: 'new romantic songs 2025 2026' },
  { id: 'afrobeats', label: 'Afrobeats & Amapiano', query: 'afrobeats amapiano hits' },
  { id: 'kpop', label: 'K-Pop hits', query: 'kpop hits' },
  { id: 'bollywood', label: 'Bollywood', query: 'bollywood romantic hits' },
  { id: 'indianindie', label: 'Indian indie romance', query: 'indian indie love songs' },
  { id: 'latin', label: 'Latin & Reggaeton', query: 'latin reggaeton romantic hits' },
  { id: 'rnb', label: 'R&B & Soul', query: 'rnb love songs' },
  { id: 'gospel', label: 'Gospel & Worship', query: 'gospel worship songs' },
  { id: 'classical', label: 'Classical', query: 'classical romantic piano' },
  { id: 'indie', label: 'Indie & Bedroom Pop', query: 'indie bedroom pop love' },
  { id: 'country', label: 'Country', query: 'country love songs' },
  { id: 'hiphop', label: 'Hip-Hop & Rap', query: 'hip hop rnb love songs' },
  { id: 'edm', label: 'EDM & Dance', query: 'edm dance love songs' },
  { id: 'throwbacks', label: 'Throwbacks', query: '2000s 90s throwback love songs' },
] as const;

async function searchDeezer(query: string, source: 'preview' | 'full' = 'preview', limit = 12): Promise<MusicSearchResult> {
  const response = await fetch(
    `/api/music?q=${encodeURIComponent(query)}&limit=${limit}${source === 'full' ? '&source=youtube' : ''}`,
  );
  const data = (await response.json().catch(() => null)) as {
    ok?: boolean;
    tracks?: DeezerTrack[];
    source?: MusicSearchResult['source'];
    error?: string;
  } | null;
  if (!data) throw new Error('Music search failed');
  return {
    tracks: (data.tracks ?? []).filter((track) => track.preview),
    source: data.source ?? 'unknown',
    error: data.ok ? undefined : data.error,
  };
}

export interface SavedPlaylist {
  id: string;
  name: string;
  items: MusicQueueItem[];
  createdAt: number;
}

export function MusicPanel({
  state,
  onLoad,
  onSync,
  onAction,
  onLyrics,
  savedPlaylists = [],
  onSavedPlaylistsChange,
  compact = false,
}: {
  state: MusicState | null;
  userId: string;
  compact?: boolean;
  onLoad: (
    url: string,
    kind: MusicState['kind'],
    options?: {
      queue?: MusicQueueItem[];
      queueIndex?: number;
      playing?: boolean;
      autoplay?: boolean;
      repeat?: MusicState['repeat'];
      fromIndex?: number;
      fromUrl?: string;
      time?: number;
    },
  ) => void;
  onSync: (playing: boolean, time: number, autoplay?: boolean, url?: string, repeat?: MusicState['repeat']) => void;
  onAction: (action: InteractionAction) => void;
  /** Writes the shared lyrics pad (both partners see the same text). */
  onLyrics?: (lyrics: string) => void;
  /** Saved playlists shared with your partner (stored in the room, wave 71). */
  savedPlaylists?: SavedPlaylist[];
  onSavedPlaylistsChange?: (list: SavedPlaylist[]) => void;
}) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [localTime, setLocalTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [visualizerError, setVisualizerError] = useState('');
  const [shelf, setShelf] = useState<(typeof MUSIC_SHELVES)[number]['id']>('howell');
  const [musicSource, setMusicSource] = useState<'preview' | 'full'>('preview');
  const [shelfTracks, setShelfTracks] = useState<DeezerTrack[]>([]);
  const [shelfLoading, setShelfLoading] = useState(false);
  const [shelfNote, setShelfNote] = useState('');
  const [musicSearch, setMusicSearch] = useState('');
  const [selectedTrack, setSelectedTrack] = useState<{ id: string; title: string } | null>(null);
  const [savingPlaylist, setSavingPlaylist] = useState(false);
  const [playlistName, setPlaylistName] = useState('');
  const [karaokeOpen, setKaraokeOpen] = useState(false);
  const [karaokeLineIdx, setKaraokeLineIdx] = useState<number | null>(null);
  const [karaokeLevel, setKaraokeLevel] = useState(0);
  const karaokeStreamRef = useRef<MediaStream | null>(null);
  const karaokeCtxRef = useRef<AudioContext | null>(null);
  const karaokeTimerRef = useRef<number | null>(null);
  const [resolving, setResolving] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const musicSourceRef = useRef(musicSource);
  musicSourceRef.current = musicSource;
  // Resolved YouTube ids are cached per title/artist so a next-track switch
  // never waits on (or fails because of) a repeated lookup.
  const resolvedCacheRef = useRef<Map<string, string>>(new Map());
  // Guards against an endless auto-skip loop when several tracks fail in a row.
  const autoSkipRef = useRef({ at: 0, count: 0 });
  const [lyrics, setLyrics] = useState('');
  const lyricsEditingRef = useRef(false);
  const lyricsTimerRef = useRef<number | null>(null);
  const resolveTokenRef = useRef(0);
  const advanceRef = useRef<() => void>(() => {});
  const audioRef = useRef<HTMLAudioElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const soundcloudWidgetRef = useRef<SoundCloudWidget | null>(null);
  const youtubePlayerRef = useRef<YouTubePlayer | null>(null);
  const lastYouTubeCommandAtRef = useRef(0);
  const currentStateRef = useRef(state);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const frameAnimationRef = useRef(0);
  const appliedTrackRef = useRef('');

  const queue = state?.queue ?? [];
  const queueIndex = typeof state?.queueIndex === 'number' ? state.queueIndex : -1;
  const autoplay = state?.autoplay !== false;
  const repeat = state?.repeat ?? 'off';
  const repeatMeta =
    repeat === 'all'
      ? { icon: '🔁', label: 'Repeat all' }
      : repeat === 'one'
        ? { icon: '🔂', label: 'Repeat one' }
        : { icon: '🔁', label: 'Repeat off' };

  useEffect(() => {
    currentStateRef.current = state;
  }, [state]);

  // Every sync is tagged with the track it was measured on; the server ignores
  // a late heartbeat from the previous song after the queue advanced.
  const sync = useCallback((playing: boolean, time: number, autoplay?: boolean, repeat?: MusicState['repeat']) => {
    onSync(playing, time, autoplay, currentStateRef.current?.url, repeat);
  }, [onSync]);

  const cycleRepeat = useCallback(() => {
    const next = repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off';
    sync(playing, localTime, autoplay, next);
  }, [autoplay, localTime, playing, repeat, sync]);

  // Shared lyrics pad: the room's text only replaces the textarea while the
  // user is not typing in it (editing is tracked with focus/blur).
  useEffect(() => {
    if (!lyricsEditingRef.current) setLyrics(state?.lyrics ?? '');
  }, [state?.lyrics]);

  const changeLyrics = useCallback((value: string) => {
    setLyrics(value);
    if (lyricsTimerRef.current) window.clearTimeout(lyricsTimerRef.current);
    lyricsTimerRef.current = window.setTimeout(() => onLyrics?.(value), 700);
  }, [onLyrics]);

  useEffect(() => () => {
    if (lyricsTimerRef.current) window.clearTimeout(lyricsTimerRef.current);
  }, []);

  /** 🎤 Karaoke: teleprompter lines from the shared lyrics pad + mic meter. */
  const stopKaraokeMic = useCallback(() => {
    if (karaokeTimerRef.current) {
      window.clearInterval(karaokeTimerRef.current);
      karaokeTimerRef.current = null;
    }
    karaokeStreamRef.current?.getTracks().forEach((track) => track.stop());
    karaokeStreamRef.current = null;
    void karaokeCtxRef.current?.close().catch(() => undefined);
    karaokeCtxRef.current = null;
    setKaraokeLevel(0);
  }, []);

  const toggleKaraoke = useCallback(async () => {
    if (karaokeOpen) {
      setKaraokeOpen(false);
      setKaraokeLineIdx(null);
      stopKaraokeMic();
      return;
    }
    setKaraokeOpen(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('no mic');
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      karaokeStreamRef.current = stream;
      const ctx = new AudioContext();
      karaokeCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      void ctx.resume().catch(() => undefined);
      const data = new Uint8Array(analyser.frequencyBinCount);
      karaokeTimerRef.current = window.setInterval(() => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (const value of data) sum += value;
        setKaraokeLevel(Math.min(1, sum / Math.max(1, data.length) / 140));
      }, 120);
    } catch {
      setError('Karaoke still works without a mic — allow the microphone for the sing-along meter, or just follow the lyrics.');
    }
  }, [karaokeOpen, stopKaraokeMic]);

  useEffect(() => () => stopKaraokeMic(), [stopKaraokeMic]);

  const karaokeLines = useMemo(
    () => lyrics.split('\n').map((line) => line.trim()).filter(Boolean),
    [lyrics],
  );
  const karaokeAutoIdx =
    duration > 0 && karaokeLines.length
      ? Math.min(karaokeLines.length - 1, Math.max(0, Math.floor((localTime / duration) * karaokeLines.length)))
      : 0;
  const karaokeIdx = Math.min(
    Math.max(0, karaokeLineIdx ?? karaokeAutoIdx),
    Math.max(0, karaokeLines.length - 1),
  );

  const loadShelf = useCallback(async (query: string, limit = 24) => {
    setShelfLoading(true);
    setShelfNote('');
    try {
      const result = await searchDeezer(query, musicSource, limit);
      setShelfTracks(result.tracks);
      if (result.source === 'youtube' && musicSource === 'full') {
        setShelfNote('Full songs streamed from YouTube.');
      }
      if (result.tracks.length === 0) {
        setError(
          result.error
            ?? (musicSource === 'full'
              ? 'No full songs matched that search. Try the artist name, or paste a track link below.'
              : 'No 30-second previews matched that search. Try “Full songs” for complete tracks.'),
        );
      }
    } catch {
      setShelfTracks([]);
      setError('The music catalogue is unavailable right now. You can still paste a track link below.');
    } finally {
      setShelfLoading(false);
    }
  }, [musicSource]);

  useEffect(() => {
    const info = MUSIC_SHELVES.find((item) => item.id === shelf);
    if (info) void loadShelf(info.query);
  }, [loadShelf, shelf]);

  const launchAt = useCallback(async (
    list: MusicQueueItem[],
    index: number,
    options: { fromIndex?: number; fromUrl?: string; autoplay?: boolean; skipResolve?: boolean } = {},
  ) => {
    if (!list.length || index < 0 || index >= list.length) return;
    setError('');
    setAudioBlocked(false);
    setUrl('');
    setSelectedTrack({ id: list[index].id, title: list[index].title });
    const token = ++resolveTokenRef.current;
    let target = list[index];
    let youtubeId = target.youtubeId;
    const cacheKey = `${target.title}|||${target.artist}`;
    if (!youtubeId && !target.full && target.kind !== 'youtube') {
      youtubeId = resolvedCacheRef.current.get(cacheKey);
    }
    // Android fix: a 30-second preview starts immediately. Only the explicit
    // "Full songs" source (or a queue entry that is already a full song) pays
    // the cost of resolving a YouTube video first.
    const wantsFull =
      musicSourceRef.current === 'full' || target.full === true || target.kind === 'youtube' || Boolean(youtubeId);
    const needsResolve =
      wantsFull && !options.skipResolve && !youtubeId && !target.full && target.kind !== 'youtube';
    if (needsResolve) setResolving(true);
    try {
      if (needsResolve) {
        // A catalogue entry is only a 30s sample: fetch the full song from
        // YouTube first and fall back to the preview only if it has no match.
        try {
          const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
          const timeout = window.setTimeout(() => controller?.abort(), 6500);
          const params = new URLSearchParams({
            q: `${target.title} ${target.artist}`.trim(),
            resolve: '1',
            title: target.title,
            artist: target.artist,
            duration: String(target.duration || 0),
          });
          const response = await fetch(`/api/music?${params.toString()}`, controller ? { signal: controller.signal } : undefined);
          window.clearTimeout(timeout);
          const data = (await response.json().catch(() => null)) as { ok?: boolean; youtubeId?: string } | null;
          if (data?.ok && data.youtubeId) {
            youtubeId = data.youtubeId;
            resolvedCacheRef.current.set(cacheKey, data.youtubeId);
          }
        } catch {
          // Keep the 30s preview when YouTube cannot be reached.
        }
        if (token !== resolveTokenRef.current) return;
      }
      if (youtubeId) target = { ...target, youtubeId, kind: 'youtube', full: true };
      const nextQueue = list.map((item, itemIndex) => (itemIndex === index ? target : item));
      // Only claim an embed kind when the URL really is that service: a shelf
      // entry tagged spotify but carrying a direct MP3 used to render the audio
      // URL inside the Spotify iframe and crash the panel mid-play.
      const playKind: MusicState['kind'] = youtubeId
        ? 'youtube'
        : target.kind === 'soundcloud' && /soundcloud\.com/i.test(target.preview)
          ? 'soundcloud'
          : target.kind === 'spotify' && /open\.spotify\.com/i.test(target.preview)
            ? 'spotify'
            : 'audio';
      const playUrl = youtubeId ? `https://music.youtube.com/watch?v=${youtubeId}` : target.preview;
      onLoad(playUrl, playKind, {
        queue: nextQueue,
        queueIndex: index,
        playing: true,
        autoplay: options.autoplay !== false,
        repeat: currentStateRef.current?.repeat ?? 'off',
        ...(options.fromIndex !== undefined ? { fromIndex: options.fromIndex } : {}),
        ...(options.fromUrl ? { fromUrl: options.fromUrl } : {}),
      });
      if (youtubeId) setShelfNote('Playing the full song on YouTube together.');
      onAction('MUSIC_PLAY');
    } catch {
      // A failed switch must degrade to a message, never to the error page.
      if (token === resolveTokenRef.current) {
        setError('Could not switch to that song. Try again, or pick another title.');
      }
    } finally {
      if (token === resolveTokenRef.current) setResolving(false);
    }
  }, [onAction, onLoad]);

  const playDeezerTrack = useCallback((track: DeezerTrack) => {
    const item = queueItemFromTrack(track);
    const list = shelfTracks.length ? shelfTracks.map(queueItemFromTrack) : [item];
    let index = list.findIndex((candidate) => candidate.id === item.id);
    if (index < 0) {
      list.unshift(item);
      index = 0;
    }
    void launchAt(list, index, { autoplay: true });
  }, [launchAt, shelfTracks]);

  // ------------------------------------------------------------- playlists --
  const saveQueueAsPlaylist = useCallback(() => {
    if (!onSavedPlaylistsChange || !queue.length) return;
    const name = playlistName.trim() || '💖 Our playlist';
    const list = [
      ...savedPlaylists,
      {
        id: `pl-${Date.now().toString(36)}`,
        name: name.slice(0, 40),
        items: queue.slice(0, 100),
        createdAt: Date.now(),
      },
    ].slice(-20);
    onSavedPlaylistsChange(list);
    setSavingPlaylist(false);
    setPlaylistName('');
    setShelfNote(`Saved "${name}" with ${queue.length} songs 💾 — your partner can play it too.`);
    onAction('MUSIC_PLAY');
  }, [onAction, onSavedPlaylistsChange, playlistName, queue, savedPlaylists]);

  const addTrackToPlaylist = useCallback(
    (track: DeezerTrack) => {
      if (!onSavedPlaylistsChange) return;
      const item = queueItemFromTrack(track);
      const existing = savedPlaylists;
      const target = existing[existing.length - 1];
      const next = target
        ? existing.map((playlist, playlistIndex) =>
            playlistIndex === existing.length - 1
              ? { ...playlist, items: [...playlist.items, item].slice(0, 100) }
              : playlist,
          )
        : [{ id: `pl-${Date.now().toString(36)}`, name: '💖 Our playlist', items: [item], createdAt: Date.now() }];
      onSavedPlaylistsChange(next);
      setShelfNote(`Added "${track.title}" to "${target?.name ?? '💖 Our playlist'}" ➕`);
      onAction('TAP');
    },
    [onAction, onSavedPlaylistsChange, savedPlaylists],
  );

  const playSavedPlaylist = useCallback(
    (playlist: SavedPlaylist) => {
      if (playlist.items.length) void launchAt(playlist.items, 0, { autoplay: true });
    },
    [launchAt],
  );

  const deleteSavedPlaylist = useCallback(
    (id: string) => {
      onSavedPlaylistsChange?.(savedPlaylists.filter((playlist) => playlist.id !== id));
    },
    [onSavedPlaylistsChange, savedPlaylists],
  );

  const playQueueIndex = useCallback((nextIndex: number) => {
    const current = currentStateRef.current;
    const list = current?.queue ?? [];
    if (!current || !list.length) return;
    // Repeat-all wraps past the end back to the first song.
    const wrapped = nextIndex >= list.length && current.repeat === 'all' ? 0 : nextIndex;
    if (wrapped < 0 || wrapped >= list.length) return;
    const index = typeof current.queueIndex === 'number' ? current.queueIndex : -1;
    void launchAt(list, wrapped, {
      ...(index >= 0 ? { fromIndex: index, fromUrl: current.url } : {}),
      autoplay: current.autoplay !== false,
    });
  }, [launchAt]);

  /** Restart the current track from zero (repeat-one), syncing both players. */
  const restartTrack = useCallback(() => {
    const current = currentStateRef.current;
    if (!current) return;
    setLocalTime(0);
    setPlaying(true);
    if (current.kind === 'audio' && audioRef.current) {
      try {
        audioRef.current.currentTime = 0;
      } catch {
        /* metadata not ready */
      }
      void audioRef.current.play().catch(() => undefined);
    } else if (current.kind === 'youtube') {
      const player = youtubePlayerRef.current;
      if (player) {
        ytCall(player, () => player.seekTo(0, true));
        ytCall(player, () => player.playVideo());
      }
    } else if (current.kind === 'soundcloud') {
      try {
        soundcloudWidgetRef.current?.seekTo(0);
        soundcloudWidgetRef.current?.play();
      } catch {
        /* widget reloading */
      }
    }
    sync(true, 0);
  }, [sync]);

  // Called by whichever client hits the end of a track. Both may fire at the
  // same moment; the server accepts only the first load for `fromIndex` and
  // ignores the duplicate so the next song never restarts. A per-track cooldown
  // also swallows duplicate end events from the same player.
  const lastAdvanceRef = useRef<{ url: string; at: number }>({ url: '', at: 0 });
  const advanceQueue = useCallback(() => {
    const current = currentStateRef.current;
    if (!current) return;
    const last = lastAdvanceRef.current;
    if (last.url === current.url && Date.now() - last.at < 4000) return;
    lastAdvanceRef.current = { url: current.url, at: Date.now() };
    const mode = current.repeat ?? 'off';
    if (mode === 'one') {
      restartTrack();
      return;
    }
    const list = current.queue ?? [];
    const index = typeof current.queueIndex === 'number' ? current.queueIndex : -1;
    if (mode === 'all') {
      if (!list.length) {
        restartTrack();
        return;
      }
      const nextIndex = index + 1 < list.length ? index + 1 : 0;
      void launchAt(list, nextIndex, {
        fromIndex: index,
        fromUrl: current.url,
        autoplay: true,
      });
      return;
    }
    if (current.autoplay === false || index < 0 || index + 1 >= list.length) {
      sync(false, 0);
      return;
    }
    void launchAt(list, index + 1, {
      fromIndex: index,
      fromUrl: current.url,
      autoplay: true,
    });
  }, [launchAt, restartTrack, sync]);
  advanceRef.current = advanceQueue;

  const drawVisualizer = useCallback(() => {
    const canvas = canvasRef.current;
    const analyser = analyserRef.current;
    if (!canvas || !analyser) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    const data = new Uint8Array(analyser.frequencyBinCount);
    const draw = () => {
      frameAnimationRef.current = window.requestAnimationFrame(draw);
      analyser.getByteFrequencyData(data);
      const width = canvas.width;
      const height = canvas.height;
      context.clearRect(0, 0, width, height);
      const barWidth = Math.max(2, width / Math.max(1, data.length) * 2.4);
      for (let index = 0; index < data.length; index += 2) {
        const magnitude = data[index] / 255;
        const barHeight = magnitude * height;
        const x = index * barWidth;
        context.fillStyle = `rgba(255, ${80 + Math.floor(magnitude * 120)}, 240, ${0.25 + magnitude * 0.65})`;
        context.fillRect(x, height - barHeight, barWidth - 1, barHeight);
      }
    };
    draw();
  }, []);

  const setupVisualizer = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !state || state.kind !== 'audio' || !canAnalyzeAudio(state.url)) return;
    try {
      const AudioContextCtor = window.AudioContext
        ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextCtor) throw new Error('Web Audio is unavailable in this browser.');
      const context = contextRef.current ?? new AudioContextCtor();
      contextRef.current = context;
      if (!sourceRef.current) {
        const analyser = context.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.82;
        const source = context.createMediaElementSource(audio);
        source.connect(analyser);
        analyser.connect(context.destination);
        sourceRef.current = source;
        analyserRef.current = analyser;
      }
      if (context.state === 'suspended') void context.resume();
      setVisualizerError('');
      drawVisualizer();
    } catch (cause) {
      setVisualizerError(cause instanceof Error ? cause.message : 'Visualizer unavailable.');
    }
  }, [drawVisualizer, state]);

  const commandYouTube = useCallback((action: 'play' | 'pause' | 'seek', time = 0) => {
    const player = youtubePlayerRef.current;
    if (!player) return;
    lastYouTubeCommandAtRef.current = Date.now();
    if (action === 'play') ytCall(player, () => player.playVideo());
    else if (action === 'pause') ytCall(player, () => player.pauseVideo());
    else ytCall(player, () => player.seekTo(time, true));
  }, []);

  const handleYouTubeReady = useCallback((player: YouTubePlayer) => {
    youtubePlayerRef.current = player;
    const current = currentStateRef.current;
    if (current?.kind !== 'youtube') return;
    lastYouTubeCommandAtRef.current = Date.now();
    ytCall(player, () => player.seekTo(current.time, true));
    if (current.playing) ytCall(player, () => player.playVideo());
    else ytCall(player, () => player.pauseVideo());
  }, []);

  const handleYouTubeStateChange = useCallback((player: YouTubePlayer, nextState: number) => {
    const api = window.YT;
    if (!api) return;
    const currentTime = ytTime(player);
    setLocalTime(currentTime);
    setDuration(ytDuration(player));

    if (nextState === api.PlayerState.ENDED) {
      setPlaying(false);
      setLocalTime(0);
      // Either partner may reach the end first (or both at once); the shared
      // queue advances and the server ignores a duplicate advance.
      advanceRef.current();
      return;
    }

    const nextPlaying = nextState === api.PlayerState.PLAYING;
    if (nextState !== api.PlayerState.PLAYING && nextState !== api.PlayerState.PAUSED) return;
    setPlaying(nextPlaying);
    if (Date.now() - lastYouTubeCommandAtRef.current > 1500) {
      sync(nextPlaying, currentTime);
    }
  }, [sync]);

  // When a track cannot be played (YouTube embedding disabled, region lock,
  // broken audio link), skip to the next song by itself instead of stopping on
  // an error and making both partners press play again.
  const tryAutoSkip = useCallback((reason: string, force = false): boolean => {
    const current = currentStateRef.current;
    if (!current) return false;
    const list = current.queue ?? [];
    const index = typeof current.queueIndex === 'number' ? current.queueIndex : -1;
    const hasNext = index >= 0 && (index + 1 < list.length || (current.repeat === 'all' && list.length > 0));
    if (!hasNext) return false;
    const now = Date.now();
    if (!force && now - autoSkipRef.current.at < 1500) return true;
    if (autoSkipRef.current.count >= 6) {
      setError('Several songs could not be played in a row — pick another row or press play.');
      return false;
    }
    autoSkipRef.current = { at: now, count: autoSkipRef.current.count + 1 };
    const nextIndex = index + 1 < list.length ? index + 1 : 0;
    setError('');
    setShelfNote(`⏭ ${reason} — playing the next song: ${list[nextIndex]?.title ?? 'next'}`);
    void launchAt(list, nextIndex, { fromIndex: index, fromUrl: current.url, autoplay: true });
    return true;
  }, [launchAt]);

  const handleYouTubeError = useCallback((code: number) => {
    // 2/5 = bad request/html5 issue, 100 = removed, 101/150 = owner disabled embedding.
    const current = currentStateRef.current;
    const list = current?.queue ?? [];
    const index = typeof current?.queueIndex === 'number' ? current.queueIndex : -1;
    const item = index >= 0 ? list[index] : null;
    // If this queue row still carries a real 30-second audio preview, play it
    // instead of failing: Android users then at least hear the song together.
    if (item && item.preview && !/youtube\.com|youtu\.be/i.test(item.preview)) {
      setShelfNote(`YouTube blocked "${item.title}" here — playing its 30s preview instead.`);
      onLoad(item.preview, 'audio', {
        queue: list,
        queueIndex: index,
        playing: true,
        autoplay: current?.autoplay !== false,
        repeat: current?.repeat ?? 'off',
        fromIndex: index,
        fromUrl: current?.url,
      });
      return;
    }
    if ([2, 5, 100, 101, 150].includes(code) && tryAutoSkip('That video cannot be embedded')) return;
    setError(`YouTube could not play this track (error ${code}). Tap ⏭ next, or pick another song or the 30s preview shelf.`);
  }, [onLoad, tryAutoSkip]);

  useEffect(() => {
    if (!state) return;
    setLocalTime(state.time);
    setPlaying(state.playing);
    const trackKey = `${state.kind}:${state.url}`;
    const firstUpdateForTrack = appliedTrackRef.current !== trackKey;
    appliedTrackRef.current = trackKey;
    if (firstUpdateForTrack) {
      setDuration(0);
      // A fresh track arrived: clear the last track's error and reset the
      // auto-skip storm guard.
      setError('');
      autoSkipRef.current.count = 0;
    }
    if (state.kind === 'audio') {
      const audio = audioRef.current;
      if (!audio) return;
      // Only correct real drift: seeking on every late frame makes playback stutter.
      if (firstUpdateForTrack || Math.abs(audio.currentTime - state.time) > 1.5) {
        try {
          audio.currentTime = state.time;
        } catch {
          // Metadata is not ready yet; the element starts at zero anyway.
        }
      }
      if (state.playing) {
        if (audio.paused) {
          void audio.play().then(() => setAudioBlocked(false)).catch((cause: unknown) => {
            const blocked =
              typeof DOMException !== 'undefined' &&
              cause instanceof DOMException &&
              (cause.name === 'NotAllowedError' || cause.name === 'AbortError');
            if (blocked) {
              // Android WebView blocks programmatic playback after a socket
              // broadcast. Keep the song queued and show an explicit tap button.
              setAudioBlocked(true);
              setError('Tap the red play button to start the song on this device — Android asks for one tap first.');
              return;
            }
            setPlaying(false);
            if (!tryAutoSkip('This audio source could not be played')) {
              setError('This audio source could not be played in your browser.');
            }
          });
        }
      } else if (!audio.paused) {
        audio.pause();
      }
    } else if (state.kind === 'youtube') {
      const player = youtubePlayerRef.current;
      if (!player) return;
      const local = ytTime(player);
      if (firstUpdateForTrack || Math.abs(local - state.time) > 1.5) {
        commandYouTube('seek', state.time);
      }
      commandYouTube(state.playing ? 'play' : 'pause');
    } else if (state.kind === 'soundcloud' && soundcloudWidgetRef.current) {
      // A widget from the previous track can throw while its iframe reloads.
      try {
        soundcloudWidgetRef.current.seekTo(state.time * 1000);
        if (state.playing) soundcloudWidgetRef.current.play();
        else soundcloudWidgetRef.current.pause();
      } catch {
        /* track just switched; the fresh widget applies state on READY */
      }
    }
  }, [commandYouTube, state, tryAutoSkip]);

  // If Android held the first autoplay, the very next tap anywhere in the panel
  // resumes the same audio element (a real user gesture is all it needs).
  useEffect(() => {
    if (!audioBlocked) return;
    const retry = () => {
      const audio = audioRef.current;
      if (!audio) return;
      void audio.play().then(() => {
        setAudioBlocked(false);
        setError('');
      }).catch(() => undefined);
    };
    window.addEventListener('pointerdown', retry, { once: true });
    return () => window.removeEventListener('pointerdown', retry);
  }, [audioBlocked]);

  useEffect(() => {
    if (state?.kind !== 'soundcloud') return;
    let active = true;
    soundcloudWidgetRef.current = null;
    void loadSoundCloudApi().then((api) => {
      const frame = frameRef.current;
      if (!active || !frame) return;
      const widget = api.Widget(frame);
      soundcloudWidgetRef.current = widget;
      widget.bind(api.Widget.Events.READY, () => {
        if (!active) return;
        const current = currentStateRef.current;
        if (current?.kind !== 'soundcloud') return;
        widget.getDuration((milliseconds) => {
          if (active) setDuration(milliseconds / 1000);
        });
        widget.seekTo(current.time * 1000);
        if (current.playing) widget.play();
        else widget.pause();
      });
      widget.bind(api.Widget.Events.PLAY, () => { if (active) setPlaying(true); });
      widget.bind(api.Widget.Events.PAUSE, () => { if (active) setPlaying(false); });
      widget.bind(api.Widget.Events.FINISH, () => {
        if (!active) return;
        setPlaying(false);
        setLocalTime(0);
        advanceRef.current();
      });
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'SoundCloud playback is unavailable.');
    });
    return () => {
      active = false;
      soundcloudWidgetRef.current = null;
    };
  }, [state?.kind, state?.url]);

  useEffect(() => {
    if (state?.kind !== 'audio') return;
    if (!canAnalyzeAudio(state.url)) {
      setVisualizerError('External audio plays normally; its host does not expose waveform data to this app.');
    } else {
      setupVisualizer();
    }
    return () => {
      window.cancelAnimationFrame(frameAnimationRef.current);
      sourceRef.current?.disconnect();
      analyserRef.current?.disconnect();
      sourceRef.current = null;
      analyserRef.current = null;
    };
  }, [setupVisualizer, state?.kind, state?.url]);

  useEffect(() => {
    const activeKind = state?.kind;
    if (!playing || !activeKind) return;
    // Position heartbeats every few seconds from both partners: either side
    // keeps the shared timeline fresh, and a late frame never restarts a song
    // because drift under 1.5s is ignored. 2s cadence keeps both players
    // within a beat of each other without flooding the socket.
    const timer = window.setInterval(() => {
      const current = currentStateRef.current;
      if (!current || !current.playing) return;
      if (current.kind === 'audio') {
        const audio = audioRef.current;
        if (!audio || audio.paused) return;
        sync(true, audio.currentTime);
      } else if (current.kind === 'youtube') {
        const player = youtubePlayerRef.current;
        if (!player) return;
        const time = ytTime(player);
        setLocalTime(time);
        setDuration(ytDuration(player));
        sync(true, time);
      } else if (current.kind === 'soundcloud') {
        const widget = soundcloudWidgetRef.current;
        if (!widget) return;
        // A widget whose iframe is reloading (track switch) throws here; a
        // heartbeat must never take the page down with it.
        try {
          widget.getPosition((milliseconds) => {
            if (!Number.isFinite(milliseconds)) return;
            const seconds = milliseconds / 1000;
            setLocalTime(seconds);
            sync(true, seconds);
          });
          widget.getDuration((milliseconds) => setDuration(milliseconds / 1000));
        } catch {
          /* widget mid-switch; the fresh widget resumes heartbeats */
        }
      }
    }, 2000);
    return () => window.clearInterval(timer);
  }, [sync, playing, state?.kind]);

  const load = useCallback(() => {
    const trimmed = url.trim();
    if (!trimmed) {
      setError('Paste a YouTube Music/video, SoundCloud track, or direct audio link.');
      return;
    }
    const parsed = parseMusicUrl(trimmed);
    if (!parsed) {
      setError('Use a YouTube Music/video track, public SoundCloud track, or secure direct audio file.');
      return;
    }
    setError('');
    setSelectedTrack(null);
    onLoad(parsed.url, parsed.kind);
    setUrl('');
  }, [url, onLoad]);

  const toggle = useCallback(() => {
    const next = !playing;
    setPlaying(next);
    setAudioBlocked(false);
    setError('');
    if (state?.kind === 'audio') {
      if (next) {
        if (canAnalyzeAudio(state.url)) setupVisualizer();
        void audioRef.current?.play().then(() => setAudioBlocked(false)).catch((cause: unknown) => {
          const blocked =
            typeof DOMException !== 'undefined' &&
            cause instanceof DOMException &&
            (cause.name === 'NotAllowedError' || cause.name === 'AbortError');
          if (blocked) {
            setAudioBlocked(true);
            setError('Android still needs one direct tap on the play button to start audio.');
            return;
          }
          setPlaying(false);
          setError('This audio source could not be played in your browser.');
        });
      } else {
        audioRef.current?.pause();
      }
    } else if (state?.kind === 'youtube') {
      commandYouTube(next ? 'play' : 'pause');
    } else if (state?.kind === 'soundcloud') {
      try {
        if (next) soundcloudWidgetRef.current?.play();
        else soundcloudWidgetRef.current?.pause();
      } catch {
        /* widget reloading after a switch */
      }
    }
    sync(next, localTime);
    onAction('MUSIC_PLAY');
  }, [commandYouTube, localTime, sync, onAction, playing, setupVisualizer, state]);

  const seek = useCallback((seconds: number) => {
    const next = Math.max(0, localTime + seconds);
    setLocalTime(next);
    if (state?.kind === 'audio' && audioRef.current) audioRef.current.currentTime = next;
    else if (state?.kind === 'youtube') commandYouTube('seek', next);
    else if (state?.kind === 'soundcloud') {
      try {
        soundcloudWidgetRef.current?.seekTo(next * 1000);
      } catch {
        /* widget reloading after a switch */
      }
    }
    sync(playing, next);
  }, [commandYouTube, localTime, sync, playing, state]);

  const parsedTrack = state ? parseMusicUrl(state.url) : null;
  const spotifyPath = state?.kind === 'spotify' ? spotifyEmbedPath(state.url) : null;

  const lyricsPad = onLyrics ? (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-1.5">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-white/45">
        ✍️ Our lyrics {lyrics ? <span className="font-normal normal-case text-white/30">· {lyrics.length}/4000</span> : null}
      </p>
      <textarea
        className="input mt-1.5 min-h-[76px] w-full resize-y py-1.5 text-xs leading-relaxed"
        value={lyrics}
        maxLength={4000}
        onChange={(event) => changeLyrics(event.target.value)}
        onFocus={() => {
          lyricsEditingRef.current = true;
        }}
        onBlur={() => {
          lyricsEditingRef.current = false;
          onLyrics?.(lyrics);
        }}
        placeholder="Write a line, then your partner adds the next one…"
        aria-label="Lyrics you are writing together"
      />
      <p className="mt-1 text-[9px] text-white/35">Shared live with your partner while this music session is open.</p>
    </div>
  ) : null;

  if (compact) {
    const current = queueIndex >= 0 ? queue[queueIndex] : null;
    const nowTitle = current?.title ?? selectedTrack?.title ?? (parsedTrack ? 'Shared track' : 'Pick a song for the call');
    const nowSubtitle =
      current?.artist
      ?? (state ? (state.kind === 'youtube' ? 'YouTube' : state.kind === 'soundcloud' ? 'SoundCloud' : 'Shared audio') : 'Both of you hear the same music in sync');
    const shelfQuery = MUSIC_SHELVES.find((item) => item.id === shelf)?.query ?? 'love songs';
    return (
      <div className="flex flex-col gap-2.5 text-white">
        <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-black/45">
          <div
            className={
              state?.kind === 'youtube' || state?.kind === 'spotify' || state?.kind === 'soundcloud'
                ? 'relative h-32 w-full'
                : 'relative h-16 w-full'
            }
          >
            {state?.kind === 'audio' ? (
              <>
                <canvas ref={canvasRef} className="absolute inset-0 h-full w-full opacity-75" />
                <audio
                  key={state.url}
                  ref={audioRef}
                  src={state.url}
                  onLoadedMetadata={(event) => setDuration(event.currentTarget.duration || 0)}
                  onTimeUpdate={(event) => setLocalTime(event.currentTarget.currentTime)}
                  onError={() => {
                    if (!tryAutoSkip('That audio link could not be played')) {
                      setError('This audio source could not be played in your browser.');
                    }
                  }}
                  onEnded={() => {
                    setPlaying(false);
                    advanceRef.current();
                  }}
                />
              </>
            ) : state?.kind === 'spotify' && spotifyPath ? (
              <iframe
                src={`https://open.spotify.com/embed${spotifyPath}?utm_source=luminova-love&theme=0`}
                className="h-full w-full rounded-2xl"
                allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                loading="lazy"
                title="Spotify shared music"
              />
            ) : state?.kind === 'soundcloud' ? (
              <iframe
                ref={frameRef}
                src={soundcloudEmbedUrl(state.url)}
                className="h-full w-full rounded-2xl"
                allow="autoplay"
                title="SoundCloud shared music"
              />
            ) : parsedTrack && (parsedTrack.youtubeVideoId || parsedTrack.youtubePlaylistId) ? (
              <YouTubePlayerView
                key={parsedTrack.youtubeVideoId ?? parsedTrack.youtubePlaylistId}
                videoId={parsedTrack.youtubeVideoId}
                playlistId={parsedTrack.youtubePlaylistId}
                onReady={handleYouTubeReady}
                onStateChange={handleYouTubeStateChange}
                onError={handleYouTubeError}
              />
            ) : (
              <div className="grid h-full place-items-center text-sm text-white/45">🎵 In-call shared music</div>
            )}
          </div>
          <div className="flex items-center gap-2 px-2.5 py-2">
            {state ? (
              <>
                <button onClick={toggle} aria-label={playing ? 'Pause music' : 'Play music'} className="text-xl" title={playing ? 'Pause for both' : 'Play for both'}>
                  {playing ? '⏸' : '▶️'}
                </button>
                {queueIndex > 0 && (
                  <button onClick={() => playQueueIndex(queueIndex - 1)} aria-label="Previous song" title="Previous song in queue">⏮</button>
                )}
                <button onClick={() => seek(-10)} aria-label="Back 10 seconds" title="Back 10 seconds">⏪</button>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-semibold leading-tight">{nowTitle}</p>
                  <p className="truncate text-[10px] text-white/45">{nowSubtitle}</p>
                  <div className="mt-1 h-1 rounded-full bg-white/15" aria-label="Playback position">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-love to-rose"
                      style={{ width: `${duration > 0 ? Math.min(100, (localTime / duration) * 100) : 0}%` }}
                    />
                  </div>
                </div>
                <span className="shrink-0 font-mono text-[10px] text-white/55">{formatTime(localTime)}/{formatTime(duration)}</span>
                <button onClick={() => seek(10)} aria-label="Forward 10 seconds" title="Forward 10 seconds">⏩</button>
                {(queueIndex < queue.length - 1 || repeat === 'all') && queueIndex >= 0 && (
                  <button onClick={() => playQueueIndex(queueIndex + 1)} aria-label="Next song" title={repeat === 'all' ? 'Next song (wraps to the first with repeat all)' : 'Next song in queue'}>⏭</button>
                )}
              </>
            ) : (
              <p className="text-xs text-white/55">Pick a song below — both of you hear it in the call.</p>
            )}
          </div>
        </div>

        {queue.length > 0 && queueIndex >= 0 && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-2 py-1.5">
            <span className="rounded-full bg-emerald-400/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-200">
              {queueIndex + 1}/{queue.length}
            </span>
            <button
              type="button"
              onClick={() => sync(playing, localTime, !autoplay)}
              aria-pressed={autoplay}
              title="Automatically play the next song in this list when one ends"
              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${
                autoplay
                  ? 'border-emerald-300/40 bg-emerald-400/15 text-emerald-100'
                  : 'border-white/15 bg-white/5 text-white/50 hover:text-white/80'
              }`}
            >
              Autoplay {autoplay ? 'on' : 'off'}
            </button>
            <button
              type="button"
              onClick={cycleRepeat}
              aria-pressed={repeat !== 'off'}
              title="Repeat mode (shared): off → repeat all → repeat this song"
              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${
                repeat === 'one'
                  ? 'border-fuchsia-300/50 bg-fuchsia-400/15 text-fuchsia-100'
                  : repeat === 'all'
                    ? 'border-emerald-300/40 bg-emerald-400/15 text-emerald-100'
                    : 'border-white/15 bg-white/5 text-white/50 hover:text-white/80'
              }`}
            >
              {repeatMeta.icon} {repeatMeta.label}
            </button>
            {queue.slice(queueIndex + 1, queueIndex + 4).map((item, offset) => (
              <button
                key={`${item.id}-${offset}`}
                type="button"
                onClick={() => playQueueIndex(queueIndex + 1 + offset)}
                className="max-w-[130px] truncate rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-white/70 transition hover:border-white/25 hover:text-white"
                title={`Play ${item.title} — ${item.artist}`}
              >
                ▶ {item.title}
              </button>
            ))}
            {queue.length - queueIndex - 1 > 3 && (
              <span className="text-[10px] text-white/40">+{queue.length - queueIndex - 4} more</span>
            )}
          </div>
        )}

        {lyricsPad}

        <div className="flex gap-1.5">
          <input
            className="input h-8 min-w-0 flex-1 py-1 text-xs"
            value={musicSearch}
            onChange={(event) => setMusicSearch(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter' && musicSearch.trim()) void loadShelf(musicSearch.trim(), 48); }}
            placeholder="Search songs or an artist…"
            aria-label="Search love songs"
          />
          <button type="button" className="btn-primary px-2.5 py-1 text-xs" onClick={() => musicSearch.trim() && void loadShelf(musicSearch.trim(), 48)}>
            Search
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['preview', '30s previews'],
              ['full', 'Full songs'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMusicSource(id)}
              className={`rounded-full px-2.5 py-1 text-[10px] font-semibold transition ${
                musicSource === id ? 'bg-[#1d7aff]/30 text-white' : 'bg-white/5 text-white/55 hover:bg-white/10'
              }`}
            >
              {label}
            </button>
          ))}
          <span className="text-[9px] text-white/35">
            {musicSource === 'full' ? 'complete songs on YouTube' : 'samples · full song fetched from YouTube on play'}
          </span>
        </div>

        <div className="scroll-thin flex gap-1 overflow-x-auto pb-1">
          {MUSIC_SHELVES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setShelf(item.id)}
              className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold transition ${
                shelf === item.id ? 'bg-white/20 text-white' : 'bg-white/5 text-white/55 hover:bg-white/10'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {shelfLoading ? (
          <p className="py-4 text-center text-xs text-white/50">Finding songs…</p>
        ) : shelfTracks.length ? (
          <>
            {(shelfNote || resolving) && (
              <p className="text-[10px] text-emerald-200/80" role="status">
                {resolving ? 'Finding the full song on YouTube…' : shelfNote}
              </p>
            )}
            <div className="scroll-thin flex gap-2 overflow-x-auto pb-1">
              {shelfTracks.map((track) => (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => playDeezerTrack(track)}
                  className={`group w-24 shrink-0 overflow-hidden rounded-xl border text-left transition hover:border-white/30 hover:bg-white/10 ${
                    selectedTrack?.id === String(track.id)
                      ? 'border-[#1d7aff]/60 bg-[#1d7aff]/10'
                      : 'border-white/10 bg-white/[0.04]'
                  }`}
                  aria-label={`Play ${track.full ? 'full song' : 'preview'} ${track.title} by ${track.artist.name} together`}
                >
                  <div className="aspect-square bg-[#081d40]">
                    {track.album.cover_medium ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={track.album.cover_medium} alt="" loading="lazy" className="h-full w-full object-cover transition group-hover:scale-105" />
                    ) : (
                      <div className="grid h-full w-full place-items-center text-2xl">🎵</div>
                    )}
                  </div>
                  <div className="p-1.5">
                    <p className="line-clamp-2 text-[10px] font-semibold leading-snug text-white/90">{track.title}</p>
                    <p className="mt-0.5 truncate text-[9px] text-white/45">{track.artist.name}</p>
                  </div>
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-2">
            <p className="text-[11px] text-white/50">No tracks loaded for this shelf yet.</p>
            <button type="button" onClick={() => void loadShelf(shelfQuery, 48)} className="btn-ghost px-2.5 py-1 text-[10px]">
              Load shelf
            </button>
          </div>
        )}

        <details className="rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-1.5">
          <summary className="cursor-pointer text-[10px] font-semibold uppercase tracking-wider text-white/45">Paste a song link</summary>
          <div className="mt-2 flex gap-1.5">
            <input
              className="input h-8 min-w-0 flex-1 py-1 text-xs"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && load()}
              placeholder="YouTube Music, Spotify, SoundCloud, or audio URL"
              aria-label="Music track URL"
            />
            <button className="btn-primary px-2.5 py-1 text-xs" onClick={load}>Play</button>
          </div>
        </details>

        {error && <p className="text-[11px] text-[#ff9db0]" role="alert">{error}</p>}
        {visualizerError && <p className="text-[10px] text-white/40" role="status">{visualizerError}</p>}
      </div>
    );
  }

  const currentQueueItem = queueIndex >= 0 ? queue[queueIndex] : null;
  const nowTitle =
    currentQueueItem?.title ??
    selectedTrack?.title ??
    (parsedTrack ? 'Shared track' : 'Choose a song for the two of you');
  const nowSubtitle =
    currentQueueItem?.artist ??
    (state
      ? state.kind === 'youtube'
        ? 'YouTube'
        : state.kind === 'soundcloud'
          ? 'SoundCloud'
          : state.kind === 'spotify'
            ? 'Spotify'
            : 'Shared audio'
      : 'Both of you hear the same music in sync');
  const nowCover =
    currentQueueItem?.cover ??
    (selectedTrack
      ? shelfTracks.find((track) => String(track.id) === selectedTrack.id)?.album.cover_medium
      : undefined);
  const shelfQuery = MUSIC_SHELVES.find((item) => item.id === shelf)?.query ?? 'love songs';
  const hasNext =
    queueIndex >= 0 && (queueIndex + 1 < queue.length || (repeat === 'all' && queue.length > 0));
  const externalUrl = state?.url && /^https?:/i.test(state.url) ? state.url : null;
  const sourceLabel =
    state?.kind === 'youtube'
      ? 'YouTube Music'
      : state?.kind === 'spotify'
        ? 'Spotify'
        : state?.kind === 'soundcloud'
          ? 'SoundCloud'
          : 'source';

  return (
    <div className="music-studio flex flex-col gap-4 text-white">
      {/* Header + search (sketch: Listen Together) */}
      <section className="music-hero p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-white/55">Waves · music room</p>
            <h2 className="mt-1 font-heading text-2xl font-bold sm:text-3xl">Listen Together</h2>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-white/65">
              Search a song, pick a shelf and both of you hear the same track at the same moment.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={`pill-chip ${karaokeOpen ? 'pill-chip-active' : ''}`}
              onClick={() => void toggleKaraoke()}
              aria-pressed={karaokeOpen}
              title="Karaoke teleprompter from your shared lyrics + live mic meter"
            >
              🎤 {karaokeOpen ? 'Stop karaoke' : 'Karaoke mode'}
            </button>
          </div>
        </div>

        <form
          className="music-search mt-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (musicSearch.trim()) void loadShelf(musicSearch.trim(), 48);
          }}
        >
          <span aria-hidden="true">🔍</span>
          <input
            value={musicSearch}
            onChange={(event) => setMusicSearch(event.target.value)}
            placeholder="Search songs, artists, OSTs…"
            aria-label="Search songs or an artist"
          />
          <button type="submit">Search</button>
        </form>

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {(
            [
              ['preview', '⚡ 30s previews'],
              ['full', '🎧 Full songs'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMusicSource(id)}
              className={`pill-chip ${musicSource === id ? 'pill-chip-active' : ''}`}
              aria-pressed={musicSource === id}
            >
              {label}
            </button>
          ))}
          <span className="text-[10px] text-white/50">
            {musicSource === 'full'
              ? 'Complete songs — YouTube first, open archive fallback'
              : 'Instant samples — full song fetched from YouTube when available'}
          </span>
        </div>
      </section>

      {/* Now playing hero */}
      <section className="music-now-card p-4 sm:p-5" aria-label="Now playing">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl border border-white/15 bg-[#081d40] sm:h-28 sm:w-28">
            {nowCover ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={nowCover} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className="grid h-full w-full place-items-center text-4xl" aria-hidden="true">🎵</div>
            )}
            {playing && (
              <span className="absolute bottom-1.5 left-1.5 rounded-full bg-[#ff2d55] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
                Live
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="section-eyebrow">{state ? 'Now playing together' : 'Ready when you are'}</p>
            <h3 className="mt-1 truncate font-heading text-xl font-bold sm:text-2xl">{nowTitle}</h3>
            <p className="truncate text-xs text-white/60">{nowSubtitle}</p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="grid h-9 w-9 place-items-center rounded-full border border-white/20 bg-white/10 text-sm transition hover:bg-white/20 active:scale-90 disabled:opacity-35"
                onClick={() => playQueueIndex(queueIndex - 1)}
                disabled={queueIndex <= 0}
                aria-label="Previous song"
              >
                ⏮
              </button>
              <button
                type="button"
                className="music-play-btn"
                onClick={toggle}
                disabled={!state && queue.length === 0}
                aria-label={playing ? 'Pause music' : 'Play music'}
                title={state ? (playing ? 'Pause for both' : 'Play for both') : 'Pick a song below'}
              >
                {playing ? '⏸' : '▶'}
              </button>
              <button
                type="button"
                className="grid h-9 w-9 place-items-center rounded-full border border-white/20 bg-white/10 text-sm transition hover:bg-white/20 active:scale-90 disabled:opacity-35"
                onClick={() => playQueueIndex(queueIndex + 1)}
                disabled={!hasNext}
                aria-label="Next song"
                title="Next song"
              >
                ⏭
              </button>
              <button
                type="button"
                className={`pill-chip ${autoplay ? 'pill-chip-active' : ''}`}
                onClick={() => sync(playing, localTime, !autoplay)}
                aria-pressed={autoplay}
                title="Automatically play the next song in this list when one ends"
              >
                Autoplay {autoplay ? 'on' : 'off'}
              </button>
              <button
                type="button"
                className={`pill-chip ${repeat !== 'off' ? 'pill-chip-active' : ''}`}
                onClick={cycleRepeat}
                aria-pressed={repeat !== 'off'}
                title="Repeat mode (shared): off → repeat all → repeat this song"
              >
                {repeatMeta.icon} {repeatMeta.label}
              </button>
            </div>
          </div>
          {state && (
            <div className="flex w-full flex-col gap-1.5 sm:w-52">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-semibold transition hover:bg-white/20 active:scale-95"
                  onClick={() => seek(-10)}
                >
                  ↺ 10s
                </button>
                <button
                  type="button"
                  className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-semibold transition hover:bg-white/20 active:scale-95"
                  onClick={() => seek(10)}
                >
                  10s ↻
                </button>
              </div>
              {externalUrl && (
                <a
                  className="rounded-full px-3 py-1.5 text-center text-[11px] font-bold text-white transition active:scale-95"
                  style={{ background: 'linear-gradient(135deg,#1d7aff,#1e40af)' }}
                  href={externalUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open in {sourceLabel} ↗
                </a>
              )}
            </div>
          )}
        </div>

        {state ? (
          <div className="mt-3 rounded-2xl border border-white/10 bg-black/25 p-2.5">
            <div className="relative w-full overflow-hidden rounded-2xl bg-[#071c3f]">
              {state.kind === 'audio' ? (
                <>
                  <canvas ref={canvasRef} className="absolute inset-0 h-full w-full opacity-70" />
                  <audio
                    key={state.url}
                    ref={audioRef}
                    src={state.url}
                    onLoadedMetadata={(event) => setDuration(event.currentTarget.duration || 0)}
                    onTimeUpdate={(event) => setLocalTime(event.currentTarget.currentTime)}
                    onError={() => {
                      if (!tryAutoSkip('That audio link could not be played')) {
                        setError('This audio source could not be played in your browser.');
                      }
                    }}
                    onEnded={() => {
                      setPlaying(false);
                      advanceRef.current();
                    }}
                  />
                  <div className="grid h-16 place-items-center text-[11px] text-white/40">🎧 Audio visualizer</div>
                </>
              ) : state.kind === 'spotify' && spotifyPath ? (
                <iframe
                  src={`https://open.spotify.com/embed${spotifyPath}?utm_source=luminova-love&theme=0`}
                  className="h-[180px] w-full rounded-2xl"
                  allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                  loading="lazy"
                  title="Spotify shared music"
                />
              ) : state.kind === 'soundcloud' ? (
                <iframe
                  ref={frameRef}
                  src={soundcloudEmbedUrl(state.url)}
                  className="h-[180px] w-full rounded-2xl"
                  allow="autoplay"
                  title="SoundCloud shared music"
                />
              ) : parsedTrack && (parsedTrack.youtubeVideoId || parsedTrack.youtubePlaylistId) ? (
                <div className="aspect-video w-full overflow-hidden rounded-2xl">
                  <YouTubePlayerView
                    key={parsedTrack.youtubeVideoId ?? parsedTrack.youtubePlaylistId}
                    videoId={parsedTrack.youtubeVideoId}
                    playlistId={parsedTrack.youtubePlaylistId}
                    onReady={handleYouTubeReady}
                    onStateChange={handleYouTubeStateChange}
                    onError={handleYouTubeError}
                  />
                </div>
              ) : (
                <div className="grid h-16 place-items-center text-[11px] text-white/40">Shared music</div>
              )}
            </div>

            {audioBlocked && (
              <button
                type="button"
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-full px-4 py-2 text-xs font-bold text-white shadow-lg transition active:scale-[0.98]"
                style={{ background: 'linear-gradient(135deg,#ff2d55,#e11d48)' }}
                onClick={toggle}
              >
                ▶ Tap to start the song on this device
              </button>
            )}

            <div className="mt-2 flex items-center gap-2">
              <span className="font-mono text-[10px] text-white/55">{formatTime(localTime)}</span>
              <input
                type="range"
                min={0}
                max={Math.max(1, duration || 0)}
                step={0.5}
                value={Math.min(duration || 0, localTime)}
                onChange={(event) => seek(Number(event.target.value) - localTime)}
                className="h-1.5 flex-1 accent-[#ff2d55]"
                aria-label="Seek in song"
                disabled={!duration}
              />
              <span className="font-mono text-[10px] text-white/55">{formatTime(duration)}</span>
            </div>
          </div>
        ) : (
          <p className="mt-3 rounded-2xl border border-dashed border-white/15 bg-white/[0.04] px-3 py-2.5 text-xs text-white/55">
            Nothing playing yet — search a song below and it starts for both of you at the same moment.
          </p>
        )}
      </section>

      {karaokeOpen && (
        <section
          aria-label="Karaoke teleprompter"
          className="rounded-3xl border border-[#60a5fa]/30 bg-gradient-to-br from-[#1d7aff]/15 via-[#061a3d]/60 to-[#ff2d55]/15 p-4 text-center"
        >
          <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-[#93c5fd]">🎤 Karaoke · sing together</p>
          {karaokeLines.length > 0 ? (
            <>
              <p className="mt-1 truncate text-sm text-white/35">{karaokeLines[karaokeIdx - 1] ?? ' '}</p>
              <motion.p
                key={karaokeIdx}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="mt-1 min-h-[3.2rem] font-heading text-2xl font-bold leading-snug text-white sm:text-3xl"
              >
                {karaokeLines[karaokeIdx]}
              </motion.p>
              <p className="truncate text-sm text-white/35">{karaokeLines[karaokeIdx + 1] ?? ' '}</p>
            </>
          ) : (
            <p className="mx-auto mt-2 max-w-md text-sm text-white/60">
              Add lyrics in the pad below — each line becomes a karaoke cue that follows the song for both of you.
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              className="btn-ghost px-3 py-1.5 text-xs"
              disabled={karaokeIdx <= 0}
              onClick={() => setKaraokeLineIdx(Math.max(0, karaokeIdx - 1))}
            >
              ◀ Line
            </button>
            <span className="text-[11px] text-white/50">
              {karaokeLines.length ? `${karaokeIdx + 1}/${karaokeLines.length}` : 'no lines yet'}
              {karaokeLineIdx === null ? ' · follows song' : ' · manual'}
            </span>
            <button
              type="button"
              className="btn-ghost px-3 py-1.5 text-xs"
              disabled={karaokeIdx >= karaokeLines.length - 1}
              onClick={() => setKaraokeLineIdx(Math.min(karaokeLines.length - 1, karaokeIdx + 1))}
            >
              Line ▶
            </button>
            {karaokeLineIdx !== null && (
              <button type="button" className="btn-ghost px-3 py-1.5 text-xs" onClick={() => setKaraokeLineIdx(null)}>
                Follow song 🎵
              </button>
            )}
          </div>
          <div className="mx-auto mt-3 h-2.5 w-full max-w-sm overflow-hidden rounded-full bg-white/10" aria-label="Your voice level">
            <div
              className="h-full bg-gradient-to-r from-[#1d7aff] via-white to-[#ff2d55] transition-[width] duration-150"
              style={{ width: `${Math.round(karaokeLevel * 100)}%` }}
            />
          </div>
          <p className="mt-1 text-[10px] text-white/40">Your voice meter — sing loud, earn imaginary points, blame the latency 😄</p>
        </section>
      )}

      {lyricsPad}

      {/* Queue + saved playlists */}
      {(queue.length > 0 || (onSavedPlaylistsChange && savedPlaylists.length > 0)) && (
        <section className="dash-card p-4" aria-label="Shared queue">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="section-eyebrow">Up next</p>
              <h3 className="section-heading mt-1 text-lg">Our queue</h3>
            </div>
            {queue.length > 0 && queueIndex >= 0 && onSavedPlaylistsChange && (
              savingPlaylist ? (
                <span className="inline-flex items-center gap-1">
                  <input
                    className="input h-8 w-36 rounded-full px-3 py-0.5 text-[11px]"
                    value={playlistName}
                    onChange={(event) => setPlaylistName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') saveQueueAsPlaylist();
                      if (event.key === 'Escape') setSavingPlaylist(false);
                    }}
                    placeholder="Playlist name…"
                    maxLength={40}
                    aria-label="Playlist name"
                    autoFocus
                  />
                  <button
                    type="button"
                    className="rounded-full px-3 py-1 text-[11px] font-bold text-white"
                    style={{ background: 'linear-gradient(135deg,#1d7aff,#1e40af)' }}
                    onClick={saveQueueAsPlaylist}
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    className="rounded-full border border-white/15 bg-white/5 px-2 py-1 text-[11px] text-white/60"
                    onClick={() => setSavingPlaylist(false)}
                    aria-label="Cancel saving playlist"
                  >
                    ✕
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className="pill-chip"
                  onClick={() => setSavingPlaylist(true)}
                  title="Save the current queue as a shared playlist you can tap to play anytime"
                >
                  ＋ Save queue as playlist
                </button>
              )
            )}
          </div>

          {queue.length > 0 && (
            <ol className="mt-3 space-y-1.5">
              {queue.map((item, index) => {
                const active = index === queueIndex;
                return (
                  <li key={`${item.id}-${index}`}>
                    <button
                      type="button"
                      onClick={() => playQueueIndex(index)}
                      className={`flex w-full items-center gap-2.5 rounded-2xl border px-2.5 py-2 text-left transition active:scale-[0.99] ${
                        active
                          ? 'border-[#ff2d55]/55 bg-[#ff2d55]/15'
                          : 'border-white/10 bg-white/[0.04] hover:border-white/25 hover:bg-white/10'
                      }`}
                      title={`Play ${item.title} — ${item.artist}`}
                    >
                      <span
                        className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl text-xs font-bold ${
                          active ? 'bg-[#ff2d55] text-white' : 'bg-white/10 text-white/60'
                        }`}
                        aria-hidden="true"
                      >
                        {active ? '▶' : index + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold text-white">{item.title}</span>
                        <span className="block truncate text-[10px] text-white/50">
                          {item.artist} · {item.youtubeId || item.kind === 'youtube' ? 'full song' : item.full ? 'full song' : '30s preview'}
                        </span>
                      </span>
                      {active && <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-[#ffd6de]">Now</span>}
                    </button>
                  </li>
                );
              })}
            </ol>
          )}

          {onSavedPlaylistsChange && savedPlaylists.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5" aria-label="Saved playlists">
              <span className="mr-0.5 text-[9px] font-bold uppercase tracking-wider text-white/40">🎶 Playlists</span>
              {savedPlaylists.map((playlist) => (
                <span
                  key={playlist.id}
                  className="inline-flex items-center gap-0.5 rounded-full border border-white/20 bg-white/10 py-0.5 pl-3 pr-1 text-[11px] font-semibold text-white"
                >
                  <button
                    type="button"
                    onClick={() => playSavedPlaylist(playlist)}
                    title={`Play playlist ${playlist.name} (${playlist.items.length} songs) — both of you hear it`}
                    className="transition hover:text-[#93c5fd]"
                  >
                    ▶ {playlist.name} · {playlist.items.length}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete playlist ${playlist.name}`}
                    title="Delete this playlist"
                    className="grid h-5 w-5 place-items-center rounded-full text-[10px] text-white/60 transition hover:bg-[#ff2d55] hover:text-white"
                    onClick={() => deleteSavedPlaylist(playlist.id)}
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Shelves / mixes + song cards */}
      <section className="dash-card p-4" aria-label="Love song catalogue">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="font-hand text-2xl leading-none text-[#ffd6de]">our songs</p>
            <h3 className="section-heading mt-1 text-lg">
              Mixes &amp; shelves {selectedTrack ? <span className="text-white/45">· {selectedTrack.title}</span> : null}
            </h3>
          </div>
          <span className="text-[11px] text-white/45">
            {shelfTracks.length ? `${shelfTracks.length} songs loaded` : 'pick a mood'}
          </span>
        </div>

        <div className="scroll-thin mt-3 flex gap-2 overflow-x-auto pb-1">
          {MUSIC_SHELVES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setShelf(item.id)}
              className={`pill-chip shrink-0 ${shelf === item.id ? 'pill-chip-active' : ''}`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {(shelfNote || resolving) && (
          <p className="mt-2 text-[11px] text-[#93c5fd]" role="status">
            {resolving ? 'Finding the full song on YouTube…' : shelfNote}
          </p>
        )}

        {shelfLoading ? (
          <p className="py-8 text-center text-sm text-white/50">Finding songs…</p>
        ) : shelfTracks.length ? (
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {shelfTracks.map((track) => (
              <div
                key={track.id}
                className={`music-shelf-card group ${
                  selectedTrack?.id === String(track.id) ? '!border-[#60a5fa]' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => playDeezerTrack(track)}
                  className="block w-full text-left"
                  aria-label={`Play ${track.full ? 'full song' : 'preview'} ${track.title} by ${track.artist.name} together`}
                >
                  <div className="relative aspect-square w-full overflow-hidden bg-[#081d40]">
                    {track.album.cover_medium ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={track.album.cover_medium}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="grid h-full w-full place-items-center text-3xl" aria-hidden="true">🎵</div>
                    )}
                    <span className="absolute left-2 top-2 rounded-full border border-white/20 bg-black/60 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white backdrop-blur">
                      {track.youtubeId ? 'Full · YT' : track.full ? 'Full song' : '30s preview'}
                    </span>
                    <span className="absolute bottom-2 right-2 grid h-9 w-9 place-items-center rounded-full bg-[#ff2d55] pl-0.5 text-sm text-white shadow-lg transition group-hover:scale-110">
                      ▶
                    </span>
                  </div>
                  <div className="p-2.5">
                    <p className="line-clamp-2 text-xs font-semibold leading-snug text-white">{track.title}</p>
                    <p className="mt-0.5 truncate text-[10px] text-white/55">{track.artist.name}</p>
                  </div>
                </button>
                {onSavedPlaylistsChange && (
                  <button
                    type="button"
                    onClick={() => addTrackToPlaylist(track)}
                    aria-label={`Add ${track.title} to a playlist`}
                    title="Add to playlist (shared with your partner)"
                    className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full border border-white/20 bg-black/60 text-sm font-bold text-white backdrop-blur transition hover:bg-[#1d7aff] active:scale-90"
                  >
                    ＋
                  </button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2.5">
            <p className="text-xs text-white/55">
              No tracks loaded for this shelf yet. Try another shelf or search.
            </p>
            <button
              type="button"
              onClick={() => void loadShelf(shelfQuery, 48)}
              className="btn-ghost px-3 py-1.5 text-xs"
            >
              Load shelf
            </button>
          </div>
        )}
      </section>

      {/* Paste a link */}
      <section className="dash-card p-4" aria-label="Paste a song link">
        <p className="section-eyebrow">Have a link?</p>
        <h3 className="section-heading mt-1 text-base">Paste a song or playlist link</h3>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <input
            className="input min-w-0 flex-1 !rounded-full"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && load()}
            placeholder="YouTube Music, Spotify, SoundCloud, or direct audio URL"
            aria-label="Music track URL"
          />
          <button className="btn-primary !rounded-full px-5" onClick={load}>
            Play together
          </button>
        </div>
        {url.trim() && (
          <p className="mt-2 text-xs text-white/50">
            {(() => {
              const parsed = parseMusicUrl(url.trim());
              if (!parsed) {
                return 'Not a playable link yet — use a YouTube/YouTube Music video or playlist, Spotify track/album/playlist, SoundCloud track, or a direct audio file.';
              }
              const label =
                parsed.kind === 'youtube'
                  ? parsed.youtubePlaylistId && !parsed.youtubeVideoId
                    ? 'YouTube Music playlist'
                    : parsed.youtubePlaylistId
                      ? 'YouTube video (continues the playlist)'
                      : 'YouTube video'
                  : parsed.kind === 'spotify'
                    ? 'Spotify embed'
                    : parsed.kind === 'soundcloud'
                      ? 'SoundCloud track'
                      : 'Direct audio file';
              return `✓ ${label} — plays together in the shared player`;
            })()}
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
          <a
            className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-white/75 transition hover:bg-white/10"
            href={`https://music.youtube.com/search?q=${encodeURIComponent('"Melt Like Butter and Let You Go" John Michael Howell')}`}
            target="_blank"
            rel="noreferrer"
          >
            Find the theme song on YouTube Music ↗
          </a>
          <a
            className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-white/75 transition hover:bg-white/10"
            href="https://soundcloud.com/search/sounds?q=John%20Michael%20Howell%20love%20songs"
            target="_blank"
            rel="noreferrer"
          >
            Explore SoundCloud ↗
          </a>
          {state?.kind === 'youtube' && externalUrl && (
            <a
              className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-white/75 transition hover:bg-white/10"
              href={externalUrl}
              target="_blank"
              rel="noreferrer"
            >
              Open in YouTube Music ↗
            </a>
          )}
        </div>
        {error && (
          <div
            className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-[#ff2d55]/35 bg-[#ff2d55]/15 px-3 py-2 text-xs text-white"
            role="alert"
          >
            <span className="min-w-0 flex-1">{error}</span>
            {hasNext && (
              <button
                type="button"
                className="rounded-full border border-white/25 bg-white/10 px-3 py-1 text-[11px] font-semibold"
                onClick={() => playQueueIndex(queueIndex + 1)}
              >
                Skip to next ⏭
              </button>
            )}
          </div>
        )}
        {visualizerError && (
          <p className="mt-2 text-xs text-white/45" role="status">{visualizerError}</p>
        )}
        <p className="mt-3 text-[11px] leading-relaxed text-white/40">
          Full songs play in-app from YouTube / YouTube Music (video or playlist links), SoundCloud,
          Spotify embeds and direct audio files. Signing in to Spotify or YouTube needs OAuth app keys
          on the server; until then, paste the track or playlist link here.
        </p>
      </section>
    </div>
  );
}
