'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { WaveState } from '@luminova/types';

interface VisualizerWavePanelProps {
  wave: WaveState | null;
  onUpdate: (patch: Record<string, unknown>) => void;
}

/** Wave 52: Real Web Audio AnalyserNode frequency visualizer using microphone input. */
export function VisualizerWavePanel({ wave, onUpdate }: VisualizerWavePanelProps) {
  const [active, setActive] = useState(false);
  const [error, setError] = useState('');
  const [bars, setBars] = useState<number[]>(() => Array.from({ length: 16 }, () => 0));
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number>(0);

  const stop = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (ctxRef.current) {
      void ctxRef.current.close();
      ctxRef.current = null;
    }
    setActive(false);
    setBars(Array.from({ length: 16 }, () => 0));
  }, []);

  useEffect(() => () => stop(), [stop]);

  const start = useCallback(async () => {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Audio input is unavailable in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      const AudioCtx = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        stream.getTracks().forEach((t) => t.stop());
        setError('Web Audio API is unavailable in this browser.');
        return;
      }
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);

      streamRef.current = stream;
      ctxRef.current = ctx;
      setActive(true);
      onUpdate({ visualizer: 'active', source: 'web-audio-analyser' });

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        const next = Array.from({ length: 16 }, (_, idx) => Math.round(((data[idx] ?? 0) / 255) * 100));
        setBars(next);
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Microphone permission was denied.');
      onUpdate({ visualizer: 'denied' });
    }
  }, [onUpdate]);

  return (
    <div className="mt-3 space-y-2 rounded-2xl border border-white/10 bg-black/20 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-white/75">Live Web Audio analyser</span>
        <button
          onClick={active ? stop : () => void start()}
          className="btn-ghost px-3 py-1 text-xs"
        >
          {active ? 'Stop mic' : 'Start mic visualizer'}
        </button>
      </div>
      <div className="flex h-16 items-end gap-1 rounded-xl bg-black/30 p-2" aria-label="Audio spectrum">
        {bars.map((height, index) => (
          <div
            key={index}
            className="flex-1 rounded-t bg-gradient-to-t from-[#FF4D67] to-[#7FFFD4] transition-all duration-75"
            style={{ height: `${Math.max(8, height)}%`, opacity: active ? 0.9 : 0.25 }}
          />
        ))}
      </div>
      {error && <p className="text-[11px] text-[#FF8FAB]">{error}</p>}
      {!active && !error && (
        <p className="text-[11px] text-white/45">
          Uses real microphone spectrum via Web Audio AnalyserNode ({String(wave?.state?.visualizer ?? 'idle')}).
        </p>
      )}
    </div>
  );
}
