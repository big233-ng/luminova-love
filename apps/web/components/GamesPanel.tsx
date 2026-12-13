'use client';

import { useCallback, useMemo } from 'react';
import { motion } from 'framer-motion';
import type { GameState, InteractionAction } from '@luminova/types';

const games = [
  { id: 'glow-sync', emoji: '✨', name: 'Glow Sync', hint: 'Tap together to fill the shared glow.' },
  { id: 'heart-link', emoji: '💞', name: 'Heart Link', hint: 'Send hearts and watch both characters bloom.' },
  { id: 'tap-race', emoji: '⚡', name: 'Tiny Tap Race', hint: 'A harmless little race — first to twenty wins a squeak.' },
];

interface GameStateData {
  glow?: number;
  taps?: Record<string, number>;
  target?: number;
  winner?: string | null;
}

export function GamesPanel({
  game,
  myId,
  partnerId,
  selected,
  onSelect,
  onAction,
  onGameAction,
}: {
  game: GameState | null;
  myId: string;
  partnerId: string | null;
  selected: string;
  onSelect: (id: string) => void;
  onAction: (action: InteractionAction) => void;
  onGameAction: (game: string, action: 'tap' | 'reset') => void;
}) {
  const state = useMemo<GameStateData>(() => {
    if (!game || game.game !== selected) return {};
    return (game.state ?? {}) as GameStateData;
  }, [game, selected]);

  const taps = state.taps ?? {};
  const glow = Math.min(100, state.glow ?? 0);
  const myTaps = taps[myId] ?? 0;
  const partnerTaps = partnerId ? (taps[partnerId] ?? 0) : 0;
  const currentGame = games.find((g) => g.id === selected);
  const winner = state.winner;

  const handleTap = useCallback(() => {
    onGameAction(selected, 'tap');
    onAction(selected === 'heart-link' ? 'HEART_EMOJI' : 'GAME_ACTION');
  }, [selected, onGameAction, onAction]);

  const getGameEmoji = useCallback((gameId: string) => {
    switch (gameId) {
      case 'heart-link':
        return '💗';
      case 'tap-race':
        return '⚡';
      default:
        return '✨';
    }
  }, []);

  return (
    <div className="grid h-full gap-4 lg:grid-cols-[280px_1fr]">
      <div className="space-y-2">
        {games.map((item) => (
          <motion.button
            key={item.id}
            onClick={() => onSelect(item.id)}
            whileHover={{ x: 3 }}
            whileTap={{ scale: 0.98 }}
            className={`w-full rounded-2xl border p-4 text-left transition ${
              selected === item.id ? 'border-white/30 bg-white/16' : 'border-white/10 bg-white/[0.04]'
            }`}
            aria-pressed={selected === item.id}
          >
            <span className="text-2xl" role="img" aria-hidden="true">{item.emoji}</span>
            <p className="mt-1 font-semibold">{item.name}</p>
            <p className="text-xs text-white/50">{item.hint}</p>
          </motion.button>
        ))}
      </div>

      <div className="flex flex-col items-center justify-center gap-6 rounded-3xl border border-white/15 bg-white/[0.04] p-8 backdrop-blur-xl">
        <h2 className="font-heading text-2xl" aria-live="polite">
          {currentGame?.name ?? 'Select a game'}
        </h2>
        
        <motion.button
          onClick={handleTap}
          whileHover={{ scale: 1.06 }}
          whileTap={{ scale: 0.92 }}
          className="relative flex h-44 w-44 items-center justify-center rounded-full text-5xl focus:outline-none focus:ring-2 focus:ring-white/50"
          style={{
            background: `radial-gradient(circle, rgba(255,255,255,0.9), #FF5CF0 ${glow}%, #6A1B9A)`,
            boxShadow: `0 0 ${20 + glow}px rgba(255,92,240,0.6)`,
          }}
          aria-label={`Tap for ${currentGame?.name ?? 'game'}`}
        >
          {getGameEmoji(selected)}
        </motion.button>
        
        <div className="w-full max-w-md" role="progressbar" aria-valuenow={glow} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-2 overflow-hidden rounded-full bg-white/10">
            <motion.div
              className="h-full bg-gradient-to-r from-love to-rose"
              animate={{ width: `${glow}%` }}
              transition={{ type: 'spring', stiffness: 120, damping: 20 }}
            />
          </div>
          <p className="mt-2 text-center text-sm text-white/60">{glow}% together</p>
        </div>
        
        <div className="flex gap-8 text-center text-sm">
          <div>
            <p className="text-2xl font-bold" aria-label="Your taps">{myTaps}</p>
            <p className="text-white/50">you</p>
          </div>
          <div>
            <p className="text-2xl font-bold" aria-label="Partner taps">
              {partnerId ? partnerTaps : '—'}
            </p>
            <p className="text-white/50">them</p>
          </div>
        </div>
        
        {winner ? (
          <div className="text-center" aria-live="polite">
            <p className="font-hand text-2xl text-white/80">
              {winner === myId ? 'you won!' : 'they won!'} ✦
            </p>
            <button className="btn-ghost mt-3 text-sm" onClick={() => onGameAction(selected, 'reset')}>
              Play again
            </button>
          </div>
        ) : (
          <p className="font-hand text-xl text-white/60">
            {selected === 'tap-race' ? `${state.target ?? 20} taps to win` : 'tap as one'} ✦
          </p>
        )}
      </div>
    </div>
  );
}
