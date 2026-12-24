'use client';

import { useEffect, useMemo, useState } from 'react';
import { makeQrMatrix } from '@/lib/qr';

type Step = 'home' | 'scan' | 'verifying' | 'onboarding' | 'preview' | 'verified';

export function RoomInvite({
  code,
  token,
  roomName,
  onClose,
  onJoin,
}: {
  code: string;
  token: string;
  roomName?: string;
  onClose: () => void;
  onJoin?: (code: string, name: string) => void;
}) {
  const [step, setStep] = useState<Step>('home');
  const [joinName, setJoinName] = useState('');
  const [joinAvatar, setJoinAvatar] = useState('blue');
  const [shareStatus, setShareStatus] = useState('');
  const [shareOpen, setShareOpen] = useState(false);

  const [url, setUrl] = useState('');
  useEffect(() => {
    setUrl(`${window.location.origin}/room/${code}?token=${encodeURIComponent(token)}`);
  }, [code, token]);

  const matrix = useMemo(() => {
    if (!url) return null;
    try {
      return makeQrMatrix(url, 'M');
    } catch {
      return null;
    }
  }, [url]);

  const count = matrix?.length ?? 0;
  const quiet = 2;
  const size = count + quiet * 2;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setShareStatus('Link copied.');
    } catch {
      setShareStatus('Copy the link below instead.');
    }
  };

  const shareLink = async (): Promise<string> => {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Join my Luminova room', text: 'Join me in Luminova Love', url });
        setShareStatus('Sent!');
        return 'Sent!';
      } catch { /* dismissed */ }
    }
    await copyLink();
    setShareStatus('Copied!');
    return 'Copied!';
  };

  const startScan = () => {
    setStep('scan');
    window.setTimeout(() => setStep('verifying'), 900);
    window.setTimeout(() => setStep('onboarding'), 1900);
  };

  const stepTitle =
    step === 'home'
      ? 'Invite Others'
      : step === 'scan'
        ? 'Scan To Invite'
        : step === 'verifying'
          ? 'Verifying link'
          : step === 'onboarding'
            ? 'Join the room'
            : step === 'preview'
              ? 'Store profile'
              : 'You are in!';

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#061a3d]/85 p-4 backdrop-blur-md">
      <div className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#0a2148] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
          <div>
            <p className="text-[9px] font-bold uppercase tracking-[0.24em] text-white/45">Invite</p>
            <h2 className="truncate font-heading text-base font-bold text-white">
              {stepTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/15 bg-white/10 text-lg text-white transition active:scale-90"
            aria-label="Close invite"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {step === 'home' && (
            <>
              <p className="text-[11px] leading-relaxed text-white/55">
                Bring your partner in three ways: invite another pair, a friend, or a family.
              </p>
              <div className="mt-3 space-y-2.5">
                {[
                  { emoji: '👥', title: 'Invite other pair couples', note: 'Send the room link to another pair' },
                  { emoji: '🙋', title: 'Invite a friend', note: 'Share the room link' },
                  { emoji: '👨‍👩‍👧', title: 'Invite a family', note: 'Share the room link' },
                ].map((item) => (
                  <button
                    key={item.title}
                    type="button"
                    onClick={async () => {
                      setShareStatus(await (async () => {
                        if (navigator.share) {
                          try { await navigator.share({ title: item.title, text: url }); return 'Sent!'; } catch { return copyLink().then(() => 'Copied.'); }
                        }
                        return copyLink().then(() => 'Copied.');
                      })());
                    }}
                    className="flex w-full items-center gap-3 rounded-2xl border border-white/15 bg-white/[0.05] p-3 text-left transition hover:bg-white/10 active:scale-[0.99]"
                  >
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/10 text-xl" aria-hidden="true">{item.emoji}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-white">{item.title}</span>
                      <span className="block text-[11px] text-white/50">{item.note}</span>
                    </span>
                    <span className="text-white/50">{shareStatus || 'Share'}</span>
                  </button>
                ))}
              </div>

              <div className="mt-4 rounded-2xl border border-white/15 bg-white/[0.05] p-3">
                <p className="text-[11px] font-semibold text-white/70">Couple Room Name</p>
                <p className="mt-0.5 text-sm text-white/85">{roomName || 'Our room'}</p>
                <p className="mt-2 text-[11px] font-semibold text-white/70">Couple Room Link</p>
                <p className="mt-0.5 break-all text-[11px] text-white/55">{url}</p>
                <button type="button" onClick={() => void copyLink()} className="mt-2 rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-white/20">
                  Copy link
                </button>
              </div>

              <div className="mt-4 flex items-center gap-3">
                <div className="flex">
                  {[0, 1].map((i) => (
                    <span key={i} className="grid h-10 w-10 place-items-center rounded-full border border-white/20 bg-white/10 text-base font-bold text-white" aria-hidden="true">{['M', 'K'][i]}</span>
                  ))}
                </div>
                <p className="text-[11px] text-white/50">Profiles of the couple in this room</p>
              </div>

              <button
                type="button"
                onClick={startScan}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold text-white transition active:scale-95"
                style={{ background: 'linear-gradient(135deg,#1d7aff,#1e40af)' }}
              >
                <span aria-hidden="true">📷</span> Scan To Invite
              </button>
              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="mt-2 w-full rounded-full bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/20"
              >
                Share room
              </button>
              <p className="mt-2 text-center text-[10px] text-white/40">Point the other phone's camera at the link, or open the link manually.</p>
            </>
          )}

          {step === 'scan' && (
            <div className="flex flex-col items-center gap-3">
              <div className="grid h-40 w-40 place-items-center rounded-2xl border border-white/20 bg-white/5" aria-hidden="true">
                <span className="text-4xl">📷</span>
              </div>
              <p className="text-sm text-white/70">Scanning for the room link…</p>
            </div>
          )}

          {step === 'verifying' && (
            <div className="flex flex-col items-center gap-3 py-10">
              <span className="grid h-12 w-12 place-items-center rounded-full border border-white/20 bg-white/5 text-xl" aria-hidden="true">🔍</span>
              <p className="text-sm text-white/70">Verifying link…</p>
            </div>
          )}

          {step === 'onboarding' && (
            <div className="space-y-3">
              <label className="block text-[11px] font-semibold text-white/60">Name of Guest</label>
              <input
                className="input"
                value={joinName}
                onChange={(event) => setJoinName(event.target.value)}
                placeholder="Your name"
                maxLength={30}
              />
              <label className="block text-[11px] font-semibold text-white/60">Avatar</label>
              <div className="flex gap-2">
                {['blue', 'red', 'orange', 'green', 'purple'].map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setJoinAvatar(option)}
                    className={`grid h-11 w-11 place-items-center rounded-full border text-lg ${joinAvatar === option ? 'border-[#60a5fa]' : 'border-white/20 bg-white/5'}`}
                    aria-label={`Avatar ${option}`}
                  >
                    {option[0].toUpperCase()}
                  </button>
                ))}
              </div>
              <label className="block text-[11px] font-semibold text-white/60">Status</label>
              <input className="input" placeholder="e.g. Here!" maxLength={40} />
              <button
                type="button"
                onClick={() => setStep('preview')}
                className="w-full rounded-full bg-white px-4 py-2.5 text-sm font-bold text-[#0a2350]"
              >
                Continue
              </button>
            </div>
          )}

          {step === 'preview' && (
            <div className="space-y-3">
              <p className="text-[11px] font-semibold text-white/60">Both profiles will be added to this room</p>
              <div className="flex items-center justify-center gap-4">
                <div className="flex flex-col items-center gap-1.5">
                  <span className="grid h-14 w-14 place-items-center rounded-full border border-white/20 bg-white/10 text-lg font-bold text-white">M</span>
                  <p className="text-[10px] text-white/50">Host</p>
                </div>
                <span className="mt-8 text-lg text-white/40">+</span>
                <div className="flex flex-col items-center gap-1.5">
                  <span className="grid h-14 w-14 place-items-center rounded-full border border-white/20 bg-white/10 text-lg font-bold text-white">{joinName ? joinName.charAt(0).toUpperCase() : 'G'}</span>
                  <p className="text-[10px] text-white/50">{joinName || 'Guest'}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (onJoin) onJoin(code, joinName || 'New friend');
                  setStep('verified');
                }}
                className="w-full rounded-full bg-white px-4 py-2.5 text-sm font-bold text-[#0a2350]"
              >
                Add to chat
              </button>
            </div>
          )}

          {step === 'verified' && (
            <div className="flex flex-col items-center gap-3 py-8 text-center">
              <span className="grid h-16 w-16 place-items-center rounded-full bg-emerald-400/20 text-3xl" aria-hidden="true">🎉</span>
              <div>
                <p className="font-heading text-lg font-bold text-white">You are in!</p>
                <p className="mt-1 text-xs text-white/55">Add your friend by sending a chat message or a snap in the room.</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (onJoin) onJoin(code, joinName || 'New friend');
                }}
                className="mt-2 w-full rounded-full bg-white px-4 py-2.5 text-sm font-bold text-[#0a2350]"
              >
                Add to chat
              </button>
            </div>
          )}
        </div>
        {shareOpen && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#061a3d]/85 p-4 backdrop-blur-md" onClick={() => setShareOpen(false)}>
            <div className="w-full max-w-sm rounded-3xl border border-white/15 bg-[#0a2148] p-4 shadow-2xl" onClick={(event) => event.stopPropagation()}>
              <p className="text-[9px] font-bold uppercase tracking-[0.24em] text-white/45">Share the room</p>
              <p className="mt-1 break-all text-[11px] text-white/55">{url}</p>
              <div className="mt-3 space-y-2">
                <button
                  type="button"
                  className="w-full rounded-full bg-white px-4 py-2.5 text-sm font-bold text-[#0a2350]"
                  onClick={() => {
                    window.location.href = `sms:?body=${encodeURIComponent(url)}`;
                    setShareOpen(false);
                  }}
                >
                  Messages
                </button>
                <button
                  type="button"
                  className="w-full rounded-full border border-white/20 bg-white/5 px-4 py-2.5 text-sm font-bold text-white"
                  onClick={() => {
                    window.open(`https://wa.me/?text=${encodeURIComponent(url)}`, '_blank');
                    setShareOpen(false);
                  }}
                >
                  WhatsApp
                </button>
                <button
                  type="button"
                  className="w-full rounded-full bg-white/10 px-4 py-2.5 text-sm font-semibold text-white"
                  onClick={() => {
                    void copyLink();
                    setShareOpen(false);
                  }}
                >
                  Copy
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
