'use client';

import { motion } from 'framer-motion';
import type { AnimationType, Character, ParticleType } from '@luminova/types';
import { generateParticles } from '@luminova/engines';
import { emotionColors, fonts } from '@luminova/tokens';
import { ParticleField } from './ParticleField';

export interface CharacterViewProps {
  character: Character | null;
  animation?: AnimationType;
  intensity?: number;
  particles?: ParticleType | null;
  burstKey?: number;
  online?: boolean;
  size?: number;
  label?: string;
}

/** Maps an explicit action animation to a cute body motion. No emotion inference. */
function motionFor(animation: AnimationType, intensity: number) {
  const i = Math.max(0.3, Math.min(1.6, intensity));
  const loop = { repeat: Infinity, repeatType: 'reverse' as const };

  switch (animation) {
    case 'typing_wiggle':
    case 'hesitate_wiggle':
    case 'drag_wiggle':
      return { rotate: [-5 * i, 5 * i, -5 * i], transition: { duration: 0.34, repeat: Infinity } };
    case 'typing_hyper':
      return { rotate: [-9 * i, 9 * i, -9 * i], y: [0, -3, 0], transition: { duration: 0.18, repeat: Infinity } };
    case 'giggle_bounce':
    case 'laugh_shake':
    case 'jump':
    case 'beat_bounce':
      return { y: [0, -18 * i, 0], scale: [1, 1.04, 1], transition: { duration: 0.55, repeat: Infinity } };
    case 'dance':
      return { rotate: [-12, 12, -12], y: [0, -8, 0], transition: { duration: 0.6, repeat: Infinity } };
    case 'spin':
      return { rotate: [0, 360], transition: { duration: 0.9 } };
    case 'heart_pop':
    case 'heart_bloom':
    case 'heartbeat_pulse':
      return { scale: [1, 1.16 * i, 1, 1.08, 1], transition: { duration: 0.85, repeat: Infinity } };
    case 'shy_blush':
    case 'shy_peek':
    case 'hesitate_peek':
      return { rotate: [0, -8, 0], y: [0, 4, 0], transition: { duration: 1.1, ...loop } };
    case 'sleep_curl':
      return { scale: 0.82, y: 8, rotate: -6, opacity: 0.85, transition: { duration: 1.2 } };
    case 'idle_breathe':
      return { scale: [1, 1.045, 1], y: [0, -2, 0], transition: { duration: 3.6, ...loop } };
    case 'idle_sway':
      return { rotate: [-3, 3, -3], transition: { duration: 2.6, ...loop } };
    case 'hold_glow':
    case 'hold_pulse':
    case 'glow':
    case 'focus_glow':
      return { scale: [1, 1.07, 1], opacity: [1, 0.88, 1], transition: { duration: 1.4, repeat: Infinity } };
    case 'wave_goodbye':
      return { rotate: [-10, 10, -10, 10, 0], transition: { duration: 1.2 } };
    case 'paint':
      return { rotate: [-6, 6, -6], transition: { duration: 0.8, repeat: Infinity } };
    case 'scroll_float':
      return { y: [0, -10, 0], rotate: [0, 3, 0], transition: { duration: 1.4, ...loop } };
    case 'tap_pop':
    case 'tap_spark':
      return { scale: [1, 1.2, 1], y: [0, -6, 0], transition: { duration: 0.45 } };
    case 'breath_bloom':
      return { scale: [1, 1.12, 1], transition: { duration: 4, ...loop } };
    case 'peek':
      return { x: [0, 10, 0], opacity: [1, 0.7, 1], transition: { duration: 0.9, repeat: Infinity } };
    default:
      return { scale: [1, 1.02, 1], transition: { duration: 2.4, ...loop } };
  }
}

