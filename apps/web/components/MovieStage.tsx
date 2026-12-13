'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import Hls from 'hls.js';
import type {
  MediaCategory,
  MediaType,
  MovieSyncState,
  InteractionAction,
} from '@luminova/types';
import { MEDIA_CATEGORIES, MEDIA_TYPES } from '@luminova/types';
import { parseMediaUrl, projectTime } from '@luminova/engines';

const reactions = ['❤️', '😂', '😮', '🥺', '🔥'];
const SYNC_THRESHOLD_MS = 1000; // Only sync if time difference exceeds this

function command(frame: HTMLIFrameElement | null, kind: 'youtube' | 'vimeo' | 'dailymotion', func: string, args: unknown[] = []): void {
  if (!frame?.contentWindow) return;
  try {
    const origin = kind === 'youtube'
      ? 'https://www.youtube.com'
      : kind === 'vimeo'
        ? 'https://player.vimeo.com'
        : 'https://www.dailymotion.com';
    const message = kind === 'youtube'
      ? { event: 'command', func, args }
      : kind === 'vimeo'
        ? { method: func, value: args[0] }
        : { command: func, args };
    frame.contentWindow.postMessage(
      JSON.stringify(message),
      origin,
    );
  } catch (error) {
    console.error('[MovieStage] Failed to send command to iframe:', error);
  }
}

