'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import type { ActivityType, InteractionAction } from '@luminova/types';

/**
 * A small, honest daily ritual for the "Just talk" panel: a check-in streak
 * kept on this device, a 7-day dot strip, and three one-tap sparks that jump
 * straight into real shared activities. Nothing is faked — the streak simply
 * remembers the days you opened your room, and the sparks trigger real room
 * events for both of you.
 */

interface SparkState {
  lastDay: string;
  streak: number;
  best: number;
  total: number;
  days: string[];
}

const EMPTY: SparkState = { lastDay: '', streak: 0, best: 0, total: 0, days: [] };

const LOVE_NOTES = [
  'I was just thinking about you — again 💭',
  'You make even an ordinary day feel like a date 💗',
  'Save me a seat next to you tonight 🫶',
  'Whatever you are doing right now, I am proud of you ✨',
  'Our next hug is already my favourite plan 🤗',
  'Reminder: you are deeply, ridiculously loved 💌',
];

const SPARKS: { emoji: string; label: string; hint: string; target: ActivityType }[] = [
  { emoji: '🎮', label: 'Game night', hint: 'Pick a quick game', target: 'games' },
  { emoji: '🎬', label: 'Watch together', hint: 'Start a movie', target: 'movie' },
  { emoji: '🎵', label: 'Listen together', hint: 'Share a song', target: 'music' },
];

function dayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function dayOffset(base: Date, offsetDays: number): string {
  const next = new Date(base);
  next.setDate(next.getDate() + offsetDays);
  return dayKey(next);
}

function storageKey(roomId: string): string {
  return `luminova.spark.v1.${roomId || 'room'}`;
}

function readSpark(roomId: string): SparkState {
  try {
    const raw = window.localStorage.getItem(storageKey(roomId));
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as Partial<SparkState>;
    return {
      lastDay: typeof parsed.lastDay === 'string' ? parsed.lastDay : '',
      streak: Number.isFinite(parsed.streak) ? Number(parsed.streak) : 0,
      best: Number.isFinite(parsed.best) ? Number(parsed.best) : 0,
      total: Number.isFinite(parsed.total) ? Number(parsed.total) : 0,
      days: Array.isArray(parsed.days) ? parsed.days.filter((d): d is string => typeof d === 'string').slice(-90) : [],
    };
  } catch {
    return EMPTY;
  }
}

