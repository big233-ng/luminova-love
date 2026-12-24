'use client';

import { useCallback } from 'react';
import { motion } from 'framer-motion';
import type { InteractionAction, WaveState } from '@luminova/types';

interface CraftedItem {
  id: string;
  name: string;
  emoji: string;
  craftedBy: string;
  craftedAt: number;
}

interface CraftingPanelProps {
  wave: WaveState | null;
  userName: string;
  onUpdate: (patch: Record<string, unknown>) => void;
  onAction: (action: InteractionAction) => void;
}

const materials = [
  { id: 'stardust', label: 'Stardust', emoji: '✨' },
  { id: 'petal', label: 'Petal', emoji: '🌸' },
  { id: 'ribbon', label: 'Ribbon', emoji: '🎀' },
  { id: 'crystal', label: 'Crystal', emoji: '💎' },
] as const;

type MaterialId = (typeof materials)[number]['id'];

const recipes: Array<{
  id: string;
  name: string;
  emoji: string;
  cost: Partial<Record<MaterialId, number>>;
}> = [
  { id: 'lantern', name: 'Starlight Lantern', emoji: '🏮', cost: { stardust: 2, crystal: 1 } },
  { id: 'bouquet', name: 'Forever Bouquet', emoji: '💐', cost: { petal: 2, ribbon: 1 } },
  { id: 'charm', name: 'Couple Charm', emoji: '🧿', cost: { stardust: 1, ribbon: 1, crystal: 1 } },
  { id: 'crown', name: 'Bloom Crown', emoji: '👑', cost: { petal: 2, stardust: 1, crystal: 1 } },
];

/** Wave 61: Cooperative crafting recipes and persisted shared inventory. */
export function CraftingPanel({ wave, userName, onUpdate, onAction }: CraftingPanelProps) {
  const bag = (wave?.state?.materials as Partial<Record<MaterialId, number>> | undefined) ?? {
    stardust: 2,
    petal: 2,
    ribbon: 1,
    crystal: 1,
  };
  const crafted = (wave?.state?.crafted as CraftedItem[] | undefined) ?? [];

  const gather = useCallback(
    (id: MaterialId) => {
      const nextBag = { ...bag, [id]: (bag[id] ?? 0) + 1 };
      onUpdate({ materials: nextBag });
      onAction('TAP');
    },
    [bag, onAction, onUpdate],
  );

  const craft = useCallback(
    (recipe: (typeof recipes)[number]) => {
      const canCraft = Object.entries(recipe.cost).every(
        ([mat, amount]) => (bag[mat as MaterialId] ?? 0) >= (amount ?? 0),
      );
      if (!canCraft) return;
      const nextBag = { ...bag };
      for (const [mat, amount] of Object.entries(recipe.cost)) {
        nextBag[mat as MaterialId] = (nextBag[mat as MaterialId] ?? 0) - (amount ?? 0);
      }
      const item: CraftedItem = {
        id: `${recipe.id}-${Date.now()}`,
        name: recipe.name,
        emoji: recipe.emoji,
        craftedBy: userName,
        craftedAt: Date.now(),
      };
      onUpdate({ materials: nextBag, crafted: [item, ...crafted].slice(0, 30) });
      onAction('WORLD_DECORATE');
    },
    [bag, crafted, onAction, onUpdate, userName],
  );

  return (
    <div className="mt-3 space-y-3 rounded-2xl border border-white/10 bg-black/20 p-3">
      <div>
        <p className="mb-1.5 text-[11px] uppercase tracking-wider text-white/45">Gather shared materials</p>
        <div className="grid grid-cols-4 gap-1.5">
          {materials.map((mat) => (
            <button
              key={mat.id}
              onClick={() => gather(mat.id)}
              className="rounded-xl border border-white/10 bg-white/[0.04] p-2 text-center text-xs hover:bg-white/10"
            >
              <div className="text-lg">{mat.emoji}</div>
              <div className="text-[11px] text-white/75">{mat.label}</div>
              <div className="text-[10px] text-mint">×{bag[mat.id] ?? 0}</div>
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-1.5 text-[11px] uppercase tracking-wider text-white/45">Craft together</p>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {recipes.map((recipe) => {
            const ready = Object.entries(recipe.cost).every(
              ([mat, amount]) => (bag[mat as MaterialId] ?? 0) >= (amount ?? 0),
            );
            return (
              <motion.button
                key={recipe.id}
                whileTap={{ scale: 0.97 }}
                disabled={!ready}
                onClick={() => craft(recipe)}
                className={`flex items-center justify-between rounded-xl border p-2 text-left text-xs ${
                  ready
                    ? 'border-[#1d7aff]/40 bg-[#1d7aff]/10 hover:bg-[#1d7aff]/20'
                    : 'border-white/10 bg-white/[0.03] opacity-55'
                }`}
              >
                <span>
                  <span className="mr-1.5">{recipe.emoji}</span>
                  {recipe.name}
                </span>
                <span className="text-[10px] text-white/60">
                  {Object.entries(recipe.cost)
                    .map(([m, n]) => `${materials.find((x) => x.id === m)?.emoji ?? ''}${n}`)
                    .join(' ')}
                </span>
              </motion.button>
            );
          })}
        </div>
      </div>

      {crafted.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {crafted.slice(0, 8).map((item) => (
            <span
              key={item.id}
              className="rounded-full border border-white/10 bg-white/10 px-2.5 py-0.5 text-[11px]"
              title={`Crafted by ${item.craftedBy}`}
            >
              {item.emoji} {item.name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
