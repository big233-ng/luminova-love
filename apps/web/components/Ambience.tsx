'use client';

import type { CSSProperties } from 'react';

/**
 * Ambient life layer: a few hearts and sparkles perpetually drifting up the
 * screen, like dust motes in warm light. Pure CSS transform/opacity
 * animation (compositor-only, no JS per frame), hidden automatically on
 * low-power devices and for reduced-motion users (see globals.css).
 */

const GLYPHS = ['💗', '✨', '💖', '⭐', '💕', '✦', '💞', '🤍'] as const;

// Deterministic pseudo-random field (same on server + client, no hydration
// mismatch): spread across the width with varied size, speed and sway.
const PARTICLES = Array.from({ length: 16 }, (_, i) => {
  const seed = (i * 37 + 11) % 100;
  return {
    glyph: GLYPHS[i % GLYPHS.length],
    left: `${(seed * 97 + i * 13) % 100}%`,
    fontSize: 11 + ((i * 7) % 4) * 4,
    duration: 16 + ((i * 5) % 7) * 3,
    delay: -((i * 29) % 22),
    opacity: 0.3 + ((i * 3) % 4) * 0.12,
    drift: `${((i * 41) % 70) - 35}px`,
  };
});

export function Ambience() {
  return (
    <div className="ambience" aria-hidden="true">
      {PARTICLES.map((particle, index) => {
        const style = {
          left: particle.left,
          fontSize: particle.fontSize,
          animationDuration: `${particle.duration}s`,
          animationDelay: `${particle.delay}s`,
          ['--ambience-opacity' as string]: particle.opacity,
          ['--ambience-drift' as string]: particle.drift,
        } as CSSProperties;
        return (
          <span key={index} style={style}>
            {particle.glyph}
          </span>
        );
      })}
    </div>
  );
}
