'use client';

import { useMemo, useState } from 'react';

type Filter = 'all' | 'groups' | 'family' | 'lovers' | 'friends';

interface ChatRow {
  id: string;
  name: string;
  sub: string;
  tag: string;
  filters: Filter[];
}

const ROWS: ChatRow[] = [
  { id: 'owner', name: 'Owner', sub: 'You are the owner of this chat group', tag: 'Owner', filters: ['groups', 'lovers'] },
  { id: 'partner', name: 'Partner', sub: 'Your couple partner', tag: 'Partner', filters: ['groups', 'lovers'] },
  { id: 'invited1', name: 'Invited Couple 1', sub: 'Invited via the room link', tag: 'Invited Couple 1', filters: ['family'] },
  { id: 'invited2', name: 'Invited Couple 2', sub: 'Invited via the room link', tag: 'Invited Couple 2', filters: ['family'] },
];

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'groups', label: 'Groups' },
  { id: 'family', label: 'Family' },
  { id: 'lovers', label: 'Lovers' },
  { id: 'friends', label: 'Friends' },
];

const MENU_ITEMS = [
  'Create group chat',
  'Linked devices',
  'Create Event',
  'Chat Settings',
  'Group Snap Photo',
];

export function ChatsPanel({ onNavigate }: { onNavigate?: (id: string) => void }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState('');

  const visible = useMemo(
    () =>
      ROWS.filter((row) => {
        if (filter !== 'all' && !row.filters.includes(filter)) return false;
        if (query && !`${row.name} ${row.sub}`.toLowerCase().includes(query.toLowerCase())) return false;
        return true;
      }),
    [filter, query],
  );

  return (
    <div className="space-y-4">
      {/* Header: COUPLES, search/profile icon, + menu */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-[9px] font-bold uppercase tracking-[0.24em] text-white/45">Chats</p>
          <h2 className="font-heading text-lg font-bold text-white">COUPLES</h2>
        </div>
        <div className="flex items-center gap-2">
          <input
            className="input w-44"
            placeholder="Search couples"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search couples"
          />
          <button
            type="button"
            className="grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-white/5 text-base text-white transition hover:bg-white/15"
            aria-label="Search or profile"
          >
            🔍
          </button>
          <div className="relative">
            <button
              type="button"
              className="grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-white/5 text-base text-white transition hover:bg-white/15"
              aria-label="More"
              onClick={() => setMenuOpen((value) => !value)}
            >
              +
            </button>
            {menuOpen && (
              <div className="absolute right-0 top-11 z-30 w-56 rounded-2xl border border-white/15 bg-[#0a2148] p-1.5 shadow-2xl">
                {MENU_ITEMS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className="block w-full rounded-xl px-3 py-2 text-left text-xs font-semibold text-white/80 transition hover:bg-white/10"
                    onClick={() => setMenuOpen(false)}
                  >
                    {item}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Filter tabs */}
      <div className="flex gap-2 overflow-x-auto">
        {FILTERS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
              filter === tab.id ? 'border-[#1d7aff] bg-[#1d7aff]/20 text-white' : 'border-white/15 bg-white/5 text-white/60'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Rows */}
      <div className="space-y-2.5">
        {visible.map((row) => (
          <div
            key={row.id}
            className="flex items-center gap-3 rounded-2xl border border-white/15 bg-white/[0.05] p-3"
          >
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-white/20 bg-white/10 text-base font-bold text-white">
              {row.name.charAt(0)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-white">{row.name}</p>
              <p className="truncate text-[11px] text-white/50">{row.sub}</p>
            </div>
            <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[10px] font-semibold text-white/70">
              {row.tag}
            </span>
          </div>
        ))}
        {visible.length === 0 && (
          <p className="py-8 text-center text-sm text-white/50">No couples match this filter.</p>
        )}
      </div>

      {/* Bottom nav for this screen: Chats | Snaps | Status | Calls */}
      <nav className="bottom-nav">
        <span className="bottom-nav-item active">💬 Chats</span>
        <button type="button" className="bottom-nav-item" onClick={() => onNavigate?.('snaps')}>
          📸 Snaps
        </button>
        <span className="bottom-nav-item">📊 Status</span>
        <span className="bottom-nav-item">📞 Calls</span>
      </nav>
    </div>
  );
}
