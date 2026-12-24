'use client';

import { useMemo, useState } from 'react';
import type { ChatMessage } from '@luminova/types';

function dayLabel(ts: number) {
  const d = new Date(ts);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return 'TODAY';
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'YESTERDAY';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }).toUpperCase();
}

export function SnapsReel({
  messages = [],
  myId,
  onMakeSnap,
}: {
  messages?: ChatMessage[];
  myId?: string;
  onMakeSnap?: () => void;
}) {
  const [liked, setLiked] = useState<Record<string, boolean>>({});

  const snaps = useMemo(
    () =>
      messages
        .filter((m) => !m.deletedAt && (m.kind === 'image' || m.kind === 'video') && m.text)
        .slice()
        .reverse(),
    [messages],
  );

  const groups = useMemo(() => {
    const map = new Map<string, ChatMessage[]>();
    for (const s of snaps) {
      const k = dayLabel(s.createdAt);
      const arr = map.get(k) ?? [];
      arr.push(s);
      map.set(k, arr);
    }
    return Array.from(map.entries()).map(([day, items]) => ({ day, items }));
  }, [snaps]);

  const stories = useMemo(() => {
    const seen = new Set<string>();
    const out: Array<{ id: string; name: string }> = [];
    for (const m of snaps) {
      if (seen.has(m.senderId)) continue;
      seen.add(m.senderId);
      out.push({ id: m.senderId, name: m.senderId === myId ? 'Me' : m.senderName || 'Friend' });
    }
    return out.length ? out : [{ id: 'me', name: 'Me' }];
  }, [snaps, myId]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-[9px] font-bold uppercase tracking-[0.24em] text-white/45">Snaps</p>
          <h2 className="font-heading text-lg font-bold text-white">Shared snaps</h2>
        </div>
        <p className="text-[11px] text-white/45">{snaps.length} snap{snaps.length === 1 ? '' : 's'}</p>
      </div>

      {/* Story ring row */}
      <div className="flex items-center gap-3 overflow-x-auto pb-1 [scrollbar-width:none]">
        {stories.map((story) => (
          <div key={story.id} className="flex w-14 shrink-0 flex-col items-center gap-1">
            <span className="grid h-12 w-12 place-items-center rounded-full border-2 border-[#1d7aff] bg-[#0a2148] text-base font-bold text-white">
              {story.name.charAt(0).toUpperCase()}
            </span>
            <span className="max-w-14 truncate text-[9px] text-white/50">{story.name}</span>
          </div>
        ))}
        <span className="flex w-14 shrink-0 items-center justify-center text-[10px] text-white/40">…</span>
      </div>

      {groups.length === 0 && (
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-8 text-center">
          <p className="text-3xl">📸</p>
          <p className="mt-2 text-sm font-semibold text-white">No snaps yet</p>
          <p className="mt-1 text-xs text-white/50">Snaps you send in chat will show up here for both of you.</p>
        </div>
      )}

      {/* Feed grouped by day */}
      {groups.map((group) => (
        <div key={group.day} className="space-y-2.5">
          <p className="text-[9px] font-bold uppercase tracking-[0.24em] text-white/45">{group.day}</p>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {group.items.map((snap) => {
              const mine = snap.senderId === myId;
              const isVideo = snap.kind === 'video';
              return (
                <div key={snap.id} className="overflow-hidden rounded-2xl border border-white/15 bg-white/[0.05]">
                  <div className="relative aspect-square overflow-hidden bg-[#0a2148]">
                    {isVideo ? (
                      <video src={snap.text} className="h-full w-full object-cover" muted playsInline />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={snap.text} alt='Snap' className="h-full w-full object-cover" loading="lazy" />
                    )}
                    {isVideo && (
                      <span className="absolute bottom-1.5 right-1.5 rounded-full bg-black/60 px-1.5 py-0.5 text-[9px] font-semibold text-white">▶</span>
                    )}
                  </div>
                  <div className="space-y-1 p-2.5">
                    <p className="truncate text-xs font-semibold text-white">{(isVideo ? 'Video snap' : 'Photo snap')}</p>
                    <p className="truncate text-[10px] text-white/50">{mine ? 'You made a snap' : `Snap from ${snap.senderName || 'partner'}`}</p>
                    <div className="flex items-center gap-3 text-[10px] text-white/60">
                      <button
                        type="button"
                        onClick={() => setLiked((p) => ({ ...p, [snap.id]: !p[snap.id] }))}
                        className={liked[snap.id] ? 'text-[#ff4f7a]' : 'text-white/60'}
                        aria-pressed={Boolean(liked[snap.id])}
                      >
                        {liked[snap.id] ? '❤️' : '🤍'} {liked[snap.id] ? 1 : 0}
                      </button>
                      <span>💬 0</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}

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
