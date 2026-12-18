'use client';

import { useState } from 'react';
import { STICKER_PACKS, encodeSticker } from './stickers';

/** Grid of built-in sticker packs; picks send `sticker:<pack>:<id>`. */
export function StickerPicker({ onPick }: { onPick: (sticker: string) => void }) {
  const [packId, setPackId] = useState(STICKER_PACKS[0].id);
  const pack = STICKER_PACKS.find((item) => item.id === packId) ?? STICKER_PACKS[0];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex gap-1 overflow-x-auto px-3 py-2 [scrollbar-width:none]">
        {STICKER_PACKS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setPackId(item.id)}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
              item.id === pack.id ? 'bg-white/25 text-white' : 'text-white/60 hover:bg-white/10'
            }`}
          >
            <span className="text-base">{item.cover}</span>
            {item.name}
          </button>
        ))}
      </div>
      <div className="scroll-thin grid min-h-0 flex-1 grid-cols-4 content-start gap-2 overflow-y-auto px-3 pb-3">
        {pack.stickers.map((sticker) => (
          <button
            key={sticker.id}
            type="button"
            onClick={() => onPick(encodeSticker(pack.id, sticker.id))}
            title={sticker.label}
            className="group flex aspect-square flex-col items-center justify-center gap-1 rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.12] to-white/[0.03] text-3xl transition hover:scale-[1.04] hover:border-[#FF5CF0]/40 hover:from-[#FF4D67]/20 active:scale-95"
            aria-label={`Send sticker ${sticker.label}`}
          >
            <span className="transition group-hover:scale-110">{sticker.emoji}</span>
            <span className="max-w-full truncate px-1 text-[9px] uppercase tracking-wide text-white/40">
              {sticker.label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
