'use client';

import { useCallback } from 'react';
import { motion } from 'framer-motion';
import type { ActivityType } from '@luminova/types';

const activities: { id: ActivityType; emoji: string; label: string }[] = [
  { id: 'movie', emoji: '🎬', label: 'Movie room' },
  { id: 'anime', emoji: '🌸', label: 'Anime' },
  { id: 'games', emoji: '🎮', label: 'Our games' },
  { id: 'music', emoji: '🎵', label: 'Music' },
  { id: 'drawing', emoji: '🎨', label: 'Draw together' },
  { id: 'world', emoji: '🌍', label: 'Shared world' },
  { id: 'characters', emoji: '🧸', label: 'Characters' },
  { id: 'chat', emoji: '💬', label: 'Just talk' },
  { id: 'waves', emoji: '🌊', label: '70 waves' },
];

export function ActivityBar({
  active,
  onChange,
}: {
  active: ActivityType;
  onChange: (activity: ActivityType) => void;
}) {
  const handleChange = useCallback((id: ActivityType) => {
    onChange(id);
  }, [onChange]);

  return (
    <nav
      className="scroll-thin flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible"
      role="tablist"
      aria-label="Activity selection"
    >
      {activities.map((item) => {
        const selected = active === item.id;
        return (
          <motion.button
            key={item.id}
            onClick={() => handleChange(item.id)}
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.96 }}
            className={`flex shrink-0 items-center gap-2 rounded-2xl border px-3 py-2 text-sm transition ${
              selected
                ? 'border-white/30 bg-white/18 text-white'
                : 'border-white/10 bg-white/[0.04] text-white/60 hover:text-white hover:border-white/20'
            }`}
            role="tab"
            aria-selected={selected}
            aria-controls="activity-panel"
          >
            <span className="text-lg" aria-hidden="true">{item.emoji}</span>
            <span className="activity-label">{item.label}</span>
          </motion.button>
        );
      })}
    </nav>
  );
}
