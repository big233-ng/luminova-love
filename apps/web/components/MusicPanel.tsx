'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { InteractionAction, MusicState } from '@luminova/types';

function formatTime(total: number): string {
  const seconds = Math.max(0, Math.floor(total % 60));
  const minutes = Math.max(0, Math.floor(total / 60));
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

function youtubeCommand(frame: HTMLIFrameElement | null, func: string, args: unknown[] = []) {
  frame?.contentWindow?.postMessage(
    JSON.stringify({ event: 'command', func, args }),
    'https://www.youtube.com',
  );
}

export function MusicPanel({
  state,
  onLoad,
  onSync,
  onAction,
}: {
  state: MusicState | null;
  onLoad: (url: string, kind: 'audio' | 'youtube') => void;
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
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const frameAnimationRef = useRef(0);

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
    if (!audio) return;
    try {
      const AudioContextCtor = window.AudioContext
        ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextCtor) {
        throw new Error('Web Audio is unavailable in this browser.');
      }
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
  }, [drawVisualizer]);

  useEffect(() => {
    if (!state) return;
    setLocalTime(state.time);
    setPlaying(state.playing);
    if (state.kind === 'audio') {
      const audio = audioRef.current;
      if (!audio) return;
      if (Math.abs(audio.currentTime - state.time) > 1) audio.currentTime = state.time;
      if (state.playing) void audio.play().catch(() => setPlaying(false));
      else audio.pause();
    } else {
      youtubeCommand(frameRef.current, state.playing ? 'playVideo' : 'pauseVideo');
      youtubeCommand(frameRef.current, 'seekTo', [state.time, true]);
    }
  }, [state]);

  useEffect(() => {
    if (state?.kind === 'audio') setupVisualizer();
    return () => {
      window.cancelAnimationFrame(frameAnimationRef.current);
    };
  }, [setupVisualizer, state?.kind]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setLocalTime((time) => time + 0.25), 250);
    return () => window.clearInterval(timer);
  }, [playing]);

  const load = useCallback(() => {
    const trimmed = url.trim();
    if (!trimmed) {
      setError('Paste an audio or YouTube link first.');
      return;
    }
    try {
      const parsed = new URL(trimmed);
      const kind = parsed.hostname.includes('youtube.com') || parsed.hostname.includes('youtu.be')
        ? 'youtube'
        : 'audio';
      if (kind === 'audio' && !/\.(mp3|m4a|aac|wav|ogg|flac)(\?|$)/i.test(parsed.pathname)) {
        throw new Error('Use a direct audio file or YouTube link.');
      }
      setError('');
      onLoad(trimmed, kind);
      setUrl('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'That link is not supported.');
    }
  }, [url, onLoad]);

  const toggle = useCallback(() => {
    if (state?.kind === 'audio') setupVisualizer();
    const next = !playing;
    setPlaying(next);
    onSync(next, localTime);
    onAction('MUSIC_PLAY');
  }, [localTime, onSync, onAction, playing, setupVisualizer, state?.kind]);

  const seek = useCallback((seconds: number) => {
    const next = Math.max(0, localTime + seconds);
    setLocalTime(next);
    onSync(playing, next);
  }, [localTime, onSync, playing]);

  const youtubeId = state?.kind === 'youtube'
    ? (() => {
        try {
          const parsed = new URL(state.url);
          if (parsed.hostname === 'youtu.be') return parsed.pathname.slice(1);
          return parsed.searchParams.get('v') ?? parsed.pathname.split('/').pop();
        } catch {
          return null;
        }
      })()
    : null;

  return (
    <div className="flex h-full flex-col gap-4">
      <div className="relative flex min-h-[330px] flex-1 items-center justify-center overflow-hidden rounded-3xl border border-white/15 bg-gradient-to-br from-purple/40 via-black/30 to-love/30 p-8">
        {state?.kind === 'audio' ? (
          <>
            <canvas ref={canvasRef} className="absolute inset-0 h-full w-full opacity-80" />
            <audio
              ref={audioRef}
              src={state.url}
              onTimeUpdate={(event) => setLocalTime(event.currentTarget.currentTime)}
              onEnded={() => {
                setPlaying(false);
                onSync(false, 0);
              }}
            />
          </>
        ) : youtubeId ? (
          <iframe
            ref={frameRef}
            src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(youtubeId)}?enablejsapi=1&playsinline=1&rel=0`}
            className="h-full w-full rounded-2xl"
            allow="autoplay; encrypted-media"
            allowFullScreen
            title="Shared music"
          />
        ) : (
          <div className="text-center">
            <p className="text-6xl">🎵</p>
            <p className="mt-4 font-heading text-2xl">A song for the two of you</p>
            <p className="mt-2 text-sm text-white/55">Load a direct audio file or YouTube track below.</p>
          </div>
        )}
        {state && (
          <div className="absolute inset-x-4 bottom-4 flex items-center gap-3 rounded-2xl bg-black/75 px-4 py-3 backdrop-blur-xl">
            <button onClick={toggle} aria-label={playing ? 'Pause music' : 'Play music'} className="text-2xl">
              {playing ? '⏸' : '▶️'}
            </button>
            <button onClick={() => seek(-10)} aria-label="Back 10 seconds">⏪</button>
            <span className="font-mono text-xs">{formatTime(localTime)}</span>
            <div className="h-1 flex-1 rounded-full bg-white/20">
              <div className="h-full rounded-full bg-gradient-to-r from-love to-rose" style={{ width: `${Math.min(100, localTime % 100)}%` }} />
            </div>
            <button onClick={() => seek(10)} aria-label="Forward 10 seconds">⏩</button>
          </div>
        )}
      </div>
      <div>
        <div className="flex flex-wrap gap-2">
          <input
            className="input flex-1"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && load()}
            placeholder="Direct MP3 URL or YouTube link"
          />
          <button className="btn-primary" onClick={load}>Play together</button>
        </div>
        {error && <p className="mt-2 text-sm text-[#FF8FAB]" role="alert">{error}</p>}
        {visualizerError && (
          <p className="mt-2 text-xs text-white/45" role="status">{visualizerError}</p>
        )}
      </div>
    </div>
  );
}
