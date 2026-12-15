'use client';

import { useCallback, useState } from 'react';
import { motion } from 'framer-motion';
import type { InteractionAction, WaveState } from '@luminova/types';

interface StickerPack {
  id: string;
  name: string;
  stickers: string[];
  unlocked: boolean;
}

interface StickersPanelProps {
  wave: WaveState | null;
  userId: string;
  onUpdate: (patch: Record<string, unknown>) => void;
  onSendSticker: (sticker: string) => void;
  onAction: (action: InteractionAction) => void;
}

const defaultPacks: StickerPack[] = [
  { id: 'love', name: 'Love', stickers: ['💕', '💗', '💖', '💝', '💘', '💞', '💓', '💟'], unlocked: true },
  { id: 'cute', name: 'Cute', stickers: ['🥰', '😊', '🥺', '😇', '🙈', '🧸', '🌸', '✨'], unlocked: true },
  { id: 'reactions', name: 'Reactions', stickers: ['😂', '😭', '😮', '🤔', '😎', '🤩', '😴', '🤗'], unlocked: true },
  { id: 'activities', name: 'Activities', stickers: ['🎬', '🎮', '🎵', '📚', '🍕', '☕', '🌙', '☀️'], unlocked: true },
  { id: 'premium', name: 'Premium', stickers: ['🦄', '🌈', '💫', '🎀', '💎', '🌷', '🦋', '🎆'], unlocked: false },
];

export function StickersPanel({ wave, userId, onUpdate, onSendSticker, onAction }: StickersPanelProps) {
  const [selectedPack, setSelectedPack] = useState<string>('love');
  const favoriteStickers = (wave?.state?.favorites as string[]) ?? [];

  const packs = (wave?.state?.packs as StickerPack[]) ?? defaultPacks;
  const currentPack = packs.find(p => p.id === selectedPack) ?? packs[0];

  const toggleFavorite = useCallback((sticker: string) => {
    const isFav = favoriteStickers.includes(sticker);
    const updated = isFav
      ? favoriteStickers.filter(s => s !== sticker)
      : [...favoriteStickers, sticker].slice(0, 20);
    onUpdate({ favorites: updated });
  }, [favoriteStickers, onUpdate]);

  const sendSticker = useCallback((sticker: string) => {
    onSendSticker(sticker);
    onAction('STICKER');
  }, [onSendSticker, onAction]);

  return (
    <div className="mt-3 space-y-4">
      <div>
        <h3 className="font-hand text-xl">Stickers</h3>
        <p className="text-xs text-white/50">Send stickers in chat</p>
      </div>

      {favoriteStickers.length > 0 && (
        <div className="rounded-xl border border-white/10 bg-black/20 p-3">
          <p className="text-xs text-white/50 mb-2">Favorites</p>
          <div className="flex flex-wrap gap-2">
            {favoriteStickers.map((sticker) => (
              <motion.button
                key={sticker}
                whileHover={{ scale: 1.15 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => sendSticker(sticker)}
                className="text-2xl hover:bg-white/10 rounded-lg p-1"
              >
                {sticker}
              </motion.button>
            ))}
          </div>
        </div>
      )}

      <div className="flex gap-2 overflow-x-auto pb-2">
        {packs.map((pack) => (
          <button
            key={pack.id}
            onClick={() => pack.unlocked && setSelectedPack(pack.id)}
            className={`rounded-lg px-3 py-1.5 text-xs whitespace-nowrap ${
              !pack.unlocked ? 'bg-white/5 text-white/30' :
              selectedPack === pack.id ? 'bg-white/20 text-white' : 'bg-white/5 text-white/60 hover:bg-white/10'
            }`}
          >
            {pack.name} {!pack.unlocked && '🔒'}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-white/10 bg-black/20 p-4">
        <div className="grid grid-cols-4 gap-3">
          {currentPack.stickers.map((sticker) => {
            const isFav = favoriteStickers.includes(sticker);
            return (
              <motion.button
                key={sticker}
                whileHover={{ scale: 1.1 }}
                whileTap={{ scale: 0.9 }}
                onClick={() => sendSticker(sticker)}
                onDoubleClick={() => toggleFavorite(sticker)}
                className="text-3xl p-2 rounded-xl hover:bg-white/10 relative"
              >
                {sticker}
                {isFav && <span className="absolute -top-1 -right-1 text-xs">⭐</span>}
              </motion.button>
            );
          })}
        </div>
        <p className="text-xs text-white/40 mt-3 text-center">Double-tap to favorite</p>
      </div>
    </div>
  );
}
