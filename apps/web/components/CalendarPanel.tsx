'use client';

import { useCallback, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { InteractionAction, WaveState } from '@luminova/types';

interface CalendarEvent {
  id: string;
  title: string;
  description?: string;
  date: string; // ISO date string YYYY-MM-DD
  time?: string; // HH:MM
  type: 'date' | 'reminder' | 'milestone' | 'anniversary';
  createdBy: string;
  createdAt: number;
}

interface CalendarPanelProps {
  wave: WaveState | null;
  userId: string;
  onUpdate: (patch: Record<string, unknown>) => void;
  onAction: (action: InteractionAction) => void;
}

const eventTypes = [
  { id: 'date', emoji: '💑', label: 'Date' },
  { id: 'reminder', emoji: '⏰', label: 'Reminder' },
  { id: 'milestone', emoji: '🎉', label: 'Milestone' },
  { id: 'anniversary', emoji: '💕', label: 'Anniversary' },
];

export function CalendarPanel({ wave, userId, onUpdate, onAction }: CalendarPanelProps) {
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [eventType, setEventType] = useState<'date' | 'reminder' | 'milestone' | 'anniversary'>('date');

  const events = (wave?.state?.events as CalendarEvent[]) ?? [];

  const addEvent = useCallback(() => {
    if (!title.trim() || !date) return;

    const newEvent: CalendarEvent = {
      id: `event-${Date.now()}`,
      title: title.trim(),
      description: description.trim() || undefined,
      date,
      time: time || undefined,
      type: eventType,
      createdBy: userId,
      createdAt: Date.now(),
    };

    onUpdate({ events: [...events, newEvent] });
    setTitle('');
    setDescription('');
    setDate('');
    setTime('');
    setShowAdd(false);
    onAction('TAP');
  }, [title, description, date, time, eventType, events, userId, onUpdate, onAction]);

  const deleteEvent = useCallback((eventId: string) => {
    onUpdate({ events: events.filter(e => e.id !== eventId) });
  }, [events, onUpdate]);

  const formatEventDate = (dateStr: string) => {
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  };

  const getDaysUntil = (dateStr: string) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const eventDate = new Date(dateStr);
    eventDate.setHours(0, 0, 0, 0);
    const diff = Math.ceil((eventDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    return diff;
  };

  const sortedEvents = [...events].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  const upcoming = sortedEvents.filter(e => getDaysUntil(e.date) >= 0);
  const past = sortedEvents.filter(e => getDaysUntil(e.date) < 0).slice(-5).reverse();

  return (
    <div className="mt-3 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-hand text-xl">Calendar & Life Sync</h3>
          <p className="text-xs text-white/50">{upcoming.length} upcoming events</p>
        </div>
        <button
          onClick={() => setShowAdd(!showAdd)}
          className="rounded-lg bg-white/10 px-3 py-1.5 text-xs hover:bg-white/15"
        >
          {showAdd ? 'Cancel' : '+ Add event'}
        </button>
      </div>

      <AnimatePresence>
        {showAdd && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="rounded-xl border border-white/10 bg-black/20 p-4 space-y-3">
              <div className="flex flex-wrap gap-2">
                {eventTypes.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setEventType(t.id as typeof eventType)}
                    className={`rounded-lg px-3 py-1.5 text-xs ${
                      eventType === t.id ? 'bg-white/20 text-white' : 'bg-white/5 text-white/60'
                    }`}
                  >
                    {t.emoji} {t.label}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Event title..."
                className="input w-full"
                maxLength={100}
              />
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Description (optional)..."
                className="input w-full"
                maxLength={200}
              />
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="input"
                />
                <input
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="input"
                />
              </div>
              <button onClick={addEvent} className="btn-primary w-full" disabled={!title.trim() || !date}>
                Add event
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {upcoming.length === 0 && past.length === 0 && (
        <div className="rounded-xl border border-white/10 bg-black/20 p-6 text-center">
          <p className="text-4xl">📅</p>
          <p className="mt-2 text-sm text-white/50">No events yet. Add your first date or milestone!</p>
        </div>
      )}

      {upcoming.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs uppercase tracking-wider text-white/40">Upcoming</p>
          {upcoming.map((event) => {
            const days = getDaysUntil(event.date);
            const typeInfo = eventTypes.find(t => t.id === event.type);
            return (
              <motion.div
                key={event.id}
                layout
                className="rounded-xl border border-white/15 bg-white/[0.04] p-4"
              >
                <div className="flex items-start gap-3">
                  <span className="text-2xl">{typeInfo?.emoji}</span>
                  <div className="flex-1">
                    <h4 className="font-medium">{event.title}</h4>
                    <p className="mt-1 text-xs text-white/50">
                      {formatEventDate(event.date)}{event.time && ` at ${event.time}`}
                    </p>
                    {event.description && (
                      <p className="mt-1 text-sm text-white/70">{event.description}</p>
                    )}
                  </div>
                  <div className="text-right">
                    <span className={`text-sm font-medium ${
                      days === 0 ? 'text-pink-400' : days <= 7 ? 'text-yellow-300' : 'text-white/60'
                    }`}>
                      {days === 0 ? 'Today!' : days === 1 ? 'Tomorrow' : `${days} days`}
                    </span>
                    <button
                      onClick={() => deleteEvent(event.id)}
                      className="ml-2 text-xs text-white/30 hover:text-white/60"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {past.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs uppercase tracking-wider text-white/40">Past</p>
          {past.map((event) => {
            const typeInfo = eventTypes.find(t => t.id === event.type);
            return (
              <div
                key={event.id}
                className="rounded-xl border border-white/10 bg-white/[0.02] p-3 opacity-60"
              >
                <div className="flex items-center gap-2">
                  <span>{typeInfo?.emoji}</span>
                  <span className="text-sm">{event.title}</span>
                  <span className="text-xs text-white/40">{formatEventDate(event.date)}</span>
                  <button
                    onClick={() => deleteEvent(event.id)}
                    className="ml-auto text-xs text-white/30 hover:text-white/60"
                  >
                    ✕
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
