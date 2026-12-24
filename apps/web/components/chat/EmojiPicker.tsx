'use client';

import { useMemo, useState } from 'react';

interface EmojiGroup {
  id: string;
  label: string;
  icon: string;
  items: string[];
}

/** Compact curated set - every emoji has a name for search. */
const GROUPS: EmojiGroup[] = [
  {
    id: 'love',
    label: 'Love',
    icon: '❤️',
    items: ['❤️','🩷','🧡','💛','💚','💙','💜','🤍','🖤','💖','💗','💓','💞','💕','💘','💝','💌','💋','😘','😍','🥰','😻','🫶','💍'],
  },
  {
    id: 'faces',
    label: 'Faces',
    icon: '😊',
    items: ['😊','😂','🤣','🥹','🥺','😭','😅','😊','😇','🙂','😉','😌','😏','😴','😤','🙈','🙉','🤭','🫣','🤗','🫂','🤔','😮','🤯','🥳','😎','😢','😡','😳','🫠'],
  },
  {
    id: 'cute',
    label: 'Cute',
    icon: '🐻',
    items: ['🐻','🐰','🐱','🐶','🦊','🐼','🦄','🐨','🐯','🐸','🐧','🐣','🌸','🌷','🌹','🌻','🌈','☁️','🌙','⭐','✨','🫧','🍀','🦋'],
  },
  {
    id: 'food',
    label: 'Food',
    icon: '🍓',
    items: ['🍓','🍒','🍰','🧁','🍫','🍿','🥤','🍕','🍔','🍟','🍜','🍣','🍩','🍪','☕','🧋','🍷','🍦','🥞','🍉'],
  },
  {
    id: 'fun',
    label: 'Fun',
    icon: '🎉',
    items: ['🎉','🎊','🎁','🎈','🔥','💯','👑','🌟','⚡','🎵','🎶','🎮','🎬','📸','🕹️','🎯','🏆','💎','🪄','🎨'],
  },
  {
    id: 'gestures',
    label: 'Gestures',
    icon: '👋',
    items: ['👋','👍','👎','👏','🙏','🤝','✌️','🤞','🤟','👌','🫰','☝️','👉','👈','💪','🦵','🙌','👐'],
  },
];

const NAME_HINTS: Record<string, string> = {
  '❤️': 'heart love red', '🩷': 'heart pink', '💔': 'broken heart', '🥺': 'pleading puppy eyes',
  '😂': 'laugh joy tears', '😭': 'cry sad tears', '😘': 'kiss', '😍': 'heart eyes love',
  '🥰': 'smiling love', '🤗': 'hug', '🫂': 'hugging people', '🙈': 'shy monkey', '😴': 'sleep',
  '🔥': 'fire', '✨': 'sparkle', '🎉': 'party', '🌸': 'flower blossom', '🐻': 'bear',
  '🍓': 'strawberry', '☕': 'coffee', '🌙': 'moon night', '🌈': 'rainbow',
};

function matches(emoji: string, query: string): boolean {
  const hint = NAME_HINTS[emoji] ?? '';
  return hint.toLowerCase().includes(query);
}

export function EmojiPicker({ onPick }: { onPick: (emoji: string) => void }) {
  const [group, setGroup] = useState(GROUPS[0].id);
  const [query, setQuery] = useState('');

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      const all = GROUPS.flatMap((g) => g.items);
      return [...new Set(all)].filter((emoji) => matches(emoji, q));
    }
    return GROUPS.find((g) => g.id === group)?.items ?? [];
  }, [group, query]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-3 pt-2">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search emoji (heart, laugh, bear…)"
          className="w-full rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs text-white outline-none placeholder:text-white/35 focus:border-[#1d7aff]/60"
          autoCapitalize="none"
        />
      </div>
      {!query && (
        <div className="flex gap-1 overflow-x-auto px-3 py-2 [scrollbar-width:none]">
          {GROUPS.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setGroup(g.id)}
              className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-lg transition ${
                group === g.id ? 'bg-white/25' : 'hover:bg-white/10'
              }`}
              aria-label={g.label}
              title={g.label}
            >
              {g.icon}
            </button>
          ))}
        </div>
      )}
      <div className="scroll-thin grid min-h-0 flex-1 grid-cols-7 content-start gap-1 overflow-y-auto px-3 pb-3 sm:grid-cols-8">
        {items.map((emoji, index) => (
          <button
            key={`${emoji}-${index}`}
            type="button"
            onClick={() => onPick(emoji)}
            className="grid h-9 place-items-center rounded-xl text-xl transition hover:scale-125 hover:bg-white/10 active:scale-95"
            aria-label={`Insert ${emoji}`}
          >
            {emoji}
          </button>
        ))}
        {items.length === 0 && (
          <p className="col-span-full py-6 text-center text-xs text-white/40">No emoji matches “{query}”.</p>
        )}
      </div>
    </div>
  );
}