export function DailySpark({
  roomId,
  partnerName,
  onAction,
  onSendMessage,
  onGo,
}: {
  roomId: string | null;
  partnerName?: string | null;
  onAction: (action: InteractionAction) => void;
  onSendMessage: (text: string, kind: 'text') => void;
  onGo: (activity: ActivityType) => void;
}) {
  const [stored, setStored] = useState<SparkState>(EMPTY);
  const [burst, setBurst] = useState(false);

  useEffect(() => {
    setStored(readSpark(roomId ?? 'room'));
  }, [roomId]);

  const today = useMemo(() => dayKey(new Date()), []);
  const yesterday = useMemo(() => dayOffset(new Date(), -1), []);
  const checkedToday = stored.lastDay === today;
  // A streak stays "alive" through today if you checked in yesterday.
  const liveStreak = checkedToday ? stored.streak : stored.lastDay === yesterday ? stored.streak : 0;

  const week = useMemo(() => {
    const base = new Date();
    return Array.from({ length: 7 }, (_, i) => {
      const dateKey = dayOffset(base, i - 6);
      const weekday = new Date(`${dateKey}T12:00:00`).toLocaleDateString([], { weekday: 'narrow' });
      return { key: dateKey, weekday, done: stored.days.includes(dateKey), isToday: dateKey === today };
    });
  }, [stored.days, today]);

  const checkIn = useCallback(() => {
    if (checkedToday) return;
    const next: SparkState = {
      lastDay: today,
      streak: stored.lastDay === yesterday ? stored.streak + 1 : 1,
      best: Math.max(stored.best, stored.lastDay === yesterday ? stored.streak + 1 : 1),
      total: stored.total + 1,
      days: [...new Set([...stored.days, today])].slice(-90),
    };
    setStored(next);
    try {
      window.localStorage.setItem(storageKey(roomId ?? 'room'), JSON.stringify(next));
    } catch {
      /* private mode: streak still lives for this session */
    }
    setBurst(true);
    window.setTimeout(() => setBurst(false), 1400);
    onAction('HEART_EMOJI');
  }, [checkedToday, onAction, roomId, stored, today, yesterday]);

  const sendLoveNote = useCallback(() => {
    const note = LOVE_NOTES[Math.floor(Math.random() * LOVE_NOTES.length)];
    onSendMessage(note, 'text');
    onAction('HEART_EMOJI');
  }, [onAction, onSendMessage]);

  return (
    <section
      aria-label="Daily spark"
      className="relative w-full max-w-md overflow-hidden rounded-3xl border border-amber-200/25 bg-gradient-to-br from-amber-300/[0.09] via-[#ff2d55]/[0.08] to-transparent p-5 text-left"
    >
      <span className="pointer-events-none absolute -right-4 -top-6 text-8xl opacity-[0.06]" aria-hidden="true">✨</span>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-amber-100/65">Daily spark</p>
          <p className="mt-1 font-heading text-lg font-bold text-white">
            {liveStreak > 0 ? `${liveStreak}-day streak 🔥` : 'Start your streak ✨'}
          </p>
          <p className="mt-0.5 text-[11px] leading-snug text-white/50">
            {checkedToday
              ? `Checked in today — come back tomorrow to keep it glowing${partnerName ? `, ${partnerName} will be happy` : ''}.`
              : liveStreak > 0
                ? 'Check in tonight so your streak carries on.'
                : 'Check in whenever you open your room together.'}
          </p>
        </div>
        <div className="relative flex-none text-right">
          <p className="font-heading text-4xl font-bold leading-none text-white">{liveStreak}</p>
          <p className="mt-0.5 text-[10px] uppercase tracking-wider text-white/40">best {stored.best}</p>
          {burst && (
            <motion.span
              className="pointer-events-none absolute -right-1 -top-2 text-2xl"
              initial={{ scale: 0.4, opacity: 0, y: 6 }}
              animate={{ scale: [0.4, 1.4, 1], opacity: [0, 1, 0], y: -28 }}
              transition={{ duration: 1.2 }}
              aria-hidden="true"
            >
              ✨
            </motion.span>
          )}
        </div>
      </div>

      {/* 7-day dot strip */}
      <div className="mt-3 flex items-center justify-between gap-1.5" aria-label="Last seven days check-ins">
        {week.map((day) => (
          <div key={day.key} className="flex flex-1 flex-col items-center gap-1">
            <span
              className={`grid h-7 w-7 place-items-center rounded-full border text-[10px] font-bold transition ${
                day.done
                  ? 'border-amber-200/60 bg-gradient-to-br from-amber-300 to-pink-400 text-[#2a0d1e]'
                  : day.isToday
                    ? 'border-dashed border-amber-200/60 bg-white/[0.04] text-amber-100/80'
                    : 'border-white/10 bg-white/[0.03] text-white/25'
              }`}
              title={`${day.key}${day.done ? ' · checked in' : ''}`}
            >
              {day.done ? '✓' : '·'}
            </span>
            <span className={`text-[9px] uppercase ${day.isToday ? 'font-bold text-amber-100/85' : 'text-white/35'}`}>
              {day.weekday}
            </span>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={checkIn}
        disabled={checkedToday}
        className={`mt-3 w-full rounded-2xl px-4 py-2.5 text-sm font-semibold transition ${
          checkedToday
            ? 'cursor-default border border-emerald-300/30 bg-emerald-400/10 text-emerald-100/80'
            : 'btn-primary'
        }`}
      >
        {checkedToday ? '✓ Checked in today' : '✨ Check in together tonight'}
      </button>

      {/* One-tap sparks into real shared activities */}
      <div className="mt-3 grid grid-cols-3 gap-1.5">
        {SPARKS.map((spark) => (
          <button
            key={spark.target}
            type="button"
            onClick={() => {
              onAction('TAP');
              onGo(spark.target);
            }}
            title={spark.hint}
            className="group rounded-2xl border border-white/10 bg-white/[0.04] px-2 py-2 text-center transition hover:-translate-y-0.5 hover:border-amber-200/40 hover:bg-white/[0.08]"
          >
            <span className="block text-lg leading-none transition group-hover:scale-110" aria-hidden="true">{spark.emoji}</span>
            <span className="mt-1 block text-[10px] font-semibold leading-tight text-white/70">{spark.label}</span>
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={sendLoveNote}
        className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl border border-pink-300/25 bg-pink-400/10 px-4 py-2 text-xs font-semibold text-pink-50 transition hover:bg-pink-400/20"
      >
        💌 Send a surprise love note
      </button>
    </section>
  );
}
