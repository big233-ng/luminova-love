'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { InteractionAction, WaveState } from '@luminova/types';

interface SleepRitual {
  id: string;
  label: string;
  emoji: string;
  completedBy: string[];
}

const defaultRituals: SleepRitual[] = [
  { id: 'goodnight', label: 'Say goodnight', emoji: '🌙', completedBy: [] },
  { id: 'gratitude', label: 'Share one thing you\'re grateful for', emoji: '✨', completedBy: [] },
  { id: 'tomorrow', label: 'Mention tomorrow\'s plan', emoji: '📅', completedBy: [] },
  { id: 'love', label: 'Say "I love you"', emoji: '💗', completedBy: [] },
];

interface SleepModePanelProps {
  wave: WaveState | null;
  userId: string;
  partnerId: string | null;
  onUpdate: (patch: Record<string, unknown>) => void;
  onAction: (action: InteractionAction) => void;
}

export function SleepModePanel({ wave, userId, partnerId, onUpdate, onAction }: SleepModePanelProps) {
  const [active, setActive] = useState(false);
  const [rituals, setRituals] = useState<SleepRitual[]>(defaultRituals);
  const [sleepNote, setSleepNote] = useState('');
  const [wakeTime, setWakeTime] = useState('');

  useEffect(() => {
    if (wave?.state) {
      setActive(Boolean(wave.state.active));
      setRituals((wave.state.rituals as SleepRitual[]) ?? defaultRituals);
      setSleepNote(String(wave.state.note ?? ''));
      setWakeTime(String(wave.state.wakeTime ?? ''));
    }
  }, [wave]);

  const completedRituals = useMemo(() => {
    return rituals.filter(r => r.completedBy.includes(userId));
  }, [rituals, userId]);

  const partnerCompletedRituals = useMemo(() => {
    if (!partnerId) return [];
    return rituals.filter(r => r.completedBy.includes(partnerId));
  }, [rituals, partnerId]);

  const allComplete = useMemo(() => {
    if (!partnerId) return completedRituals.length === rituals.length;
    return rituals.every(r => 
      r.completedBy.includes(userId) && r.completedBy.includes(partnerId)
    );
  }, [rituals, userId, partnerId, completedRituals]);

  const toggleRitual = useCallback((ritualId: string) => {
    const updated = rituals.map(r => {
      if (r.id !== ritualId) return r;
      const isCompleted = r.completedBy.includes(userId);
      return {
        ...r,
        completedBy: isCompleted 
          ? r.completedBy.filter(id => id !== userId)
          : [...r.completedBy, userId]
      };
    });
    setRituals(updated);
    onUpdate({ rituals: updated });
    onAction('TAP');
  }, [rituals, userId, onUpdate, onAction]);

  const startSleepMode = useCallback(() => {
    setActive(true);
    onUpdate({ active: true, startedAt: Date.now() });
    onAction('SLEEP_MODE');
  }, [onUpdate, onAction]);

  const endSleepMode = useCallback(() => {
    setActive(false);
    onUpdate({ active: false, endedAt: Date.now() });
    onAction('TAP');
  }, [onUpdate, onAction]);

  const saveNote = useCallback(() => {
    onUpdate({ note: sleepNote });
    onAction('TAP');
  }, [sleepNote, onUpdate, onAction]);

  const saveWakeTime = useCallback(() => {
    onUpdate({ wakeTime });
    onAction('TAP');
  }, [wakeTime, onUpdate, onAction]);

  return (
    <div className="mt-3 space-y-4">
      <AnimatePresence mode="wait">
        {active ? (
          <motion.div
            key="sleep-active"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-indigo-950/60 to-purple-950/60 p-6"
          >
            <div className="mb-6 text-center">
              <motion.div
                animate={{ 
                  scale: [1, 1.1, 1],
                  rotate: [0, 5, -5, 0]
                }}
                transition={{ duration: 4, repeat: Infinity }}
                className="text-6xl"
              >
                🌙
              </motion.div>
              <h3 className="mt-3 font-hand text-2xl text-indigo-200">Sleep mode active</h3>
              <p className="text-sm text-white/50">Complete your bedtime ritual together</p>
            </div>

            <div className="space-y-3">
              <p className="text-xs uppercase tracking-wider text-white/40">Bedtime Ritual</p>
              {rituals.map((ritual) => {
                const myCompleted = ritual.completedBy.includes(userId);
                const partnerCompleted = partnerId ? ritual.completedBy.includes(partnerId) : false;
                const bothCompleted = myCompleted && partnerCompleted;

                return (
                  <motion.button
                    key={ritual.id}
                    onClick={() => toggleRitual(ritual.id)}
                    whileHover={{ x: 4 }}
                    whileTap={{ scale: 0.98 }}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      bothCompleted
                        ? 'border-indigo-400/40 bg-indigo-500/20'
                        : myCompleted
                        ? 'border-white/20 bg-white/10'
                        : 'border-white/10 bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-xl">{ritual.emoji}</span>
                      <span className={`flex-1 ${bothCompleted ? 'text-white' : 'text-white/70'}`}>
                        {ritual.label}
                      </span>
                      <div className="flex gap-1">
                        {myCompleted && <span className="text-xs text-indigo-300">✓ you</span>}
                        {partnerCompleted && <span className="text-xs text-purple-300">✓ them</span>}
                      </div>
                    </div>
                  </motion.button>
                );
              })}
            </div>

            {allComplete && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="mt-4 rounded-xl bg-gradient-to-r from-indigo-500/20 to-purple-500/20 p-4 text-center"
              >
                <p className="text-2xl">🌟</p>
                <p className="mt-2 font-hand text-lg text-white/80">Ritual complete! Sweet dreams 💫</p>
              </motion.div>
            )}

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-white/10 bg-black/20 p-3">
                <label className="text-xs text-white/50">Wake time</label>
                <div className="mt-1 flex gap-2">
                  <input
                    type="time"
                    value={wakeTime}
                    onChange={(e) => setWakeTime(e.target.value)}
                    className="input flex-1 text-sm"
                  />
                  <button onClick={saveWakeTime} className="btn-ghost text-xs">Save</button>
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/20 p-3">
                <label className="text-xs text-white/50">Sleep note</label>
                <div className="mt-1 flex gap-2">
                  <input
                    type="text"
                    value={sleepNote}
                    onChange={(e) => setSleepNote(e.target.value)}
                    placeholder="Goodnight message..."
                    className="input flex-1 text-sm"
                    maxLength={100}
                  />
                  <button onClick={saveNote} className="btn-ghost text-xs">Save</button>
                </div>
              </div>
            </div>

            <button
              onClick={endSleepMode}
              className="mt-4 w-full rounded-xl bg-white/10 py-3 text-sm text-white/70 hover:bg-white/15"
            >
              End sleep mode
            </button>
          </motion.div>
        ) : (
          <motion.div
            key="sleep-inactive"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="rounded-2xl border border-white/10 bg-black/20 p-6 text-center"
          >
            <div className="text-5xl">😴</div>
            <h3 className="mt-3 font-hand text-xl">Bedtime Ritual</h3>
            <p className="mt-2 text-sm text-white/50">
              Start a shared sleep mode to complete a calming bedtime ritual together.
            </p>
            <button
              onClick={startSleepMode}
              className="mt-4 rounded-xl bg-gradient-to-r from-indigo-500/30 to-purple-500/30 px-6 py-3 text-sm font-medium text-white hover:from-indigo-500/40 hover:to-purple-500/40"
            >
              Start sleep mode
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
