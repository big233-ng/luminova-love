'use client';

import { useCallback, useState } from 'react';
import type { InteractionAction, WaveState } from '@luminova/types';

interface BuildersPanelProps {
  wave: WaveState | null;
  userName: string;
  onUpdate: (patch: Record<string, unknown>) => void;
  onAction: (action: InteractionAction) => void;
}

const blocks = ['🪴', '🛋️', '🕯️', '🖼️', '📚', '⭐', '🛏️', '🎵', ''];
const COLS = 8;
const ROWS = 4;

/** Wave 67: Shared cooperative 8x4 cozy room grid builder. */
export function BuildersPanel({ wave, userName, onUpdate, onAction }: BuildersPanelProps) {
  const [brush, setBrush] = useState('🪴');
  const cells = (wave?.state?.grid as Record<string, string> | undefined) ?? {};

  const toggleCell = useCallback(
    (key: string) => {
      const next = { ...cells };
      if (!brush || next[key] === brush) delete next[key];
      else next[key] = brush;
      onUpdate({ grid: next, lastEditedBy: userName });
      onAction('WORLD_DECORATE');
    },
    [brush, cells, onAction, onUpdate, userName],
  );

  return (
    <div className="mt-3 space-y-2 rounded-2xl border border-white/10 bg-black/20 p-3">
      <div className="flex items-center justify-between text-xs">
        <span className="text-white/75">Shared layout builder</span>
        <button
          onClick={() => onUpdate({ grid: {} })}
          className="text-[11px] text-white/45 hover:text-white"
        >
          Clear grid
        </button>
      </div>

      <div className="flex flex-wrap gap-1">
        {blocks.map((item, idx) => (
          <button
            key={idx}
            onClick={() => setBrush(item)}
            className={`rounded-lg px-2 py-1 text-sm ${
              brush === item ? 'bg-white/25 text-white' : 'bg-white/5 text-white/60 hover:bg-white/10'
            }`}
            title={item || 'Eraser'}
          >
            {item || '🧹'}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-8 gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-2">
        {Array.from({ length: ROWS * COLS }).map((_, index) => {
          const key = `${Math.floor(index / COLS)}-${index % COLS}`;
          const value = cells[key] ?? '';
          return (
            <button
              key={key}
              onClick={() => toggleCell(key)}
              className="flex aspect-square items-center justify-center rounded-md border border-white/10 bg-black/25 text-sm hover:bg-white/10"
              aria-label={`Grid cell ${key}`}
            >
              {value}
            </button>
          );
        })}
      </div>
    </div>
  );
}
