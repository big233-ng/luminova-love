'use client';

import { useCallback, useState } from 'react';
import { motion } from 'framer-motion';
import type { InteractionAction, WaveState } from '@luminova/types';

interface Decoration {
  id: string;
  name: string;
  emoji: string;
  position: { x: number; y: number };
  scale: number;
  placedBy: string;
  placedAt: number;
}

interface DecorationsPanelProps {
  wave: WaveState | null;
  userId: string;
  onUpdate: (patch: Record<string, unknown>) => void;
  onAction: (action: InteractionAction) => void;
}

const availableDecorations = [
  { id: 'heart-pillow', name: 'Heart Pillow', emoji: '💝' },
  { id: 'plant', name: 'Plant', emoji: '🪴' },
  { id: 'lamp', name: 'Lamp', emoji: '💡' },
  { id: 'photo-frame', name: 'Photo Frame', emoji: '🖼️' },
  { id: 'candle', name: 'Candle', emoji: '🕯️' },
  { id: 'rug', name: 'Rug', emoji: '🟫' },
  { id: 'books', name: 'Books', emoji: '📚' },
  { id: 'music-box', name: 'Music Box', emoji: '🎵' },
  { id: 'star', name: 'Star', emoji: '⭐' },
  { id: 'moon', name: 'Moon', emoji: '🌙' },
  { id: 'cloud', name: 'Cloud', emoji: '☁️' },
  { id: 'rainbow', name: 'Rainbow', emoji: '🌈' },
];

export function DecorationsPanel({ wave, userId, onUpdate, onAction }: DecorationsPanelProps) {
  const [selectedDeco, setSelectedDeco] = useState<string | null>(null);
  const [editMode, setEditMode] = useState(false);

  const decorations = (wave?.state?.decorations as Decoration[]) ?? [];

  const placeDecoration = useCallback((decoId: string, x: number, y: number) => {
    const template = availableDecorations.find(d => d.id === decoId);
    if (!template) return;

    const newDeco: Decoration = {
      id: `deco-${Date.now()}`,
      name: template.name,
      emoji: template.emoji,
      position: { x: Math.max(0, Math.min(100, x)), y: Math.max(0, Math.min(100, y)) },
      scale: 1,
      placedBy: userId,
      placedAt: Date.now(),
    };

    onUpdate({ decorations: [...decorations, newDeco].slice(0, 50) });
    setSelectedDeco(null);
    onAction('WORLD_DECORATE');
  }, [decorations, userId, onUpdate, onAction]);

  const removeDecoration = useCallback((decoId: string) => {
    onUpdate({ decorations: decorations.filter(d => d.id !== decoId) });
  }, [decorations, onUpdate]);

  const handleRoomClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!selectedDeco || !editMode) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    placeDecoration(selectedDeco, x, y);
  }, [selectedDeco, editMode, placeDecoration]);

  return (
    <div className="mt-3 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-hand text-xl">Decorate Home</h3>
          <p className="text-xs text-white/50">{decorations.length} items placed</p>
        </div>
        <button onClick={() => setEditMode(!editMode)}
          className={`rounded-lg px-3 py-1.5 text-xs ${editMode ? 'bg-pink-500/20 text-pink-300' : 'bg-white/10 text-white/60'}`}>
          {editMode ? 'Done' : 'Edit'}
        </button>
      </div>

      <div onClick={handleRoomClick}
        className="relative h-64 rounded-2xl border border-white/15 bg-gradient-to-b from-indigo-950/50 to-purple-950/50 overflow-hidden cursor-crosshair">
        {/* Room background */}
        <div className="absolute inset-0">
          <div className="absolute bottom-0 left-0 right-0 h-24 bg-gradient-to-t from-purple-900/50 to-transparent" />
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 w-32 h-16 rounded-lg bg-white/5 border border-white/10" />
        </div>

        {/* Placed decorations */}
        {decorations.map((deco) => (
          <motion.div key={deco.id}
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: deco.scale, opacity: 1 }}
            className={`absolute text-2xl ${editMode ? 'cursor-pointer hover:scale-110' : ''}`}
            style={{ left: `${deco.position.x}%`, top: `${deco.position.y}%`, transform: 'translate(-50%, -50%)' }}
            onClick={(e) => { if (editMode) { e.stopPropagation(); removeDecoration(deco.id); } }}>
            {deco.emoji}
            {editMode && (
              <span className="absolute -top-1 -right-1 text-xs bg-red-500/50 rounded-full w-4 h-4 flex items-center justify-center text-white">✕</span>
            )}
          </motion.div>
        ))}

        {editMode && selectedDeco && (
          <div className="absolute bottom-2 left-2 right-2 text-center text-xs text-white/50">
            Tap anywhere to place {availableDecorations.find(d => d.id === selectedDeco)?.emoji}
          </div>
        )}
      </div>

      {editMode && (
        <div className="rounded-xl border border-white/10 bg-black/20 p-4">
          <p className="text-xs text-white/50 mb-2">Select decoration to place:</p>
          <div className="grid grid-cols-6 gap-2">
            {availableDecorations.map((deco) => (
              <button key={deco.id} onClick={() => setSelectedDeco(deco.id)}
                className={`text-2xl p-2 rounded-lg ${selectedDeco === deco.id ? 'bg-white/20' : 'bg-white/5 hover:bg-white/10'}`}
                title={deco.name}>
                {deco.emoji}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
