'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import type { AnimationType, Character, EmoteType, ParticleType } from '@luminova/types';
import { generateParticles } from '@luminova/engines';
import { emotionColors, fonts } from '@luminova/tokens';
import { ParticleField } from './ParticleField';

export interface CharacterViewProps {
  character: Character | null;
  animation?: AnimationType;
  intensity?: number;
  particles?: ParticleType | null;
  burstKey?: number;
  online?: boolean;
  size?: number;
  label?: string;
  /** Adds a soft spotlight behind the character. */
  glow?: boolean;
  /** Emote to perform (overrides current animation briefly). */
  emote?: EmoteType;
  /** Duration in ms the emote plays before returning to previous animation. */
  emoteDuration?: number;
}

/** Boss Baby style: rounded, oversized head, cute expressions, soft colors */
type EyeShape = 'open' | 'happy' | 'wink' | 'sleepy' | 'wide' | 'big' | 'heart';
type MouthShape = 'smile' | 'grin' | 'small' | 'o' | 'pout' | 'smirk' | 'suck' | 'coo';

interface ExpressionLook {
  eyes: EyeShape;
  mouth: MouthShape;
  blush: number;
  brows: number;
}

/** Default cute expression - large eyes, soft smile */
const defaultLook: ExpressionLook = { eyes: 'big', mouth: 'smile', blush: 0.5, brows: 0 };

function lookFor(animation: AnimationType, emote?: EmoteType): ExpressionLook {
  // Emote takes priority
  if (emote === 'laugh') return { eyes: 'wide', mouth: 'o', blush: 0.8, brows: -0.5 };
  if (emote === 'cry') return { eyes: 'sleepy', mouth: 'small', blush: 0.3, brows: -1 };
  if (emote === 'kiss') return { eyes: 'happy', mouth: 'o', blush: 0.8, brows: 0 };
  if (emote === 'blush') return { eyes: 'happy', mouth: 'small', blush: 0.9, brows: 0 };
  if (emote === 'sleep') return { eyes: 'sleepy', mouth: 'small', blush: 0.2, brows: 0 };
  if (emote === 'wave') return { eyes: 'happy', mouth: 'grin', blush: 0.4, brows: 1 };
  if (emote === 'dance') return { eyes: 'happy', mouth: 'grin', blush: 0.5, brows: 1 };
  if (emote === 'surprise') return { eyes: 'wide', mouth: 'o', blush: 1, brows: -1 };
  if (emote === 'hug') return { eyes: 'happy', mouth: 'grin', blush: 0.85, brows: 1 };
  if (emote === 'wink') return { eyes: 'wink', mouth: 'smirk', blush: 0.55, brows: 0 };
  if (emote === 'love') return { eyes: 'heart', mouth: 'grin', blush: 0.9, brows: 0 };
  if (emote === 'angry') return { eyes: 'open', mouth: 'pout', blush: 0.3, brows: -1 };
  if (emote === 'think') return { eyes: 'open', mouth: 'smirk', blush: 0.15, brows: -1 };
  if (emote === 'celebrate') return { eyes: 'wide', mouth: 'grin', blush: 0.6, brows: 1 };
  if (emote === 'flirt') return { eyes: 'wink', mouth: 'smirk', blush: 0.9, brows: 0 };
  if (emote === 'smug') return { eyes: 'open', mouth: 'smirk', blush: 0.3, brows: -0.5 };
  if (emote === 'excited') return { eyes: 'wide', mouth: 'grin', blush: 0.7, brows: 1 };
  if (emote === 'dab') return { eyes: 'open', mouth: 'smirk', blush: 0.45, brows: -0.6 };
  if (emote === 'shy') return { eyes: 'happy', mouth: 'pout', blush: 1, brows: -1 };
  if (emote === 'pout') return { eyes: 'open', mouth: 'pout', blush: 0.8, brows: -1 };
  if (emote === 'cheer') return { eyes: 'happy', mouth: 'o', blush: 0.75, brows: 1 };

  switch (animation) {
    case 'heart_pop':
    case 'heart_bloom':
    case 'heartbeat_pulse':
      return { eyes: 'happy', mouth: 'grin', blush: 0.75, brows: 1 };
    case 'giggle_bounce':
    case 'laugh_shake':
    case 'jump':
    case 'dance':
    case 'beat_bounce':
      return { eyes: 'happy', mouth: 'o', blush: 0.45, brows: 1 };
    case 'shy_blush':
    case 'shy_peek':
    case 'hesitate_peek':
      return { eyes: 'wink', mouth: 'pout', blush: 0.95, brows: -1 };
    case 'sleep_curl':
      return { eyes: 'sleepy', mouth: 'small', blush: 0.35, brows: 0 };
    case 'spin':
    case 'grow_pop':
    case 'tap_spark':
    case 'wave_goodbye':
      return { eyes: 'wide', mouth: 'grin', blush: 0.35, brows: 1 };
    case 'typing_hyper':
    case 'typing_wiggle':
      return { eyes: 'open', mouth: 'small', blush: 0.2, brows: -1 };
    case 'focus_glow':
    case 'thinking_dotdotdot':
    case 'thinking_cloud':
      return { eyes: 'open', mouth: 'smirk', blush: 0.2, brows: -1 };
    default:
      return defaultLook;
  }
}

/** Legacy slugs from the first release keep working. */
function normalizeHair(style: string): string {
  if (style === 'wave') return 'long-wave';
  if (style === 'bun') return 'bun';
  if (style === 'curly') return 'curly';
  return style;
}

const hairDefaults: Record<string, string> = {
  'long-wave': '#5B3148',
  bob: '#3A2230',
  'wavy-bob': '#4A2A3E',
  bun: '#4A2739',
  pixie: '#2E1E2A',
  curly: '#4B2A3D',
  ponytail: '#6A3B4C',
  braids: '#3D2433',
  'twin-tails': '#6A3B4C',
  'space-buns': '#5B3148',
  afro: '#2A1C26',
  short: '#2A1C26',
  'side-part': '#33222E',
  'slick-back': '#2E202A',
  'wolf-cut': '#3A2433',
};

