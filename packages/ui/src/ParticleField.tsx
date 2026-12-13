'use client';

import { motion, AnimatePresence } from 'framer-motion';
import type { ParticleBurst } from '@luminova/engines';
import { useMemo } from 'react';

const glyph: Record<string, string> = {
  heart: '♥',
  star: '✦',
  circle: '•',
  petal: '❀',
  leaf: '🍃',
  snow: '❄',
};

export function ParticleField({ burst, burstKey }: { burst: ParticleBurst | null; burstKey: number }) {
  const particles = useMemo(() => {
    if (!burst) return [];
    return Array.from({ length: burst.count }, (_, i) => ({
      id: i,
      angle: (Math.PI * 2 * i) / burst.count,
      distance: 34 + ((i * 17) % 46),
      delay: (i % 5) * 0.045,
      color: burst.palette[i % burst.palette.length],
      glyph: glyph[burst.shape] ?? '✦',
    }));
  }, [burst]);

  return (
    <AnimatePresence>
      {burst && (
        <motion.div
          key={burstKey}
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          {particles.map((p) => (
            <motion.span
              key={p.id}
              className="absolute text-lg"
              style={{ color: p.color }}
              initial={{ x: 0, y: 0, scale: 0, opacity: 0 }}
              animate={{
                x: Math.cos(p.angle) * p.distance,
                y: Math.sin(p.angle) * p.distance - 20,
                scale: [0, 1.2, 0.8],
                opacity: [0, 1, 0],
              }}
              transition={{ duration: burst.durationMs / 1000, delay: p.delay, ease: 'easeOut' }}
            >
              {p.glyph}
            </motion.span>
          ))}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
