import type { SfxId } from '@luminova/types';
import type { AnimationType, ParticleType } from '@luminova/types';

/** Expression = animation + particles + optional non-verbal sound. */
export interface Expression {
  animation: AnimationType;
  particles: ParticleType | null;
  sfx: SfxId | null;
  durationMs: number;
  intensity: number;
}

export const expressionMap: Record<AnimationType, Expression> = {
  idle: { animation: 'idle', particles: null, sfx: null, durationMs: 2200, intensity: 0.6 },
  idle_breathe: { animation: 'idle_breathe', particles: 'soft_glow', sfx: 'idle-breathe', durationMs: 3600, intensity: 0.5 },
  idle_sway: { animation: 'idle_sway', particles: null, sfx: null, durationMs: 2600, intensity: 0.5 },
  jump: { animation: 'jump', particles: 'sparkles', sfx: 'tap-pop', durationMs: 700, intensity: 1 },
  spin: { animation: 'spin', particles: 'sparkles', sfx: 'scroll-whoosh', durationMs: 900, intensity: 1 },
  glow: { animation: 'glow', particles: 'soft_glow', sfx: null, durationMs: 1200, intensity: 0.8 },
  hold_glow: { animation: 'hold_glow', particles: 'soft_glow', sfx: null, durationMs: 1400, intensity: 0.9 },
  hold_pulse: { animation: 'hold_pulse', particles: 'soft_glow', sfx: null, durationMs: 1200, intensity: 1 },
  heartbeat_pulse: { animation: 'heartbeat_pulse', particles: 'heart_sparkles', sfx: 'heart-bloom', durationMs: 900, intensity: 1.2 },
  breath_bloom: { animation: 'breath_bloom', particles: 'soft_glow', sfx: 'idle-breathe', durationMs: 4000, intensity: 0.6 },
  dance: { animation: 'dance', particles: 'sparkles', sfx: null, durationMs: 1600, intensity: 1.1 },
  sleep_curl: { animation: 'sleep_curl', particles: 'soft_glow', sfx: null, durationMs: 5000, intensity: 0.4 },
  wave_goodbye: { animation: 'wave_goodbye', particles: 'sparkles', sfx: null, durationMs: 1100, intensity: 0.9 },
  stretch: { animation: 'stretch', particles: 'soft_glow', sfx: null, durationMs: 1300, intensity: 0.8 },
  paint: { animation: 'paint', particles: 'typing_spark', sfx: 'sparkle-ting', durationMs: 1000, intensity: 0.8 },
  peek: { animation: 'peek', particles: 'sparkles', sfx: 'shy-peek', durationMs: 900, intensity: 0.9 },
  shrink_bounce: { animation: 'shrink_bounce', particles: null, sfx: 'tap-pop', durationMs: 700, intensity: 0.9 },
  grow_pop: { animation: 'grow_pop', particles: 'tap_spark', sfx: 'tap-pop', durationMs: 700, intensity: 1.1 },
  drag_wiggle: { animation: 'drag_wiggle', particles: null, sfx: null, durationMs: 800, intensity: 0.8 },
  scroll_float: { animation: 'scroll_float', particles: 'soft_glow', sfx: 'scroll-whoosh', durationMs: 1000, intensity: 0.6 },
  tap_pop: { animation: 'tap_pop', particles: 'tap_spark', sfx: 'tap-pop', durationMs: 600, intensity: 1 },
  tap_spark: { animation: 'tap_spark', particles: 'sparkles', sfx: 'sparkle-ting', durationMs: 600, intensity: 1.2 },
  tap_shiver: { animation: 'tap_shiver', particles: 'soft_glow', sfx: null, durationMs: 500, intensity: 0.7 },
  tap_soft: { animation: 'tap_soft', particles: null, sfx: 'tap-pop', durationMs: 600, intensity: 0.5 },
  typing_wiggle: { animation: 'typing_wiggle', particles: 'typing_spark', sfx: null, durationMs: 700, intensity: 0.7 },
  typing_hyper: { animation: 'typing_hyper', particles: 'typing_spark', sfx: null, durationMs: 550, intensity: 1.3 },
  typing_pause_dotdotdot: { animation: 'typing_pause_dotdotdot', particles: null, sfx: null, durationMs: 1600, intensity: 0.5 },
  erase_scribble: { animation: 'erase_scribble', particles: 'erase_dust', sfx: 'scroll-whoosh', durationMs: 700, intensity: 0.9 },
  rewrite_loop: { animation: 'rewrite_loop', particles: 'erase_dust', sfx: null, durationMs: 900, intensity: 0.9 },
  shy_blush: { animation: 'shy_blush', particles: 'blush_dust', sfx: 'shy-peek', durationMs: 1500, intensity: 0.8 },
  shy_peek: { animation: 'shy_peek', particles: 'blush_dust', sfx: 'shy-peek', durationMs: 1200, intensity: 0.9 },
  heart_pop: { animation: 'heart_pop', particles: 'heart_sparkles', sfx: 'heart-bloom', durationMs: 1100, intensity: 1.1 },
  heart_bloom: { animation: 'heart_bloom', particles: 'heart_sparkles', sfx: 'heart-bloom', durationMs: 1400, intensity: 1 },
  giggle_bounce: { animation: 'giggle_bounce', particles: 'giggle_bubbles', sfx: 'giggle-bubble', durationMs: 1100, intensity: 1 },
  laugh_shake: { animation: 'laugh_shake', particles: 'giggle_bubbles', sfx: 'giggle-bubble', durationMs: 1200, intensity: 1.2 },
  focus_glow: { animation: 'focus_glow', particles: 'focus_rays', sfx: null, durationMs: 1800, intensity: 0.8 },
  focus_zoom_in: { animation: 'focus_zoom_in', particles: 'focus_rays', sfx: null, durationMs: 900, intensity: 0.9 },
  thinking_dotdotdot: { animation: 'thinking_dotdotdot', particles: null, sfx: null, durationMs: 1700, intensity: 0.5 },
  thinking_cloud: { animation: 'thinking_cloud', particles: 'soft_glow', sfx: null, durationMs: 1900, intensity: 0.5 },
  hesitate_wiggle: { animation: 'hesitate_wiggle', particles: null, sfx: null, durationMs: 900, intensity: 0.6 },
  hesitate_peek: { animation: 'hesitate_peek', particles: 'blush_dust', sfx: null, durationMs: 1100, intensity: 0.6 },
  beat_bounce: { animation: 'beat_bounce', particles: 'sparkles', sfx: null, durationMs: 500, intensity: 1.1 },
  cuddle_snug: { animation: 'cuddle_snug', particles: 'heart_sparkles', sfx: 'heart-bloom', durationMs: 3200, intensity: 1.1 },
  cuddle_nuzzle: { animation: 'cuddle_nuzzle', particles: 'heart_sparkles', sfx: 'heart-bloom', durationMs: 2600, intensity: 1 },
};
