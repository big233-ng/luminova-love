'use client';

import { useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { AnimationType, Character, ParticleType } from '@luminova/types';
import { CharacterView } from '@luminova/ui';
import { emotionColors } from '@luminova/tokens';
import type { CharacterUpdate } from '@/lib/types';

interface CharacterSlot {
  id: string;
  name: string;
  character: Character;
  online: boolean;
  typing: boolean;
  update: CharacterUpdate | null;
}

interface AnimationState {
  animation: AnimationType;
  particles: ParticleType | null;
  burstKey: number;
}

function getAnimationState(slot: CharacterSlot): AnimationState {
  if (!slot.update) {
    return { animation: 'idle_breathe', particles: null, burstKey: 0 };
  }
  
  return {
    animation: slot.update.event.animation,
    particles: slot.update.event.expression.particles,
    burstKey: slot.update.event.startedAt,
  };
}

export function CharacterStage({
  me,
  partner,
  partnerOnline,
  partnerTyping,
  myUpdate,
  partnerUpdate,
}: {
  me: Character;
  partner: Character;
  partnerOnline: boolean;
  partnerTyping: boolean;
  myUpdate: CharacterUpdate | null;
  partnerUpdate: CharacterUpdate | null;
}) {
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

  return (
    <div 
      className="relative flex items-center justify-center gap-6 rounded-3xl border border-white/15 bg-white/[0.04] px-4 py-3 backdrop-blur-xl sm:gap-14"
      role="region"
      aria-label="Character display"
    >
      <motion.div
        className="absolute inset-y-1/2 left-[28%] right-[28%] h-px"
        style={{ background: `linear-gradient(90deg, ${emotionColors.love}, ${emotionColors.longing})` }}
        animate={{ opacity: [0.35, 0.85, 0.35] }}
        transition={{ duration: 3, repeat: Infinity }}
        aria-hidden="true"
      />

      {slots.map((slot) => {
        const state = getAnimationState(slot);
        const intensity = slot.update?.event.expression.intensity ?? 1;
        
        return (
          <div key={slot.id} className="relative z-10">
            <CharacterView
              character={slot.character}
              animation={state.animation}
              intensity={intensity}
              particles={state.particles}
              burstKey={state.burstKey}
              online={slot.online}
              size={116}
              label={slot.name}
            />
            <AnimatePresence>
              {slot.typing && (
                <motion.div
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="absolute -bottom-5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-white/15 px-2 py-0.5 text-[10px] text-white/80"
                  aria-live="polite"
                >
                  typing…
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}
