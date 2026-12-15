'use client';

import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import type { InteractionAction, WaveState } from '@luminova/types';

interface WarmthPulse {
  kind: 'gentle' | 'heartbeat' | 'hug';
  fromUserId: string;
  fromName: string;
  at: number;
  count: number;
}

interface WarmthHapticsPanelProps {
  wave: WaveState | null;
  userId: string;
  userName: string;
  onUpdate: (patch: Record<string, unknown>) => void;
  onAction: (action: InteractionAction) => void;
}

const pulsePatterns: Record<WarmthPulse['kind'], { label: string; emoji: string; pattern: number[]; action: InteractionAction }> = {
  gentle: { label: 'Gentle tap', emoji: '✨', pattern: [40], action: 'TAP' },
  heartbeat: { label: 'Heartbeat', emoji: '💗', pattern: [70, 80, 120], action: 'HEART_EMOJI' },
  hug: { label: 'Warm hold', emoji: '🫂', pattern: [180, 60, 180], action: 'HOLD' },
};

/** Wave 5: Real Web Vibration API warmth pulses synced across the room. */
export function WarmthHapticsPanel({
  wave,
  userId,
  userName,
  onUpdate,
  onAction,
}: WarmthHapticsPanelProps) {
  const [supported, setSupported] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    setSupported(typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function');
  }, []);

  const lastPulse = wave?.state?.warmth as WarmthPulse | undefined;

  const sendPulse = useCallback((kind: WarmthPulse['kind']) => {
    const config = pulsePatterns[kind];
    let vibrated = false;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      vibrated = navigator.vibrate(config.pattern);
    }
    setStatusMessage(
      vibrated
        ? `Sent ${config.label.toLowerCase()} with device haptics.`
        : `Sent ${config.label.toLowerCase()}. Device vibration is unsupported or muted in this browser.`,
    );
    const nextCount = (lastPulse?.count ?? 0) + 1;
    onUpdate({
      warmth: {
        kind,
        fromUserId: userId,
        fromName: userName,
        at: Date.now(),
        count: nextCount,
      } satisfies WarmthPulse,
    });
    onAction(config.action);
  }, [lastPulse?.count, onAction, onUpdate, userId, userName]);

  return (
    <div className="mt-3 space-y-3 rounded-2xl border border-white/10 bg-black/20 p-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-white/80">Warmth & Haptic Pulses</p>
          <p className="text-[11px] text-white/45">
            {supported ? 'Web Vibration API available' : 'Device haptics unavailable in this browser'}
          </p>
        </div>
        {lastPulse && (
          <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] text-white/70">
            {lastPulse.count} sent
          </span>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2">
        {(Object.keys(pulsePatterns) as Array<WarmthPulse['kind']>).map((kind) => {
          const item = pulsePatterns[kind];
          return (
            <motion.button
              key={kind}
              whileTap={{ scale: 0.95 }}
              onClick={() => sendPulse(kind)}
              className="rounded-xl border border-white/10 bg-white/[0.05] px-2 py-2.5 text-center text-xs hover:bg-white/10"
            >
              <div className="text-lg">{item.emoji}</div>
              <div className="mt-1 text-white/80">{item.label}</div>
            </motion.button>
          );
        })}
      </div>

      {lastPulse && (
        <p className="text-[11px] text-white/60">
          Last pulse: {pulsePatterns[lastPulse.kind]?.emoji ?? '💗'} {lastPulse.fromName} ({pulsePatterns[lastPulse.kind]?.label ?? lastPulse.kind})
        </p>
      )}
      {statusMessage && <p className="text-[11px] text-white/45">{statusMessage}</p>}
    </div>
  );
}
