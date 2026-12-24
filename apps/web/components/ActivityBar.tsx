'use client';

import { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import type { ActivityType } from '@luminova/types';
import { scrollToElement } from '@/lib/scroll';

const activities: { id: ActivityType; emoji: string; label: string; tint: string }[] = [
  { id: 'movie', emoji: '🎬', label: 'Movie night', tint: '#ff2d55' },
  { id: 'anime', emoji: '🌸', label: 'Anime', tint: '#ff9db0' },
  { id: 'games', emoji: '🎮', label: 'Games', tint: '#1e40af' },
  { id: 'music', emoji: '🎵', label: 'Music', tint: '#38bdf8' },
  { id: 'studio', emoji: '🎚️', label: 'Studio', tint: '#38bdf8' },
  { id: 'dates', emoji: '💘', label: 'Dates', tint: '#ff2d55' },
  { id: 'browse', emoji: '🧭', label: 'Browse', tint: '#ffb020' },
  { id: 'drawing', emoji: '🎨', label: 'Draw', tint: '#3b82f6' },
  { id: 'snap', emoji: '📸', label: 'Snap', tint: '#1d7aff' },
  { id: 'world', emoji: '🌍', label: 'Our world', tint: '#ffb020' },
  { id: 'characters', emoji: '🧸', label: 'Avatars', tint: '#1d7aff' },
  { id: 'chat', emoji: '💬', label: 'Just talk', tint: '#ff2d55' },
  { id: 'waves', emoji: '🌊', label: 'Waves', tint: '#38bdf8' },
];

export function ActivityBar({
  active,
  partnerActivity,
  onChange,
}: {
  active: ActivityType;
  /** Where the partner currently is, so both of you can see it on the dock. */
  partnerActivity?: ActivityType | null;
  onChange: (activity: ActivityType) => void;
}) {
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // On phones the dock scrolls sideways: keep the active tab in view, even
  // when it was chosen from a shortcut tile or by the partner.
  useEffect(() => {
    scrollToElement(itemRefs.current[active], { block: 'nearest', inline: 'center' });
  }, [active]);

  return (
    <nav
      className="scroll-thin activity-dock flex gap-1 overflow-x-auto rounded-[22px] border border-white/10 bg-[#0a2148]/75 p-1.5 shadow-[0_18px_50px_-22px_rgba(0,0,0,0.9)] backdrop-blur-md sm:gap-1.5 sm:p-2"
      style={{
        WebkitMaskImage:
          'linear-gradient(90deg, transparent, black 20px, black calc(100% - 20px), transparent)',
        maskImage:
          'linear-gradient(90deg, transparent, black 20px, black calc(100% - 20px), transparent)',
      }}
      role="tablist"
      aria-label="Choose what to do together"
    >
      {activities.map((item) => {
        const selected = active === item.id;
        const partnerIsHere = Boolean(partnerActivity && partnerActivity === item.id);
        return (
          <motion.button
            key={item.id}
            ref={(node) => {
              itemRefs.current[item.id] = node;
            }}
            type="button"
            onClick={() => onChange(item.id)}
            whileTap={{ scale: 0.95 }}
            className={`relative flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[16px] px-3 py-2.5 text-[13px] font-semibold transition-colors sm:gap-2 sm:px-3.5 ${
              selected ? 'text-white' : 'text-white/55 hover:bg-white/[0.06] hover:text-white/90'
            }`}
            role="tab"
            aria-selected={selected}
            aria-controls="activity-panel"
            style={selected ? undefined : undefined}
          >
            {selected && (
              <motion.span
                layoutId="activity-active-pill"
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                className="absolute inset-0 rounded-[16px]"
                style={{
                  background: `linear-gradient(135deg, ${item.tint}, #1d7aff 130%)`,
                  boxShadow: `0 10px 26px -8px ${item.tint}99`,
                }}
                aria-hidden="true"
              />
            )}
            <motion.span
              className="relative text-base leading-none"
              aria-hidden="true"
              animate={{ scale: selected ? 1.25 : 1, rotate: selected ? [0, -10, 8, 0] : 0 }}
              transition={{ type: 'spring', stiffness: 420, damping: 18 }}
            >
              {item.emoji}
            </motion.span>
            <span className="activity-label relative whitespace-nowrap">{item.label}</span>
            {partnerIsHere && !selected && (
              <span
                className="relative ml-0.5 h-1.5 w-1.5 rounded-full bg-emerald-300 shadow-[0_0_8px_2px_rgba(110,231,183,0.55)]"
                title="Your partner is in here"
                aria-label="Your partner is in here"
              />
            )}
          </motion.button>
        );
      })}
    </nav>
  );
}
