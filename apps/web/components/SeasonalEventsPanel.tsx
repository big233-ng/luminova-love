'use client';

import { useCallback, useState } from 'react';
import { motion } from 'framer-motion';
import type { InteractionAction, WaveState } from '@luminova/types';

interface SeasonalEvent {
  id: string;
  title: string;
  description: string;
  emoji: string;
  startDate: string;
  endDate: string;
  tasks: { id: string; label: string; completed: boolean }[];
  completedBy: string[];
  reward: number;
}

interface SeasonalEventsPanelProps {
  wave: WaveState | null;
  userId: string;
  onUpdate: (patch: Record<string, unknown>) => void;
  onAction: (action: InteractionAction) => void;
}

const getCurrentSeasonEvent = (): SeasonalEvent => {
  const month = new Date().getMonth();
  if (month >= 2 && month <= 4) {
    return {
      id: 'spring-bloom',
      title: 'Spring Bloom',
      description: 'Celebrate new beginnings together',
      emoji: '🌸',
      startDate: '2024-03-01',
      endDate: '2024-05-31',
      tasks: [
        { id: 'flower', label: 'Send a flower emoji', completed: false },
        { id: 'picnic', label: 'Plan a virtual picnic', completed: false },
        { id: 'photo', label: 'Share a spring photo', completed: false },
        { id: 'gratitude', label: 'Share what you\'re growing together', completed: false },
      ],
      completedBy: [],
      reward: 200,
    };
  } else if (month >= 5 && month <= 7) {
    return {
      id: 'summer-vibes',
      title: 'Summer Vibes',
      description: 'Make sunny memories together',
      emoji: '☀️',
      startDate: '2024-06-01',
      endDate: '2024-08-31',
      tasks: [
        { id: 'sunset', label: 'Share a sunset photo', completed: false },
        { id: 'music', label: 'Listen to music together', completed: false },
        { id: 'adventure', label: 'Plan a future adventure', completed: false },
      ],
      completedBy: [],
      reward: 150,
    };
  } else if (month >= 8 && month <= 10) {
    return {
      id: 'autumn-cozy',
      title: 'Autumn Cozy',
      description: 'Warm moments together',
      emoji: '🍂',
      startDate: '2024-09-01',
      endDate: '2024-11-30',
      tasks: [
        { id: 'gratitude', label: 'Share gratitude for each other', completed: false },
        { id: 'movie', label: 'Watch a cozy movie together', completed: false },
        { id: 'warm', label: 'Send a warm message', completed: false },
      ],
      completedBy: [],
      reward: 150,
    };
  } else {
    return {
      id: 'winter-wonder',
      title: 'Winter Wonder',
      description: 'Create magical moments together',
      emoji: '❄️',
      startDate: '2024-12-01',
      endDate: '2024-12-31',
      tasks: [
        { id: 'hot-cocoa', label: 'Share hot cocoa virtually', completed: false },
        { id: 'snowflake', label: 'Send a snowflake', completed: false },
        { id: 'wish', label: 'Make a wish together', completed: false },
        { id: 'memory', label: 'Share your favorite year memory', completed: false },
      ],
      completedBy: [],
      reward: 250,
    };
  }
};

export function SeasonalEventsPanel({ wave, userId, onUpdate, onAction }: SeasonalEventsPanelProps) {
  const events = (wave?.state?.events as SeasonalEvent[]) ?? [getCurrentSeasonEvent()];
  const balance = (wave?.state?.balance as number) ?? 0;

  const currentEvent = events[0];
  const progress = currentEvent?.tasks.filter(t => t.completed).length ?? 0;
  const total = currentEvent?.tasks.length ?? 0;
  const isComplete = progress === total;

  const completeTask = useCallback((taskId: string) => {
    const updated = events.map(e => {
      if (e.id !== currentEvent.id) return e;
      const tasks = e.tasks.map(t => t.id === taskId ? { ...t, completed: true } : t);
      const allDone = tasks.every(t => t.completed);
      return { ...e, tasks, completedBy: allDone ? [...e.completedBy, userId] : e.completedBy };
    });
    onUpdate({ events: updated });
    onAction('TAP');
  }, [events, currentEvent, userId, onUpdate, onAction]);

  const claimReward = useCallback(() => {
    if (!isComplete) return;
    onUpdate({ balance: balance + currentEvent.reward });
    onAction('TAP');
  }, [isComplete, balance, currentEvent, onUpdate, onAction]);

  return (
    <div className="mt-3 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-hand text-xl">Seasonal Event</h3>
          <p className="text-xs text-white/50">Complete tasks for rewards</p>
        </div>
        <span className="text-3xl">{currentEvent?.emoji}</span>
      </div>

      <div className="rounded-xl border border-white/15 bg-gradient-to-br from-purple-500/10 to-pink-500/10 p-4">
        <h4 className="font-heading text-lg">{currentEvent?.title}</h4>
        <p className="text-sm text-white/60">{currentEvent?.description}</p>

        <div className="mt-4 space-y-2">
          <div className="flex justify-between text-xs">
            <span>{progress}/{total} tasks</span>
            <span>{Math.round(progress / total * 100)}%</span>
          </div>
          <div className="h-2 rounded-full bg-white/10">
            <motion.div className="h-full rounded-full bg-gradient-to-r from-pink-500 to-purple-500"
              initial={{ width: 0 }} animate={{ width: `${progress / total * 100}%` }} />
          </div>
        </div>

        <div className="mt-4 space-y-2">
          {currentEvent?.tasks.map((task) => (
            <button key={task.id} onClick={() => !task.completed && completeTask(task.id)}
              className={`w-full rounded-lg p-3 text-left text-sm transition ${
                task.completed
                  ? 'bg-green-500/20 text-green-300'
                  : 'bg-white/5 text-white/70 hover:bg-white/10'
              }`}>
              <span className="mr-2">{task.completed ? '✓' : '○'}</span>
              {task.label}
            </button>
          ))}
        </div>

        {isComplete && !currentEvent.completedBy.includes(userId) && (
          <motion.button initial={{ scale: 0.9 }} animate={{ scale: 1 }}
            onClick={claimReward}
            className="mt-4 w-full rounded-xl bg-gradient-to-r from-yellow-500 to-orange-500 py-3 text-sm font-bold">
            🎁 Claim {currentEvent.reward} coins!
          </motion.button>
        )}

        {currentEvent.completedBy.includes(userId) && (
          <div className="mt-4 text-center text-sm text-green-400">
            ✓ Reward claimed! Event complete.
          </div>
        )}
      </div>
    </div>
  );
}