export function CharacterView({
  character,
  animation = 'idle_breathe',
  intensity = 1,
  particles = null,
  burstKey = 0,
  online = false,
  size = 150,
  label,
}: CharacterViewProps) {
  const burst = generateParticles(particles);
  const accent = character?.accent ?? emotionColors.love;
  const skin = character?.skinTone ?? '#FFD9BE';
  const hair = character?.hairStyle ?? 'wave';
  const isShy = ['shy_blush', 'shy_peek', 'hesitate_peek'].includes(animation);
  const isAsleep = animation === 'sleep_curl';

  return (
    <div className="relative flex flex-col items-center" style={{ width: size }}>
      <motion.div
        className="relative"
        style={{ width: size, height: size }}
        animate={motionFor(animation, intensity)}
      >
        <ParticleField burst={burst} burstKey={burstKey} />

        <div
          className="absolute inset-2 rounded-full shadow-2xl"
          style={{
            background: `radial-gradient(circle at 35% 28%, #ffffff55, ${accent} 58%, ${accent}bb)`,
            boxShadow: online ? `0 0 34px ${accent}, 0 18px 40px #08041480` : '0 18px 40px #08041480',
            border: '2px solid rgba(255,255,255,0.45)',
          }}
        />

        {/* Hair */}
        <div
          className="absolute left-1/2 top-[6%] -translate-x-1/2 rounded-t-full"
          style={{
            width: size * 0.7,
            height: size * (hair === 'bun' ? 0.3 : 0.44),
            background: hair === 'bun' ? '#3B2233' : '#5A3246',
            borderRadius: hair === 'bun' ? '999px 999px 40% 40%' : '999px 999px 30% 30%',
          }}
        >
          {hair === 'bun' && (
            <div className="absolute -top-4 left-1/2 h-8 w-8 -translate-x-1/2 rounded-full bg-[#3B2233]" />
          )}
        </div>

        {/* Face */}
        <div
          className="absolute left-1/2 top-[30%] -translate-x-1/2 rounded-full"
          style={{ width: size * 0.72, height: size * 0.6, background: skin }}
        >
          {/* Eyes */}
          <div className="absolute top-[34%] left-[24%] flex gap-[26%]">
            <div
              className="rounded-full bg-[#2B1B2E]"
              style={{ width: size * 0.075, height: isAsleep ? 3 : size * 0.11 }}
            />
            <div
              className="rounded-full bg-[#2B1B2E]"
              style={{ width: size * 0.075, height: isAsleep ? 3 : size * 0.11 }}
            />
          </div>

          {/* Blush */}
          <motion.div
            className="absolute top-[54%] left-[12%] flex gap-[52%]"
            animate={{ opacity: isShy ? 0.9 : 0.18 }}
            transition={{ duration: 0.35 }}
          >
            <div className="h-3 w-6 rounded-full bg-[#FF6B8A]" style={{ filter: 'blur(3px)' }} />
            <div className="h-3 w-6 rounded-full bg-[#FF6B8A]" style={{ filter: 'blur(3px)' }} />
          </motion.div>

          {/* Mouth */}
          <div
            className="absolute left-1/2 -translate-x-1/2 rounded-full bg-[#B04060]"
            style={{
              top: '62%',
              width: size * (isAsleep ? 0.1 : 0.16),
              height: size * (isAsleep ? 0.02 : 0.07),
            }}
          />
        </div>

        {isAsleep && (
          <motion.span
            className="absolute -top-2 right-1 text-lg font-bold text-white"
            animate={{ y: [0, -14], opacity: [1, 0] }}
            transition={{ duration: 1.6, repeat: Infinity }}
          >
            Z
          </motion.span>
        )}
      </motion.div>

      <span
        className="mt-2 text-center text-sm font-medium"
        style={{ fontFamily: fonts.body, color: '#FFF6FA' }}
      >
        {label ?? character?.name ?? 'Partner'}
        {online && <span className="ml-1 text-[#7FFFD4]">●</span>}
      </span>
    </div>
  );
}
