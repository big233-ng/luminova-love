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
}

interface SoundCloudApi {
  Widget: {
    (frame: HTMLIFrameElement): SoundCloudWidget;
    Events: { READY: string; PLAY: string; PAUSE: string; FINISH: string };
  };
}

declare global {
  interface Window {
    SC?: SoundCloudApi;
  }
}

let soundCloudApiPromise: Promise<SoundCloudApi> | null = null;

function formatTime(total: number): string {
  const seconds = Math.max(0, Math.floor(total % 60));
  const minutes = Math.max(0, Math.floor(total / 60));
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

function youtubeCommand(frame: HTMLIFrameElement | null, func: string, args: unknown[] = []) {
  frame?.contentWindow?.postMessage(
    JSON.stringify({ event: 'command', func, args }),
    'https://www.youtube-nocookie.com',
  );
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
  onLoad,
  onSync,
  onAction,
}: {
  state: MusicState | null;
  onLoad: (url: string, kind: MusicState['kind']) => void;
  onSync: (playing: boolean, time: number) => void;
  onAction: (action: InteractionAction) => void;
}) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [localTime, setLocalTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [visualizerError, setVisualizerError] = useState('');
  const audioRef = useRef<HTMLAudioElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const soundcloudWidgetRef = useRef<SoundCloudWidget | null>(null);
  const currentStateRef = useRef(state);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const frameAnimationRef = useRef(0);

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

  useEffect(() => {
    if (!state) return;
    setLocalTime(state.time);
    setPlaying(state.playing);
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
      youtubeCommand(frameRef.current, state.playing ? 'playVideo' : 'pauseVideo');
      youtubeCommand(frameRef.current, 'seekTo', [state.time, true]);
    } else if (soundcloudWidgetRef.current) {
      soundcloudWidgetRef.current.seekTo(state.time * 1000);
      if (state.playing) soundcloudWidgetRef.current.play();
      else soundcloudWidgetRef.current.pause();
    }
  }, [state]);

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
        widget.seekTo(current.time * 1000);
        if (current.playing) widget.play();
        else widget.pause();
      });
      widget.bind(api.Widget.Events.PLAY, () => setPlaying(true));
      widget.bind(api.Widget.Events.PAUSE, () => setPlaying(false));
      widget.bind(api.Widget.Events.FINISH, () => {
        setPlaying(false);
        setLocalTime(0);
        onSync(false, 0);
      });
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'SoundCloud playback is unavailable.');
    });
    return () => {
      active = false;
      soundcloudWidgetRef.current = null;
    };
  }, [onSync, state?.kind, state?.url]);

  useEffect(() => {
    if (state?.kind !== 'soundcloud' || !playing) return;
    const timer = window.setInterval(() => {
      soundcloudWidgetRef.current?.getPosition((milliseconds) => {
        const seconds = milliseconds / 1000;
        setLocalTime(seconds);
        onSync(true, seconds);
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [onSync, playing, state?.kind]);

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
    if (!playing || !state) return;
    const timer = window.setInterval(() => {
      if (state.kind === 'audio' && audioRef.current) {
        onSync(true, audioRef.current.currentTime);
      } else if (state.kind === 'youtube') {
        setLocalTime((time) => {
          const next = time + 1;
          onSync(true, next);
          return next;
        });
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [onSync, playing, state]);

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
      youtubeCommand(frameRef.current, next ? 'playVideo' : 'pauseVideo');
    } else if (state?.kind === 'soundcloud') {
      if (next) soundcloudWidgetRef.current?.play();
      else soundcloudWidgetRef.current?.pause();
    }
    onSync(next, localTime);
    onAction('MUSIC_PLAY');
  }, [localTime, onSync, onAction, playing, setupVisualizer, state]);

  const seek = useCallback((seconds: number) => {
    const next = Math.max(0, localTime + seconds);
    setLocalTime(next);
    if (state?.kind === 'audio' && audioRef.current) audioRef.current.currentTime = next;
    else if (state?.kind === 'youtube') youtubeCommand(frameRef.current, 'seekTo', [next, true]);
    else if (state?.kind === 'soundcloud') soundcloudWidgetRef.current?.seekTo(next * 1000);
    onSync(playing, next);
  }, [localTime, onSync, playing, state]);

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
              onTimeUpdate={(event) => setLocalTime(event.currentTarget.currentTime)}
              onEnded={() => {
                setPlaying(false);
                onSync(false, 0);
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
          <iframe
            ref={frameRef}
            src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(parsedTrack.youtubeVideoId)}?enablejsapi=1&playsinline=1&rel=0&origin=${encodeURIComponent(typeof window === 'undefined' ? '' : window.location.origin)}`}
            className="h-full w-full rounded-2xl"
            allow="autoplay; encrypted-media"
            allowFullScreen
            title="Shared music"
            onLoad={() => {
              if (!state) return;
              window.setTimeout(() => {
                youtubeCommand(frameRef.current, state.playing ? 'playVideo' : 'pauseVideo');
                youtubeCommand(frameRef.current, 'seekTo', [state.time, true]);
              }, 300);
            }}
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
            <span className="font-mono text-xs">{formatTime(localTime)}</span>
            <div className="h-1 flex-1 rounded-full bg-white/20" aria-label="Playback position">
              <div className="h-full rounded-full bg-gradient-to-r from-love to-rose" style={{ width: `${Math.min(100, localTime % 100)}%` }} />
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
