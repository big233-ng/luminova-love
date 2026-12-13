'use client';

import { useMemo } from 'react';
import { motion } from 'framer-motion';
import type { TimelineEntry } from '@luminova/types';

const glyph: Record<string, string> = {
  heart: '♥',
  media: '🎬',
  action: '✦',
  chat: '💬',
  interaction: '✨',
  game: '🎮',
  world: '🌍',
};

function formatTimestamp(timestamp: number): string {
  return new Date(timestamp).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function TimelinePanel({ entries }: { entries: TimelineEntry[] }) {
  const displayEntries = useMemo(() => 
    [...entries].reverse().slice(0, 100),
    [entries]
  );

  return (
    <div 
      className="scroll-thin h-full overflow-y-auto rounded-3xl border border-white/15 bg-white/[0.04] p-5 backdrop-blur-xl"
      role="log"
      aria-label="Activity timeline"
      aria-live="polite"
    >
      <h3 className="font-heading text-lg font-semibold">Our little history</h3>
      <p className="mb-5 text-xs text-white/45">every tiny thing you do together, kept here</p>
      
      <div className="space-y-3">
        {displayEntries.length === 0 ? (
          <p className="font-hand text-xl text-white/50">your story starts with one tap ✨</p>
        ) : (
          displayEntries.map((entry, index) => (
            <motion.div
              key={entry.id}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: Math.min(index * 0.02, 0.4) }}
              className="flex gap-3 rounded-2xl border border-white/10 bg-white/[0.05] p-3"
              role="listitem"
            >
              <span className="text-xl" aria-hidden="true">
                {glyph[entry.type] ?? '✦'}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{entry.label}</p>
                <time 
                  className="text-[10px] text-white/40"
                  dateTime={new Date(entry.createdAt).toISOString()}
                >
                  {formatTimestamp(entry.createdAt)}
                </time>
              </div>
            </motion.div>
          ))
        )}
      </div>
      
      {entries.length > 100 && (
        <p className="mt-4 text-center text-xs text-white/40">
          Showing last 100 of {entries.length} entries
        </p>
      )}
    </div>
  );
}
