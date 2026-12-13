import type { AnimationType, InteractionAction, StylePackId } from '@luminova/types';
import { stylePacks } from '@luminova/tokens';
import { actionMap, animationPriority } from './action-map';
import { expressionMap, type Expression } from './expression-map';

export interface AnimationEvent {
  userId: string;
  animation: AnimationType;
  expression: Expression;
  priority: number;
  startedAt: number;
  durationMs: number;
}

/**
 * Resolves an action into a fully described animation event.
 * Style packs only change timing/intensity/particles — never meaning.
 */
export function generateAnimation(
  action: InteractionAction,
  userId = 'local',
  stylePack: StylePackId = 'cute',
): AnimationEvent {
  const animation = actionMap[action] ?? 'idle_breathe';
  const base = expressionMap[animation];
  const pack = stylePacks[stylePack];

  const durationMs = Math.round(base.durationMs / pack.animationSpeed);
  const intensity = Number((base.intensity * (0.75 + pack.bounce * 0.25)).toFixed(2));
  const particles = pack.particleDensity < 0.5 ? null : base.particles;

  return {
    userId,
    animation,
    expression: { ...base, durationMs, intensity, particles },
    priority: animationPriority[animation] ?? 10,
    startedAt: Date.now(),
    durationMs,
  };
}

/** Picks the winner from a burst of simultaneous actions (highest priority). */
export function pickDominant(events: AnimationEvent[]): AnimationEvent | null {
  if (!events.length) return null;
  return events.reduce((best, current) =>
    current.priority > best.priority ? current : best,
  );
}
