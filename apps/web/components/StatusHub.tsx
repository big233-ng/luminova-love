'use client';

import { useEffect, useMemo, useState } from 'react';

type MediaTab = 'gallery' | 'snaps';
type HubView = 'hub' | 'edit' | 'upload' | 'picker';

interface StatusProfile {
  id: string;
  name: string;
  emoji: string;
}

interface MediaItem {
  id: string;
  name: string;
  kind: 'image' | 'video';
}

const PROFILES: StatusProfile[] = [
  { id: 'me', name: 'Me', emoji: '😊' },
  { id: 'partner', name: 'Partner', emoji: '😍' },
  { id: 'couple1', name: 'Invited Couple 1', emoji: '🥰' },
  { id: 'couple2', name: 'Invited Couple 2', emoji: '😎' },
];

const MEDIA: MediaItem[] = [
  { id: 'm1', name: 'Sunset beach', kind: 'image' },
  { id: 'm2', name: 'Couple selfie', kind: 'video' },
  { id: 'm3', name: 'City lights', kind: 'image' },
  { id: 'm4', name: 'Rainy walk', kind: 'video' },
  { id: 'm5', name: 'Morning coffee', kind: 'image' },
  { id: 'm6', name: 'Lake view', kind: 'video' },
];

const CONTACTS = ['Partner', 'Invited Couple 1', 'Invited Couple 2'];

