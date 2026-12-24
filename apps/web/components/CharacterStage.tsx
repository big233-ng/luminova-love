'use client';

import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { AnimationType, Character, EmoteType } from '@luminova/types';
import { CharacterView, Avatar3D, type LiveWeights } from '@luminova/ui';
import { emotionColors } from '@luminova/tokens';
import type { CharacterUpdate } from '@/lib/types';

interface CharacterSlot {
  id: 'me' | 'partner';
  name: string;
  character: Character;
  online: boolean;
  typing: boolean;
  update: CharacterUpdate | null;
}

interface AnimationState {
  animation: AnimationType;
  particles: import('@luminova/types').ParticleType | null;
  burstKey: number;
  emote: EmoteType | null;
  emoteDuration: number;
}

const EMOTES: { id: EmoteType; label: string; emoji: string }[] = [
  { id: 'laugh', label: 'Laugh', emoji: '😂' },
  { id: 'kiss', label: 'Kiss', emoji: '💋' },
  { id: 'love', label: 'Love', emoji: '😍' },
  { id: 'hug', label: 'Hug', emoji: '🤗' },
  { id: 'blush', label: 'Blush', emoji: '🥺' },
  { id: 'wink', label: 'Wink', emoji: '😉' },
  { id: 'wave', label: 'Wave', emoji: '👋' },
  { id: 'dance', label: 'Dance', emoji: '💃' },
  { id: 'celebrate', label: 'Celebrate', emoji: '🎉' },
  { id: 'surprise', label: 'Surprise', emoji: '😮' },
  { id: 'think', label: 'Think', emoji: '🤔' },
  { id: 'angry', label: 'Grumpy', emoji: '😤' },
  { id: 'sleep', label: 'Sleepy', emoji: '😴' },
  { id: 'cry', label: 'Cry', emoji: '🥲' },
  { id: 'flirt', label: 'Flirt', emoji: '😘' },
  { id: 'smug', label: 'Smug', emoji: '😏' },
  { id: 'excited', label: 'Excited', emoji: '🤩' },
  { id: 'dab', label: 'Dab', emoji: '😎' },
  { id: 'shy', label: 'Shy', emoji: '🙈' },
  { id: 'pout', label: 'Pout', emoji: '😖' },
  { id: 'cheer', label: 'Cheer', emoji: '🙌' },
];

function getAnimationState(slot: CharacterSlot, now = Date.now()): AnimationState {
  if (!slot.update) {
    return { animation: 'idle_breathe', particles: null, burstKey: 0, emote: null, emoteDuration: 0 };
  }

  const emoteAge = now - slot.update.event.startedAt;
  const emoteWindow = Math.max(slot.update.event.durationMs, 1800);
  return {
    animation: slot.update.event.animation,
    particles: slot.update.event.expression.particles,
    burstKey: slot.update.event.startedAt,
    emote: slot.update.emote && emoteAge <= emoteWindow ? slot.update.emote : null,
    emoteDuration: emoteWindow,
  };
}

const CUDDLE_TYPES = new Set<AnimationType>(['cuddle_snug', 'cuddle_nuzzle']);
/** A cuddle lingers even after the engine's own animation window ends. */
const CUDDLE_LINGER_MS = 7000;

function cuddleKeyOf(update: CharacterUpdate | null, now: number): number | null {
  if (!update) return null;
  const { animation, startedAt, durationMs } = update.event;
  if (!CUDDLE_TYPES.has(animation)) return null;
  if (now > startedAt + Math.max(durationMs, CUDDLE_LINGER_MS)) return null;
  return startedAt;
}