function shade(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  const r = Math.max(0, Math.min(255, ((num >> 16) & 255) + amount));
  const g = Math.max(0, Math.min(255, ((num >> 8) & 255) + amount));
  const b = Math.max(0, Math.min(255, (num & 255) + amount));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

function facePath(shape: string, cx: number, cy: number): string {
  if (shape === 'oval') {
    return `M ${cx - 47} ${cy - 6} C ${cx - 47} ${cy - 46} ${cx - 30} ${cy - 58} ${cx} ${cy - 58} C ${cx + 30} ${cy - 58} ${cx + 47} ${cy - 46} ${cx + 47} ${cy - 6} C ${cx + 47} ${cy + 34} ${cx + 25} ${cy + 54} ${cx} ${cy + 54} C ${cx - 25} ${cy + 54} ${cx - 47} ${cy + 34} ${cx - 47} ${cy - 6} Z`;
  }
  if (shape === 'heart') {
    return `M ${cx} ${cy + 54} C ${cx - 32} ${cy + 34} ${cx - 52} ${cy + 12} ${cx - 52} ${cy - 12} C ${cx - 52} ${cy - 44} ${cx - 30} ${cy - 56} ${cx} ${cy - 56} C ${cx + 30} ${cy - 56} ${cx + 52} ${cy - 44} ${cx + 52} ${cy - 12} C ${cx + 52} ${cy + 12} ${cx + 32} ${cy + 34} ${cx} ${cy + 54} Z`;
  }
  if (shape === 'square') {
    return `M ${cx - 46} ${cy - 40} Q ${cx - 46} ${cy - 54} ${cx - 30} ${cy - 54} L ${cx + 30} ${cy - 54} Q ${cx + 46} ${cy - 54} ${cx + 46} ${cy - 40} L ${cx + 46} ${cy + 26} Q ${cx + 46} ${cy + 52} ${cx + 20} ${cy + 52} L ${cx - 20} ${cy + 52} Q ${cx - 46} ${cy + 52} ${cx - 46} ${cy + 26} Z`;
  }
  return `M ${cx} ${cy - 56} C ${cx + 32} ${cy - 56} ${cx + 52} ${cy - 34} ${cx + 52} ${cy - 2} C ${cx + 52} ${cy + 32} ${cx + 29} ${cy + 54} ${cx} ${cy + 54} C ${cx - 29} ${cy + 54} ${cx - 52} ${cy + 32} ${cx - 52} ${cy - 2} C ${cx - 52} ${cy - 34} ${cx - 32} ${cy - 56} ${cx} ${cy - 56} Z`;
}

function eyeGeometry(
  look: EyeShape,
  x: number,
  y: number,
  side: 1 | -1,
  eyeStyle = 'round',
  eyeSize = 'medium',
) {
  // side = -1 (left eye) / 1 (right eye)
  const sizeScale = eyeSize === 'small' ? 0.84 : eyeSize === 'large' ? 1.16 : 1;
  const rxScale = (eyeStyle === 'round' ? 1.05 : eyeStyle === 'almond' ? 0.93 : eyeStyle === 'cat' ? 0.94 : eyeStyle === 'sleepy' ? 1.02 : 1.04) * sizeScale;
  const ryScale = (eyeStyle === 'sleepy' ? 0.72 : eyeStyle === 'wide' ? 1.08 : eyeStyle === 'cat' ? 0.95 : eyeStyle === 'almond' ? 0.88 : 1) * sizeScale;
  const catFlick = eyeStyle === 'cat' ? (
    <path
      d={side === 1 ? `M ${x + 8} ${y - 6} Q ${x + 15} ${y - 9} ${x + 18} ${y - 15}` : `M ${x - 8} ${y - 6} Q ${x - 15} ${y - 9} ${x - 18} ${y - 15}`}
      fill="none"
      stroke="#2A1622"
      strokeWidth={1.8}
      strokeLinecap="round"
      opacity={0.8}
    />
  ) : null;
  if (look === 'heart') {
    return (
      <path
        d={`M ${x} ${y + 7} C ${x - 11} ${y - 1} ${x - 7} ${y - 11} ${x} ${y - 5} C ${x + 7} ${y - 11} ${x + 11} ${y - 1} ${x} ${y + 7} Z`}
        fill="#FF4D67"
      />
    );
  }
  if (look === 'happy') {
    return (
      <path
        d={`M ${x - 8} ${y + 2} Q ${x} ${y - 9} ${x + 8} ${y + 2}`}
        fill="none"
        stroke="#33202E"
        strokeWidth={3.4}
        strokeLinecap="round"
      />
    );
  }
  if (look === 'sleepy') {
    return (
      <path
        d={`M ${x - 8} ${y} Q ${x} ${y + 5} ${x + 8} ${y}`}
        fill="none"
        stroke="#33202E"
        strokeWidth={3.2}
        strokeLinecap="round"
      />
    );
  }
  if (look === 'wink' && side === 1) {
    return (
      <path
        d={`M ${x - 8} ${y + 1} Q ${x} ${y - 8} ${x + 8} ${y + 1}`}
        fill="none"
        stroke="#33202E"
        strokeWidth={3.2}
        strokeLinecap="round"
      />
    );
  }
  if (look === 'big') {
    // Boss Baby style: large sparkling eyes with a soft limbal ring.
    const rx = 13.5 * rxScale;
    const ry = 15.5 * ryScale;
    return (
      <g>
        <ellipse cx={x} cy={y} rx={rx} ry={ry} fill="#FFF8FB" />
        <circle cx={x} cy={y + 1} r={8.4 * Math.min(rxScale, ryScale)} fill="url(#irisGrad)" stroke="#3A2230" strokeWidth={0.9} strokeOpacity={0.45} />
        <circle cx={x} cy={y + 2} r={4.5 * Math.min(rxScale, ryScale)} fill="#2A1622" />
        <circle cx={x + 2.4} cy={y + 1.4} r={5.4 * rxScale} fill="url(#irisGrad)" opacity={0.35} />
        <circle cx={x - 3} cy={y - ry * 0.16} r={2.6 * sizeScale} fill="#FFFFFF" opacity={0.95} />
        <circle cx={x + 3.5} cy={y + 3.5} r={1.6 * sizeScale} fill="#FFFFFF" opacity={0.75} />
        {/* Sparkles */}
        <circle cx={x - rx * 0.36} cy={y - ry * 0.28} r={1.2} fill="#FFFFFF" opacity={0.6} />
        <circle cx={x + rx * 0.33} cy={y - ry * 0.38} r={0.9} fill="#FFFFFF" opacity={0.5} />
        {/* Upper lash line */}
        <path
          d={`M ${x - rx * 0.93} ${y - ry * 0.42} Q ${x} ${y - ry * 1.14} ${x + rx * 0.93} ${y - ry * 0.42}`}
          fill="none"
          stroke="#2A1622"
          strokeWidth={1.6}
          strokeLinecap="round"
          opacity={0.75}
        />
        {catFlick}
      </g>
    );
  }
  const lookScale = look === 'wide' ? 1.18 : 1;
  return (
    <g>
      <ellipse cx={x} cy={y} rx={8.4 * lookScale * rxScale} ry={10.6 * lookScale * ryScale} fill="#FFF8FB" />
      <circle cx={x} cy={y + 1} r={6.2 * lookScale * Math.min(rxScale, ryScale)} fill="url(#irisGrad)" />
      <circle cx={x} cy={y + 1.6} r={3.2 * lookScale * Math.min(rxScale, ryScale)} fill="#2A1622" />
      <circle cx={x - 2.2} cy={y - 1.8} r={2.1 * sizeScale} fill="#FFFFFF" opacity={0.95} />
      <circle cx={x + 2.4} cy={y + 3.4} r={1.1 * sizeScale} fill="#FFFFFF" opacity={0.7} />
      {catFlick}
    </g>
  );
}

function mouthGeometry(
  mouth: MouthShape,
  x: number,
  y: number,
  lipColor = '#B84A64',
  lipStyle = 'natural',
) {
  const dark = shade(lipColor, -34);
  const light = shade(lipColor, 34);
  const width = lipStyle === 'full' ? 1.22 : lipStyle === 'soft' ? 0.94 : lipStyle === 'smirk' ? 1.06 : 1;
  const height = lipStyle === 'full' ? 1.15 : lipStyle === 'gloss' ? 1.05 : 1;
  const gloss = lipStyle === 'gloss' ? (
    <ellipse cx={x - 2.5} cy={y + 2.5} rx={2.6} ry={1.1} fill="#FFFFFF" opacity={0.55} transform={`rotate(-18 ${x - 2.5} ${y + 2.5})`} />
  ) : null;
  const cupid = lipStyle === 'heart' ? (
    <path
      d={`M ${x - 9 * width} ${y - 1} Q ${x - 4} ${y - 6} ${x} ${y - 1.5} Q ${x + 4} ${y - 6} ${x + 9 * width} ${y - 1}`}
      fill={lipColor}
      opacity={0.85}
    />
  ) : null;
  const wrapped = (node: ReactNode) => (
    <g>
      {cupid}
      <g transform={`translate(${x} ${y}) scale(${width} ${height}) translate(${-x} ${-y})`}>{node}</g>
      {gloss}
    </g>
  );
  switch (mouth) {
    case 'grin':
      return wrapped(
        <g>
          <path d={`M ${x - 10} ${y} Q ${x} ${y + 12} ${x + 10} ${y}`} fill="url(#lipGrad)" stroke={dark} strokeWidth={0.8} />
          <path d={`M ${x - 5.5} ${y + 5} Q ${x} ${y + 9} ${x + 5.5} ${y + 5}`} fill={light} />
        </g>,
      );
    case 'o':
      return wrapped(<ellipse cx={x} cy={y + 3} rx={5} ry={6.2} fill={lipColor} stroke={dark} strokeWidth={0.8} />);
    case 'small':
      return wrapped(<ellipse cx={x} cy={y + 3} rx={3.4} ry={2.6} fill={lipColor} opacity={0.9} />);
    case 'pout':
      return wrapped(
        <path
          d={`M ${x - 5} ${y + 4} Q ${x} ${y - 1} ${x + 5} ${y + 4}`}
          fill="none"
          stroke={lipColor}
          strokeWidth={2.8}
          strokeLinecap="round"
        />,
      );
    case 'smirk':
      return wrapped(
        <path
          d={`M ${x - 7} ${y + 2} Q ${x + 1} ${y + 8} ${x + 8} ${y - 1}`}
          fill="none"
          stroke={lipColor}
          strokeWidth={2.8}
          strokeLinecap="round"
        />,
      );
    case 'suck':
      return wrapped(
        <path
          d={`M ${x - 4} ${y + 2} Q ${x} ${y + 6} ${x + 4} ${y + 2}`}
          fill={lipColor}
          stroke={lipColor}
          strokeWidth={1.2}
        />,
      );
    case 'coo':
      return wrapped(
        <path
          d={`M ${x} ${y - 2} Q ${x} ${y + 2} ${x + 1} ${y}`}
          fill={light}
          stroke={light}
          strokeWidth={1}
        />,
      );
    default:
      return wrapped(
        <path
          d={`M ${x - 8} ${y} Q ${x} ${y + 8} ${x + 8} ${y}`}
          fill="none"
          stroke={lipColor}
          strokeWidth={2.8}
          strokeLinecap="round"
        />,
      );
  }
}

function hairBack(style: string, color: string, presentation: string, accent = '#FF4D67') {
  const dark = shade(color, -18);
  switch (style) {
    case 'long-wave':
      return (
        <g>
          <path
            d="M 42 108 C 34 66 62 44 100 44 C 138 44 166 66 158 108 C 164 148 162 176 150 190 C 142 178 138 160 136 144 L 64 144 C 62 160 58 178 50 190 C 38 176 36 148 42 108 Z"
            fill="url(#hairGrad)"
          />
          <path d="M 50 150 C 46 168 46 180 52 188" stroke={dark} strokeWidth={3} fill="none" opacity={0.5} />
          <path d="M 150 150 C 154 168 154 180 148 188" stroke={dark} strokeWidth={3} fill="none" opacity={0.5} />
          <path d="M 62 92 C 84 66 116 58 138 78" stroke={shade(color, 42)} strokeWidth={4} strokeLinecap="round" fill="none" opacity={0.55} />
          <path d="M 54 158 C 52 170 54 180 58 186" stroke={shade(color, 34)} strokeWidth={3} strokeLinecap="round" fill="none" opacity={0.5} />
        </g>
      );
    case 'bob':
      return (
        <path
          d="M 44 110 C 38 68 64 46 100 46 C 136 46 162 68 156 110 C 158 136 152 152 144 160 C 138 146 136 130 136 122 L 64 122 C 64 130 62 146 56 160 C 48 152 42 136 44 110 Z"
          fill="url(#hairGrad)"
        />
      );
    case 'bun':
      return (
        <g>
          <circle cx={100} cy={40} r={17} fill="url(#hairGrad)" />
          <path d="M 46 108 C 40 70 64 50 100 50 C 136 50 160 70 154 108 C 152 124 146 134 140 138 L 60 138 C 54 134 48 124 46 108 Z" fill="url(#hairGrad)" />
        </g>
      );
    case 'pixie':
      return (
        <path
          d="M 48 106 C 44 72 66 52 100 52 C 134 52 156 72 152 106 C 150 118 144 126 138 128 L 62 128 C 56 126 50 118 48 106 Z"
          fill="url(#hairGrad)"
        />
      );
    case 'curly':
      return (
        <g fill="url(#hairGrad)">
          <circle cx={64} cy={78} r={22} />
          <circle cx={100} cy={56} r={26} />
          <circle cx={136} cy={78} r={22} />
          <circle cx={52} cy={104} r={18} />
          <circle cx={148} cy={104} r={18} />
          <circle cx={58} cy={128} r={15} />
          <circle cx={142} cy={128} r={15} />
        </g>
      );
    case 'ponytail':
      return (
        <g>
          <path
            d="M 48 106 C 44 70 68 50 100 50 C 132 50 156 70 152 106 C 150 122 144 132 138 136 L 62 136 C 56 132 50 122 48 106 Z"
            fill="url(#hairGrad)"
          />
          <path d="M 150 84 C 174 96 180 128 170 158 C 164 176 150 186 140 182 C 150 166 154 140 146 118 Z" fill="url(#hairGrad)" />
        </g>
      );
    case 'braids':
      return (
        <g fill="url(#hairGrad)">
          <path
            d="M 48 106 C 44 70 68 50 100 50 C 132 50 156 70 152 106 C 150 122 144 132 138 136 L 62 136 C 56 132 50 122 48 106 Z"
          />
          <ellipse cx={50} cy={150} rx={9} ry={14} />
          <ellipse cx={50} cy={172} rx={8} ry={13} />
          <ellipse cx={150} cy={150} rx={9} ry={14} />
          <ellipse cx={150} cy={172} rx={8} ry={13} />
        </g>
      );
    case 'wavy-bob':
      return (
        <g>
          <path
            d="M 44 108 C 38 66 64 46 100 46 C 136 46 162 66 156 108 C 162 140 152 166 140 174 C 134 160 132 144 134 126 L 66 126 C 68 144 66 160 60 174 C 48 166 38 140 44 108 Z"
            fill="url(#hairGrad)"
          />
          <path d="M 52 150 C 46 160 48 170 56 176" stroke={shade(color, 36)} strokeWidth={3} fill="none" strokeLinecap="round" opacity={0.55} />
          <path d="M 148 150 C 154 160 152 170 144 176" stroke={shade(color, 36)} strokeWidth={3} fill="none" strokeLinecap="round" opacity={0.55} />
        </g>
      );
    case 'twin-tails':
      return (
        <g>
          <path
            d="M 48 106 C 44 70 68 50 100 50 C 132 50 156 70 152 106 C 150 122 144 132 138 136 L 62 136 C 56 132 50 122 48 106 Z"
            fill="url(#hairGrad)"
          />
          <path d="M 46 92 C 22 104 16 146 28 178 C 34 192 44 194 50 184 C 38 164 38 132 54 108 Z" fill="url(#hairGrad)" />
          <path d="M 154 92 C 178 104 184 146 172 178 C 166 192 156 194 150 184 C 162 164 162 132 146 108 Z" fill="url(#hairGrad)" />
          <circle cx={47} cy={102} r={6} fill={accent} />
          <circle cx={153} cy={102} r={6} fill={accent} />
        </g>
      );
    case 'space-buns':
      return (
        <g>
          <circle cx={66} cy={48} r={20} fill="url(#hairGrad)" />
          <circle cx={134} cy={48} r={20} fill="url(#hairGrad)" />
          <path
            d="M 48 106 C 44 70 68 50 100 50 C 132 50 156 70 152 106 C 150 122 144 132 138 136 L 62 136 C 56 132 50 122 48 106 Z"
            fill="url(#hairGrad)"
          />
          <circle cx={66} cy={64} r={5} fill={accent} />
          <circle cx={134} cy={64} r={5} fill={accent} />
        </g>
      );
    case 'afro':
      return (
        <g fill="url(#hairGrad)">
          <circle cx={100} cy={82} r={54} />
          <circle cx={58} cy={100} r={28} />
          <circle cx={142} cy={100} r={28} />
          <circle cx={66} cy={66} r={27} />
          <circle cx={134} cy={66} r={27} />
          <circle cx={100} cy={44} r={28} />
        </g>
      );
    case 'slick-back':
      return (
        <path
          d="M 52 102 C 48 72 70 52 100 52 C 130 52 152 72 148 102 C 140 90 128 82 112 78 C 98 75 84 80 72 88 C 64 94 58 98 52 102 Z"
          fill="url(#hairGrad)"
        />
      );
    case 'wolf-cut':
      return (
        <g>
          <path
            d="M 46 108 C 40 68 66 44 100 44 C 134 44 160 68 154 108 C 162 136 154 158 146 172 L 138 140 L 128 160 L 120 132 L 80 132 L 72 160 L 62 140 L 54 172 C 46 158 38 136 46 108 Z"
            fill="url(#hairGrad)"
          />
          <path d="M 66 146 C 60 154 60 162 64 170" stroke={shade(color, 32)} strokeWidth={3} fill="none" strokeLinecap="round" opacity={0.5} />
          <path d="M 134 146 C 140 154 140 162 136 170" stroke={shade(color, 32)} strokeWidth={3} fill="none" strokeLinecap="round" opacity={0.5} />
        </g>
      );
    case 'short':
      return (
        <path
          d="M 52 104 C 48 76 70 58 100 58 C 130 58 152 76 148 104 C 145 114 138 118 134 114 L 66 114 C 62 118 55 114 52 104 Z"
          fill="url(#hairGrad)"
        />
      );
    case 'side-part':
      return (
        <path
          d="M 49 105 C 45 73 68 53 100 53 C 132 53 155 73 151 105 C 148 116 141 121 137 117 L 63 117 C 59 121 52 116 49 105 Z"
          fill="url(#hairGrad)"
        />
      );
    default:
      return (
        <path
          d="M 46 108 C 42 70 66 48 100 48 C 134 48 158 70 154 108 C 152 124 146 134 140 138 L 60 138 C 54 134 48 124 46 108 Z"
          fill="url(#hairGrad)"
        />
      );
  }
}

function bangs(style: string, color: string, presentation: string) {
  const dark = shade(color, -20);
  if (style === 'short') {
    return (
      <path
        d="M 54 94 C 56 70 76 60 100 60 C 124 60 146 70 146 96 C 138 82 122 76 100 76 C 78 76 62 82 54 94 Z"
        fill="url(#hairGrad)"
      />
    );
  }
  if (style === 'side-part') {
    return (
      <g>
        <path
          d="M 52 97 C 54 71 74 57 100 57 C 126 57 146 71 148 97 C 141 83 127 75 108 77 C 94 79 81 85 71 95 C 65 100 57 100 52 97 Z"
          fill="url(#hairGrad)"
        />
        <path d="M 104 61 C 126 63 140 77 146 95 C 138 83 124 73 106 69 Z" fill={dark} opacity={0.55} />
      </g>
    );
  }
  if (style === 'pixie') {
    return <path d="M 54 92 C 58 66 78 54 104 58 C 128 62 142 78 146 96 C 132 80 112 74 94 80 C 78 85 64 88 54 92 Z" fill={dark} />;
  }
  if (style === 'curly' || presentation === 'masculine') {
    return (
      <g fill="url(#hairGrad)">
        <path d="M 52 96 C 54 68 74 54 100 54 C 126 54 146 68 148 96 C 138 80 120 72 100 74 C 80 72 62 80 52 96 Z" />
      </g>
    );
  }
  if (presentation === 'feminine') {
    return (
      <g>
        <path d="M 50 100 C 50 68 72 52 100 52 C 128 52 150 68 150 100 C 142 82 126 72 108 74 C 96 76 86 82 78 92 C 72 100 60 102 50 100 Z" fill="url(#hairGrad)" />
        <path d="M 52 84 C 47 112 49 142 57 170 C 59 178 67 178 69 170 C 63 142 61 112 65 88 C 60 96 55 92 52 84 Z" fill="url(#hairGrad)" />
        <path d="M 148 84 C 153 112 151 142 143 170 C 141 178 133 178 131 170 C 137 142 139 112 135 88 C 140 96 145 92 148 84 Z" fill="url(#hairGrad)" />
        <path d="M 118 74 C 132 78 142 88 146 100 C 138 92 128 86 116 84 Z" fill={dark} opacity={0.55} />
        <path d="M 56 96 C 62 84 72 78 84 76 C 74 84 68 92 66 102 Z" fill={dark} opacity={0.4} />
      </g>
    );
  }
  return (
    <g>
      <path d="M 52 98 C 54 70 74 54 100 54 C 126 54 146 70 148 98 C 140 82 124 74 106 76 C 90 78 76 84 66 96 C 62 100 56 100 52 98 Z" fill="url(#hairGrad)" />
      <path d="M 68 82 C 84 68 104 64 122 72" stroke={shade(color, 44)} strokeWidth={3.5} strokeLinecap="round" fill="none" opacity={0.6} />
      {['long-wave', 'bob', 'ponytail', 'braids'].includes(style) && (
        <>
          <path d="M 52 88 C 48 114 50 142 57 168 C 59 175 66 175 68 168 C 62 142 61 114 64 92 C 60 99 55 96 52 88 Z" fill="url(#hairGrad)" />
          <path d="M 148 88 C 152 114 150 142 143 168 C 141 175 134 175 132 168 C 138 142 139 114 136 92 C 140 99 145 96 148 88 Z" fill="url(#hairGrad)" />
        </>
      )}
    </g>
  );
}

function outfitBase(outfit: string, color: string, skin: string, shoeColor: string) {
  const dark = shade(color, -22);
  const light = shade(color, 26);
  const legFill = outfit === 'dress' ? skin : shade(color, -34);
  const legs = (
    <g>
      <rect x={79} y={200} width={16} height={30} rx={8} fill={legFill} />
      <rect x={105} y={200} width={16} height={30} rx={8} fill={legFill} />
      <ellipse cx={84} cy={233} rx={12} ry={5.5} fill={shoeColor} />
      <ellipse cx={116} cy={233} rx={12} ry={5.5} fill={shoeColor} />
      <ellipse cx={80} cy={231} rx={5} ry={2} fill="#FFFFFF" opacity={0.35} />
      <ellipse cx={112} cy={231} rx={5} ry={2} fill="#FFFFFF" opacity={0.35} />
    </g>
  );
  const armStroke = outfit === 'dress' ? skin : color;
  const arms = (
    <g>
      <path d="M 60 182 C 50 192 46 202 48 210" stroke={armStroke} strokeWidth={outfit === 'dress' ? 8 : 11} strokeLinecap="round" fill="none" />
      <path d="M 140 182 C 150 192 154 202 152 210" stroke={armStroke} strokeWidth={outfit === 'dress' ? 8 : 11} strokeLinecap="round" fill="none" />
      <circle cx={49} cy={211} r={5.5} fill={skin} />
      <circle cx={151} cy={211} r={5.5} fill={skin} />
    </g>
  );
  const folds = (
    <g stroke={dark} strokeWidth={4} strokeLinecap="round" fill="none" opacity={0.22}>
      <path d="M 78 188 C 76 196 76 202 78 206" />
      <path d="M 122 188 C 124 196 124 202 122 206" />
    </g>
  );
  const body = (
    <path
      d="M 100 168 C 78 168 62 176 54 192 C 50 200 50 204 52 206 L 148 206 C 150 204 150 200 146 192 C 138 176 122 168 100 168 Z"
      fill="url(#outfitGrad)"
    />
  );
  if (outfit === 'dress') {
    return (
      <g>
        {legs}
        <path d="M 100 170 C 82 170 68 178 62 192 L 44 216 L 156 216 L 138 192 C 132 178 118 170 100 170 Z" fill="url(#outfitGrad)" />
        <path d="M 84 172 Q 100 186 116 172" fill="none" stroke={light} strokeWidth={2} opacity={0.7} />
        {arms}
      </g>
    );
  }
  if (outfit === 'boss-suit') {
    return (
      <g>
        {legs}
        {body}
        <path d="M 100 170 L 88 184 L 100 198 L 112 184 Z" fill="#FFF8FB" />
        <path d="M 97 184 L 103 184 L 104 200 L 100 206 L 96 200 Z" fill="#FF4D67" />
        <path d="M 88 184 L 100 198 L 76 194 C 80 184 88 184 88 184 Z" fill={dark} opacity={0.55} />
        <path d="M 112 184 L 100 198 L 124 194 C 120 184 112 184 112 184 Z" fill={dark} opacity={0.55} />
        {folds}
        {arms}
      </g>
    );
  }
  if (outfit === 'shirt') {
    return (
      <g>
        {legs}
        {body}
        <path d="M 100 170 L 88 186 L 100 194 L 112 186 Z" fill="#FFF7FA" opacity={0.92} />
        <path d="M 100 194 L 100 206" stroke={dark} strokeWidth={1.4} opacity={0.5} />
        {folds}
        {arms}
      </g>
    );
  }
  if (outfit === 'sweater') {
    return (
      <g>
        {legs}
        {body}
        <path d="M 84 170 Q 100 182 116 170" fill="none" stroke={light} strokeWidth={4} strokeLinecap="round" opacity={0.8} />
        <path d="M 58 204 L 74 204 M 126 204 L 142 204" stroke={dark} strokeWidth={2} opacity={0.35} />
        {folds}
        {arms}
      </g>
    );
  }
  if (outfit === 'cardigan') {
    return (
      <g>
        {legs}
        {body}
        <path d="M 88 170 L 100 206 L 112 170 Z" fill="#FFF7FA" opacity={0.82} />
        <path d="M 88 170 C 86 182 90 194 100 206 C 110 194 114 182 112 170" fill="none" stroke={dark} strokeWidth={3} opacity={0.65} />
        {[178, 188, 198].map((cy) => (
          <circle key={cy} cx={104} cy={cy} r={1.8} fill={light} opacity={0.9} />
        ))}
        <path d="M 54 194 C 62 188 76 174 84 170 C 82 180 78 188 72 194 Z" fill={light} opacity={0.55} />
        <path d="M 146 194 C 138 188 124 174 116 170 C 118 180 122 188 128 194 Z" fill={light} opacity={0.55} />
        {folds}
        {arms}
      </g>
    );
  }
  if (outfit === 'jacket') {
    return (
      <g>
        {legs}
        {body}
        <path d="M 78 170 L 100 178 L 122 170 L 130 180 L 100 190 L 70 180 Z" fill={dark} opacity={0.55} />
        <path d="M 100 180 L 100 206" stroke={light} strokeWidth={2.4} opacity={0.85} />
        <path d="M 68 190 L 84 190 L 84 200 L 68 200 Z M 116 190 L 132 190 L 132 200 L 116 200 Z" fill={dark} opacity={0.35} />
        <circle cx={100} cy={186} r={2.2} fill={light} />
        {folds}
        {arms}
      </g>
    );
  }
  if (outfit === 'overalls') {
    return (
      <g>
        {legs}
        {body}
        <path d="M 84 170 L 88 184 M 116 170 L 112 184" stroke={dark} strokeWidth={5} strokeLinecap="round" />
        <path d="M 84 184 L 116 184 L 118 206 L 82 206 Z" fill={shade(color, -8)} />
        <path d="M 90 192 L 110 192 L 110 202 L 90 202 Z" fill="none" stroke={light} strokeWidth={1.6} opacity={0.7} />
        <circle cx={88} cy={186} r={2.2} fill={light} />
        <circle cx={112} cy={186} r={2.2} fill={light} />
        <path d="M 94 170 Q 100 178 106 170" fill="none" stroke="#FFF7FA" strokeWidth={2.5} opacity={0.75} />
        {folds}
        {arms}
      </g>
    );
  }
  if (outfit === 'pajamas') {
    return (
      <g>
        {legs}
        {body}
        <path d="M 94 170 L 100 180 L 106 170 Z" fill="#FFF7FA" opacity={0.85} />
        <path d="M 100 180 L 100 206" stroke={dark} strokeWidth={1.6} opacity={0.55} />
        {[184, 192, 200].map((cy) => (
          <circle key={cy} cx={100 + (cy % 5 === 4 ? 3 : -3)} cy={cy} r={1.8} fill={light} />
        ))}
        <path d="M 58 204 L 74 204 M 126 204 L 142 204" stroke={light} strokeWidth={3} opacity={0.55} />
        {folds}
        {arms}
      </g>
    );
  }
  if (outfit === 'sporty') {
    return (
      <g>
        {legs}
        {body}
        <path d="M 66 176 C 82 170 118 170 134 176 L 138 184 C 118 180 82 180 62 184 Z" fill={light} opacity={0.75} />
        <path d="M 100 178 L 100 206" stroke={dark} strokeWidth={2} opacity={0.6} />
        <path d="M 72 172 C 80 184 92 190 100 190 C 108 190 120 184 128 172" fill={dark} opacity={0.32} />
        <circle cx={94} cy={204} r={2.2} fill={light} />
        <circle cx={106} cy={204} r={2.2} fill={light} />
        {folds}
        {arms}
      </g>
    );
  }
  return (
    <g>
      {legs}
      {body}
      <path d="M 72 172 C 80 184 92 190 100 190 C 108 190 120 184 128 172" fill={light} opacity={0.75} />
      <path d="M 72 172 C 80 184 92 190 100 190 C 108 190 120 184 128 172 L 124 180 C 114 186 86 186 76 180 Z" fill={dark} opacity={0.18} />
      <path d="M 94 192 L 94 204 M 106 192 L 106 204" stroke={light} strokeWidth={3} strokeLinecap="round" opacity={0.85} />
      <circle cx={94} cy={205} r={2.1} fill={light} />
      <circle cx={106} cy={205} r={2.1} fill={light} />
      <path d="M 66 184 L 66 204 M 134 184 L 134 204" stroke={dark} strokeWidth={2} opacity={0.35} />
      {folds}
      {arms}
    </g>
  );
}

function outfitPattern(pattern: string | undefined, color: string, isDress: boolean) {
  if (!pattern || pattern === 'plain') return null;
  const dark = shade(color, -26);
  const light = shade(color, 34);
  switch (pattern) {
    case 'stripes':
      return (
        <g stroke={light} strokeWidth={3.4} opacity={0.55} strokeLinecap="round">
          {[180, 188, 196, 204, 212].map((y) => (
            <path key={y} d={`M ${isDress ? 56 + (y - 180) * -1.2 : 68} ${y} H ${isDress ? 144 + (y - 180) * 1.2 : 132}`} />
          ))}
        </g>
      );
    case 'dots':
      return (
        <g fill={light} opacity={0.65}>
          {[[78, 182], [90, 190], [112, 184], [122, 194], [84, 200], [104, 200], [116, 204], [72, 194]].map(([cx, cy]) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={2.4} />
          ))}
        </g>
      );
    case 'hearts':
      return (
        <g fill="#FFFFFF" opacity={0.72}>
          {[[82, 188], [116, 186], [100, 198], [72, 200], [126, 198]].map(([cx, cy]) => (
            <path
              key={`${cx}-${cy}`}
              d={`M ${cx} ${cy + 4} C ${cx - 7} ${cy - 2} ${cx - 3} ${cy - 7} ${cx} ${cy - 2} C ${cx + 3} ${cy - 7} ${cx + 7} ${cy - 2} ${cx} ${cy + 4} Z`}
              transform={`rotate(${(cx + cy) % 20 - 10} ${cx} ${cy})`}
            />
          ))}
        </g>
      );
    case 'stars':
      return (
        <g fill="#FFE66D" stroke="#E8B84B" strokeWidth={0.6} opacity={0.85}>
          {[[82, 186], [118, 190], [98, 198], [70, 198], [128, 202]].map(([cx, cy]) => (
            <path
              key={`${cx}-${cy}`}
              d={`M ${cx} ${cy - 5} L ${cx + 1.5} ${cy - 1.5} L ${cx + 5} ${cy - 1.2} L ${cx + 2.2} ${cy + 1} L ${cx + 3.1} ${cy + 4.5} L ${cx} ${cy + 2.5} L ${cx - 3.1} ${cy + 4.5} L ${cx - 2.2} ${cy + 1} L ${cx - 5} ${cy - 1.2} L ${cx - 1.5} ${cy - 1.5} Z`}
            />
          ))}
        </g>
      );
    case 'plaid':
      return (
        <g stroke={light} strokeWidth={2} opacity={0.5} fill="none">
          {[72, 86, 100, 114, 128].map((x) => (
            <path key={`v${x}`} d={`M ${x} 176 V 208`} />
          ))}
          {[180, 188, 196, 204].map((y) => (
            <path key={`h${y}`} d={`M 60 ${y} H 140`} />
          ))}
          <g stroke={dark} opacity={0.35} strokeWidth={3}>
            <path d="M 100 176 V 208" />
            <path d="M 60 192 H 140" />
          </g>
        </g>
      );
    case 'gradient':
      return (
        <g>
          <ellipse cx={100} cy={214} rx={isDress ? 56 : 42} ry={18} fill={light} opacity={0.5} />
          <ellipse cx={100} cy={174} rx={30} ry={8} fill={dark} opacity={0.28} />
        </g>
      );
    default:
      return null;
  }
}

