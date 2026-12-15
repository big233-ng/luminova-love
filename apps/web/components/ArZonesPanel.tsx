'use client';

import { useCallback, useState } from 'react';
import type { InteractionAction, WaveState } from '@luminova/types';

export interface ArZoneMarker {
  id: string;
  name: string;
  emoji: string;
  createdBy: string;
}

interface ArZonesPanelProps {
  wave: WaveState | null;
  userName: string;
  onUpdate: (patch: Record<string, unknown>) => void;
  onAction: (action: InteractionAction) => void;
}

const zoneEmojis = ['💖', '🎬', '🌙', '☕', '🌸', '✨'];

/** Wave 65: Manage shared AR zone markers layered over the live camera stream. */
export function ArZonesPanel({ wave, userName, onUpdate, onAction }: ArZonesPanelProps) {
  const [label, setLabel] = useState('');
  const [emoji, setEmoji] = useState('💖');
  const zones = (wave?.state?.zones as ArZoneMarker[] | undefined) ?? [];

  const addZone = useCallback(() => {
    const trimmed = label.trim();
    if (!trimmed || zones.length >= 8) return;
    const next: ArZoneMarker = {
      id: `zone-${Date.now()}`,
      name: trimmed,
      emoji,
      createdBy: userName,
    };
    onUpdate({ zones: [...zones, next] });
    setLabel('');
    onAction('WORLD_DECORATE');
  }, [emoji, label, onAction, onUpdate, userName, zones]);

  const removeZone = useCallback(
    (id: string) => {
      onUpdate({ zones: zones.filter((z) => z.id !== id) });
    },
    [onUpdate, zones],
  );

  return (
    <div className="mt-3 space-y-2 rounded-2xl border border-white/10 bg-black/20 p-3">
      <div className="flex items-center justify-between text-xs">
        <span className="text-white/75">Shared AR zone markers ({zones.length}/8)</span>
        <span className="text-[11px] text-white/45">Synced to camera overlay</span>
      </div>

      <div className="flex flex-wrap gap-1">
        {zoneEmojis.map((item) => (
          <button
            key={item}
            onClick={() => setEmoji(item)}
            className={`rounded-lg px-2 py-1 text-sm ${
              emoji === item ? 'bg-white/20' : 'bg-white/5 hover:bg-white/10'
            }`}
          >
            {item}
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        <input
          className="input min-w-0 flex-1 text-xs"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Zone name (e.g. Cozy Corner)…"
          maxLength={28}
        />
        <button className="btn-ghost text-xs" disabled={!label.trim()} onClick={addZone}>
          Pin
        </button>
      </div>

      {zones.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {zones.map((zone) => (
            <span
              key={zone.id}
              className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px]"
            >
              {zone.emoji} {zone.name}
              <button
                onClick={() => removeZone(zone.id)}
                className="ml-1 text-white/50 hover:text-white"
                aria-label={`Remove ${zone.name}`}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
