'use client';

import { AnimatePresence, motion } from 'framer-motion';

const TABS = [
  { id: 'drawing', label: 'Draw together' },
  { id: 'world', label: 'Our World' },
  { id: 'characters', label: 'Avatars' },
  { id: 'snap', label: 'Couple Snap' },
  { id: 'waves', label: 'Waves' },
  { id: 'browse', label: 'Browse together' },
  { id: 'studio', label: 'Music Studio' },
  { id: 'dates', label: 'Dates & Surprise' },
];

export function MoreTabs({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect?: (id: string) => void;
}) {
  return (
    <AnimatePresence>
      {open && (
        <>
          <button type="button" className="fixed inset-0 z-[55] cursor-default bg-black/40" aria-label="Close more tabs" onClick={onClose} />
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-x-0 bottom-0 z-[56] mx-auto w-full max-w-md rounded-t-3xl border border-white/15 bg-[#0a2148] p-4 text-white shadow-2xl"
          >
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[9px] font-bold uppercase tracking-[0.24em] text-white/45">More Tabs</p>
              <button type="button" onClick={onClose} className="text-white/60" aria-label="Close more tabs">✕</button>
            </div>
            <p className="mb-2 text-xs text-white/50">&lt; BACK</p>
            <ul className="space-y-1.5">
              {TABS.map((tab) => (
                <li key={tab.id}>
                  <button type="button" className="w-full rounded-2xl border border-white/15 bg-white/[0.05] px-3 py-2.5 text-left text-sm font-semibold text-white transition hover:bg-white/10 active:scale-[0.98]" onClick={() => { onClose(); onSelect?.(tab.id); }}>
                    <span className="text-white/50">&gt;</span> {tab.label}
                  </button>
                </li>
              ))}
            </ul>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