function outfitShape(outfit: string, color: string, skin: string, shoeColor: string, pattern = 'plain') {
  return (
    <g>
      {outfitBase(outfit, color, skin, shoeColor)}
      {outfitPattern(pattern, color, outfit === 'dress')}
    </g>
  );
}

function accessoryLayer(id: string | undefined, accent: string) {
  switch (id) {
    case 'glasses':
      return (
        <g stroke="#2A1A24" strokeWidth={2.6} fill="rgba(255,255,255,0.12)">
          <circle cx={81} cy={118} r={13} />
          <circle cx={119} cy={118} r={13} />
          <path d="M 94 118 L 106 118" />
          <path d="M 68 116 L 56 112" />
          <path d="M 132 116 L 144 112" />
        </g>
      );
    case 'bow':
      return (
        <g transform="translate(140 62) rotate(14)">
          <path d="M 0 0 C -12 -9 -22 -2 -18 8 C -14 17 0 10 0 0 Z" fill={accent} />
          <path d="M 0 0 C 12 -9 22 -2 18 8 C 14 17 0 10 0 0 Z" fill={accent} />
          <circle cx={0} cy={3} r={4} fill={shade(accent, -30)} />
        </g>
      );
    case 'flower':
      return (
        <g transform="translate(66 78)">
          {[0, 72, 144, 216, 288].map((deg) => (
            <ellipse key={deg} cx={0} cy={-8} rx={5} ry={8} fill="#FFE1EC" transform={`rotate(${deg})`} />
          ))}
          <circle cx={0} cy={0} r={4} fill="#FFC94D" />
        </g>
      );
    case 'headphones':
      return (
        <g>
          <path d="M 52 112 C 46 60 74 40 100 40 C 126 40 154 60 148 112" fill="none" stroke="#2C2233" strokeWidth={8} strokeLinecap="round" />
          <rect x={40} y={104} width={17} height={30} rx={8} fill="#2C2233" />
          <rect x={143} y={104} width={17} height={30} rx={8} fill="#2C2233" />
          <rect x={44} y={110} width={9} height={18} rx={4.5} fill={accent} opacity={0.9} />
          <rect x={147} y={110} width={9} height={18} rx={4.5} fill={accent} opacity={0.9} />
        </g>
      );
    case 'cap':
      return (
        <g>
          <path d="M 50 72 C 56 44 78 34 100 34 C 124 34 146 46 150 74 Z" fill={accent} />
          <path d="M 46 74 C 76 66 128 66 158 76 C 150 84 60 84 46 74 Z" fill={shade(accent, -28)} />
        </g>
      );
    case 'tie':
      return (
        <g>
          <path d="M 96 176 L 104 176 L 105 204 L 100 214 L 95 204 Z" fill={accent} />
        </g>
      );
    case 'pacifier':
      return (
        <g transform="translate(100 148)">
          <circle cx={0} cy={0} r={9} fill="#FF8FAB" stroke="#E85B7C" strokeWidth={1.5} />
          <circle cx={0} cy={0} r={4} fill="#FFE1EC" />
        </g>
      );
    case 'earrings':
      return (
        <g>
          <circle cx={49} cy={127} r={3.4} fill="#FFD93D" stroke="#C9A227" strokeWidth={1} />
          <circle cx={151} cy={127} r={3.4} fill="#FFD93D" stroke="#C9A227" strokeWidth={1} />
        </g>
      );
    case 'sunglasses':
      return (
        <g>
          <path d="M 62 112 H 138" stroke="#1F1620" strokeWidth={5} strokeLinecap="round" />
          <rect x={64} y={109} width={32} height={21} rx={9} fill="#1F1620" opacity={0.94} />
          <rect x={104} y={109} width={32} height={21} rx={9} fill="#1F1620" opacity={0.94} />
          <path d="M 70 113 L 78 127" stroke="#FFFFFF" strokeWidth={2} opacity={0.32} strokeLinecap="round" />
          <path d="M 110 113 L 118 127" stroke="#FFFFFF" strokeWidth={2} opacity={0.32} strokeLinecap="round" />
        </g>
      );
    case 'beanie':
      return (
        <g>
          <path d="M 52 74 C 52 44 74 30 100 30 C 126 30 148 44 148 74 Z" fill={accent} />
          <rect x={48} y={70} width={104} height={14} rx={7} fill={shade(accent, -22)} />
          <circle cx={100} cy={27} r={7} fill={shade(accent, 18)} />
        </g>
      );
    case 'crown':
      return (
        <g transform="translate(100 44)">
          <path d="M -22 10 L -26 -8 L -12 0 L 0 -14 L 12 0 L 26 -8 L 22 10 Z" fill="#FFD93D" stroke="#C9A227" strokeWidth={1.5} />
          <circle cx={0} cy={2} r={2.6} fill="#FF5CF0" />
          <circle cx={-14} cy={4} r={2} fill="#4DA6FF" />
          <circle cx={14} cy={4} r={2} fill="#4DA6FF" />
        </g>
      );
    case 'scarf':
      return (
        <g>
          <path d="M 78 170 Q 100 182 122 170 L 124 180 Q 100 192 76 180 Z" fill={accent} />
          <path d="M 118 178 L 128 204 L 116 208 L 110 182 Z" fill={shade(accent, -18)} />
        </g>
      );
    case 'beret':
      return (
        <g>
          <path d="M 44 82 C 42 50 72 30 106 34 C 138 38 158 58 154 84 C 132 74 76 72 44 82 Z" fill={accent} />
          <circle cx={108} cy={30} r={4} fill={shade(accent, -24)} />
          <path d="M 44 82 C 76 72 134 74 154 84" stroke={shade(accent, -28)} strokeWidth={3} fill="none" />
        </g>
      );
    case 'bandana':
      return (
        <g>
          <path d="M 50 94 C 68 66 132 66 150 94 C 132 86 68 86 50 94 Z" fill={accent} />
          <path d="M 142 92 C 158 90 168 100 170 112 C 158 106 150 104 142 102 Z" fill={shade(accent, -14)} />
          <circle cx={112} cy={82} r={3} fill={shade(accent, 36)} />
          <circle cx={90} cy={80} r={2.4} fill={shade(accent, 36)} />
        </g>
      );
    case 'halo':
      return <ellipse cx={100} cy={26} rx={24} ry={6} fill="none" stroke="#FFE66D" strokeWidth={4} opacity={0.95} />;
    case 'star-clip':
      return (
        <g transform="translate(136 68) rotate(14)">
          <path d="M 0 -12 L 3.4 -3.6 L 12 -3 L 5.4 2.5 L 7.4 11 L 0 6.4 L -7.4 11 L -5.4 2.5 L -12 -3 L -3.4 -3.6 Z" fill="#FFE66D" stroke="#E8B84B" strokeWidth={1} />
        </g>
      );
    case 'monocle':
      return (
        <g>
          <circle cx={119} cy={118} r={15} fill="rgba(255,255,255,0.14)" stroke="#D4A23C" strokeWidth={2.6} />
          <path d="M 131 129 C 138 142 140 152 138 160" stroke="#D4A23C" strokeWidth={1.8} fill="none" strokeLinecap="round" />
        </g>
      );
    case 'horns':
      return (
        <g fill="#E85D8A" stroke="#B23A48" strokeWidth={1}>
          <path d="M 66 66 C 54 50 50 34 58 26 C 68 30 72 46 74 62 Z" />
          <path d="M 134 66 C 146 50 150 34 142 26 C 132 30 128 46 126 62 Z" />
        </g>
      );
    default:
      return null;
  }
}

