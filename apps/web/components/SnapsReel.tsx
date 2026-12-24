'use client';

import { useState } from 'react';

interface SnapItem {
  id: string;
  day: string;
  label: string;
  note: string;
  likes: number;
  liked: boolean;
  comments: string[];
}

interface Story {
  id: string;
  name: string;
  lastActive: string;
}

const STORIES: Story[] = [
  { id: 'a', name: 'M', lastActive: '2h' },
  { id: 'b', name: 'K', lastActive: '5h' },
  { id: 'c', name: 'Alex', lastActive: '1d' },
  { id: 'd', name: 'Sam', lastActive: '3d' },
  { id: 'e', name: 'Ri', lastActive: '1w' },
  { id: 'f', name: 'Jo', lastActive: '1w' },
];

const GROUPS: Array<{ day: string; snaps: SnapItem[] }> = [
  {
    day: 'YESTERDAY',
    snaps: [
      { id: 's1', day: 'YESTERDAY', label: 'Golden hour', note: 'Snap from Alex', likes: 4, liked: false, comments: [] },
      { id: 's2', day: 'YESTERDAY', label: 'Cuddle freeze frame', note: 'You made a snap', likes: 9, liked: false, comments: ['Best frame ever'] },
    ],
  },
  {
    day: 'TODAY',
    snaps: [
      { id: 's3', day: 'TODAY', label: 'Dusk walk', note: 'Snap from Sam', likes: 2, liked: false, comments: [] },
      { id: 's4', day: 'TODAY', label: 'Morning coffee', note: 'Snap from M', likes: 1, liked: false, comments: [] },
    ],
  },
];

export function SnapsReel({ onMakeSnap }: { onMakeSnap?: () => void }) {
  const [items, setItems] = useState<Set<string>>(new Set(STORIES.map((story) => story.id)));
  const [liked, setLiked] = useState<Record<string, boolean>>({});

  const toggleLike = (id: string) => {
    setLiked((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-4">
      {/* Story ring row */}
      <div className="flex items-center gap-3 overflow-x-auto pb-1">
        {STORIES.map((story) => (
          <button
            key={story.id}
            type="button"
            className="flex w-14 shrink-0 flex-col items-center gap-1"
            onClick={() => setItems((prev) => (prev.has(story.id) ? prev : new Set(prev).add(story.id)))}
          >
            <span className="relative">
              <span className="grid h-12 w-12 place-items-center rounded-full border-4 border-[#1d7aff] bg-[#0a2148] text-base font-bold text-white">
                {story.name.charAt(0)}
              </span>
              {!items.has(story.id) && (
                <span className="absolute -bottom-1 -right-1 grid h-4 w-4 place-items-center rounded-full border border-white/20 bg-black/60 text-[8px] text-white">
                  ?
                </span>
              )}
            </span>
            <span className="max-w-14 truncate text-[9px] text-white/50">{story.name}</span>
          </button>
        ))}
        <span className="flex w-14 shrink-0 items-center justify-center text-[10px] text-white/40">...</span>
      </div>

      {/* Feed grouped by day */}
      {GROUPS.map((group) => (
        <div key={group.day} className="space-y-2.5">
          <p className="text-[9px] font-bold uppercase tracking-[0.24em] text-white/45">{group.day}</p>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {group.snaps.map((snap) => (
              <div
                key={snap.id}
                className="overflow-hidden rounded-2xl border border-white/15 bg-white/[0.05]"
              >
                <div className="grid aspect-square place-items-center bg-gradient-to-br from-[#1d7aff]/25 to-[#0a2148]">
                  <span className="text-4xl" aria-hidden="true">📸</span>
                </div>
                <div className="space-y-1 p-2.5">
                  <p className="text-xs font-semibold text-white">{snap.label}</p>
                  <p className="truncate text-[10px] text-white/50">{snap.note}</p>
                  <div className="flex items-center gap-3 text-[10px] text-white/60">
                    <button
                      type="button"
                      onClick={() => toggleLike(snap.id)}
                      className={`transition ${liked[snap.id] ? 'text-[#1d7aff]' : 'text-white/60'}`}
                      aria-pressed={Boolean(liked[snap.id])}
                    >
                      {liked[snap.id] ? '❤️' : '🤍'} {snap.likes + (liked[snap.id] ? 1 : 0)}
                    </button>
                    <span>💬 {snap.comments.length}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}

      {/* Bottom CTA: Make a new snap -> Camera Feed */}
      <button
        type="button"
        onClick={onMakeSnap}
        className="flex w-full items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold text-white transition active:scale-95"
        style={{ background: 'linear-gradient(135deg,#1d7aff,#1e40af)' }}
      >
        <span aria-hidden="true">📸</span> Make a new snap
      </button>
    </div>
  );
}
