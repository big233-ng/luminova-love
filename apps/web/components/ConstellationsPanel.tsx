'use client';

import { useCallback, useState } from 'react';
import type { InteractionAction, WaveState } from '@luminova/types';

interface StarPoint {
  x: number;
  y: number;
  by: string;
}

interface SavedConstellation {
  id: string;
  name: string;
  stars: StarPoint[];
}

interface ConstellationsPanelProps {
  wave: WaveState | null;
  userName: string;
  onUpdate: (patch: Record<string, unknown>) => void;
  onAction: (action: InteractionAction) => void;
}

/** Wave 63: Shared night-sky constellation drawing canvas. */
export function ConstellationsPanel({
  wave,
  userName,
  onUpdate,
  onAction,
}: ConstellationsPanelProps) {
  const [name, setName] = useState('');
  const stars = (wave?.state?.stars as StarPoint[] | undefined) ?? [];
  const saved = (wave?.state?.constellations as SavedConstellation[] | undefined) ?? [];

  const addStar = useCallback(
    (event: React.MouseEvent<SVGSVGElement>) => {
      if (stars.length >= 18) return;
      const rect = event.currentTarget.getBoundingClientRect();
      const x = Math.round(((event.clientX - rect.left) / Math.max(1, rect.width)) * 100);
      const y = Math.round(((event.clientY - rect.top) / Math.max(1, rect.height)) * 100);
      onUpdate({ stars: [...stars, { x, y, by: userName }] });
      onAction('TAP');
    },
    [onAction, onUpdate, stars, userName],
  );

  const saveConstellation = useCallback(() => {
    const trimmed = name.trim();
    if (!trimmed || stars.length < 2) return;
    const next: SavedConstellation = {
      id: `const-${Date.now()}`,
      name: trimmed,
      stars,
    };
    onUpdate({
      constellations: [next, ...saved].slice(0, 12),
      stars: [],
    });
    setName('');
    onAction('HEART_EMOJI');
  }, [name, onAction, onUpdate, saved, stars]);

  return (
    <div className="mt-3 space-y-2 rounded-2xl border border-white/10 bg-black/20 p-3">
      <div className="flex items-center justify-between text-xs">
        <span className="text-white/75">Tap sky to place stars ({stars.length}/18)</span>
        {stars.length > 0 && (
          <button
            onClick={() => onUpdate({ stars: [] })}
            className="text-[11px] text-white/50 hover:text-white"
          >
            Clear sky
          </button>
        )}
      </div>

      <svg
        viewBox="0 0 100 60"
        onClick={addStar}
        className="h-36 w-full cursor-crosshair rounded-xl border border-indigo-400/20 bg-gradient-to-b from-[#0a0820] to-[#1a103d]"
        role="img"
        aria-label="Constellation night sky canvas"
      >
        {stars.map((star, idx) => {
          const prev = stars[idx - 1];
          return (
            <g key={`${star.x}-${star.y}-${idx}`}>
              {prev && (
                <line
                  x1={prev.x}
                  y1={(prev.y / 100) * 60}
                  x2={star.x}
                  y2={(star.y / 100) * 60}
                  stroke="rgba(167, 139, 250, 0.65)"
                  strokeWidth="0.6"
                />
              )}
              <circle cx={star.x} cy={(star.y / 100) * 60} r="1.6" fill="#FFE66D" />
            </g>
          );
        })}
      </svg>

      <div className="flex gap-2">
        <input
          className="input min-w-0 flex-1 text-xs"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name constellation…"
          maxLength={32}
        />
        <button
          className="btn-ghost text-xs"
          disabled={!name.trim() || stars.length < 2}
          onClick={saveConstellation}
        >
          Save
        </button>
      </div>

      {saved.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {saved.map((item) => (
            <span
              key={item.id}
              className="rounded-full border border-indigo-400/25 bg-indigo-500/15 px-2.5 py-0.5 text-[11px] text-indigo-200"
            >
              ✦ {item.name} ({item.stars.length})
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
