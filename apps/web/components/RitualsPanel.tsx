'use client';

import { useCallback, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { InteractionAction, WaveState } from '@luminova/types';

interface Ritual {
  id: string;
  title: string;
  description: string;
  emoji: string;
  frequency: 'daily' | 'weekly' | 'monthly';
  lastCompleted?: number;
  completedBy: string[];
  streak: number;
  createdBy: string;
  createdAt: number;
}

interface RitualsPanelProps {
  wave: WaveState | null;
  userId: string;
  partnerId: string | null;
  onUpdate: (patch: Record<string, unknown>) => void;
  onAction: (action: InteractionAction) => void;
}

const defaultRituals: Ritual[] = [
  {
    id: 'morning-checkin',
    title: 'Morning check-in',
    description: 'Share how you slept and your plans for the day',
    emoji: '🌅',
    frequency: 'daily',
    completedBy: [],
    streak: 0,
    createdBy: 'system',
    createdAt: Date.now(),
  },
  {
    id: 'gratitude-share',
    title: 'Gratitude share',
    description: 'Tell each other one thing you\'re grateful for',
    emoji: '✨',
    frequency: 'daily',
    completedBy: [],
    streak: 0,
    createdBy: 'system',
    createdAt: Date.now(),
  },
  {
    id: 'goodnight-wish',
    title: 'Goodnight wish',
    description: 'End each day with a sweet message',
    emoji: '🌙',
    frequency: 'daily',
    completedBy: [],
    streak: 0,
    createdBy: 'system',
    createdAt: Date.now(),
  },
];

export function RitualsPanel({ wave, userId, partnerId, onUpdate, onAction }: RitualsPanelProps) {
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newFrequency, setNewFrequency] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  const rituals = (wave?.state?.rituals as Ritual[]) ?? defaultRituals;

  const canComplete = useCallback((ritual: Ritual) => {
    if (!ritual.lastCompleted) return true;
    const now = Date.now();
    const lastCompleted = ritual.lastCompleted;
    
    if (ritual.frequency === 'daily') {
      const lastDay = new Date(lastCompleted).setHours(0, 0, 0, 0);
      const today = new Date(now).setHours(0, 0, 0, 0);
      return lastDay < today;
    } else if (ritual.frequency === 'weekly') {
      return lastCompleted < now - 7 * 24 * 60 * 60 * 1000;
    } else {
      return lastCompleted < now - 30 * 24 * 60 * 60 * 1000;
    }
  }, []);

  const completeRitual = useCallback((ritualId: string) => {
    const now = Date.now();
    const updated = rituals.map(r => {
      if (r.id !== ritualId) return r;
      if (!canComplete(r)) return r;
      
      return {
        ...r,
        lastCompleted: now,
        completedBy: [...new Set([...r.completedBy, userId])],
        streak: r.completedBy.includes(userId) ? r.streak : r.streak + 1,
      };
    });
    
    onUpdate({ rituals: updated });
    onAction('TAP');
  }, [rituals, userId, canComplete, onUpdate, onAction]);

  const createRitual = useCallback(() => {
    if (!newTitle.trim()) return;
    
    const newRitual: Ritual = {
      id: `ritual-${Date.now()}`,
      title: newTitle.trim(),
      description: newDescription.trim(),
      emoji: '💫',
      frequency: newFrequency,
      completedBy: [],
      streak: 0,
      createdBy: userId,
      createdAt: Date.now(),
    };
    
    onUpdate({ rituals: [newRitual, ...rituals] });
    setNewTitle('');
    setNewDescription('');
    setShowCreate(false);
    onAction('TAP');
  }, [newTitle, newDescription, newFrequency, rituals, userId, onUpdate, onAction]);

  const deleteRitual = useCallback((ritualId: string) => {
    onUpdate({ rituals: rituals.filter(r => r.id !== ritualId) });
  }, [rituals, onUpdate]);

  const sortedRituals = useMemo(() => {
    return [...rituals].sort((a, b) => {
      const aCanComplete = canComplete(a);
      const bCanComplete = canComplete(b);
      if (aCanComplete && !bCanComplete) return -1;
      if (!aCanComplete && bCanComplete) return 1;
      return (b.streak ?? 0) - (a.streak ?? 0);
    });
  }, [rituals, canComplete]);

  return (
    <div className="mt-3 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-hand text-xl">Rituals & Traditions</h3>
          <p className="text-xs text-white/50">Build habits that bring you closer</p>
        </div>
        <button
          onClick={() => setShowCreate(!showCreate)}
          className="rounded-lg bg-white/10 px-3 py-1.5 text-xs hover:bg-white/15"
        >
          {showCreate ? 'Cancel' : '+ New'}
        </button>
      </div>

      <AnimatePresence>
        {showCreate && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="rounded-xl border border-white/10 bg-black/20 p-4 space-y-3">
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Ritual title..."
                className="input w-full"
                maxLength={60}
              />
              <input
                type="text"
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Description..."
                className="input w-full"
                maxLength={200}
              />
              <div className="flex gap-2">
                {(['daily', 'weekly', 'monthly'] as const).map((freq) => (
                  <button
                    key={freq}
                    onClick={() => setNewFrequency(freq)}
                    className={`rounded-lg px-3 py-1.5 text-xs ${
                      newFrequency === freq ? 'bg-white/20 text-white' : 'bg-white/5 text-white/60'
                    }`}
                  >
                    {freq}
                  </button>
                ))}
              </div>
              <button onClick={createRitual} className="btn-primary w-full" disabled={!newTitle.trim()}>
                Create ritual
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="space-y-2">
        {sortedRituals.map((ritual) => {
          const canDo = canComplete(ritual);
          const iCompleted = ritual.completedBy.includes(userId);
          const partnerCompleted = partnerId ? ritual.completedBy.includes(partnerId) : false;

          return (
            <motion.div
              key={ritual.id}
              layout
              className={`rounded-xl border p-4 ${
                canDo ? 'border-white/15 bg-white/[0.04]' : 'border-white/10 bg-white/[0.02]'
              }`}
            >
              <div className="flex items-start gap-3">
                <span className="text-2xl">{ritual.emoji}</span>
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <h4 className="font-medium">{ritual.title}</h4>
                    <span className="text-xs text-white/40">{ritual.frequency}</span>
                  </div>
                  <p className="mt-1 text-xs text-white/50">{ritual.description}</p>
                  <div className="mt-2 flex items-center gap-3">
                    {ritual.streak > 0 && (
                      <span className="text-xs text-orange-300">🔥 {ritual.streak} streak</span>
                    )}
                    <span className="text-xs text-white/40">
                      {iCompleted ? '✓ You' : '○ You'}
                      {partnerId && (partnerCompleted ? ' · ✓ Them' : ' · ○ Them')}
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => completeRitual(ritual.id)}
                  disabled={!canDo}
                  className={`rounded-lg px-3 py-1.5 text-xs ${
                    canDo ? 'bg-white/10 hover:bg-white/15' : 'bg-white/5 text-white/40'
                  }`}
                >
                  {canDo ? 'Complete' : 'Done'}
                </button>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
