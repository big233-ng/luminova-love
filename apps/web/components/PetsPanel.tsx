'use client';

import { useCallback, useState } from 'react';
import { motion } from 'framer-motion';
import type { InteractionAction, WaveState } from '@luminova/types';

interface PetState {
  name: string;
  species: 'cat' | 'bunny' | 'fox' | 'owl';
  hunger: number;
  energy: number;
  happiness: number;
  lastCareBy: string;
  careCount: number;
}

interface PetsPanelProps {
  wave: WaveState | null;
  userName: string;
  onUpdate: (patch: Record<string, unknown>) => void;
  onAction: (action: InteractionAction) => void;
}

const speciesOptions: Array<{ id: PetState['species']; emoji: string; label: string }> = [
  { id: 'cat', emoji: '🐱', label: 'Mochi' },
  { id: 'bunny', emoji: '🐰', label: 'Pip' },
  { id: 'fox', emoji: '🦊', label: 'Ember' },
  { id: 'owl', emoji: '🦉', label: 'Lumi' },
];

/** Wave 64: Shared couple virtual pet with persisted care stats. */
export function PetsPanel({ wave, userName, onUpdate, onAction }: PetsPanelProps) {
  const pet: PetState = {
    name: 'Mochi',
    species: 'cat',
    hunger: 75,
    energy: 80,
    happiness: 85,
    lastCareBy: userName,
    careCount: 0,
    ...((wave?.state?.pet as Partial<PetState> | undefined) ?? {}),
  };
  const [nameDraft, setNameDraft] = useState(pet.name);

  const care = useCallback(
    (kind: 'feed' | 'play' | 'rest' | 'cuddle') => {
      const next: PetState = { ...pet, lastCareBy: userName, careCount: pet.careCount + 1 };
      if (kind === 'feed') {
        next.hunger = Math.min(100, pet.hunger + 15);
        next.happiness = Math.min(100, pet.happiness + 5);
      } else if (kind === 'play') {
        next.happiness = Math.min(100, pet.happiness + 15);
        next.energy = Math.max(10, pet.energy - 10);
      } else if (kind === 'rest') {
        next.energy = Math.min(100, pet.energy + 20);
      } else {
        next.happiness = Math.min(100, pet.happiness + 12);
      }
      onUpdate({ pet: next });
      onAction(kind === 'cuddle' ? 'HEART_EMOJI' : 'TAP');
    },
    [onAction, onUpdate, pet, userName],
  );

  const activeSpecies = speciesOptions.find((s) => s.id === pet.species) ?? speciesOptions[0];

  return (
    <div className="mt-3 space-y-3 rounded-2xl border border-white/10 bg-black/20 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <motion.span
            animate={{ y: [0, -3, 0] }}
            transition={{ repeat: Infinity, duration: 2 }}
            className="text-3xl"
          >
            {activeSpecies.emoji}
          </motion.span>
          <div>
            <p className="text-sm font-medium">{pet.name}</p>
            <p className="text-[11px] text-white/45">
              Last cared by {pet.lastCareBy} · {pet.careCount}×
            </p>
          </div>
        </div>
        <div className="flex gap-1">
          {speciesOptions.map((item) => (
            <button
              key={item.id}
              onClick={() => onUpdate({ pet: { ...pet, species: item.id } })}
              className={`rounded-lg px-2 py-1 text-sm ${
                pet.species === item.id ? 'bg-white/20' : 'bg-white/5 hover:bg-white/10'
              }`}
              title={item.label}
            >
              {item.emoji}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
        <div className="rounded-lg bg-white/[0.04] p-1.5">🍖 Fullness {pet.hunger}%</div>
        <div className="rounded-lg bg-white/[0.04] p-1.5">⚡ Energy {pet.energy}%</div>
        <div className="rounded-lg bg-white/[0.04] p-1.5">💖 Joy {pet.happiness}%</div>
      </div>

      <div className="grid grid-cols-4 gap-1.5 text-xs">
        <button onClick={() => care('feed')} className="rounded-lg bg-white/10 py-1.5 hover:bg-white/15">🍖 Feed</button>
        <button onClick={() => care('play')} className="rounded-lg bg-white/10 py-1.5 hover:bg-white/15">🧶 Play</button>
        <button onClick={() => care('rest')} className="rounded-lg bg-white/10 py-1.5 hover:bg-white/15">💤 Nap</button>
        <button onClick={() => care('cuddle')} className="rounded-lg bg-white/10 py-1.5 hover:bg-white/15">🤗 Pet</button>
      </div>

      <div className="flex gap-2">
        <input
          className="input min-w-0 flex-1 text-xs"
          value={nameDraft}
          onChange={(e) => setNameDraft(e.target.value)}
          placeholder="Pet name"
          maxLength={24}
        />
        <button
          className="btn-ghost text-xs"
          onClick={() => {
            if (nameDraft.trim()) onUpdate({ pet: { ...pet, name: nameDraft.trim() } });
          }}
        >
          Rename
        </button>
      </div>
    </div>
  );
}
