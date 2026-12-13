/** Purely visual style packs. No emotional interpretation. */
export type StylePackId = 'cute' | 'calm' | 'playful';
export type SeasonId = 'winter' | 'spring' | 'summer' | 'autumn';

export interface StylePack {
  id: StylePackId;
  label: string;
  animationSpeed: number;
  particleDensity: number;
  bounce: number;
  colorTint: string;
  glowStrength: number;
}

export const stylePacks: Record<StylePack['id'], StylePack> = {
  cute: {
    id: 'cute',
    label: 'Cute',
    animationSpeed: 1,
    particleDensity: 1,
    bounce: 1,
    colorTint: '#FF8FAB',
    glowStrength: 0.8,
  },
  calm: {
    id: 'calm',
    label: 'Calm',
    animationSpeed: 0.72,
    particleDensity: 0.4,
    bounce: 0.5,
    colorTint: '#A3D8F4',
    glowStrength: 0.45,
  },
  playful: {
    id: 'playful',
    label: 'Playful',
    animationSpeed: 1.35,
    particleDensity: 1.6,
    bounce: 1.5,
    colorTint: '#FF5CF0',
    glowStrength: 1,
  },
};

export interface SeasonTheme {
  id: 'winter' | 'spring' | 'summer' | 'autumn';
  label: string;
  tint: string;
  particle: 'snow' | 'petal' | 'sun' | 'leaf';
  ambient: string;
}

export const seasons: Record<SeasonTheme['id'], SeasonTheme> = {
  winter: { id: 'winter', label: 'Winter', tint: '#CCEFFF', particle: 'snow', ambient: 'soft-blue-glow' },
  spring: { id: 'spring', label: 'Spring', tint: '#FFDDEE', particle: 'petal', ambient: 'pastel-drift' },
  summer: { id: 'summer', label: 'Summer', tint: '#FFEFC2', particle: 'sun', ambient: 'warm-glow' },
  autumn: { id: 'autumn', label: 'Autumn', tint: '#FFD6A5', particle: 'leaf', ambient: 'leaf-fall' },
};
