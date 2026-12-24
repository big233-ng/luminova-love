'use client';

import { useCallback } from 'react';
import { motion } from 'framer-motion';
import { playSfx } from '@luminova/engines';
import type { InteractionAction, SfxId, WaveState } from '@luminova/types';

interface SfxWavePanelProps {
  wave: WaveState | null;
  userName: string;
  onUpdate: (patch: Record<string, unknown>) => void;
  onAction: (action: InteractionAction) => void;
}

const sfxList: Array<{ id: SfxId; label: string; emoji: string; action: InteractionAction }> = [
  { id: 'tap-pop', label: 'Tap pop', emoji: '🫧', action: 'TAP' },
  { id: 'heart-bloom', label: 'Heart bloom', emoji: '💗', action: 'HEART_EMOJI' },
  { id: 'giggle-bubble', label: 'Giggle bubble', emoji: '😄', action: 'LAUGH_EMOJI' },
  { id: 'shy-peek', label: 'Shy peek', emoji: '🙈', action: 'SHY_STICKER' },
  { id: 'scroll-whoosh', label: 'Scroll whoosh', emoji: '🌬️', action: 'SCROLL' },
  { id: 'sparkle-ting', label: 'Sparkle ting', emoji: '✨', action: 'FAST_TAP' },
  { id: 'idle-breathe', label: 'Calm breathe', emoji: '🌿', action: 'IDLE' },
];

/** Wave 51: Interactive Web Audio API non-verbal SFX soundboard. */
export function SfxWavePanel({ wave, userName, onUpdate, onAction }: SfxWavePanelProps) {
  const lastSfx = wave?.state?.lastSfx as string | undefined;

  const trigger = useCallback(
    (item: (typeof sfxList)[number]) => {
      void playSfx(item.id);
      onAction(item.action);
      onUpdate({
        lastSfx: item.id,
        lastSfxBy: userName,
        lastSfxAt: Date.now(),
      });
    },
    [onAction, onUpdate, userName],
  );

  return (
    <div className="mt-3 space-y-2 rounded-2xl border border-white/10 bg-black/20 p-3">
      <div className="flex items-center justify-between text-xs">
        <span className="text-white/75">Web Audio SFX board</span>
        {lastSfx && <span className="text-white/45">Last: {lastSfx}</span>}
      </div>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {sfxList.map((item) => (
          <motion.button
            key={item.id}
            whileTap={{ scale: 0.94 }}
            onClick={() => trigger(item)}
            className={`rounded-xl border px-2.5 py-2 text-left text-xs transition ${
              lastSfx === item.id
                ? 'border-[#1d7aff]/50 bg-[#1d7aff]/15 text-white'
                : 'border-white/10 bg-white/[0.04] text-white/75 hover:bg-white/10'
            }`}
          >
            <span className="mr-1.5">{item.emoji}</span>
            {item.label}
          </motion.button>
        ))}
      </div>
    </div>
  );
}
