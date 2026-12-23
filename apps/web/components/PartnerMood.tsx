'use client';

import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';

const LAST_SEEN_KEY = 'luminova.partner.lastSeen';

function readLastSeen(): number | null {
  try {
    const raw = window.localStorage.getItem(LAST_SEEN_KEY);
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function dayCount(ms: number): number {
  return Math.max(0, Math.floor(ms / 86_400_000));
}

/**
 * Little presence mood for the partner chip: a missing-you sad face that grows
 * a day counter while they are away (persisted per device), and a burst of
 * kisses the moment they come back into the room.
 */
export function PartnerMood({
  partnerOnline,
  partnerName,
}: {
  partnerOnline: boolean;
  partnerName?: string | null;
}) {
  const [lastSeen, setLastSeen] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setLastSeen(readLastSeen());
  }, []);

  useEffect(() => {
    if (!partnerOnline) return;
    const stamp = Date.now();
    setLastSeen(stamp);
    try {
      window.localStorage.setItem(LAST_SEEN_KEY, String(stamp));
    } catch {
      /* storage blocked */
    }
  }, [partnerOnline]);

  // Refresh the day counter once a minute; no need for a tight timer.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const awayDays = useMemo(() => {
    if (partnerOnline || !lastSeen) return 0;
    return dayCount(now - lastSeen);
  }, [lastSeen, now, partnerOnline]);

  if (partnerOnline) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-pink-300/30 bg-pink-300/10 px-2 py-1 text-[11px] text-pink-100" title={`${partnerName ?? 'Your partner'} is here`}>
        {[0, 1, 2].map((index) => (
          <motion.span
            key={index}
            aria-hidden="true"
            initial={{ opacity: 0, y: 4, scale: 0.6 }}
            animate={{ opacity: [0, 1, 0], y: [-2, -10, -16], scale: [0.7, 1.1, 0.9] }}
            transition={{ duration: 1.8, repeat: Infinity, delay: index * 0.45, ease: 'easeOut' }}
          >
            💋
          </motion.span>
        ))}
        <span className="ml-0.5">all-round kisses</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-white/55" title={lastSeen ? `Last together ${new Date(lastSeen).toLocaleString()}` : 'Waiting for your partner'}>
      <motion.span
        aria-hidden="true"
        animate={{ rotate: [0, -4, 4, 0], y: [0, -1, 0] }}
        transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
      >
        {awayDays >= 1 ? '😢' : '🥺'}
      </motion.span>
      <span>
        {awayDays >= 1
          ? `missing you · day ${awayDays + 1}`
          : 'waiting for them'}
      </span>
    </span>
  );
}
