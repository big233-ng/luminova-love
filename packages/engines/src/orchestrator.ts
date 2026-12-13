import type { AnimationType, InteractionAction, StylePackId } from '@luminova/types';
import { generateAnimation, type AnimationEvent } from './animation-engine';
import { generateParticles, type ParticleBurst } from './particle-engine';

export interface WorldEffect {
  tint: string | null;
  effect: string | null;
  durationMs: number;
}

const worldMap: Partial<Record<AnimationType, { tint: string | null; effect: string | null }>> = {
  shy_blush: { tint: '#FFDDEE', effect: 'world_soft_pink' },
  shy_peek: { tint: '#FFDDEE', effect: 'world_peek' },
  giggle_bounce: { tint: '#DFFFF4', effect: 'world_giggle_bubbles' },
  laugh_shake: { tint: '#DFFFF4', effect: 'world_giggle_bubbles' },
  heart_pop: { tint: '#FFE3EA', effect: 'world_heart_floating' },
  heart_bloom: { tint: '#FFE3EA', effect: 'world_heart_floating' },
  heartbeat_pulse: { tint: '#FFD6E0', effect: 'world_pulse' },
  typing_wiggle: { tint: null, effect: 'world_pulse_soft' },
  typing_hyper: { tint: null, effect: 'world_pulse_soft' },
  idle_breathe: { tint: null, effect: 'world_breathe' },
};

/** The single entry point used by web, mobile, and the realtime service. */
export function orchestrate(
  action: InteractionAction,
  userId: string,
  stylePack: StylePackId = 'cute',
): {
  event: AnimationEvent;
  particles: ParticleBurst | null;
  world: WorldEffect;
  timelineType: string;
} {
  const event = generateAnimation(action, userId, stylePack);
  const particles = generateParticles(event.expression.particles, stylePack);
  const mapped = worldMap[event.animation];

  return {
    event,
    particles,
    world: {
      tint: mapped?.tint ?? null,
      effect: mapped?.effect ?? null,
      durationMs: event.durationMs,
    },
    timelineType: `action:${action}`,
  };
}

/** Two characters react to each other — mirrors action, never infers emotion. */
export function mirrorToPartner(animation: AnimationType): AnimationType {
  const pairs: Partial<Record<AnimationType, AnimationType>> = {
    heart_pop: 'heart_bloom',
    heart_bloom: 'heart_pop',
    shy_blush: 'shy_peek',
    shy_peek: 'shy_blush',
    giggle_bounce: 'laugh_shake',
    laugh_shake: 'giggle_bounce',
  };
  return pairs[animation] ?? animation;
}