function noseLayer(style: string | undefined, skinShadow: string) {
  switch (style) {
    case 'tiny':
      return <path d="M 98 131 Q 100 133 102 131" fill="none" stroke={skinShadow} strokeWidth={1.4} strokeLinecap="round" opacity={0.7} />;
    case 'straight':
      return (
        <g fill="none" stroke={skinShadow} strokeLinecap="round" opacity={0.7}>
          <path d="M 100 122 Q 101 130 100 134" strokeWidth={1.4} />
          <path d="M 96 134 Q 100 136 104 134" strokeWidth={1.8} />
        </g>
      );
    case 'soft':
      return <path d="M 97 132 Q 100 135 103 132" fill="none" stroke={skinShadow} strokeWidth={1.8} strokeLinecap="round" opacity={0.7} />;
    default:
      return <path d="M 100 130 Q 103 133 100 134" fill="none" stroke={skinShadow} strokeWidth={1.6} strokeLinecap="round" opacity={0.7} />;
  }
}

function facialHairLayer(style: string | undefined, hairColor: string, skinShadow: string) {
  if (!style || style === 'none') return null;
  const hair = shade(hairColor, -6);
  if (style === 'stubble') {
    return (
      <g fill={hair} opacity={0.32}>
        {[[84, 147], [90, 152], [98, 154], [110, 152], [116, 147], [104, 156], [92, 156], [76, 136], [124, 136], [100, 160]].map(([cx, cy]) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={0.9} />
        ))}
      </g>
    );
  }
  if (style === 'mustache') {
    return (
      <path
        d="M 100 140 C 94 137 88 139 86 143 C 91 142 96 142 100 143 C 104 142 109 142 114 143 C 112 139 106 137 100 140 Z"
        fill={hair}
        opacity={0.82}
      />
    );
  }
  if (style === 'goatee') {
    return (
      <g fill={hair} opacity={0.78}>
        <path d="M 93 147 Q 100 144 107 147 Q 104 151 100 151 Q 96 151 93 147 Z" />
        <path d="M 94 153 Q 100 152 106 153 Q 103 162 100 163 Q 97 162 94 153 Z" />
      </g>
    );
  }
  if (style === 'beard') {
    return (
      <g fill={hair} opacity={0.7}>
        <path d="M 67 132 C 68 152 82 164 100 166 C 118 164 132 152 133 132 C 128 146 118 154 108 152 C 106 146 94 146 92 152 C 82 154 72 146 67 132 Z" />
        <path d="M 100 141 C 93 138 87 140 85 144 C 91 143 96 143 100 144 C 104 143 109 143 115 144 C 113 140 107 138 100 141 Z" />
        <circle cx={100} cy={148} r={2.4} fill={skinShadow} opacity={0.2} />
      </g>
    );
  }
  return null;
}

