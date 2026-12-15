'use client';

import { useCallback, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import type { InteractionAction, WaveState } from '@luminova/types';

interface TouchEventState {
  x: number;
  y: number;
  gesture: 'tap' | 'hold' | 'swipe';
  userId: string;
  userName: string;
  at: number;
  count: number;
}

interface SharedTouchPanelProps {
  wave: WaveState | null;
  userId: string;
  userName: string;
  onUpdate: (patch: Record<string, unknown>) => void;
  onAction: (action: InteractionAction) => void;
}

/** Wave 6: Real pointer tap/hold/swipe surface mirrored between partners. */
export function SharedTouchPanel({
  wave,
  userId,
  userName,
  onUpdate,
  onAction,
}: SharedTouchPanelProps) {
  const startRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const [pressing, setPressing] = useState(false);

  const touch = wave?.state?.touch as TouchEventState | undefined;

  const commitTouch = useCallback(
    (xPct: number, yPct: number, gesture: TouchEventState['gesture']) => {
      const action: InteractionAction =
        gesture === 'hold' ? 'HOLD' : gesture === 'swipe' ? 'SWIPE' : 'TAP';
      onUpdate({
        touch: {
          x: Math.round(Math.max(5, Math.min(95, xPct))),
          y: Math.round(Math.max(10, Math.min(90, yPct))),
          gesture,
          userId,
          userName,
          at: Date.now(),
          count: (touch?.count ?? 0) + 1,
        } satisfies TouchEventState,
      });
      onAction(action);
    },
    [onAction, onUpdate, touch?.count, userId, userName],
  );

  const handlePointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / Math.max(1, rect.width)) * 100;
    const y = ((event.clientY - rect.top) / Math.max(1, rect.height)) * 100;
    startRef.current = { x, y, time: Date.now() };
    setPressing(true);
  }, []);

  const handlePointerUp = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      setPressing(false);
      const start = startRef.current;
      startRef.current = null;
      if (!start) return;
      const rect = event.currentTarget.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / Math.max(1, rect.width)) * 100;
      const y = ((event.clientY - rect.top) / Math.max(1, rect.height)) * 100;
      const dist = Math.hypot(x - start.x, y - start.y);
      const elapsed = Date.now() - start.time;
      const gesture: TouchEventState['gesture'] =
        dist > 14 ? 'swipe' : elapsed > 380 ? 'hold' : 'tap';
      commitTouch(x, y, gesture);
    },
    [commitTouch],
  );

  return (
    <div className="mt-3 space-y-2 rounded-2xl border border-white/10 bg-black/20 p-3">
      <div className="flex items-center justify-between text-xs">
        <span className="text-white/75">Shared touch pad</span>
        <span className="text-white/45">{touch ? `${touch.count} touches` : 'Tap, hold, or swipe'}</span>
      </div>
      <div
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          setPressing(false);
          startRef.current = null;
        }}
        className={`relative h-36 select-none overflow-hidden rounded-xl border transition ${
          pressing ? 'border-[#FF5CF0]/60 bg-[#FF5CF0]/10' : 'border-white/15 bg-white/[0.04]'
        }`}
        role="button"
        tabIndex={0}
        aria-label="Shared touch surface"
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            commitTouch(50, 50, 'tap');
          }
        }}
      >
        {touch && (
          <motion.div
            key={touch.at}
            initial={{ scale: 0.4, opacity: 0.95 }}
            animate={{ scale: 1.4, opacity: 0.35 }}
            transition={{ duration: 0.6 }}
            className="pointer-events-none absolute -ml-6 -mt-6 flex h-12 w-12 items-center justify-center rounded-full border border-[#FF8FAB]/70 bg-[#FF4D67]/30 text-lg"
            style={{ left: `${touch.x}%`, top: `${touch.y}%` }}
          >
            {touch.gesture === 'hold' ? '🫂' : touch.gesture === 'swipe' ? '💫' : '💗'}
          </motion.div>
        )}
        <div className="pointer-events-none flex h-full items-center justify-center text-center text-xs text-white/45">
          {touch
            ? `Last ${touch.gesture} by ${touch.userName} at (${touch.x}%, ${touch.y}%)`
            : 'Tap, press & hold, or swipe here to mirror to your partner'}
        </div>
      </div>
    </div>
  );
}