export function StatusHub() {
  const [view, setView] = useState<HubView>('hub');
  const [mediaTab, setMediaTab] = useState<MediaTab>('gallery');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [visibility, setVisibility] = useState<'public' | 'selected'>('public');
  const [checked, setChecked] = useState<Record<string, boolean>>({});

  // Simulated upload progress: 0 -> 100 over ~1.6s.
  useEffect(() => {
    if (!uploading) return;
    setProgress(0);
    const started = Date.now();
    const timer = window.setInterval(() => {
      const next = Math.min(100, Math.floor(((Date.now() - started) / 1600) * 100));
      setProgress(next);
      if (next >= 100) window.clearInterval(timer);
    }, 100);
    return () => window.clearInterval(timer);
  }, [uploading]);

  const toggleMedia = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const visibleMedia = useMemo(
    () => MEDIA.filter((item) => (mediaTab === 'gallery' ? item.kind === 'image' : item.kind === 'video')),
    [mediaTab],
  );

  return (
    <div className="space-y-4">
      {view === 'hub' && (
        <>
          {/* My Status + + Create Status */}
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[0.24em] text-white/45">Status</p>
              <h2 className="font-heading text-lg font-bold text-white">MY STATUS</h2>
            </div>
            <button
              type="button"
              className="rounded-full bg-white px-4 py-2 text-sm font-bold text-[#0a2350]"
              onClick={() => setView('edit')}
            >
              + Create Status
            </button>
          </div>

          <div className="flex items-center gap-3 rounded-2xl border border-white/15 bg-white/[0.05] p-3">
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full border border-white/20 bg-white/10 text-2xl">
              😊
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-white">Me</p>
              <p className="text-[11px] text-white/50">Your status is visible to the couple.</p>
            </div>
            <button
              type="button"
              className="rounded-full border border-white/20 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-white"
              onClick={() => setView('upload')}
            >
              Upload &amp; Privacy
            </button>
          </div>

          {/* Horizontal cards of statuses from invited couples/others */}
          <div className="flex gap-2 overflow-x-auto pb-1">
            {PROFILES.map((profile) => (
              <div
                key={profile.id}
                className="flex w-24 shrink-0 flex-col items-center gap-1.5 rounded-2xl border border-white/15 bg-white/[0.05] p-3"
              >
                <span className="grid h-14 w-14 place-items-center rounded-full border border-white/20 bg-white/10 text-xl">
                  {profile.emoji}
                </span>
                <p className="max-w-full truncate text-[11px] font-semibold text-white">{profile.name}</p>
                <p className="text-[9px] text-white/45">online</p>
              </div>
            ))}
          </div>

          {/* Quick actions: Media Picker, Edit Status, Upload & Privacy */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              className="rounded-2xl border border-white/15 bg-white/[0.05] p-3 text-xs font-semibold text-white transition hover:bg-white/10"
              onClick={() => setView('picker')}
            >
              Media Picker
            </button>
            <button
              type="button"
              className="rounded-2xl border border-white/15 bg-white/[0.05] p-3 text-xs font-semibold text-white transition hover:bg-white/10"
              onClick={() => setView('edit')}
            >
              Edit Status
            </button>
            <button
              type="button"
              className="rounded-2xl border border-white/15 bg-white/[0.05] p-3 text-xs font-semibold text-white transition hover:bg-white/10"
              onClick={() => setView('upload')}
            >
              Upload
            </button>
          </div>

          <p className="text-[10px] text-white/40">
            Statuses from invited couples and others appear here automatically.
          </p>
        </>
      )}

      {view === 'picker' && (
        <div className="space-y-3">
          <div className="flex gap-2">
            {(['gallery', 'snaps'] as MediaTab[]).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setMediaTab(tab)}
                className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                  mediaTab === tab ? 'border-[#1d7aff] bg-[#1d7aff]/20 text-white' : 'border-white/15 bg-white/5 text-white/60'
                }`}
              >
                {tab === 'gallery' ? 'Gallery' : 'Snaps'}
              </button>
            ))}
          </div>
          {/* Multi-select images and videos */}
          <div className="space-y-2">
            {visibleMedia.map((item) => (
              <label
                key={item.id}
                className="flex items-center gap-2 rounded-2xl border border-white/15 bg-white/[0.05] px-3 py-2.5 text-sm text-white"
              >
                <input type="checkbox" checked={selected.has(item.id)} onChange={() => toggleMedia(item.id)} />
                {item.name}
                <span className="ml-auto text-[10px] text-white/50">{item.kind}</span>
              </label>
            ))}
            {visibleMedia.length === 0 && (
              <p className="py-8 text-center text-sm text-white/50">No media in this tab.</p>
            )}
          </div>
          <button
            type="button"
            className="w-full rounded-full bg-white px-4 py-2.5 text-sm font-bold text-[#0a2350]"
            onClick={() => setView('hub')}
          >
            Done
          </button>
        </div>
      )}

      {view === 'edit' && (
        <div className="space-y-3">
          <p className="text-[11px] font-semibold text-white/60">Edit Status - preview canvas</p>
          <div className="grid aspect-square max-w-56 place-items-center gap-1 rounded-2xl border border-white/15 bg-gradient-to-br from-[#1d7aff]/25 to-[#0a2148] p-3">
            {selected.size === 0 && <span className="text-4xl" aria-hidden="true">😊</span>}
            {[...selected].map((id) => {
              const item = MEDIA.find((entry) => entry.id === id);
              if (!item) return null;
              return (
                <div key={id} className="aspect-square rounded-xl border border-white/15 bg-white/5" aria-label={item.name}>
                  <span className="grid h-full w-full place-items-center text-2xl" aria-hidden="true">📸</span>
                </div>
              );
            })}
          </div>
          {/* Bottom toolbar: Add music, Cut, Merge, Save */}
          <div className="flex gap-2">
            <button type="button" className="btn-ghost flex-1 px-3 py-2 text-xs">Add music</button>
            <button type="button" className="btn-ghost flex-1 px-3 py-2 text-xs">Cut</button>
            <button type="button" className="btn-ghost flex-1 px-3 py-2 text-xs">Merge</button>
            <button
              type="button"
              className="btn-primary flex-1 px-3 py-2 text-xs"
              onClick={() => setView('hub')}
            >
              Save
            </button>
          </div>
        </div>
      )}

      {view === 'upload' && (
        <div className="space-y-4">
          <p className="text-[11px] font-semibold text-white/60">Upload &amp; Privacy</p>
          {uploading ? (
            <div className="flex flex-col items-center gap-3">
              <div
                className="relative h-28 w-28"
                style={{
                  background: `conic-gradient(#1d7aff ${progress * 3.6}deg, rgba(255,255,255,0.08) 0deg)`,
                }}
              >
                <div
                  className="absolute inset-3 grid place-items-center rounded-full"
                  style={{ background: '#0a2148' }}
                >
                  <span className="text-sm font-bold text-white">{progress}%</span>
                </div>
              </div>
              <p className="text-xs text-white/50">Uploading your status…</p>
            </div>
          ) : (
            <button
              type="button"
              className="w-full rounded-full bg-white px-4 py-2.5 text-sm font-bold text-[#0a2350]"
              onClick={() => setUploading(true)}
            >
              Upload status
            </button>
          )}
          {!uploading && (
            <button
              type="button"
              className="w-full rounded-full bg-white/10 px-4 py-2.5 text-sm font-semibold text-white"
              onClick={() => setPrivacyOpen(true)}
            >
              Who to see?
            </button>
          )}
        </div>
      )}

      {privacyOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#061a3d]/85 p-4 backdrop-blur-md" onClick={() => setPrivacyOpen(false)}>
          <div
            className="w-full max-w-sm rounded-3xl border border-white/15 bg-[#0a2148] p-4 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <p className="text-[9px] font-bold uppercase tracking-[0.24em] text-white/45">Who to see?</p>
            <div className="mt-3 space-y-2">
              <label className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2.5 text-sm text-white">
                <input
                  type="radio"
                  name="visibility"
                  checked={visibility === 'public'}
                  onChange={() => setVisibility('public')}
                />
                Make public
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2.5 text-sm text-white">
                <input
                  type="radio"
                  name="visibility"
                  checked={visibility === 'selected'}
                  onChange={() => setVisibility('selected')}
                />
                Selected people
              </label>
              {visibility === 'selected' && (
                <div className="space-y-1.5 rounded-xl border border-white/15 bg-white/[0.05] p-2">
                  {CONTACTS.map((contact) => (
                    <label key={contact} className="flex items-center gap-2 px-1 py-1 text-xs text-white/80">
                      <input
                        type="checkbox"
                        checked={Boolean(checked[contact])}
                        onChange={() => setChecked((prev) => ({ ...prev, [contact]: !prev[contact] }))}
                      />
                      {contact}
                    </label>
                  ))}
                </div>
              )}
            </div>
            <button
              type="button"
              className="mt-4 w-full rounded-full bg-white px-4 py-2.5 text-sm font-bold text-[#0a2350]"
              onClick={() => {
                setPrivacyOpen(false);
                setView('hub');
              }}
            >
              Save
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
