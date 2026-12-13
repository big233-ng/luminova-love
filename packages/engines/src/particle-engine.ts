import type { ParticleType, StylePackId } from '@luminova/types';
import { stylePacks } from '@luminova/tokens';

export interface ParticleBurst {
  type: ParticleType;
  count: number;
  durationMs: number;
  palette: string[];
  shape: 'circle' | 'heart' | 'star' | 'petal' | 'leaf' | 'snow';
}

const shapeByType: Record<string, ParticleBurst['shape']> = {
  heart_sparkles: 'heart',
  blush_dust: 'circle',
  giggle_bubbles: 'circle',
  focus_rays: 'star',
  typing_spark: 'star',
  erase_dust: 'circle',
  tap_spark: 'star',
  sparkles: 'star',
  snow: 'snow',
  petal: 'petal',
  sun: 'star',
  leaf: 'leaf',
  soft_glow: 'circle',
};

const paletteByType: Record<string, string[]> = {
  heart_sparkles: ['#FF4D67', '#FF8FAB', '#FFDDEE'],
  blush_dust: ['#FFB3C6', '#FFDDEE'],
  giggle_bubbles: ['#7FFFD4', '#A3D8F4', '#FFFFFF'],
  focus_rays: ['#4DA6FF', '#FFFFFF'],
  typing_spark: ['#FF5CF0', '#FFFFFF'],
  erase_dust: ['#A0AEC0', '#FFFFFF'],
  tap_spark: ['#FFD93D', '#FFFFFF'],
  sparkles: ['#FF5CF0', '#FFD93D', '#FFFFFF'],
  snow: ['#FFFFFF', '#CCEFFF'],
  petal: ['#FFDDEE', '#FF8FAB'],
  sun: ['#FFD93D', '#FF8A50'],
  leaf: ['#FFA94D', '#FF8A50'],
  soft_glow: ['#FFB3C6', '#FFFFFF'],
};

export function generateParticles(
  type: ParticleType | null,
  stylePack: StylePackId = 'cute',
): ParticleBurst | null {
  if (!type) return null;
  const pack = stylePacks[stylePack];
  if (pack.particleDensity < 0.4) return null;

  return {
    type,
    count: Math.max(3, Math.round(10 * pack.particleDensity)),
    durationMs: Math.round(1000 / pack.animationSpeed),
    palette: paletteByType[type] ?? ['#FFFFFF'],
    shape: shapeByType[type] ?? 'circle',
  };
}