function blushLayer(style: string | undefined, color: string) {
  switch (style) {
    case 'none':
      return null;
    case 'sunburn':
      return (
        <g fill={color} opacity={0.34}>
          <ellipse cx={100} cy={131} rx={34} ry={9} />
          <ellipse cx={72} cy={137} rx={13} ry={8} />
          <ellipse cx={128} cy={137} rx={13} ry={8} />
        </g>
      );
    case 'stripes':
      return (
        <g stroke={color} strokeWidth={2.2} strokeLinecap="round" opacity={0.7}>
          <path d="M 64 134 L 70 142 M 70 133 L 76 141 M 76 134 L 82 141" />
          <path d="M 118 134 L 124 141 M 124 133 L 130 141 M 130 134 L 136 142" />
        </g>
      );
    case 'hearts':
      return (
        <g fill={color} opacity={0.72}>
          {[70, 126].map((cx) => (
            <path key={cx} d={`M ${cx} 142 C ${cx - 9} 135 ${cx - 4} 129 ${cx} 135 C ${cx + 4} 129 ${cx + 9} 135 ${cx} 142 Z`} />
          ))}
        </g>
      );
    default:
      return (
        <>
          <ellipse cx={72} cy={136} rx={12} ry={8} fill="url(#blushGrad)" />
          <ellipse cx={128} cy={136} rx={12} ry={8} fill="url(#blushGrad)" />
        </>
      );
  }
}

