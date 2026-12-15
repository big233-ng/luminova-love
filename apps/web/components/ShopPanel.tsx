'use client';

import { useCallback, useState } from 'react';
import { motion } from 'framer-motion';
import type { InteractionAction, WaveState } from '@luminova/types';

interface ShopItem {
  id: string;
  name: string;
  description: string;
  emoji: string;
  price: number;
  category: 'outfit' | 'sticker' | 'theme' | 'special';
  owned: boolean;
}

interface ShopPanelProps {
  wave: WaveState | null;
  userId: string;
  onUpdate: (patch: Record<string, unknown>) => void;
  onAction: (action: InteractionAction) => void;
}

const defaultItems: ShopItem[] = [
  { id: 'outfit-royal', name: 'Royal Outfit', description: 'A majestic look for your character', emoji: '👑', price: 500, category: 'outfit', owned: false },
  { id: 'outfit-star', name: 'Star Outfit', description: 'Shine bright together', emoji: '⭐', price: 350, category: 'outfit', owned: false },
  { id: 'sticker-premium', name: 'Premium Stickers', description: 'Unlock the premium sticker pack', emoji: '💎', price: 200, category: 'sticker', owned: false },
  { id: 'theme-midnight', name: 'Midnight Theme', description: 'A beautiful dark purple theme', emoji: '🌙', price: 300, category: 'theme', owned: false },
  { id: 'theme-sunset', name: 'Sunset Theme', description: 'Warm orange and pink colors', emoji: '🌅', price: 300, category: 'theme', owned: false },
  { id: 'special-double', name: 'Double Hearts', description: 'Send double hearts effect', emoji: '💕', price: 150, category: 'special', owned: false },
  { id: 'special-confetti', name: 'Confetti Burst', description: 'Celebrate with confetti', emoji: '🎊', price: 100, category: 'special', owned: false },
];

export function ShopPanel({ wave, userId, onUpdate, onAction }: ShopPanelProps) {
  const [category, setCategory] = useState<string>('all');
  const items = (wave?.state?.items as ShopItem[]) ?? defaultItems;
  const balance = (wave?.state?.balance as number) ?? 1000;

  const filteredItems = category === 'all' ? items : items.filter(i => i.category === category);

  const purchase = useCallback((item: ShopItem) => {
    if (balance < item.price || item.owned) return;
    const updated = items.map(i => i.id === item.id ? { ...i, owned: true } : i);
    onUpdate({ items: updated, balance: balance - item.price });
    onAction('TAP');
  }, [balance, items, onUpdate, onAction]);

  const categories = [
    { id: 'all', label: 'All' },
    { id: 'outfit', label: 'Outfits' },
    { id: 'sticker', label: 'Stickers' },
    { id: 'theme', label: 'Themes' },
    { id: 'special', label: 'Special' },
  ];

  return (
    <div className="mt-3 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-hand text-xl">Couple Shop</h3>
          <p className="text-xs text-white/50">Buy items for your shared space</p>
        </div>
        <div className="rounded-lg bg-gradient-to-r from-yellow-500/20 to-orange-500/20 px-4 py-2">
          <span className="text-lg">🪙</span>
          <span className="ml-2 font-bold text-yellow-300">{balance}</span>
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-2">
        {categories.map((cat) => (
          <button
            key={cat.id}
            onClick={() => setCategory(cat.id)}
            className={`rounded-lg px-3 py-1.5 text-xs whitespace-nowrap ${
              category === cat.id ? 'bg-white/20 text-white' : 'bg-white/5 text-white/60 hover:bg-white/10'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {filteredItems.map((item) => (
          <motion.div
            key={item.id}
            layout
            className={`rounded-xl border p-4 ${item.owned ? 'border-green-500/30 bg-green-500/10' : 'border-white/10 bg-white/[0.04]'}`}
          >
            <div className="flex items-start gap-3">
              <span className="text-3xl">{item.emoji}</span>
              <div className="flex-1">
                <h4 className="font-medium">{item.name}</h4>
                <p className="text-xs text-white/50">{item.description}</p>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between">
              {item.owned ? (
                <span className="text-xs text-green-400">✓ Owned</span>
              ) : (
                <>
                  <span className="text-sm text-yellow-300">🪙 {item.price}</span>
                  <button
                    onClick={() => purchase(item)}
                    disabled={balance < item.price}
                    className={`rounded-lg px-3 py-1.5 text-xs ${
                      balance >= item.price ? 'bg-white/10 hover:bg-white/15' : 'bg-white/5 text-white/40'
                    }`}
                  >
                    {balance >= item.price ? 'Buy' : 'Not enough'}
                  </button>
                </>
              )}
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
