'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { ChatMessage, EmoteType, InteractionAction } from '@luminova/types';
import { InteractionTracker } from '@luminova/engines';
import { fonts } from '@luminova/tokens';
import { classifyMood, moodEmoji, moodToAction, moodToEmote } from '@/lib/chat-mood';

export function ChatPanel({
  messages,
  myId,
  typing,
  onSend,
  onTyping,
  onAction,
  onEmote,
  onReact,
}: {
  messages: ChatMessage[];
  myId: string;
  typing: boolean;
  onSend: (text: string, kind: 'text' | 'sticker') => void;
  onTyping: (typing: boolean) => void;
  onAction: (action: InteractionAction) => void;
  onEmote?: (emote: EmoteType) => void;
  onReact: (messageId: string, emoji: string) => void;
}) {
  const [draft, setDraft] = useState('');
  const [tracker] = useState(() => new InteractionTracker());
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const typingSent = useRef(false);
  const detachRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  useEffect(() => {
    const element = inputRef.current;
    if (!element) return;
    detachRef.current = tracker.attachInput(element, (action) => onAction(action));
    return () => {
      detachRef.current?.();
      tracker.detachAll();
    };
  }, [tracker, onAction]);

  function handleChange(value: string) {
    setDraft(value);
    if (!typingSent.current) {
      typingSent.current = true;
      onTyping(true);
    }
  }

  function send() {
    const text = draft.trim();
    if (!text) return;
    onSend(text, 'text');
    // Classify mood: cute/caring/flirty/loving words make the avatar emote.
    const mood = classifyMood(text);
    const emote = moodToEmote(mood);
    if (emote && onEmote) onEmote(emote);
    else onAction(moodToAction(mood));
    setDraft('');
    onTyping(false);
    typingSent.current = false;
  }

  function quickEmoji(emoji: string) {
    setDraft((prev) => prev + emoji);
    inputRef.current?.focus();
  }

  const formatTime = (timestamp: number) => {
    return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className="flex h-full min-h-0 flex-col rounded-3xl border border-white/15 bg-white/[0.04] backdrop-blur-xl">
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
        <div>
          <h3 className="font-heading text-lg font-semibold">Our chat</h3>
          <p className="text-xs text-white/45">everything you type shows up on them too</p>
        </div>
        <div className="flex gap-1.5">
          {['❤️', '😂', '🥺'].map((emoji) => (
            <button
              key={emoji}
              onClick={() => quickEmoji(emoji)}
              className="rounded-xl bg-white/10 px-2 py-1 text-lg transition hover:scale-110"
              aria-label={`Add ${emoji} emoji`}
            >
              {emoji}
            </button>
          ))}
        </div>
      </div>

      <div className="scroll-thin flex-1 space-y-3 overflow-y-auto px-5 py-4">
        <AnimatePresence initial={false}>
          {messages.map((message) => {
            const mine = message.senderId === myId;
            const moodIcon = moodEmoji(classifyMood(message.text));
            return (
              <motion.div
                key={message.id}
                initial={{ opacity: 0, y: 12, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ type: 'spring', stiffness: 380, damping: 26 }}
                className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className="group relative max-w-[85%] rounded-2xl px-4 py-2.5 shadow-lg"
                  style={{
                    background: mine
                      ? 'linear-gradient(135deg, rgba(255,77,103,0.85), rgba(255,92,240,0.65))'
                      : 'rgba(255,255,255,0.11)',
                    border: '1px solid rgba(255,255,255,0.18)',
                  }}
                >
                  {!mine && (
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-white/60">
                      {message.senderName}
                    </span>
                  )}
                  <span className="whitespace-pre-wrap break-words text-sm leading-relaxed">{message.text}</span>
                  <div className="mt-1 flex items-center justify-end gap-1.5">
                    <span className="text-[10px] text-white/50">
                      {formatTime(message.createdAt)}
                    </span>
                    {moodIcon && <span className="rounded-full bg-black/20 px-1.5 text-[10px]" title="Avatar mood">{moodIcon}</span>}
                    {Object.entries(message.reactions ?? {}).map(([emoji, count]) => (
                      <span key={emoji} className="rounded-full bg-black/20 px-1.5 text-[10px]">
                        {emoji} {count}
                      </span>
                    ))}
                    <button
                      onClick={() => onReact(message.id, '❤️')}
                      className="opacity-0 transition group-hover:opacity-100"
                      aria-label="React with heart"
                    >
                      ♡
                    </button>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
        {typing && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-xs text-white/50">
            they're typing… <span className="animate-pulse">●●●</span>
          </motion.div>
        )}
        <div ref={endRef} />
      </div>

      <div className="border-t border-white/10 p-3">
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            rows={1}
            className="input max-h-28 min-h-[46px] flex-1 resize-none"
            style={{ fontFamily: fonts.body }}
            value={draft}
            onChange={(e) => handleChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            onBlur={() => {
              onTyping(false);
              typingSent.current = false;
            }}
            placeholder="Say something sweet…"
          />
          <button
            onClick={send}
            className="flex h-[46px] w-[46px] items-center justify-center rounded-2xl text-xl text-white shadow-lg transition hover:scale-105"
            style={{ background: 'linear-gradient(135deg, #FF4D67, #FF5CF0)' }}
            aria-label="Send message"
          >
            ↑
          </button>
        </div>
        <p className="mt-2 text-center text-[10px] text-white/35">
          your character wiggles while you type · hearts pop when you send ❤️
        </p>
        <div className="mt-2 flex gap-1 flex-wrap items-center">
          <span className="text-[9px] uppercase tracking-wider text-white/30 mr-0.5">mood check-in</span>
          {[
            ['😊', 'happy'], ['🥰', 'in love'], ['😴', 'sleepy'], ['🥺', 'need a hug'], ['😢', 'sad today'], ['😤', 'grumpy'],
          ].map(([emoji, label]) => (
            <button
              key={emoji}
              type="button"
              title={`Mood: ${label}`}
              aria-label={`Mood check-in ${label}`}
              onClick={() => {
                onSend(`${emoji} mood check-in: ${label}`, 'text');
                const emote = moodToEmote(classifyMood(label));
                if (emote && onEmote) onEmote(emote);
                else onAction('HEART_EMOJI');
              }}
              className="grid h-8 w-8 place-items-center rounded-full bg-white/10 text-lg transition hover:scale-110 hover:bg-white/20"
            >
              {emoji}
            </button>
          ))}
        </div>
        <div className="mt-2 flex gap-1 flex-wrap items-center">
          <span className="text-[9px] uppercase tracking-wider text-white/30 mr-0.5">say it for me</span>
          {[
            ['miss you 💌', 'kiss'],
            ['proud of you 🤍', 'blush'],
            ['come here 🤗', 'hug'],
            ['thinking of you 🌙', 'love'],
            ['you look cute today 🥺', 'blush'],
          ].map(([phrase, emote]) => (
            <button
              key={phrase}
              type="button"
              onClick={() => {
                onSend(phrase, 'text');
                if (onEmote) onEmote(emote as EmoteType);
                else onAction('HEART_EMOJI');
              }}
              className="rounded-full bg-white/10 px-2 py-1 text-[10px] text-white/70 transition hover:bg-white/20 hover:text-white"
            >
              {phrase}
            </button>
          ))}
        </div>
        <div className="mt-1.5 flex gap-1 flex-wrap">
          {['loving','cute','caring','flirty','bold','shy','laugh'].map((m) => (
            <span key={m} className="rounded-full bg-white/10 px-2 py-1 text-[9px] capitalize text-white/50 hover:bg-white/20 transition" title={m}>{m}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