/** Maps an explicit action animation to a cute body motion (Boss Baby style). */
function motionFor(animation: AnimationType, intensity: number, personality: string, emote?: EmoteType) {
  const i = Math.max(0.3, Math.min(1.6, intensity));
  const sway = personality === 'sunny' ? 1.35 : personality === 'calm' ? 0.65 : 1;

  // Emote animations - Boss Baby style with exaggerated but cute motions
  if (emote === 'laugh') {
    return { y: [0, -20 * i, 0], rotate: [0, 15 * i, 0], scale: [1, 1.1, 1], transition: { duration: 0.8, repeat: 0 } };
  }
  if (emote === 'cry') {
    return { y: [0, 8 * i, 0], rotate: [0, -3 * i, 0], scale: [1, 0.95, 1], transition: { duration: 1.2, repeat: 0 } };
  }
  if (emote === 'kiss') {
    return { rotate: [0, -5 * i, 0], y: [0, -5 * i, 0], scale: [1, 1.05, 1], transition: { duration: 0.6, repeat: 0 } };
  }
  if (emote === 'blush') {
    return { scale: [1, 1.03, 1], opacity: [1, 0.95, 1], transition: { duration: 0.5, repeat: 0 } };
  }
  if (emote === 'sleep') {
    return { scale: 0.93, y: 8, rotate: -5, opacity: 0.9, transition: { duration: 1.5 } };
  }
  if (emote === 'wave') {
    return { rotate: [0, -10 * sway, 10 * sway, -10 * sway, 0], y: [0, -5, 0, 5, 0], transition: { duration: 2, repeat: Infinity } };
  }
  if (emote === 'dance') {
    return { rotate: [-10 * sway, 10 * sway, -10 * sway], y: [0, -8, 0], transition: { duration: 0.7, repeat: Infinity } };
  }
  if (emote === 'surprise') {
    return { scale: [1, 1.2, 1], rotate: [0, 10, 0], transition: { duration: 0.5, repeat: 0 } };
  }
  if (emote === 'hug') {
    return { scale: [1, 1.07, 1.03, 1.07, 1], rotate: [0, -3, 3, -3, 0], transition: { duration: 1.6, repeat: 0 } };
  }
  if (emote === 'wink') {
    return { rotate: [0, -6, 0], y: [0, -3, 0], transition: { duration: 0.6, repeat: 0 } };
  }
  if (emote === 'love') {
    return { scale: [1, 1.12, 1, 1.08, 1], y: [0, -5, 0, -3, 0], transition: { duration: 1.1, repeat: 0 } };
  }
  if (emote === 'angry') {
    return { x: [0, -3, 3, -3, 0], rotate: [0, 2, -2, 0], transition: { duration: 0.45, repeat: 0 } };
  }
  if (emote === 'think') {
    return { rotate: [0, -7, -7], y: [0, 2, 2], transition: { duration: 1.2, repeat: 0 } };
  }
  if (emote === 'celebrate') {
    return { y: [0, -24 * i, 0, -14 * i, 0], scale: [1, 1.08, 1, 1.05, 1], transition: { duration: 0.9, repeat: 0 } };
  }
  if (emote === 'flirt') {
    return { rotate: [0, -6, -3, -6, 0], y: [0, -4, 0, -4, 0], scale: [1, 1.04, 1], transition: { duration: 1.3, repeat: 0 } };
  }
  if (emote === 'smug') {
    return { rotate: [0, -3, -3, 0], scale: [1, 1.03, 1.03], transition: { duration: 1.1, repeat: 0 } };
  }
  if (emote === 'excited') {
    return { y: [0, -16 * i, 0, -10 * i, 0], scale: [1, 1.06, 1], transition: { duration: 0.7, repeat: 0 } };
  }
  if (emote === 'dab') {
    return {
      rotate: [0, 13, 13, 0], y: [0, -7, -3, 0], scale: [1, 1.05, 1.02, 1],
      transition: { duration: 1.35, repeat: 0 },
    };
  }
  if (emote === 'shy') {
    return {
      scale: [1, 0.95, 0.97, 1], rotate: [0, -9, -7, 0], y: [0, 6, 4, 0],
      transition: { duration: 1.5, repeat: 0 },
    };
  }
  if (emote === 'pout') {
    return {
      x: [0, -3, 3, -2, 0], y: [0, 4, 4, 2, 0], scale: [1, 0.97, 0.98, 1],
      transition: { duration: 1.3, repeat: 0 },
    };
  }
  if (emote === 'cheer') {
    return {
      y: [0, -26 * i, 0, -18 * i, 0], scale: [1, 1.11, 1, 1.07, 1], rotate: [0, 6, 0, -6, 0],
      transition: { duration: 0.95, repeat: 0 },
    };
  }

  switch (animation) {
    case 'cuddle_snug':
      return { scale: [1, 1.05, 1.03, 1.05, 1], y: [0, -3, 0, -3, 0], transition: { duration: 3.2, repeat: Infinity } };
    case 'cuddle_nuzzle':
      return { rotate: [0, -4, 3, -4, 0], y: [0, -2, 0], transition: { duration: 2.6, repeat: Infinity } };
    case 'typing_wiggle':
    case 'hesitate_wiggle':
    case 'drag_wiggle':
      return { rotate: [-4 * i, 4 * i, -4 * i], transition: { duration: 0.42, repeat: Infinity } };
    case 'typing_hyper':
      return { rotate: [-8 * i, 8 * i, -8 * i], y: [0, -3, 0], transition: { duration: 0.2, repeat: Infinity } };
    case 'giggle_bounce':
    case 'laugh_shake':
    case 'jump':
    case 'beat_bounce':
      return { y: [0, -16 * i, 0], scale: [1, 1.04, 1], transition: { duration: 0.62, repeat: Infinity } };
    case 'dance':
      return { rotate: [-10 * sway, 10 * sway, -10 * sway], y: [0, -7, 0], transition: { duration: 0.68, repeat: Infinity } };
    case 'spin':
      return { rotate: [0, 360], transition: { duration: 1 } };
    case 'heart_pop':
    case 'heart_bloom':
    case 'heartbeat_pulse':
      return { scale: [1, 1.1 * i, 1, 1.05, 1], transition: { duration: 1.1, repeat: Infinity } };
    case 'shy_blush':
    case 'shy_peek':
    case 'hesitate_peek':
      return { rotate: [0, -7, 0], y: [0, 3, 0], transition: { duration: 1.4, repeat: Infinity } };
    case 'sleep_curl':
      return { scale: 0.94, y: 6, rotate: -4, opacity: 0.9, transition: { duration: 1.2 } };
    case 'idle_breathe':
      return { scale: [1, 1.035, 1], y: [0, -2.5, 0], transition: { duration: personality === 'calm' ? 4.6 : 3.6, repeat: Infinity } };
    case 'idle_sway':
    case 'idle':
      return { rotate: [-2.4 * sway, 2.4 * sway, -2.4 * sway], transition: { duration: 3.2, repeat: Infinity } };
    case 'hold_glow':
    case 'hold_pulse':
    case 'glow':
    case 'focus_glow':
      return { scale: [1, 1.05, 1], opacity: [1, 0.92, 1], transition: { duration: 1.6, repeat: Infinity } };
    case 'wave_goodbye':
      return { rotate: [-8, 8, -8, 8, 0], transition: { duration: 1.3 } };
    case 'paint':
      return { rotate: [-5, 5, -5], transition: { duration: 0.9, repeat: Infinity } };
    case 'scroll_float':
      return { y: [0, -8, 0], rotate: [0, 2.5, 0], transition: { duration: 1.6, repeat: Infinity } };
    case 'tap_pop':
    case 'tap_spark':
      return { scale: [1, 1.14, 1], y: [0, -5, 0], transition: { duration: 0.5 } };
    case 'breath_bloom':
      return { scale: [1, 1.08, 1], transition: { duration: 4.4, repeat: Infinity } };
    case 'peek':
      return { x: [0, 8, 0], opacity: [1, 0.75, 1], transition: { duration: 1.1, repeat: Infinity } };
    default:
      return { scale: [1, 1.02, 1], transition: { duration: 2.6, repeat: Infinity } };
  }
}

