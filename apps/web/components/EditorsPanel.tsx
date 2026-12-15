'use client';

import { useCallback, useState } from 'react';
import type { InteractionAction, SeasonId, WaveState, WorldState } from '@luminova/types';
import { seasons } from '@luminova/tokens';

interface EditorsPanelProps {
  wave: WaveState | null;
  world: WorldState | null;
  userName: string;
  onUpdate: (patch: Record<string, unknown>) => void;
  onWorldUpdate: (patch: Partial<WorldState>) => void;
  onAction: (action: InteractionAction) => void;
}

/** Wave 68: Shared live editor for couple motto, world tint, and season values. */
export function EditorsPanel({
  wave,
  world,
  userName,
  onUpdate,
  onWorldUpdate,
  onAction,
}: EditorsPanelProps) {
  const savedMotto = String(wave?.state?.motto ?? 'Together across every mile');
  const [motto, setMotto] = useState(savedMotto);
  const [tint, setTint] = useState(world?.tint ?? '#FF4D67');

  const apply = useCallback(() => {
    onUpdate({
      motto: motto.trim() || savedMotto,
      tint,
      editedBy: userName,
      editedAt: Date.now(),
    });
    onWorldUpdate({ tint });
    onAction('WORLD_DECORATE');
  }, [motto, onAction, onUpdate, onWorldUpdate, savedMotto, tint, userName]);

  return (
    <div className="mt-3 space-y-2.5 rounded-2xl border border-white/10 bg-black/20 p-3">
      <div className="flex items-center justify-between text-xs">
        <span className="text-white/75">Couple OS live editor</span>
        <span className="text-[11px] text-white/45">{world?.season ?? 'spring'} · {world?.weather ?? 'clear'}</span>
      </div>

      <input
        className="input text-xs"
        value={motto}
        onChange={(e) => setMotto(e.target.value)}
        placeholder="Shared room motto…"
        maxLength={60}
      />

      <div className="flex items-center gap-2">
        <label className="text-xs text-white/60">World tint</label>
        <input
          type="color"
          value={tint}
          onChange={(e) => setTint(e.target.value)}
          className="h-8 w-10 cursor-pointer rounded border border-white/20 bg-transparent"
          aria-label="World tint color"
        />
        <span className="font-mono text-xs text-white/55">{tint}</span>
        <button onClick={apply} className="btn-ghost ml-auto text-xs">
          Apply live
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(Object.keys(seasons) as SeasonId[]).map((s) => (
          <button
            key={s}
            onClick={() => {
              setTint(seasons[s].tint);
              onWorldUpdate({ season: s, tint: seasons[s].tint });
              onAction('WORLD_DECORATE');
            }}
            className="rounded-lg bg-white/5 px-2 py-1 text-[11px] text-white/65 hover:bg-white/10"
          >
            {seasons[s].label}
          </button>
        ))}
      </div>
    </div>
  );
}
