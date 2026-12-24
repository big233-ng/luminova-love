'use client';

import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { Character, Presentation } from '@luminova/types';
import { CharacterView, Avatar3D } from '@luminova/ui';
import { PhotoAvatar } from './PhotoAvatar';
import {
  ACCESSORIES,
  ACCENTS,
  BLUSH_COLORS,
  BLUSH_STYLES,
  BODY_SHAPES,
  BROW_STYLES,
  EYE_COLORS,
  EYE_SIZES,
  EYE_STYLES,
  FACE_SHAPES,
  FACIAL_HAIR_STYLES,
  HAIR_COLORS,
  HAIR_OPTIONS,
  LASH_STYLES,
  LIP_COLORS,
  LIP_STYLES,
  NOSE_STYLES,
  OUTFIT_COLORS,
  OUTFIT_PATTERNS,
  OUTFITS,
  PERSONALITIES,
  PRESENTATIONS,
  SHOE_COLORS,
  SKIN_TONES,
  STYLE_PACKS,
  makeDefaultLook,
  randomLook,
} from '@/lib/avatar-options';

function Section({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/45">{label}</p>
        {hint && <span className="text-[10px] text-white/30">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

function Chip({
  active,
  onClick,
  children,
  emoji,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  emoji?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
        active
          ? 'bg-white/20 text-white shadow-[0_0_0_1px_rgba(255,255,255,0.35)]'
          : 'bg-white/[0.06] text-white/60 hover:bg-white/10 hover:text-white/85'
      }`}
    >
      {emoji && <span aria-hidden="true">{emoji}</span>}
      {children}
    </button>
  );
}

function Swatch({
  color,
  active,
  onClick,
  label,
}: {
  color: string;
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      className={`h-7 w-7 rounded-full transition hover:scale-110 ${
        active ? 'ring-2 ring-white ring-offset-2 ring-offset-[#160d24]' : 'ring-1 ring-white/15'
      }`}
      style={{ background: color }}
    />
  );
}

/**
 * The full avatar studio: presentation presets, face, hair, outfit, accessory
 * and a cute personality, with a live preview beside the controls.
 */
export function CharacterStudio({
  value,
  onChange,
  onRecommendPair,
}: {
  value: Character;
  onChange: (patch: Partial<Character>) => void;
  onRecommendPair?: () => void;
}) {
  const [preview3d, setPreview3d] = useState(true);
  const [photoOpen, setPhotoOpen] = useState(false);
  const presentation = value.presentation ?? 'neutral';
  const hairOptions = useMemo(
    () => HAIR_OPTIONS.filter((hair) => hair.visibleFor.includes(presentation)),
    [presentation],
  );
  const outfitOptions = useMemo(
    () => OUTFITS.filter((outfit) => outfit.visibleFor.includes(presentation)),
    [presentation],
  );
  const personality = PERSONALITIES.find((p) => p.id === (value.personality ?? 'sunny')) ?? PERSONALITIES[0];
  const hairId = value.hairStyle === 'wave' ? 'long-wave' : value.hairStyle;
  const hairLabel = HAIR_OPTIONS.find((h) => h.id === hairId)?.label ?? 'Long waves';
  const outfitLabel = OUTFITS.find((o) => o.id === value.outfit)?.label ?? 'Hoodie';
  const lookSummary = [
    { label: 'look', value: PRESENTATIONS.find((p) => p.id === presentation)?.label ?? 'Neutral' },
    { label: 'hair', value: hairLabel },
    { label: 'outfit', value: outfitLabel },
    { label: 'body', value: BODY_SHAPES.find((b) => b.id === (value.bodyShape ?? 'chibi'))?.label ?? 'Chibi' },
    { label: 'mood', value: personality.label },
  ];

  const changePresentation = (next: Presentation) => {
    const patch: Partial<Character> = { presentation: next };
    if (!HAIR_OPTIONS.find((h) => h.id === value.hairStyle)?.visibleFor.includes(next)) {
      patch.hairStyle = HAIR_OPTIONS.find((h) => h.visibleFor.includes(next))?.id ?? 'bob';
    }
    if (!OUTFITS.find((o) => o.id === value.outfit)?.visibleFor.includes(next)) {
      patch.outfit = OUTFITS.find((o) => o.visibleFor.includes(next))?.id ?? 'cozy-hoodie';
    }
    onChange(patch);
  };

  return (
    <div className="glass p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-heading text-lg font-semibold">Design your little you</h2>
          <p className="text-xs text-white/50">They mirror your taps, cuddles and moods all night long.</p>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => onChange(randomLook(presentation, value.name))}
            className="btn-ghost px-3 py-1.5 text-xs"
          >
            🎲 Surprise me
          </button>
          <button
            type="button"
            onClick={() => onChange(makeDefaultLook(presentation, value.name))}
            className="btn-ghost px-3 py-1.5 text-xs"
            aria-label="Reset avatar"
          >
            ↺
          </button>
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-[190px_1fr]">
        {/* ---------------------------------------------------- preview ---- */}
        <div className="relative flex flex-col items-center justify-between rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.09] to-transparent px-3 py-4">
          <AnimatePresence mode="wait">
            <motion.div
              key={personality.id}
              initial={{ opacity: 0, y: 6, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.94 }}
              transition={{ duration: 0.28 }}
              className="relative mb-2 max-w-[160px] rounded-2xl rounded-bl-sm bg-white/90 px-3 py-2 text-center text-[11px] font-medium leading-snug text-[#0f2c5c] shadow-lg"
            >
              {personality.emoji} {personality.tagline}
            </motion.div>
          </AnimatePresence>

          {preview3d ? (
            <Avatar3D
              character={value}
              animation={personality.id === 'calm' ? 'idle_breathe' : 'idle_sway'}
              size={168}
              online
              label={value.name || 'You'}
            />
          ) : (
            <CharacterView
              character={value}
              animation={personality.id === 'calm' ? 'idle_breathe' : 'idle_sway'}
              size={168}
              online
              label={value.name || 'You'}
            />
          )}
          <button
            type="button"
            onClick={() => setPreview3d((v) => !v)}
            aria-pressed={preview3d}
            aria-label={preview3d ? 'Switch preview to 2D' : 'Switch preview to 3D'}
            className={`relative z-10 mt-1 rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-wider transition ${preview3d ? 'bg-[#1d7aff]/30 text-pink-100' : 'bg-white/10 text-white/60 hover:bg-white/20'}`}
          >
            {preview3d ? 'Switch to 2D' : 'Switch to 3D'}
          </button>
          <button
            type="button"
            onClick={() => setPhotoOpen((v) => !v)}
            aria-pressed={photoOpen}
            className="mt-1 rounded-full bg-gradient-to-r from-[#ff2d55]/40 to-[#1d7aff]/30 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-pink-100 transition hover:brightness-125"
          >
            📸 Photo → 2D avatar
          </button>

          {onRecommendPair && (
            <button
              type="button"
              onClick={onRecommendPair}
              className="mt-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[10px] uppercase tracking-wider text-white/55 transition hover:bg-white/10 hover:text-white/80"
            >
              match my partner ♡
            </button>
          )}

          <dl className="mt-3 w-full space-y-1 border-t border-white/10 pt-2.5 text-[10px]">
            {lookSummary.map((row) => (
              <div key={row.label} className="flex items-baseline justify-between gap-2">
                <dt className="uppercase tracking-wider text-white/30">{row.label}</dt>
                <dd className="truncate text-right text-white/70">{row.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        {/* --------------------------------------------------- controls ---- */}
        <div className="space-y-3.5">
          <Section label="Presentation">
            <div className="grid grid-cols-3 gap-1.5">
              {PRESENTATIONS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => changePresentation(item.id)}
                  aria-pressed={presentation === item.id}
                  className={`rounded-xl px-2 py-2 text-left transition ${
                    presentation === item.id
                      ? 'bg-white/18 text-white shadow-[0_0_0_1px_rgba(255,255,255,0.32)]'
                      : 'bg-white/[0.05] text-white/60 hover:bg-white/10'
                  }`}
                >
                  <span className="block text-xs font-semibold">{item.label}</span>
                  <span className="block text-[10px] leading-tight text-white/40">{item.hint}</span>
                </button>
              ))}
            </div>
          </Section>

          <Section label="Body" hint="full-body proportions">
            <div className="grid grid-cols-3 gap-1.5">
              {BODY_SHAPES.map((shape) => (
                <button
                  key={shape.id}
                  type="button"
                  onClick={() => onChange({ bodyShape: shape.id })}
                  aria-pressed={(value.bodyShape ?? 'chibi') === shape.id}
                  className={`rounded-xl px-2 py-2 text-left transition ${
                    (value.bodyShape ?? 'chibi') === shape.id
                      ? 'bg-white/18 text-white shadow-[0_0_0_1px_rgba(255,255,255,0.32)]'
                      : 'bg-white/[0.05] text-white/60 hover:bg-white/10'
                  }`}
                >
                  <span className="block text-xs font-semibold">{shape.emoji} {shape.label}</span>
                  <span className="block text-[10px] leading-tight text-white/40">{shape.hint}</span>
                </button>
              ))}
            </div>
          </Section>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <Section label="Skin">
              <div className="flex flex-wrap gap-1.5">
                {SKIN_TONES.map((tone) => (
                  <Swatch
                    key={tone}
                    color={tone}
                    active={value.skinTone === tone}
                    onClick={() => onChange({ skinTone: tone })}
                    label={`Skin tone ${tone}`}
                  />
                ))}
              </div>
            </Section>
            <Section label="Face">
              <div className="flex flex-wrap gap-1.5">
                {FACE_SHAPES.map((shape) => (
                  <Chip
                    key={shape.id}
                    active={(value.faceShape ?? 'round') === shape.id}
                    onClick={() => onChange({ faceShape: shape.id })}
                  >
                    {shape.label}
                  </Chip>
                ))}
              </div>
            </Section>
          </div>

          <Section label="Hair" hint={`${hairOptions.length} styles`}>
            <div className="flex flex-wrap gap-1.5">
              {hairOptions.map((hair) => (
                <Chip
                  key={hair.id}
                  active={hairId === hair.id}
                  onClick={() => onChange({ hairStyle: hair.id })}
                >
                  {hair.label}
                </Chip>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {HAIR_COLORS.map((color) => (
                <Swatch
                  key={color}
                  color={color}
                  active={(value.hairColor ?? '#123468') === color}
                  onClick={() => onChange({ hairColor: color })}
                  label={`Hair colour ${color}`}
                />
              ))}
            </div>
          </Section>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <Section label="Brows">
              <div className="flex flex-wrap gap-1.5">
                {BROW_STYLES.map((item) => (
                  <Chip
                    key={item.id}
                    emoji={item.emoji}
                    active={(value.browStyle ?? 'soft') === item.id}
                    onClick={() => onChange({ browStyle: item.id })}
                  >
                    {item.label}
                  </Chip>
                ))}
              </div>
            </Section>
            <Section label="Lashes">
              <div className="flex flex-wrap gap-1.5">
                {LASH_STYLES.map((item) => (
                  <Chip
                    key={item.id}
                    emoji={item.emoji}
                    active={(value.lashStyle ?? (presentation === 'feminine' ? 'natural' : 'none')) === item.id}
                    onClick={() => onChange({ lashStyle: item.id })}
                  >
                    {item.label}
                  </Chip>
                ))}
              </div>
            </Section>
          </div>

          <Section label="Face details" hint="little marks that make the face yours">
            <div className="flex flex-wrap gap-1.5">
              <Chip emoji="✨" active={Boolean(value.freckles)} onClick={() => onChange({ freckles: !value.freckles })}>
                Freckles
              </Chip>
              <Chip emoji="·" active={Boolean(value.beautyMark)} onClick={() => onChange({ beautyMark: !value.beautyMark })}>
                Beauty mark
              </Chip>
            </div>
          </Section>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <Section label="Eyes">
              <div className="flex flex-wrap gap-1.5">
                {EYE_COLORS.map((color) => (
                  <Swatch
                    key={color}
                    color={color}
                    active={(value.eyeColor ?? '#153463') === color}
                    onClick={() => onChange({ eyeColor: color })}
                    label={`Eye colour ${color}`}
                  />
                ))}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {EYE_STYLES.map((item) => (
                  <Chip
                    key={item.id}
                    active={(value.eyeStyle ?? 'round') === item.id}
                    onClick={() => onChange({ eyeStyle: item.id })}
                  >
                    {item.label}
                  </Chip>
                ))}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {EYE_SIZES.map((item) => (
                  <Chip
                    key={item.id}
                    active={(value.eyeSize ?? 'medium') === item.id}
                    onClick={() => onChange({ eyeSize: item.id })}
                  >
                    {item.label}
                  </Chip>
                ))}
              </div>
            </Section>
            <Section label="Lips">
              <div className="flex flex-wrap gap-1.5">
                {LIP_STYLES.map((item) => (
                  <Chip
                    key={item.id}
                    active={(value.lipStyle ?? 'natural') === item.id}
                    onClick={() => onChange({ lipStyle: item.id })}
                  >
                    {item.label}
                  </Chip>
                ))}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {LIP_COLORS.map((color) => (
                  <Swatch
                    key={color}
                    color={color}
                    active={(value.lipColor ?? '#c42d4f') === color}
                    onClick={() => onChange({ lipColor: color })}
                    label={`Lip colour ${color}`}
                  />
                ))}
              </div>
            </Section>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <Section label="Blush">
              <div className="flex flex-wrap gap-1.5">
                {BLUSH_STYLES.map((item) => (
                  <Chip
                    key={item.id}
                    emoji={item.emoji}
                    active={(value.blushStyle ?? 'soft') === item.id}
                    onClick={() => onChange({ blushStyle: item.id })}
                  >
                    {item.label}
                  </Chip>
                ))}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {BLUSH_COLORS.map((color) => (
                  <Swatch
                    key={color}
                    color={color}
                    active={(value.blushColor ?? '#ff9db0') === color}
                    onClick={() => onChange({ blushColor: color })}
                    label={`Blush colour ${color}`}
                  />
                ))}
              </div>
            </Section>
            <Section label="Nose">
              <div className="flex flex-wrap gap-1.5">
                {NOSE_STYLES.map((item) => (
                  <Chip
                    key={item.id}
                    active={(value.noseStyle ?? 'button') === item.id}
                    onClick={() => onChange({ noseStyle: item.id })}
                  >
                    {item.label}
                  </Chip>
                ))}
              </div>
            </Section>
          </div>

          <Section label="Facial hair" hint="stubble, mustache or beard">
            <div className="flex flex-wrap gap-1.5">
              {FACIAL_HAIR_STYLES.map((item) => (
                <Chip
                  key={item.id}
                  active={(value.facialHair ?? 'none') === item.id}
                  onClick={() => onChange({ facialHair: item.id })}
                >
                  {item.label}
                </Chip>
              ))}
            </div>
          </Section>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <Section label="Glow">
              <div className="flex flex-wrap gap-1.5">
                {ACCENTS.map((color) => (
                  <Swatch
                    key={color}
                    color={color}
                    active={value.accent === color}
                    onClick={() => onChange({ accent: color })}
                    label={`Accent ${color}`}
                  />
                ))}
              </div>
            </Section>
            <Section label="Outfit pattern">
              <div className="flex flex-wrap gap-1.5">
                {OUTFIT_PATTERNS.map((item) => (
                  <Chip
                    key={item.id}
                    emoji={item.emoji}
                    active={(value.outfitPattern ?? 'plain') === item.id}
                    onClick={() => onChange({ outfitPattern: item.id })}
                  >
                    {item.label}
                  </Chip>
                ))}
              </div>
            </Section>
          </div>

          <Section label="Outfit">
            <div className="flex flex-wrap gap-1.5">
              {outfitOptions.map((outfit) => (
                <Chip
                  key={outfit.id}
                  emoji={outfit.emoji}
                  active={value.outfit === outfit.id}
                  onClick={() => onChange({ outfit: outfit.id })}
                >
                  {outfit.label}
                </Chip>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {OUTFIT_COLORS.map((color) => (
                <Swatch
                  key={color}
                  color={color}
                  active={(value.outfitColor ?? '#123468') === color}
                  onClick={() => onChange({ outfitColor: color })}
                  label={`Outfit colour ${color}`}
                />
              ))}
            </div>
            <div className="mt-2.5 flex items-center gap-1.5">
              <span className="text-[10px] uppercase tracking-wider text-white/35">Shoes</span>
              {SHOE_COLORS.map((color) => (
                <Swatch
                  key={color}
                  color={color}
                  active={(value.shoeColor ?? '#0a2148') === color}
                  onClick={() => onChange({ shoeColor: color })}
                  label={`Shoe colour ${color}`}
                />
              ))}
            </div>
          </Section>

          <Section label="Accessory">
            <div className="flex flex-wrap gap-1.5">
              {ACCESSORIES.map((item) => (
                <Chip
                  key={item.id}
                  emoji={item.emoji}
                  active={(value.accessory ?? 'none') === item.id}
                  onClick={() => onChange({ accessory: item.id })}
                >
                  {item.label}
                </Chip>
              ))}
            </div>
          </Section>

          <Section label="Personality" hint={personality.tagline}>
            <div className="flex flex-wrap gap-1.5">
              {PERSONALITIES.map((item) => (
                <Chip
                  key={item.id}
                  emoji={item.emoji}
                  active={(value.personality ?? 'sunny') === item.id}
                  onClick={() => onChange({ personality: item.id })}
                >
                  {item.label}
                </Chip>
              ))}
            </div>
          </Section>

          <Section label="Vibe">
            <div className="flex flex-wrap gap-1.5">
              {STYLE_PACKS.map((pack) => (
                <Chip
                  key={pack.id}
                  active={(value.stylePack ?? 'cute') === pack.id}
                  onClick={() => onChange({ stylePack: pack.id })}
                >
                  {pack.label}
                </Chip>
              ))}
            </div>
          </Section>
        </div>
      </div>

      {photoOpen && (
        <PhotoAvatar
          character={value}
          onApply={(patch) => onChange(patch)}
          onClose={() => setPhotoOpen(false)}
        />
      )}
    </div>
  );
}
