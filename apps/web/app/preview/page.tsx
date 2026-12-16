'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { GlassPanel } from '@luminova/ui';
import { Avatar3D, CharacterView } from '@luminova/ui';
import type { AnimationType, Character, EmoteType, ParticleType } from '@luminova/types';
import { makeDefaultLook } from '@/lib/avatar-options';

interface EmoteSpec {
  id: EmoteType;
  label: string;
  emoji: string;
  animation: AnimationType;
  particles: ParticleType;
}

/** Audit harness: the four emotes the room exposes as one-tap buttons. */
const HARNESS_EMOTES: EmoteSpec[] = [
  { id: 'dab', label: 'Dab', emoji: '😎', animation: 'spin', particles: 'sparkles' },
  { id: 'shy', label: 'Shy', emoji: '🙈', animation: 'shy_blush', particles: 'blush_dust' },
  { id: 'pout', label: 'Pout', emoji: '😖', animation: 'hesitate_peek', particles: 'soft_glow' },
  { id: 'cheer', label: 'Cheer', emoji: '🙌', animation: 'beat_bounce', particles: 'heart_sparkles' },
];

function PreviewStage() {
  const params = useSearchParams();
  const [active, setActive] = useState<EmoteSpec>(HARNESS_EMOTES[0]);
  const [burstKey, setBurstKey] = useState(() => Date.now());

  const character = useMemo<Character>(
    () => ({ ...makeDefaultLook('feminine'), name: 'Preview' }),
    [],
  );

  const trigger = useCallback((spec: EmoteSpec) => {
    setActive(spec);
    setBurstKey(Date.now());
  }, []);

  // `?e=dab|shy|pout|cheer` fires the emote shortly after mount so a headless
  // screenshot pass can capture the animation and its particle burst.
  useEffect(() => {
    const requested = params.get('e');
    const spec = HARNESS_EMOTES.find((item) => item.id === requested);
    if (!spec) return;
    const timer = window.setTimeout(() => trigger(spec), 900);
    return () => window.clearTimeout(timer);
  }, [params, trigger]);

  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div>
        <p className="font-hand text-3xl text-white/70">animation preview</p>
        <h1 className="mt-1 font-heading text-3xl font-semibold">
          {active.label} · 3D and 2D side by side
        </h1>
        <p className="mt-2 text-sm text-white/55">
          Buttons mirror the room&apos;s emote row. Each tap re-fires the animation and its particle burst on both renderers.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <GlassPanel padded className="flex flex-col items-center gap-3">
          <p className="text-xs uppercase tracking-widest text-white/40">3D avatar</p>
          <Avatar3D
            character={character}
            animation={active.animation}
            emote={active.id}
            intensity={1}
            size={190}
            label="3D"
          />
        </GlassPanel>
        <GlassPanel padded className="flex flex-col items-center gap-3">
          <p className="text-xs uppercase tracking-widest text-white/40">2D character + particles</p>
          <CharacterView
            character={character}
            animation={active.animation}
            intensity={1}
            particles={active.particles}
            burstKey={burstKey}
            emote={active.id}
            emoteDuration={2200}
            online
            size={190}
            label="2D"
          />
        </GlassPanel>
      </div>

      <div className="flex flex-wrap gap-3">
        {HARNESS_EMOTES.map((spec) => (
          <button
            key={spec.id}
            type="button"
            onClick={() => trigger(spec)}
            aria-pressed={active.id === spec.id}
            className={`btn-ghost inline-flex items-center gap-2 ${
              active.id === spec.id ? 'border-white/40 bg-white/20' : ''
            }`}
          >
            <span aria-hidden="true">{spec.emoji}</span> {spec.label}
          </button>
        ))}
      </div>

      <Link className="btn-ghost w-fit" href="/">← Back home</Link>
    </main>
  );
}

export default function PreviewPage() {
  return (
    <Suspense fallback={<main className="grid min-h-screen place-items-center">loading preview…</main>}>
      <PreviewStage />
    </Suspense>
  );
}