/** Floating hearts between the two characters while they snuggle. */
function CuddleHearts({ seed }: { seed: number }) {
  const hearts = useMemo(
    () =>
      Array.from({ length: 7 }).map((_, index) => ({
        id: `${seed}-${index}`,
        delay: index * 0.16,
        drift: ((index * 37) % 60) - 30,
        size: 14 + (index % 3) * 6,
      })),
    [seed],
  );

  return (
    <div className="pointer-events-none absolute inset-0 flex items-end justify-center pb-10" aria-hidden="true">
      {hearts.map((heart) => (
        <motion.span
          key={heart.id}
          className="absolute text-[#ff9db0]"
          style={{ fontSize: heart.size }}
          initial={{ opacity: 0, y: 10, x: heart.drift }}
          animate={{ opacity: [0, 0.95, 0], y: -110, x: heart.drift + (heart.drift > 0 ? 18 : -18) }}
          transition={{ duration: 2.3, delay: heart.delay, repeat: Infinity, repeatDelay: 0.6 }}
        >
          💗
        </motion.span>
      ))}
    </div>
  );
}

export function CharacterStage({
  me,
  partner,
  partnerOnline,
  partnerTyping,
  myUpdate,
  partnerUpdate,
  onCuddle,
  onEmote,
  partnerLiveWeights,
  onLiveFaceWeights,
}: {
  me: Character;
  partner: Character;
  partnerOnline: boolean;
  partnerTyping: boolean;
  myUpdate: CharacterUpdate | null;
  partnerUpdate: CharacterUpdate | null;
  onCuddle?: () => void;
  onEmote?: (emote: EmoteType) => void;
  partnerLiveWeights?: LiveWeights | null;
  onLiveFaceWeights?: (weights: LiveWeights) => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [show3d, setShow3d] = useState(true);
  const [liveFace, setLiveFace] = useState(false);
  const [liveFaceError, setLiveFaceError] = useState('');
  const [avatarSize, setAvatarSize] = useState(118);

  // Android phones get slightly smaller avatars so two of them plus the
  // emote row never overflow a ~360px viewport.
  useEffect(() => {
    const query = window.matchMedia('(max-width: 640px)');
    const apply = () => setAvatarSize(query.matches ? 92 : 118);
    apply();
    query.addEventListener('change', apply);
    return () => query.removeEventListener('change', apply);
  }, []);

  // A light heartbeat keeps cuddle expiry + "together" hints honest.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);

  const meSlot: CharacterSlot = useMemo(() => ({
    id: 'me',
    name: 'You',
    character: me,
    online: true,
    typing: false,
    update: myUpdate,
  }), [me, myUpdate]);

  const partnerSlot: CharacterSlot = useMemo(() => ({
    id: 'partner',
    name: partner.name,
    character: partner,
    online: partnerOnline,
    typing: partnerTyping,
    update: partnerUpdate,
  }), [partner, partnerOnline, partnerTyping, partnerUpdate]);

  const slots = [meSlot, partnerSlot];

  const cuddleKey =
    cuddleKeyOf(myUpdate, now) ?? cuddleKeyOf(partnerUpdate, now) ?? null;
  const cuddling = cuddleKey !== null;

  return (
    <div
      className="relative overflow-hidden rounded-3xl border border-white/15 bg-white/[0.04] px-4 py-4 backdrop-blur-xl"
      role="region"
      aria-label="Character display"
    >
      {/* soft spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(60% 80% at 50% 0%, rgba(255, 45, 85,0.18), transparent 70%)`,
        }}
      />

      <div className="relative flex items-center justify-center gap-4 sm:gap-12">
        <motion.div
          className="absolute bottom-8 left-[22%] right-[22%] h-px sm:bottom-10"
          style={{ background: `linear-gradient(90deg, transparent, ${emotionColors.love}, ${emotionColors.longing}, transparent)` }}
          animate={{ opacity: cuddling ? [0.5, 1, 0.5] : [0.2, 0.5, 0.2] }}
          transition={{ duration: cuddling ? 1.4 : 3, repeat: Infinity }}
          aria-hidden="true"
        />

        {cuddling && <CuddleHearts seed={cuddleKey} />}

        {slots.map((slot) => {
          const state = getAnimationState(slot, now);
          const intensity = slot.update?.event.expression.intensity ?? 1;
          const isMe = slot.id === 'me';

          return (
            <motion.div
              key={slot.id}
              className="relative z-10"
              animate={
                cuddling
                  ? { x: isMe ? 30 : -30, rotate: isMe ? 4 : -4 }
                  : { x: 0, rotate: 0 }
              }
              transition={{ type: 'spring', stiffness: 130, damping: 14 }}
            >
              {show3d ? (
                <Avatar3D
                  character={slot.character}
                  animation={state.animation}
                  emote={state.emote ?? undefined}
                  intensity={intensity}
                  online={slot.online}
                  label={slot.name}
                  liveFace={liveFace && slot.id === 'me'}
                  onLiveFaceError={slot.id === 'me' ? setLiveFaceError : undefined}
                  liveWeights={slot.id === 'partner' ? (partnerLiveWeights ?? null) : null}
                  onLiveWeights={slot.id === 'me' ? onLiveFaceWeights : undefined}
                  size={avatarSize}
                />
              ) : (
                <CharacterView
                  character={slot.character}
                  animation={state.animation}
                  intensity={intensity}
                  particles={state.particles}
                  burstKey={state.burstKey}
                  emote={state.emote ?? undefined}
                  emoteDuration={state.emoteDuration}
                  online={slot.online}
                  size={avatarSize}
                  label={slot.name}
                />
              )}
              <AnimatePresence>
                {slot.typing && (
                  <motion.div
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="absolute -bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-white/15 px-2 py-0.5 text-[10px] text-white/80"
                    aria-live="polite"
                  >
                    typing…
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          );
        })}

      </div>

      {onCuddle && (
        <div className="relative mt-3 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={onCuddle}
            className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-gradient-to-r from-[#ff2d55]/80 to-[#1d7aff]/70 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-[#ff2d55]/20 transition hover:scale-[1.03] hover:shadow-[#1d7aff]/30 active:scale-95"
          >
            <span aria-hidden="true">🤗</span> Cuddle {partnerOnline ? partner.name : 'your partner'}
          </button>
          <span className="text-[11px] text-white/40" aria-live="polite">
            {cuddling
              ? 'cuddling… ♡'
              : partnerOnline
                ? 'they feel it instantly, wherever they are'
                : "they'll see it the moment they join"}
          </span>
        </div>
      )}

      {onEmote && (
        <div className="relative mt-3 flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]" aria-label="Avatar emotes">
          <span className="shrink-0 text-[10px] uppercase tracking-wider text-white/35 mr-1">Emote</span>
          <button
            type="button"
            onClick={() => setShow3d((v) => !v)}
            aria-pressed={show3d}
            aria-label={show3d ? 'Switch avatars to 2D' : 'Switch avatars to 3D'}
            className={`relative z-10 shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider transition ${show3d ? 'bg-[#1d7aff]/30 text-pink-100' : 'bg-white/10 text-white/60 hover:bg-white/20'}`}
            title={show3d ? 'Switch to the 2D avatars' : 'Switch to the 3D avatars'}
          >
            {show3d ? 'Switch to 2D' : 'Switch to 3D'}
          </button>
          <button
            type="button"
            onClick={() => { setLiveFace((v) => !v); setLiveFaceError(''); if (!show3d) setShow3d(true); }}
            aria-pressed={liveFace}
            className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider transition ${liveFace ? 'bg-[#1d7aff]/30 text-pink-100' : 'bg-white/10 text-white/60 hover:bg-white/20'}`}
            title="Drive your own 3D avatar from your webcam face (MediaPipe, on-device)"
          >
            🪞 Live face
          </button>
          {EMOTES.map((emote) => (
            <motion.button
              key={emote.id}
              type="button"
              whileHover={{ scale: 1.15, rotate: -3 }}
              whileTap={{ scale: 0.9 }}
              onClick={() => onEmote(emote.id)}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/15 bg-white/10 text-lg transition hover:bg-white/20 sm:h-9 sm:w-9"
              aria-label={`${emote.label} emote`}
              title={emote.label}
            >
              {emote.emoji}
            </motion.button>
          ))}
          {liveFaceError && <p className="mt-1 w-full text-center text-[11px] text-[#ff9db0]" role="alert">{liveFaceError}</p>}
        </div>
      )}
    </div>
  );
}
