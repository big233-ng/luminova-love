import type { SfxId } from '@luminova/types';

interface WebkitWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

const tones: Record<SfxId, number[]> = {
  'tap-pop': [520, 740],
  'heart-bloom': [440, 660, 880],
  'giggle-bubble': [600, 780, 620],
  'shy-peek': [420, 500],
  'scroll-whoosh': [240, 160],
  'sparkle-ting': [880, 1320],
  'idle-breathe': [280, 320],
};

let context: AudioContext | null = null;

function audioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Context = window.AudioContext ?? (window as WebkitWindow).webkitAudioContext;
  if (!Context) return null;
  context ??= new Context();
  return context;
}

/** Play a real, generated non-verbal tone with the Web Audio API. */
export async function playSfx(sfx: SfxId | null): Promise<void> {
  if (!sfx) return;
  const ctx = audioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') await ctx.resume();

  const now = ctx.currentTime;
  const frequencies = tones[sfx];
  frequencies.forEach((frequency, index) => {
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = now + index * 0.09;
    oscillator.type = sfx === 'scroll-whoosh' ? 'sine' : 'triangle';
    oscillator.frequency.setValueAtTime(frequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(
      Math.max(80, frequency * (sfx === 'scroll-whoosh' ? 0.55 : 1.08)),
      start + 0.18,
    );
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.08, start + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.26);
  });
}
