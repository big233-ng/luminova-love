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
      videoId: string;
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

  youtubeApiPromise = new Promise((resolve, reject) => {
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

  return youtubeApiPromise;
}

function YouTubePlayerView({
  videoId,
  onReady,
  onStateChange,
  onError,
}: {
  videoId: string;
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
          videoId,
          playerVars: { playsinline: 1, controls: 1, rel: 0, origin: window.location.origin },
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
  }, [videoId]);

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

  soundCloudApiPromise = new Promise((resolve, reject) => {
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

  return soundCloudApiPromise;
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
      if (currentStateRef.current?.updatedBy === userId) onSync(false, 0);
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
    if (state.updatedBy === userId && !firstUpdateForTrack) return;
    if (state.kind === 'audio') {
      const audio = audioRef.current;
      if (!audio) return;
      if (Math.abs(audio.currentTime - state.time) > 1) audio.currentTime = state.time;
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
        if (currentStateRef.current?.updatedBy === userId) onSync(false, 0);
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
    }, 1000);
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
                if (currentStateRef.current?.updatedBy === userId) onSync(false, 0);
              }}
            />
          </>
        ) : state?.kind === 'soundcloud' ? (
          <iframe
            ref={frameRef}
            src={soundcloudEmbedUrl(state.url)}
            className="h-full w-full rounded-2xl"
            allow="autoplay"
            title="SoundCloud shared music"
          />
        ) : parsedTrack?.youtubeVideoId ? (
          <YouTubePlayerView
            key={parsedTrack.youtubeVideoId}
            videoId={parsedTrack.youtubeVideoId}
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
          </div>
        )}
      </div>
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
            placeholder="YouTube Music, SoundCloud, or direct audio URL"
            aria-label="Music track URL"
          />
          <button className="btn-primary" onClick={load}>Play together</button>
        </div>
        {error && <p className="mt-2 text-sm text-[#FF8FAB]" role="alert">{error}</p>}
        {visualizerError && (
          <p className="mt-2 text-xs text-white/45" role="status">{visualizerError}</p>
        )}
        <p className="mt-2 text-xs text-white/40">
          Playback uses official provider embeds. Account libraries, provider restrictions, ads, and unavailable tracks remain controlled by each music service.
        </p>
      </div>
    </div>
  );
}
