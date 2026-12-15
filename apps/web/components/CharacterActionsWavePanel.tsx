'use client';

import { useCallback, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { generateParticles, orchestrate, playSfx } from '@luminova/engines';
import type { InteractionAction, StylePackId, WaveId, WaveState } from '@luminova/types';

interface CharacterActionsWavePanelProps {
  waveId: WaveId;
  wave: WaveState | null;
  userId: string;
  userName: string;
  stylePack: StylePackId;
  onUpdate: (patch: Record<string, unknown>) => void;
  onAction: (action: InteractionAction) => void;
}

const actionButtons: Array<{ action: InteractionAction; label: string; emoji: string }> = [
  { action: 'HEART_EMOJI', label: 'Heart bloom', emoji: '❤️' },
  { action: 'SHY_STICKER', label: 'Shy peek', emoji: '🙈' },
  { action: 'LAUGH_EMOJI', label: 'Giggle', emoji: '😂' },
  { action: 'MUSIC_PLAY', label: 'Dance', emoji: '💃' },
  { action: 'SWIPE', label: 'Spin', emoji: '🌀' },
  { action: 'HOLD', label: 'Warm hold', emoji: '🫂' },
  { action: 'ZOOM', label: 'Grow pop', emoji: '✨' },
  { action: 'PINCH', label: 'Shrink bounce', emoji: '🫧' },
];

/** Waves 21, 22, 24, 26, 28, 36, 37: Deterministic action/particle/gesture/reaction controls. */
export function CharacterActionsWavePanel({
  waveId,
  wave,
  userId,
  userName,
  stylePack,
  onUpdate,
  onAction,
}: CharacterActionsWavePanelProps) {
  const [selectedAction, setSelectedAction] = useState<InteractionAction>(
    (wave?.state?.lastAction as InteractionAction) ?? 'HEART_EMOJI',
  );

  const preview = useMemo(
    () => orchestrate(selectedAction, userId, stylePack),
    [selectedAction, stylePack, userId],
  );
  const burst = useMemo(
    () => generateParticles(preview.event.expression.particles, stylePack),
    [preview.event.expression.particles, stylePack],
  );

  const trigger = useCallback(
    (action: InteractionAction) => {
      setSelectedAction(action);
      const result = orchestrate(action, userId, stylePack);
      void playSfx(result.event.expression.sfx);
      onAction(action);
      onUpdate({
        lastAction: action,
        lastAnimation: result.event.animation,
        lastParticles: result.event.expression.particles,
        lastTriggeredBy: userName,
        lastTriggeredAt: Date.now(),
        triggerCount: Number(wave?.state?.triggerCount ?? 0) + 1,
      });
    },
    [onAction, onUpdate, stylePack, userId, userName, wave?.state?.triggerCount],
  );

  return (
    <div className="mt-3 space-y-3 rounded-2xl border border-white/10 bg-black/20 p-3">
      <div className="flex items-center justify-between text-xs">
        <span className="text-white/75">
          {waveId === 26
            ? 'Gesture actions'
            : waveId === 37
              ? 'Paired couple reactions'
              : waveId === 24
                ? 'Particle bursts'
                : 'Deterministic character actions'}
        </span>
        <span className="text-white/45">{stylePack} pack</span>
      </div>

      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {actionButtons.map((item) => (
          <motion.button
            key={item.action}
            whileTap={{ scale: 0.94 }}
            onClick={() => trigger(item.action)}
            className={`rounded-xl border px-2 py-2 text-left text-xs transition ${
              selectedAction === item.action
                ? 'border-[#FF5CF0]/50 bg-[#FF5CF0]/15 text-white'
                : 'border-white/10 bg-white/[0.04] text-white/70 hover:bg-white/10'
            }`}
          >
            <span className="mr-1.5">{item.emoji}</span>
            {item.label}
          </motion.button>
        ))}
      </div>

      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-[11px] text-white/65">
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <span>Anim: <strong className="text-white">{preview.event.animation}</strong></span>
          <span>SFX: <strong className="text-white">{preview.event.expression.sfx ?? 'none'}</strong></span>
          <span>World: <strong className="text-white">{preview.world.effect ?? 'none'}</strong></span>
        </div>
        {burst && (
          <div className="mt-2 flex items-center gap-2">
            <span>Particles ({burst.count}× {burst.shape}):</span>
            <div className="flex gap-1">
              {burst.palette.map((color) => (
                <span
                  key={color}
                  className="inline-block h-3 w-3 rounded-full border border-white/30"
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