function formatTime(total: number): string {
  const seconds = Math.max(0, Math.floor(total % 60));
  const minutes = Math.max(0, Math.floor(total / 60));
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

export function MovieStage({
  state,
  onSync,
  onLoad,
  onReaction,
  onAction,
  mode,
}: {
  state: MovieSyncState | null;
  onSync: (playing: boolean, time: number) => void;
  onLoad: (url: string, mediaType: MediaType, category: MediaCategory) => void;
  onReaction: (emoji: string) => void;
  onAction: (action: InteractionAction) => void;
  mode: 'movie' | 'anime';
}) {
  const [url, setUrl] = useState('');
  const [localTime, setLocalTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  const [mediaType, setMediaType] = useState<MediaType>(mode === 'anime' ? 'anime' : 'movie');
  const [category, setCategory] = useState<MediaCategory>('other');
  const frameRef = useRef<HTMLIFrameElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const lastStateRef = useRef<MovieSyncState | null>(null);
  
  const source = state ? parseMediaUrl(state.url) : null;
  const supportsSync = source?.supportsSync ?? false;

  useEffect(() => {
    setMediaType(mode === 'anime' ? 'anime' : 'movie');
  }, [mode]);

  // Keep a locally projected clock so the UI feels instant between sync frames.
  useEffect(() => {
    if (!state) return;
    
    const timeChanged = lastStateRef.current === null || 
      Math.abs(state.time - lastStateRef.current.time) > SYNC_THRESHOLD_MS / 1000;
    
    if (timeChanged) {
      setLocalTime(projectTime(state));
    }
    
    setPlaying(state.playing);
    lastStateRef.current = state;
    
    if (source?.kind === 'youtube') {
      command(frameRef.current, 'youtube', state.playing ? 'playVideo' : 'pauseVideo');
      command(frameRef.current, 'youtube', 'seekTo', [projectTime(state), true]);
    } else if (source?.kind === 'vimeo') {
      command(frameRef.current, 'vimeo', state.playing ? 'play' : 'pause');
      command(frameRef.current, 'vimeo', 'setCurrentTime', [projectTime(state)]);
    } else if (source?.kind === 'dailymotion') {
      command(frameRef.current, 'dailymotion', state.playing ? 'play' : 'pause');
      command(frameRef.current, 'dailymotion', 'seek', [projectTime(state)]);
    } else if (source?.kind === 'mp4' && videoRef.current) {
      const video = videoRef.current;
      if (Math.abs(video.currentTime - projectTime(state)) > 1) {
        video.currentTime = projectTime(state);
      }
      if (state.playing) void video.play().catch(() => setPlaying(false));
      else video.pause();
    }
  }, [state, source?.kind]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || source?.kind !== 'hls' || !source.embedUrl) return;
    if (Hls.isSupported()) {
      const hls = new Hls();
      hlsRef.current = hls;
      hls.loadSource(source.embedUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (state?.playing) void video.play().catch(() => setPlaying(false));
      });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) setError('The HLS stream failed. Check the URL and CORS policy.');
      });
      return () => {
        hls.destroy();
        hlsRef.current = null;
      };
    }
    video.src = source.embedUrl;
    return () => {
      video.removeAttribute('src');
      video.load();
    };
  }, [source?.kind, source?.embedUrl, state?.playing]);

  // Local time progression
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      setLocalTime((t) => t + 0.25);
    }, 250);
    return () => clearInterval(timer);
  }, [playing]);

  const togglePlay = useCallback(() => {
    const next = !playing;
    setPlaying(next);
    onSync(next, localTime);
    onAction('TAP');
  }, [playing, localTime, onSync, onAction]);

  const seek = useCallback((seconds: number) => {
    const next = Math.max(0, localTime + seconds);
    setLocalTime(next);
    onSync(playing, next);
    if (source?.kind === 'youtube') command(frameRef.current, 'youtube', 'seekTo', [next, true]);
    if (source?.kind === 'vimeo') command(frameRef.current, 'vimeo', 'setCurrentTime', [next]);
    if (source?.kind === 'dailymotion') command(frameRef.current, 'dailymotion', 'seek', [next]);
    if (source?.kind === 'mp4' && videoRef.current) videoRef.current.currentTime = next;
  }, [localTime, playing, onSync, source?.kind]);

  const handleLoadMedia = useCallback(() => {
    const trimmedUrl = url.trim();
    if (!trimmedUrl) return;
    
    const parsed = parseMediaUrl(trimmedUrl);
    if (!parsed) {
      setError('That URL is not valid. Use a public video link or direct MP4.');
      return;
    }
    
    setError('');
    onLoad(trimmedUrl, mediaType, category);
    setUrl('');
  }, [url, onLoad, mediaType, category]);

  const handleReaction = useCallback((emoji: string) => {
    onReaction(emoji);
    onAction(emoji === '❤️' ? 'HEART_EMOJI' : emoji === '😂' ? 'LAUGH_EMOJI' : 'TAP');
  }, [onReaction, onAction]);

  return (
    <div className="flex h-full flex-col gap-4">
      <div className="relative aspect-video w-full overflow-hidden rounded-3xl border border-white/15 bg-black/50 shadow-2xl">
        {state && (source?.kind === 'mp4' || source?.kind === 'hls') && source.embedUrl ? (
          <video
            ref={videoRef}
            src={source.embedUrl}
            className="h-full w-full"
            playsInline
            preload="metadata"
            onTimeUpdate={(event) => setLocalTime(event.currentTarget.currentTime)}
            onEnded={() => {
              setPlaying(false);
              onSync(false, 0);
            }}
          />
        ) : state && source?.embedUrl ? (
          <iframe
            ref={frameRef}
            src={source.embedUrl}
            className="h-full w-full"
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            title="Shared player"
          />
        ) : state ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
            <span className="text-5xl">{mode === 'anime' ? '🎌' : '🎬'}</span>
            <p className="max-w-md text-white/80">{source?.note ?? 'No media loaded yet.'}</p>
            <a
              href={state.url}
              target="_blank"
              rel="noreferrer"
              className="btn-ghost text-sm"
              onClick={() => onAction('TAP')}
            >
              Open in a synced window ↗
            </a>
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <span className="text-6xl">{mode === 'anime' ? '🌸' : '🍿'}</span>
            <p className="text-lg font-semibold">Your shared screen is ready</p>
            <p className="text-sm text-white/55">Paste a movie or anime link below to start together.</p>
          </div>
        )}

        {state && supportsSync && (
          <div className="absolute inset-x-0 bottom-0 flex items-center gap-3 bg-gradient-to-t from-black/90 to-transparent px-4 py-3">
            <button onClick={togglePlay} className="text-2xl" aria-label={playing ? 'Pause' : 'Play'}>
              {playing ? '⏸' : '▶️'}
            </button>
            <button onClick={() => seek(-10)} className="text-white/80" aria-label="Back 10 seconds">⏪</button>
            <span className="font-mono text-xs text-white/80">{formatTime(localTime)}</span>
            <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/20" aria-hidden="true">
              <div className="h-full w-full bg-gradient-to-r from-love to-rose opacity-60" />
            </div>
            <button onClick={() => seek(10)} className="text-white/80" aria-label="Forward 10 seconds">⏩</button>
            <span className="text-[10px] uppercase tracking-wider text-white/50">synced</span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          className="input w-auto"
          value={mediaType}
          onChange={(event) => setMediaType(event.target.value as MediaType)}
          aria-label="Media type"
        >
          {MEDIA_TYPES.map((item) => (
            <option key={item} value={item}>{item}</option>
          ))}
        </select>
        <select
          className="input w-auto"
          value={category}
          onChange={(event) => setCategory(event.target.value as MediaCategory)}
          aria-label="Media category"
        >
          {MEDIA_CATEGORIES.map((item) => (
            <option key={item} value={item}>{item}</option>
          ))}
        </select>
        <input
          className="input flex-1"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="Paste a YouTube, Vimeo, Dailymotion or MP4 link…"
          onKeyDown={(e) => e.key === 'Enter' && handleLoadMedia()}
        />
        <button className="btn-primary" onClick={handleLoadMedia}>
          Load for both
        </button>
      </div>
      {error && <p className="text-sm text-[#FF8FAB]" role="alert">{error}</p>}

      <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3">
        <div className="flex items-center gap-2">
          {reactions.map((emoji) => (
            <motion.button
              key={emoji}
              whileHover={{ scale: 1.2 }}
              whileTap={{ scale: 0.9 }}
              onClick={() => handleReaction(emoji)}
              className="text-2xl"
              aria-label={`React with ${emoji}`}
            >
              {emoji}
            </motion.button>
          ))}
        </div>
        <button
          className="btn-ghost text-sm"
          onClick={() => onAction('HOLD')}
          onPointerDown={() => onAction('HOLD')}
        >
          🤝 Hold hands
        </button>
      </div>
    </div>
  );
}
