'use client';

import { useCallback, useState } from 'react';
import { motion } from 'framer-motion';
import type { InteractionAction, WaveState } from '@luminova/types';

interface Outfit {
  id: string;
  name: string;
  category: 'casual' | 'formal' | 'cozy' | 'sleep' | 'special';
  primaryColor: string;
  accentColor: string;
  accessory?: string;
  createdBy: string;
  createdAt: number;
}

interface OutfitsPanelProps {
  wave: WaveState | null;
  userId: string;
  characterId: string;
  onUpdate: (patch: Record<string, unknown>) => void;
  onAction: (action: InteractionAction) => void;
}

const categories = [
  { id: 'casual', emoji: '👕', label: 'Casual' },
  { id: 'formal', emoji: '👔', label: 'Formal' },
  { id: 'cozy', emoji: '🧥', label: 'Cozy' },
  { id: 'sleep', emoji: '😴', label: 'Sleep' },
  { id: 'special', emoji: '✨', label: 'Special' },
];

const accessories = ['none', 'glasses', 'hat', 'earrings', 'necklace', 'watch', 'scarf'];

const colorPresets = [
  '#ff2d55', '#ff9db0', '#FFB5C5', // Pinks
  '#1e40af', '#9D4EDD', '#C77DFF', // Purples
  '#2D6A4F', '#40916C', '#52B788', // Greens
  '#1E88E5', '#42A5F5', '#90CAF9', // Blues
  '#F4511E', '#FF7043', '#FFAB91', // Oranges
  '#FFD700', '#FFEB3B', '#ffffff76', // Yellows
];

export function OutfitsPanel({ wave, userId, characterId, onUpdate, onAction }: OutfitsPanelProps) {
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<'casual' | 'formal' | 'cozy' | 'sleep' | 'special'>('casual');
  const [primaryColor, setPrimaryColor] = useState('#ff2d55');
  const [accentColor, setAccentColor] = useState('#1e40af');
  const [accessory, setAccessory] = useState('none');

  const outfits = (wave?.state?.outfits as Outfit[]) ?? [];
  const activeOutfitId = wave?.state?.activeOutfitId as string | undefined;

  const createOutfit = useCallback(() => {
    if (!name.trim()) return;

    const newOutfit: Outfit = {
      id: `outfit-${Date.now()}`,
      name: name.trim(),
      category,
      primaryColor,
      accentColor,
      accessory: accessory === 'none' ? undefined : accessory,
      createdBy: userId,
      createdAt: Date.now(),
    };

    onUpdate({ outfits: [...outfits, newOutfit] });
    setName('');
    setShowCreate(false);
    onAction('TAP');
  }, [name, category, primaryColor, accentColor, accessory, outfits, userId, onUpdate, onAction]);

  const selectOutfit = useCallback((outfitId: string) => {
    onUpdate({ activeOutfitId: outfitId });
    onAction('TAP');
  }, [onUpdate, onAction]);

  const deleteOutfit = useCallback((outfitId: string) => {
    const updated = outfits.filter(o => o.id !== outfitId);
    onUpdate({ 
      outfits: updated,
      activeOutfitId: activeOutfitId === outfitId ? undefined : activeOutfitId
    });
  }, [outfits, activeOutfitId, onUpdate]);

  const categoryInfo = (cat: string) => categories.find(c => c.id === cat) ?? categories[0];

  return (
    <div className="mt-3 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-hand text-xl">Character Outfits</h3>
          <p className="text-xs text-white/50">{outfits.length} saved outfits</p>
        </div>
        <button
          onClick={() => setShowCreate(!showCreate)}
          className="rounded-lg bg-white/10 px-3 py-1.5 text-xs hover:bg-white/15"
        >
          {showCreate ? 'Cancel' : '+ New outfit'}
        </button>
      </div>

      {showCreate && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-xl border border-white/10 bg-black/20 p-4 space-y-4"
        >
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Outfit name..."
            className="input w-full"
            maxLength={40}
          />

          <div>
            <label className="text-xs text-white/50">Category</label>
            <div className="mt-2 flex flex-wrap gap-2">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => setCategory(cat.id as typeof category)}
                  className={`rounded-lg px-3 py-1.5 text-xs ${
                    category === cat.id ? 'bg-white/20 text-white' : 'bg-white/5 text-white/60'
                  }`}
                >
                  {cat.emoji} {cat.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="text-xs text-white/50">Primary Color</label>
              <div className="mt-2 grid grid-cols-6 gap-1">
                {colorPresets.map((color) => (
                  <button
                    key={color}
                    onClick={() => setPrimaryColor(color)}
                    className={`h-6 w-6 rounded-full border-2 ${
                      primaryColor === color ? 'border-white' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
            </div>
            <div>
              <label className="text-xs text-white/50">Accent Color</label>
              <div className="mt-2 grid grid-cols-6 gap-1">
                {colorPresets.map((color) => (
                  <button
                    key={color}
                    onClick={() => setAccentColor(color)}
                    className={`h-6 w-6 rounded-full border-2 ${
                      accentColor === color ? 'border-white' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="text-xs text-white/50">Accessory</label>
            <div className="mt-2 flex flex-wrap gap-2">
              {accessories.map((acc) => (
                <button
                  key={acc}
                  onClick={() => setAccessory(acc)}
                  className={`rounded-lg px-3 py-1.5 text-xs capitalize ${
                    accessory === acc ? 'bg-white/20 text-white' : 'bg-white/5 text-white/60'
                  }`}
                >
                  {acc}
                </button>
              ))}
            </div>
          </div>

          <button onClick={createOutfit} className="btn-primary w-full" disabled={!name.trim()}>
            Save outfit
          </button>
        </motion.div>
      )}

      {outfits.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-black/20 p-6 text-center">
          <p className="text-4xl">👗</p>
          <p className="mt-2 text-sm text-white/50">No custom outfits yet. Create your first look!</p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {outfits.map((outfit) => {
            const cat = categoryInfo(outfit.category);
            const isActive = activeOutfitId === outfit.id;

            return (
              <motion.div
                key={outfit.id}
                layout
                onClick={() => selectOutfit(outfit.id)}
                className={`cursor-pointer rounded-xl border p-4 transition ${
                  isActive 
                    ? 'border-pink-400/50 bg-pink-500/10' 
                    : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.06]'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className="h-12 w-12 rounded-xl"
                    style={{ 
                      background: `linear-gradient(135deg, ${outfit.primaryColor}, ${outfit.accentColor})` 
                    }}
                  />
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span>{cat.emoji}</span>
                      <h4 className="font-medium">{outfit.name}</h4>
                      {isActive && <span className="text-xs text-pink-300">✓ Active</span>}
                    </div>
                    <div className="mt-1 flex gap-2">
                      <div
                        className="h-4 w-4 rounded-full"
                        style={{ backgroundColor: outfit.primaryColor }}
                        title="Primary"
                      />
                      <div
                        className="h-4 w-4 rounded-full"
                        style={{ backgroundColor: outfit.accentColor }}
                        title="Accent"
                      />
                      {outfit.accessory && (
                        <span className="text-xs text-white/50">+ {outfit.accessory}</span>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={(e) => { e.stopPropagation(); deleteOutfit(outfit.id); }}
                    className="text-xs text-white/30 hover:text-white/60"
                  >
                    ✕
                  </button>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