export function CharacterView({
  character,
  animation = 'idle_breathe',
  intensity = 1,
  particles = null,
  burstKey = 0,
  online = false,
  size = 150,
  label,
  glow = true,
  emote,
  emoteDuration = 1500,
}: CharacterViewProps) {
  const burst = generateParticles(particles);
  const accent = character?.accent ?? emotionColors.love;
  const skin = character?.skinTone ?? '#FFD9BE';
  const hairColor = character?.hairColor ?? hairDefaults[normalizeHair(character?.hairStyle ?? 'long-wave')] ?? '#5B3148';
  const hair = normalizeHair(character?.hairStyle ?? 'long-wave');
  const presentation = character?.presentation ?? 'neutral';
  const outfit = character?.outfit ?? 'cozy-hoodie';
  const outfitColor = character?.outfitColor ?? '#5A2A4A';
  const shoeColor = character?.shoeColor ?? '#2A1622';
  const headScale = character?.bodyShape === 'classic' ? 1.0 : character?.bodyShape === 'tall' ? 0.94 : 1.12;
  const eyeColor = character?.eyeColor ?? '#6A3B4C';
  const face = character?.faceShape ?? 'round';
  const personality = character?.personality ?? 'sunny';
  const cheek = shade(skin, -6);
  const skinShadow = shade(skin, -22);
  const eyeStyle = character?.eyeStyle ?? 'round';
  const eyeSize = character?.eyeSize ?? 'medium';
  const lipStyle = character?.lipStyle ?? 'natural';
  const lipColor = character?.lipColor ?? '#B84A64';
  const blushStyle = character?.blushStyle ?? 'soft';
  const blushColor = character?.blushColor ?? '#FF6F91';
  const noseStyle = character?.noseStyle ?? 'button';
  const facialHair = character?.facialHair ?? 'none';
  const outfitPattern = character?.outfitPattern ?? 'plain';
  const lashStyle = character?.lashStyle ?? (presentation === 'feminine' ? 'natural' : 'none');

  // Emote state management: a synced emote plays once, then the avatar settles back.
  const [emoteState, setEmoteState] = useState<{ active: boolean; emote: EmoteType | null; started: number } | null>(null);

  useEffect(() => {
    if (!emote) return;
    setEmoteState({ active: true, emote, started: Date.now() });
    const timer = setTimeout(() => {
      setEmoteState(null);
    }, emoteDuration);
    return () => {
      clearTimeout(timer);
    };
  }, [emote, emoteDuration]);

  const activeEmote = emoteState?.active ? (emoteState.emote ?? undefined) : undefined;
  const look = lookFor(animation, activeEmote);
  const sleepy = look.eyes === 'sleepy';

  return (
    <div className="relative flex flex-col items-center" style={{ width: size }}>
      <motion.div
        className="relative"
        style={{ width: size, height: size * 1.16 }}
        animate={
          emoteState && emoteState.active
            ? motionFor(animation, intensity, personality, emoteState.emote ?? undefined)
            : motionFor(animation, intensity, personality)
        }
      >
        <ParticleField burst={burst} burstKey={burstKey} />

        {glow && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-[12%] top-[6%] h-[74%] rounded-full blur-2xl"
            style={{
              background: `radial-gradient(circle, ${accent}${online ? '66' : '33'} 0%, transparent 68%)`,
            }}
          />
        )}

        <svg
          viewBox="0 0 200 240"
          width="100%"
          height="100%"
          role="img"
          aria-label={`${character?.name ?? 'Partner'} avatar`}
          style={{ overflow: 'visible', ['--eye' as string]: eyeColor }}
        >
          <defs>
            <radialGradient id="faceGrad" cx="38%" cy="30%" r="80%">
              <stop offset="0%" stopColor={shade(skin, 14)} />
              <stop offset="70%" stopColor={skin} />
              <stop offset="100%" stopColor={skinShadow} />
            </radialGradient>
            <radialGradient id="blushGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={blushColor} stopOpacity={0.85} />
              <stop offset="100%" stopColor={blushColor} stopOpacity={0} />
            </radialGradient>
            <linearGradient id="outfitGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={shade(outfitColor, 18)} />
              <stop offset="100%" stopColor={shade(outfitColor, -20)} />
            </linearGradient>
                      <linearGradient id="hairGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={shade(hairColor, 30)} />
              <stop offset="55%" stopColor={hairColor} />
              <stop offset="100%" stopColor={shade(hairColor, -28)} />
            </linearGradient>
            <radialGradient id="irisGrad" cx="40%" cy="35%" r="75%">
              <stop offset="0%" stopColor={shade(eyeColor, 48)} />
              <stop offset="60%" stopColor={eyeColor} />
              <stop offset="100%" stopColor={shade(eyeColor, -38)} />
            </radialGradient>
            <linearGradient id="lipGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={shade(lipColor, 18)} />
              <stop offset="100%" stopColor={shade(lipColor, -24)} />
            </linearGradient>
            <filter id="softShadow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="5" stdDeviation="6" floodColor="#000000" floodOpacity="0.28" />
            </filter>
          </defs>

          {/* ground shadow */}
          <ellipse cx={100} cy={234} rx={46} ry={7} fill="#000" opacity={0.28} />

          {/* shoulders / outfit */}
          <g filter="url(#softShadow)">{outfitShape(outfit, outfitColor, skin, shoeColor, outfitPattern)}</g>

          {/* neck */}
          <path d="M 90 148 L 90 172 Q 100 180 110 172 L 110 148 Z" fill={skinShadow} />
          <path d="M 90 148 L 90 160 Q 100 168 110 160 L 110 148 Z" fill={cheek} opacity={0.4} />
          <ellipse cx={100} cy={156} rx={15} ry={6} fill={skinShadow} opacity={0.35} />

          {/* Boss-Baby chibi head: oversized head over a small body */}
          <g transform={`translate(100 108) scale(${headScale}) translate(-100 -108)`}>
          {/* ears */}
          <ellipse cx={49} cy={116} rx={8} ry={10} fill={cheek} />
          <ellipse cx={151} cy={116} rx={8} ry={10} fill={cheek} />
          <ellipse cx={50} cy={117} rx={4} ry={6} fill={skinShadow} opacity={0.35} />
          <ellipse cx={150} cy={117} rx={4} ry={6} fill={skinShadow} opacity={0.35} />

          {/* hair behind head */}
          {hairBack(hair, hairColor, presentation, accent)}

          {/* head */}
          <path d={facePath(face, 100, 108)} fill="url(#faceGrad)" stroke={skinShadow} strokeWidth={1.4} strokeOpacity={0.5} />
          <ellipse cx={100} cy={122} rx={38} ry={18} fill={skinShadow} opacity={0.1} />

          {/* bangs */}
          {bangs(hair, hairColor, presentation)}

          {/* brows */}
          {(() => {
            const brow = character?.browStyle ?? 'soft';
            const straight = brow === 'straight';
            const weight = brow === 'bold' ? 3.8 : brow === 'arched' ? 2.4 : straight ? 3 : 2.2;
            const arch = brow === 'arched' ? -4 : 0;
            const left = straight
              ? `M 74 ${103 - look.brows * 2} L 89 ${101 - look.brows * 2}`
              : `M 74 ${103 - look.brows * 2} Q 81 ${99 - look.brows * 3 + arch} 89 ${102 - look.brows * 2}`;
            const right = straight
              ? `M 111 ${101 - look.brows * 2} L 126 ${103 - look.brows * 2}`
              : `M 111 ${102 - look.brows * 2} Q 119 ${99 - look.brows * 3 + arch} 126 ${103 - look.brows * 2}`;
            return (
              <g stroke={shade(hairColor, -12)} strokeWidth={weight} strokeLinecap="round">
                <path d={left} fill="none" />
                <path d={right} fill="none" />
              </g>
            );
          })()}

          {/* eyes */}
          <g>
            {eyeGeometry(look.eyes, 81, 119, -1, eyeStyle, eyeSize)}
            {eyeGeometry(look.eyes, 119, 119, 1, eyeStyle, eyeSize)}
          </g>

          {/* lashes - natural by default for feminine, glam/cat add definition */}
          {lashStyle !== 'none' &&
            look.eyes !== 'happy' &&
            look.eyes !== 'sleepy' && (
              <g
                stroke="#33202E"
                strokeWidth={lashStyle === 'glam' || lashStyle === 'cat' ? 2.6 : 2}
                strokeLinecap="round"
                opacity={0.85}
              >
                <path d="M 72 112 L 68 108" />
                <path d="M 128 112 L 132 108" />
                {(lashStyle === 'glam' || lashStyle === 'cat') && (
                  <>
                    <path d="M 75 116 L 70 114" />
                    <path d="M 125 116 L 130 114" />
                  </>
                )}
                {lashStyle === 'cat' && (
                  <>
                    <path d="M 69 108 L 63 104" />
                    <path d="M 131 108 L 137 104" />
                  </>
                )}
              </g>
            )}

          {/* blush */}
          <g opacity={look.blush}>{blushLayer(blushStyle, blushColor)}</g>

          {/* freckles */}
          {(character?.freckles ?? personality === 'sunny') && (
            <g fill={skinShadow} opacity={0.5}>
              <circle cx={62} cy={130} r={1.2} />
              <circle cx={68} cy={134} r={1.1} />
              <circle cx={138} cy={130} r={1.2} />
              <circle cx={132} cy={134} r={1.1} />
            </g>
          )}

          {/* beauty mark */}
          {character?.beautyMark && (
            <circle cx={130} cy={133} r={1.7} fill={shade(skinShadow, -40)} opacity={0.85} />
          )}

          {/* nose */}
          {noseLayer(noseStyle, skinShadow)}

          {/* facial hair */}
          {facialHairLayer(facialHair, hairColor, skinShadow)}

          {/* mouth */}
          <g>{mouthGeometry(look.mouth, 100, 144, lipColor, lipStyle)}</g>

          {/* accessory */}
          {accessoryLayer(character?.accessory, accent)}
          </g>

          {/* sleepy Z */}
          {sleepy && (
            <motion.text
              x={148}
              y={64}
              fontSize={18}
              fontWeight={700}
              fill="#FFFFFF"
              animate={{ y: [64, 48], opacity: [1, 0] }}
              transition={{ duration: 1.8, repeat: Infinity }}
            >
              z
            </motion.text>
          )}
        </svg>

      </motion.div>

      <span
        className="mt-1 text-center text-sm font-medium"
        style={{ fontFamily: fonts.body, color: '#FFF6FA' }}
      >
        {label ?? character?.name ?? 'Partner'}
        {online && <span className="ml-1 text-[#7FFFD4]">●</span>}
      </span>
    </div>
  );
}
