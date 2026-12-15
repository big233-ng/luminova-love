'use client';

import { useCallback, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { InteractionAction, WaveState } from '@luminova/types';

interface JournalEntry {
  id: string;
  createdAt: number;
  createdBy: string;
  authorName: string;
  content: string;
  mood?: string;
  tags: string[];
}

interface JournalPanelProps {
  wave: WaveState | null;
  userId: string;
  userName: string;
  onUpdate: (patch: Record<string, unknown>) => void;
  onAction: (action: InteractionAction) => void;
}

const moodOptions = [
  { id: 'happy', emoji: '😊', label: 'Happy' },
  { id: 'grateful', emoji: '🙏', label: 'Grateful' },
  { id: 'loved', emoji: '🥰', label: 'Loved' },
  { id: 'calm', emoji: '😌', label: 'Calm' },
  { id: 'excited', emoji: '🤩', label: 'Excited' },
  { id: 'reflective', emoji: '🤔', label: 'Reflective' },
];

export function JournalPanel({ wave, userId, userName, onUpdate, onAction }: JournalPanelProps) {
  const [content, setContent] = useState('');
  const [mood, setMood] = useState<string>('');
  const [tagInput, setTagInput] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [showHistory, setShowHistory] = useState(false);

  const entries = (wave?.state?.entries as JournalEntry[]) ?? [];

  const addTag = useCallback(() => {
    const trimmed = tagInput.trim().toLowerCase();
    if (trimmed && !tags.includes(trimmed) && tags.length < 5) {
      setTags([...tags, trimmed]);
      setTagInput('');
    }
  }, [tagInput, tags]);

  const removeTag = useCallback((tag: string) => {
    setTags(tags.filter(t => t !== tag));
  }, [tags]);

  const saveEntry = useCallback(() => {
    const trimmed = content.trim();
    if (!trimmed) return;

    const newEntry: JournalEntry = {
      id: `entry-${Date.now()}`,
      createdAt: Date.now(),
      createdBy: userId,
      authorName: userName,
      content: trimmed,
      mood,
      tags,
    };

    const updatedEntries = [newEntry, ...entries].slice(0, 100); // Keep last 100 entries
    onUpdate({ entries: updatedEntries });
    setContent('');
    setMood('');
    setTags([]);
    onAction('TAP');
  }, [content, mood, tags, entries, userId, userName, onUpdate, onAction]);

  const formatDate = (timestamp: number) => {
    return new Date(timestamp).toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  const myEntries = entries.filter(e => e.createdBy === userId);
  const partnerEntries = entries.filter(e => e.createdBy !== userId);

  return (
    <div className="mt-3 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-hand text-xl">Shared Journal</h3>
          <p className="text-xs text-white/50">{entries.length} entries written together</p>
        </div>
        <button
          onClick={() => setShowHistory(!showHistory)}
          className="rounded-lg bg-white/10 px-3 py-1.5 text-xs hover:bg-white/15"
        >
          {showHistory ? 'Write' : 'History'}
        </button>
      </div>

      <AnimatePresence mode="wait">
        {showHistory ? (
          <motion.div
            key="history"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="max-h-[400px] space-y-3 overflow-y-auto"
          >
            {entries.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-black/20 p-6 text-center">
                <p className="text-4xl">📔</p>
                <p className="mt-2 text-sm text-white/50">No entries yet. Start writing together!</p>
              </div>
            ) : (
              entries.map((entry) => (
                <motion.div
                  key={entry.id}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="rounded-xl border border-white/10 bg-white/[0.04] p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm">{entry.authorName}</span>
                        {entry.mood && (
                          <span className="text-lg">
                            {moodOptions.find(m => m.id === entry.mood)?.emoji}
                          </span>
                        )}
                      </div>
                      <p className="mt-2 text-sm text-white/80 whitespace-pre-wrap">{entry.content}</p>
                      {entry.tags.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {entry.tags.map(tag => (
                            <span
                              key={tag}
                              className="rounded-full bg-white/10 px-2 py-0.5 text-xs text-white/60"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <span className="text-xs text-white/40">{formatDate(entry.createdAt)}</span>
                  </div>
                </motion.div>
              ))
            )}
          </motion.div>
        ) : (
          <motion.div
            key="write"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="space-y-3"
          >
            <div className="rounded-xl border border-white/10 bg-black/20 p-4">
              <label className="text-xs text-white/50">How are you feeling?</label>
              <div className="mt-2 flex flex-wrap gap-2">
                {moodOptions.map((option) => (
                  <button
                    key={option.id}
                    onClick={() => setMood(mood === option.id ? '' : option.id)}
                    className={`rounded-lg px-3 py-2 text-sm transition ${
                      mood === option.id
                        ? 'bg-white/20 text-white'
                        : 'bg-white/5 text-white/60 hover:bg-white/10'
                    }`}
                    title={option.label}
                  >
                    {option.emoji}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write something for your shared journal..."
              className="input min-h-[120px] w-full resize-y"
              maxLength={2000}
            />

            <div className="flex gap-2">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addTag()}
                placeholder="Add a tag..."
                className="input flex-1 text-sm"
                maxLength={20}
              />
              <button onClick={addTag} className="btn-ghost text-sm">Add</button>
            </div>

            {tags.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {tags.map(tag => (
                  <button
                    key={tag}
                    onClick={() => removeTag(tag)}
                    className="rounded-full bg-white/10 px-2 py-1 text-xs text-white/60 hover:bg-white/15"
                  >
                    #{tag} ✕
                  </button>
                ))}
              </div>
            )}

            <button
              onClick={saveEntry}
              disabled={!content.trim()}
              className="btn-primary w-full disabled:opacity-50"
            >
              Save entry
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
