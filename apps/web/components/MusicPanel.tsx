'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { parseMusicUrl } from '@luminova/engines';
import type { InteractionAction, MusicState } from '@luminova/types';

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
      player?.destroy();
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

const MUSIC_SHELVES = [
  { id: 'howell', label: 'John Michael Howell', query: 'John Michael Howell love songs' },
  { id: 'vaultboy', label: 'Vaultboy', query: 'Vaultboy' },
  { id: 'titiana', label: 'Titiana', query: 'Titiana' },
  { id: 'keshi', label: 'Keshi', query: 'Keshi' },
  { id: 'lauv', label: 'Lauv', query: 'Lauv' },
  { id: 'gracie', label: 'Gracie Abrams', query: 'Gracie Abrams' },
  { id: 'sabrina', label: 'Sabrina Carpenter', query: 'Sabrina Carpenter' },
  { id: 'd4vd', label: 'd4vd', query: 'd4vd' },
  { id: 'love', label: 'Love songs', query: 'love songs 2025' },
  { id: 'kdrama', label: 'K-Drama OST', query: 'kdrama ost romance' },
  { id: 'cdrama', label: 'C-Drama romance', query: 'Chinese drama romantic piano' },
  { id: 'anime', label: 'Anime romance', query: 'anime romance soundtrack' },
  { id: 'modern', label: '2024–26 hits', query: 'popular love songs 2024 2025' },
  { id: 'afrobeats', label: 'Afrobeats & Amapiano', query: 'afrobeats amapiano hits' },
  { id: 'kpop', label: 'K-Pop', query: 'kpop hits' },
  { id: 'bollywood', label: 'Bollywood', query: 'bollywood romantic hits' },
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

export function MusicPanel({
  state,
  userId,
  onLoad,
  onSync,
  onAction,
}: {
  state: MusicState | null;
  userId: string;
  onLoad: (url: string, kind: MusicState['kind']) => void;
  onSync: (playing: boolean, time: number) => void;
  onAction: (action: InteractionAction) => void;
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
  const [selectedDeezer, setSelectedDeezer] = useState<DeezerTrack | null>(null);
  const [resolving, setResolving] = useState(false);
  const resolveTokenRef = useRef(0);
  // Auto-playing playlist built from the list the first song was picked from.
  const [queue, setQueue] = useState<DeezerTrack[]>([]);
  const [queueIndex, setQueueIndex] = useState(-1);
  const queueRef = useRef<{ queue: DeezerTrack[]; index: number }>({ queue: [], index: -1 });
  const playNextRef = useRef<() => void>(() => {});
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

  useEffect(() => {
    currentStateRef.current = state;
  }, [state]);

  const loadShelf = useCallback(async (query: string, limit = 12) => {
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

  const playDeezerTrack = useCallback(async (track: DeezerTrack, fromQueue = false) => {
    setSelectedDeezer(track);
    setError('');
    setUrl('');
    if (!fromQueue) {
      // Playing any song builds the playlist from the list it came from, so
      // the next track starts automatically when this one ends.
      const list = shelfTracks.length ? shelfTracks : [track];
      const index = Math.max(0, list.findIndex((item) => item.id === track.id));
      setQueue(list);
      setQueueIndex(index);
    }
    const token = ++resolveTokenRef.current;
    let youtubeId = track.youtubeId;
    if (!youtubeId && !track.full) {
      // A catalogue entry is only a 30s sample: fetch the full song from
      // YouTube first and fall back to the preview only if it has no match.
      setResolving(true);
      try {
        const params = new URLSearchParams({
          q: `${track.title} ${track.artist.name}`.trim(),
          resolve: '1',
          title: track.title,
          artist: track.artist.name,
          duration: String(track.duration || 0),
        });
        const response = await fetch(`/api/music?${params.toString()}`);
        const data = (await response.json().catch(() => null)) as { ok?: boolean; youtubeId?: string } | null;
        if (data?.ok && data.youtubeId) youtubeId = data.youtubeId;
      } catch {
        // Keep the 30s preview when YouTube cannot be reached.
      } finally {
        if (token === resolveTokenRef.current) setResolving(false);
      }
      if (token !== resolveTokenRef.current) return;
    }
    if (youtubeId) {
      onLoad(`https://music.youtube.com/watch?v=${youtubeId}`, 'youtube');
      setShelfNote('Playing the full song on YouTube together.');
    } else {
      onLoad(track.preview, 'audio');
    }
    // Server loads music paused; start it for both of you right away.
    onSync(true, 0);
    onAction('MUSIC_PLAY');
  }, [onAction, onLoad, onSync, shelfTracks]);

  const playNext = useCallback(() => {
    const { queue: list, index } = queueRef.current;
    const nextIndex = index + 1;
    if (nextIndex >= list.length) return;
    setQueueIndex(nextIndex);
    void playDeezerTrack(list[nextIndex], true);
  }, [playDeezerTrack]);
  playNextRef.current = playNext;

  useEffect(() => {
    queueRef.current = { queue, index: queueIndex };
  }, [queue, queueIndex]);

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
    if (action === 'play') player.playVideo();
    else if (action === 'pause') player.pauseVideo();
    else player.seekTo(time, true);
  }, []);

  const handleYouTubeReady = useCallback((player: YouTubePlayer) => {
    youtubePlayerRef.current = player;
    const current = currentStateRef.current;
    if (current?.kind !== 'youtube') return;
    lastYouTubeCommandAtRef.current = Date.now();
    player.seekTo(current.time, true);
    if (current.playing) player.playVideo();
    else player.pauseVideo();
  }, []);

  const handleYouTubeStateChange = useCallback((player: YouTubePlayer, nextState: number) => {
    const api = window.YT;
    if (!api) return;
    const currentTime = Math.max(0, player.getCurrentTime());
    setLocalTime(currentTime);
    setDuration(Math.max(0, player.getDuration()));

    if (nextState === api.PlayerState.ENDED) {
      setPlaying(false);
      setLocalTime(0);
      if (currentStateRef.current?.updatedBy === userId) {
        onSync(false, 0);
        playNextRef.current();
      }
      return;
    }

    const nextPlaying = nextState === api.PlayerState.PLAYING;
    if (nextState !== api.PlayerState.PLAYING && nextState !== api.PlayerState.PAUSED) return;
    setPlaying(nextPlaying);
    if (Date.now() - lastYouTubeCommandAtRef.current > 1500) {
      onSync(nextPlaying, currentTime);
    }
  }, [onSync, userId]);

  const handleYouTubeError = useCallback((code: number) => {
    setError(`YouTube could not play this track (error ${code}). Open it in YouTube Music or try another link.`);
  }, []);

  useEffect(() => {
    if (!state) return;
    setLocalTime(state.time);
    setPlaying(state.playing);
    const trackKey = `${state.kind}:${state.url}`;
    const firstUpdateForTrack = appliedTrackRef.current !== trackKey;
    appliedTrackRef.current = trackKey;
    if (firstUpdateForTrack) setDuration(0);
    if (state.updatedBy === userId && !firstUpdateForTrack) {
      // Our own sync frames skip seeking, but the element must still follow play/pause.
      if (state.kind === 'audio' && audioRef.current) {
        if (state.playing && audioRef.current.paused) {
          void audioRef.current.play().catch(() => setPlaying(false));
        } else if (!state.playing && !audioRef.current.paused) {
          audioRef.current.pause();
        }
      }
      return;
    }
    if (state.kind === 'audio') {
      const audio = audioRef.current;
      if (!audio) return;
      // Only correct real drift: seeking on every late frame makes playback stutter.
      if (Math.abs(audio.currentTime - state.time) > 2.5) audio.currentTime = state.time;
      if (state.playing) {
        void audio.play().catch(() => {
          setPlaying(false);
          setError('This audio source could not be played in your browser.');
        });
      } else {
        audio.pause();
      }
    } else if (state.kind === 'youtube') {
      commandYouTube('seek', state.time);
      commandYouTube(state.playing ? 'play' : 'pause');
    } else if (soundcloudWidgetRef.current) {
      soundcloudWidgetRef.current.seekTo(state.time * 1000);
      if (state.playing) soundcloudWidgetRef.current.play();
      else soundcloudWidgetRef.current.pause();
    }
  }, [commandYouTube, state, userId]);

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
      widget.bind(api.Widget.Events.PLAY, () => setPlaying(true));
      widget.bind(api.Widget.Events.PAUSE, () => setPlaying(false));
      widget.bind(api.Widget.Events.FINISH, () => {
        setPlaying(false);
        setLocalTime(0);
        if (currentStateRef.current?.updatedBy === userId) {
          onSync(false, 0);
          playNextRef.current();
        }
      });
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'SoundCloud playback is unavailable.');
    });
    return () => {
      active = false;
      soundcloudWidgetRef.current = null;
    };
  }, [onSync, state?.kind, state?.url, userId]);

  useEffect(() => {
    if (state?.kind !== 'soundcloud' || !playing || state.updatedBy !== userId) return;
    const timer = window.setInterval(() => {
      soundcloudWidgetRef.current?.getPosition((milliseconds) => {
        const seconds = milliseconds / 1000;
        setLocalTime(seconds);
        onSync(true, seconds);
      });
      soundcloudWidgetRef.current?.getDuration((milliseconds) => setDuration(milliseconds / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [onSync, playing, state?.kind, state?.updatedBy, userId]);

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
    if (!playing || !state || state.updatedBy !== userId) return;
    // Position heartbeats every few seconds: frequent enough to catch drift,
    // rarely enough to keep the shared player smooth.
    const timer = window.setInterval(() => {
      if (state.kind === 'audio' && audioRef.current) {
        onSync(true, audioRef.current.currentTime);
      } else if (state.kind === 'youtube') {
        const player = youtubePlayerRef.current;
        if (!player) return;
        const time = Math.max(0, player.getCurrentTime());
        setLocalTime(time);
        setDuration(Math.max(0, player.getDuration()));
        onSync(true, time);
      }
    }, 4000);
    return () => window.clearInterval(timer);
  }, [onSync, playing, state, userId]);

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
    onLoad(parsed.url, parsed.kind);
    setUrl('');
  }, [url, onLoad]);

  const toggle = useCallback(() => {
    const next = !playing;
    setPlaying(next);
    if (state?.kind === 'audio') {
      if (next) {
        if (canAnalyzeAudio(state.url)) setupVisualizer();
        void audioRef.current?.play().catch(() => {
          setPlaying(false);
          setError('This audio source could not be played in your browser.');
        });
      } else {
        audioRef.current?.pause();
      }
    } else if (state?.kind === 'youtube') {
      commandYouTube(next ? 'play' : 'pause');
    } else if (state?.kind === 'soundcloud') {
      if (next) soundcloudWidgetRef.current?.play();
      else soundcloudWidgetRef.current?.pause();
    }
    onSync(next, localTime);
    onAction('MUSIC_PLAY');
  }, [commandYouTube, localTime, onSync, onAction, playing, setupVisualizer, state]);

  const seek = useCallback((seconds: number) => {
    const next = Math.max(0, localTime + seconds);
    setLocalTime(next);
    if (state?.kind === 'audio' && audioRef.current) audioRef.current.currentTime = next;
    else if (state?.kind === 'youtube') commandYouTube('seek', next);
    else if (state?.kind === 'soundcloud') soundcloudWidgetRef.current?.seekTo(next * 1000);
    onSync(playing, next);
  }, [commandYouTube, localTime, onSync, playing, state]);

  const parsedTrack = state ? parseMusicUrl(state.url) : null;

  return (
    <div className="flex h-full flex-col gap-4">
      <div className="relative flex min-h-[330px] flex-1 items-center justify-center overflow-hidden rounded-3xl border border-white/15 bg-gradient-to-br from-purple/40 via-black/30 to-love/30 p-8">
        {state?.kind === 'audio' ? (
          <>
            <canvas ref={canvasRef} className="absolute inset-0 h-full w-full opacity-80" />
            <audio
              key={state.url}
              ref={audioRef}
              src={state.url}
              onLoadedMetadata={(event) => setDuration(event.currentTarget.duration || 0)}
              onTimeUpdate={(event) => setLocalTime(event.currentTarget.currentTime)}
              onEnded={() => {
                setPlaying(false);
                if (currentStateRef.current?.updatedBy === userId) {
                  onSync(false, 0);
                  playNextRef.current();
                }
              }}
            />
          </>
        ) : state?.kind === 'spotify' ? (
          <iframe
            src={`https://open.spotify.com/embed${new URL(state.url).pathname}?utm_source=luminova-love&theme=0`}
            className="h-[340px] w-full rounded-2xl"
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
          <div className="text-center">
            <p className="text-6xl">🎵</p>
            <p className="mt-4 font-heading text-2xl">A song for the two of you</p>
            <p className="mt-2 text-sm text-white/55">Load a YouTube Music, SoundCloud, or direct audio track below.</p>
          </div>
        )}
        {state && (
          <div className="absolute inset-x-4 bottom-4 flex items-center gap-3 rounded-2xl bg-black/75 px-4 py-3 backdrop-blur-xl">
            <button onClick={toggle} aria-label={playing ? 'Pause music' : 'Play music'} className="text-2xl">
              {playing ? '⏸' : '▶️'}
            </button>
            <button onClick={() => seek(-10)} aria-label="Back 10 seconds">⏪</button>
            <span className="font-mono text-xs">{formatTime(localTime)} / {formatTime(duration)}</span>
            <div className="h-1 flex-1 rounded-full bg-white/20" aria-label="Playback position">
              <div className="h-full rounded-full bg-gradient-to-r from-love to-rose" style={{ width: `${duration > 0 ? Math.min(100, localTime / duration * 100) : 0}%` }} />
            </div>
            <button onClick={() => seek(10)} aria-label="Forward 10 seconds">⏩</button>
            {queue.length > 0 && queueIndex >= 0 && queueIndex < queue.length - 1 && (
              <button onClick={() => playNextRef.current()} aria-label="Next song" title="Next song in queue">⏭</button>
            )}
          </div>
        )}
      </div>

      <section className="rounded-3xl border border-white/15 bg-white/[0.04] p-4" aria-label="Love song catalogue">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="font-hand text-2xl leading-none text-white/60">our songs</p>
            <h3 className="mt-1 font-heading text-lg font-semibold">Love catalogue {selectedDeezer ? `· ${selectedDeezer.title}` : ''}</h3>
            <p className="mt-1 text-xs text-white/50">Previews are 30 seconds; the full song is fetched from YouTube automatically when it is not in the open archive.</p>
          </div>
          <div className="flex gap-2">
            <input
              className="input h-9 w-44 py-1.5 text-xs"
              value={musicSearch}
              onChange={(event) => setMusicSearch(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter' && musicSearch.trim()) void loadShelf(musicSearch.trim(), 24); }}
              placeholder="Search love songs…"
              aria-label="Search love songs"
            />
            <button type="button" className="btn-primary px-3 py-1.5 text-xs" onClick={() => musicSearch.trim() && void loadShelf(musicSearch.trim(), 24)}>Search</button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-0.5 text-[9px] uppercase tracking-wider text-white/30">source</span>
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
              className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                musicSource === id ? 'bg-[#FF5CF0]/30 text-white' : 'bg-white/5 text-white/55 hover:bg-white/10'
              }`}
            >
              {label}
            </button>
          ))}
          <span className="text-[10px] text-white/35">
            {musicSource === 'full'
              ? 'complete songs streamed from YouTube'
              : 'Deezer/iTunes samples · full songs are fetched from YouTube on play'}
          </span>
        </div>
        {queue.length > 1 && queueIndex >= 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-black/25 px-3 py-2">
            <span className="rounded-full bg-[#34D399]/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-200">
              Playing {queueIndex + 1}/{queue.length}
            </span>
            <span className="min-w-0 truncate text-xs font-semibold text-white/85">
              {queue[queueIndex]?.title}
              <span className="font-normal text-white/45"> · {queue[queueIndex]?.artist?.name}</span>
            </span>
            {queueIndex < queue.length - 1 && (
              <>
                <span className="ml-auto text-[10px] uppercase tracking-wider text-white/35">Up next</span>
                {queue.slice(queueIndex + 1, queueIndex + 5).map((item, offset) => (
                  <button
                    key={`${item.id}-${offset}`}
                    type="button"
                    onClick={() => {
                      const nextIndex = queueIndex + 1 + offset;
                      setQueueIndex(nextIndex);
                      void playDeezerTrack(item, true);
                    }}
                    className="max-w-[190px] truncate rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-white/70 transition hover:border-white/25 hover:bg-white/10 hover:text-white"
                    title={`Play ${item.title} — ${item.artist?.name}`}
                  >
                    ▶ {item.title}
                  </button>
                ))}
                {queue.length - queueIndex - 1 > 4 && (
                  <span className="text-[10px] text-white/40">+{queue.length - queueIndex - 5} more</span>
                )}
              </>
            )}
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {MUSIC_SHELVES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setShelf(item.id)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${shelf === item.id ? 'bg-white/20 text-white' : 'bg-white/5 text-white/60 hover:bg-white/10'}`}
            >
              {item.label}
            </button>
          ))}
        </div>
        {shelfLoading ? (
          <p className="py-6 text-center text-sm text-white/50">Finding songs…</p>
        ) : shelfTracks.length ? (
          <>
            {(shelfNote || resolving) && (
              <p className="mt-3 text-[11px] text-emerald-200/80" role="status">
                {resolving ? 'Finding the full song on YouTube…' : shelfNote}
              </p>
            )}
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {shelfTracks.map((track) => (
              <button
                key={track.id}
                type="button"
                onClick={() => playDeezerTrack(track)}
                className={`group overflow-hidden rounded-xl border text-left transition hover:border-white/30 hover:bg-white/10 ${selectedDeezer?.id === track.id ? 'border-[#FF5CF0]/60 bg-[#FF5CF0]/10' : 'border-white/10 bg-white/[0.04]'}`}
                aria-label={`Play ${track.full ? 'full song' : 'preview'} ${track.title} by ${track.artist.name} together`}
              >
                <div className="aspect-square bg-[#180f26]">
                  {track.album.cover_medium ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={track.album.cover_medium} alt="" loading="lazy" className="h-full w-full object-cover transition group-hover:scale-105" />
                  ) : (
                    <div className="grid h-full w-full place-items-center text-3xl">🎵</div>
                  )}
                </div>
                <div className="p-2">
                  <p className="line-clamp-2 text-[11px] font-semibold leading-snug text-white/90">{track.title}</p>
                  <p className="mt-0.5 truncate text-[10px] text-white/45">{track.artist.name} · {track.youtubeId ? 'full song · YouTube' : track.full ? 'full song' : '30s preview'}</p>
                </div>
              </button>
            ))}
            </div>
          </>
        ) : (
          <p className="py-6 text-center text-sm text-white/50">No previews loaded yet. Try another shelf or search.</p>
        )}
      </section>

      <div>
        <div className="mb-3 flex flex-wrap gap-2 text-xs">
          <a
            className="rounded-full border border-white/15 px-3 py-1.5 text-white/75 hover:bg-white/10"
            href={`https://music.youtube.com/search?q=${encodeURIComponent('"Melt Like Butter and Let You Go" John Michael Howell')}`}
            target="_blank"
            rel="noreferrer"
          >
            Find the theme song on YouTube Music
          </a>
          <a
            className="rounded-full border border-white/15 px-3 py-1.5 text-white/75 hover:bg-white/10"
            href="https://soundcloud.com/search/sounds?q=John%20Michael%20Howell%20love%20songs"
            target="_blank"
            rel="noreferrer"
          >
            Explore SoundCloud
          </a>
          {state?.kind === 'youtube' && (
            <a className="rounded-full border border-white/15 px-3 py-1.5 text-white/75 hover:bg-white/10" href={state.url} target="_blank" rel="noreferrer">
              Open in YouTube Music
            </a>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            className="input flex-1"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && load()}
            placeholder="YouTube Music, Spotify, SoundCloud, or direct audio URL"
            aria-label="Music track URL"
          />
          <button className="btn-primary" onClick={load}>Play together</button>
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
              return `▶ ${label} · plays together in the shared player`;
            })()}
          </p>
        )}
        {error && <p className="mt-2 text-sm text-[#FF8FAB]" role="alert">{error}</p>}
        {visualizerError && (
          <p className="mt-2 text-xs text-white/45" role="status">{visualizerError}</p>
        )}
        <p className="mt-2 text-xs text-white/40">
          Full songs play in-app from YouTube / YouTube Music (video or playlist links), SoundCloud,
          Spotify embeds and direct audio files. Signing in to Spotify or YouTube (account linking)
          needs OAuth app keys on the server; until then, paste the track or playlist link here.
        </p>
      </div>
    </div>
  );
}
