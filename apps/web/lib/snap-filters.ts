/**
 * Couple Snap filters — shared by the Snap camera and the video call.
 *
 * Every filter is described with plain data (CSS colour grade + vector face
 * features + emoji stickers + a caption) so the exact same look can be
 * rendered three ways:
 *   - live DOM overlay (SnapFilterOverlay) on top of a <video>
 *   - baked into photos / videos via drawSnapFilter() on a 2D canvas
 *   - shown on the partner's video during a call
 */

export type SnapFilterCategory = 'cute' | 'love' | 'miss' | 'funny';

export type SnapFaceFeature =
  | 'cat-ears'
  | 'bunny-ears'
  | 'bear-ears'
  | 'dog-ears'
  | 'whiskers'
  | 'nose'
  | 'blush'
  | 'halo'
  | 'crown'
  | 'veil'
  | 'clown-nose'
  | 'mustache'
  | 'wings'
  | 'hearts-eyes'
  | 'monocle';

export interface SnapSticker {
  glyph: string;
  /** 0..100 across the frame. */
  x: number;
  /** 0..100 down the frame. */
  y: number;
  /** Relative to the frame's smaller side (0.12 = 12%). */
  size: number;
  rotate?: number;
  opacity?: number;
}

export interface SnapFilter {
  id: string;
  label: string;
  emoji: string;
  category: SnapFilterCategory;
  /** CSS filter for the live video element. */
  css: string;
  /** Full-frame tint drawn over the video. */
  tint?: string;
  /** Face-anchored vector features (drawn inside the detected face box). */
  features?: SnapFaceFeature[];
  stickers?: SnapSticker[];
  caption?: string;
  captionColor?: string;
  /** Soft vignette around the frame edges. */
  vignette?: boolean;
  /** Beauty glow intensity 0..1: soft light over the face box so skin reads smoother/brighter. */
  beauty?: number;
}

/**
 * Where the face is expected inside a snap frame (fractions of frame size).
 * Features are anchored to this box — cat ears sit on the head, blush on the
 * cheeks — instead of being scattered across the whole background. The box is
 * sized for a centred selfie; when a face is off-centre the look still lands
 * on the person rather than the room behind them.
 */
export interface SnapFaceBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const DEFAULT_FACE_BOX: SnapFaceBox = { x: 0.24, y: 0.08, w: 0.52, h: 0.72 };

const HEARTS: SnapSticker[] = [
  { glyph: '💗', x: 14, y: 24, size: 0.13, rotate: -12, opacity: 0.9 },
  { glyph: '💖', x: 84, y: 18, size: 0.11, rotate: 10, opacity: 0.9 },
  { glyph: '💕', x: 78, y: 72, size: 0.12, rotate: 8, opacity: 0.85 },
  { glyph: '💘', x: 18, y: 76, size: 0.1, rotate: -8, opacity: 0.85 },
];

const SPARKLES: SnapSticker[] = [
  { glyph: '✨', x: 16, y: 18, size: 0.1, opacity: 0.9 },
  { glyph: '✨', x: 86, y: 30, size: 0.08, opacity: 0.8 },
  { glyph: '⭐', x: 80, y: 80, size: 0.09, opacity: 0.85 },
  { glyph: '✨', x: 12, y: 66, size: 0.07, opacity: 0.75 },
];

export const SNAP_FILTERS: SnapFilter[] = [
  {
    id: 'none',
    label: 'Natural',
    emoji: '🙂',
    category: 'cute',
    css: 'none',
  },
  {
    id: 'miss-you',
    label: 'I Miss You',
    emoji: '🥺',
    category: 'miss',
    css: 'saturate(1.05) contrast(1.04) brightness(1.04) sepia(0.08)',
    tint: 'linear-gradient(180deg, rgba(255,143,171,0.16), rgba(29, 78, 216,0.16))',
    stickers: [
      { glyph: '💌', x: 82, y: 22, size: 0.16, rotate: 12 },
      { glyph: '💗', x: 16, y: 30, size: 0.11, rotate: -10 },
      { glyph: '🤍', x: 78, y: 74, size: 0.1, rotate: 8 },
      { glyph: '💭', x: 22, y: 70, size: 0.12 },
    ],
    caption: 'i miss you…',
    captionColor: '#ffd6de',
    vignette: true,
    beauty: 0.5,
  },
  {
    id: 'love-you',
    label: 'Love You',
    emoji: '💖',
    category: 'love',
    css: 'saturate(1.18) contrast(1.05) brightness(1.05)',
    tint: 'linear-gradient(135deg, rgba(255, 45, 85,0.2), rgba(29, 122, 255,0.18))',
    features: ['blush'],
    stickers: HEARTS,
    caption: 'i love you ♡',
    captionColor: '#e3f0ff',
    vignette: true,
    beauty: 0.7,
  },
  {
    id: 'heart-eyes',
    label: 'Heart Eyes',
    emoji: '😍',
    category: 'love',
    css: 'saturate(1.2) contrast(1.04)',
    tint: 'rgba(29, 122, 255,0.08)',
    stickers: [
      { glyph: '❤️', x: 39, y: 44, size: 0.14 },
      { glyph: '❤️', x: 61, y: 44, size: 0.14 },
      { glyph: '💕', x: 82, y: 20, size: 0.11, rotate: 12 },
      { glyph: '✨', x: 16, y: 24, size: 0.08 },
    ],
    caption: 'heart eyes for you',
    captionColor: '#ffd6de',
  },
  {
    id: 'cat',
    label: 'Kitty',
    emoji: '🐱',
    category: 'cute',
    css: 'saturate(1.12) brightness(1.04)',
    tint: 'rgba(255,170,200,0.06)',
    features: ['cat-ears', 'whiskers', 'nose', 'blush'],
    caption: 'meow ♡',
    captionColor: '#e3f0ff',
  },
  {
    id: 'bunny',
    label: 'Bunny',
    emoji: '🐰',
    category: 'cute',
    css: 'saturate(1.08) brightness(1.07)',
    tint: 'rgba(255,205,230,0.08)',
    features: ['bunny-ears', 'nose', 'blush'],
    stickers: [
      { glyph: '🥕', x: 84, y: 74, size: 0.12, rotate: 18 },
      { glyph: '🌸', x: 14, y: 24, size: 0.09 },
    ],
    caption: 'my little bunny',
    captionColor: '#e3f0ff',
  },
  {
    id: 'bear',
    label: 'Teddy',
    emoji: '🧸',
    category: 'cute',
    css: 'saturate(1.06) sepia(0.08) brightness(1.04)',
    tint: 'rgba(180,120,80,0.06)',
    features: ['bear-ears', 'nose', 'blush'],
    stickers: [
      { glyph: '🍯', x: 84, y: 24, size: 0.12, rotate: 8 },
      { glyph: '💛', x: 14, y: 76, size: 0.09 },
    ],
    caption: 'cuddle bear',
    captionColor: '#FFE8C7',
  },
  {
    id: 'puppy',
    label: 'Puppy Eyes',
    emoji: '🥺',
    category: 'funny',
    css: 'saturate(1.04) brightness(1.04)',
    tint: 'rgba(255,220,190,0.05)',
    features: ['dog-ears', 'nose', 'blush'],
    stickers: [
      { glyph: '🥺', x: 82, y: 70, size: 0.12, rotate: 8 },
      { glyph: '💧', x: 70, y: 42, size: 0.06 },
    ],
    caption: 'pleeease?',
    captionColor: '#FFE9D6',
  },
  {
    id: 'blush',
    label: 'Soft Blush',
    emoji: '☺️',
    category: 'cute',
    css: 'saturate(1.14) brightness(1.06) contrast(0.98)',
    tint: 'rgba(255,150,180,0.1)',
    features: ['blush'],
    stickers: SPARKLES,
    caption: 'you make me blush',
    captionColor: '#ffd6de',
    beauty: 0.9,
  },
  {
    id: 'kiss',
    label: 'Kiss Me',
    emoji: '💋',
    category: 'love',
    css: 'saturate(1.16) contrast(1.05)',
    tint: 'linear-gradient(180deg, rgba(255, 45, 85,0.14), rgba(29, 122, 255,0.1))',
    features: ['blush'],
    stickers: [
      { glyph: '💋', x: 80, y: 24, size: 0.14, rotate: 14 },
      { glyph: '💋', x: 18, y: 70, size: 0.11, rotate: -16, opacity: 0.85 },
      { glyph: '💄', x: 16, y: 22, size: 0.1, rotate: -10 },
    ],
    caption: 'kiss me 💋',
    captionColor: '#ffd6de',
    vignette: true,
  },
  {
    id: 'crown',
    label: 'Royal Love',
    emoji: '👑',
    category: 'cute',
    css: 'saturate(1.16) contrast(1.06) brightness(1.04)',
    tint: 'linear-gradient(180deg, rgba(255,217,61,0.12), rgba(29, 122, 255,0.08))',
    features: ['crown', 'blush'],
    stickers: SPARKLES,
    caption: 'my king / queen 👑',
    captionColor: '#dbeafe',
  },
  {
    id: 'angel',
    label: 'Angel',
    emoji: '😇',
    category: 'cute',
    css: 'saturate(0.98) brightness(1.12) contrast(0.96)',
    tint: 'linear-gradient(180deg, rgba(255,255,255,0.14), rgba(190,220,255,0.1))',
    features: ['halo', 'wings', 'blush'],
    stickers: [{ glyph: '🕊️', x: 82, y: 78, size: 0.11 }],
    caption: 'my angel',
    captionColor: '#ffffff',
    vignette: true,
  },
  {
    id: 'cupid',
    label: 'Cupid',
    emoji: '🏹',
    category: 'love',
    css: 'saturate(1.2) contrast(1.05)',
    tint: 'rgba(255,120,160,0.1)',
    features: ['halo', 'blush'],
    stickers: [
      { glyph: '💘', x: 16, y: 26, size: 0.15, rotate: -14 },
      { glyph: '🏹', x: 84, y: 70, size: 0.13, rotate: 14 },
      { glyph: '💕', x: 80, y: 20, size: 0.09 },
    ],
    caption: 'cupid got us',
    captionColor: '#ffd6de',
  },
  {
    id: 'flower',
    label: 'Flower Crown',
    emoji: '🌸',
    category: 'cute',
    css: 'saturate(1.18) brightness(1.05)',
    tint: 'rgba(255,180,210,0.06)',
    features: ['blush'],
    stickers: [
      { glyph: '🌸', x: 22, y: 16, size: 0.11, rotate: -12 },
      { glyph: '🌷', x: 36, y: 10, size: 0.1 },
      { glyph: '🌼', x: 50, y: 8, size: 0.1 },
      { glyph: '🌺', x: 64, y: 10, size: 0.11 },
      { glyph: '🌸', x: 78, y: 16, size: 0.11, rotate: 12 },
    ],
    caption: 'blooming with you',
    captionColor: '#e3f0ff',
  },
  {
    id: 'starlight',
    label: 'Starlight',
    emoji: '🌙',
    category: 'cute',
    css: 'saturate(1.14) brightness(1.02) contrast(1.06) hue-rotate(-8deg)',
    tint: 'linear-gradient(180deg, rgba(64,90,255,0.2), rgba(160,80,255,0.16))',
    features: ['blush'],
    stickers: [
      { glyph: '🌙', x: 82, y: 20, size: 0.14 },
      { glyph: '✨', x: 18, y: 24, size: 0.09 },
      { glyph: '⭐', x: 26, y: 68, size: 0.08 },
      { glyph: '✨', x: 76, y: 72, size: 0.09 },
      { glyph: '💫', x: 82, y: 46, size: 0.09 },
    ],
    caption: 'under the same stars',
    captionColor: '#DDE4FF',
    vignette: true,
  },
  {
    id: 'rose',
    label: 'Rose Glow',
    emoji: '🌹',
    category: 'love',
    css: 'saturate(1.24) sepia(0.1) contrast(1.06) brightness(1.03)',
    tint: 'linear-gradient(135deg, rgba(190,24,60,0.18), rgba(255,140,160,0.1))',
    features: ['blush'],
    stickers: [
      { glyph: '🌹', x: 14, y: 74, size: 0.15, rotate: -18 },
      { glyph: '🌹', x: 86, y: 72, size: 0.13, rotate: 18 },
      { glyph: '🥀', x: 84, y: 22, size: 0.09 },
      { glyph: '💗', x: 18, y: 26, size: 0.08 },
    ],
    caption: 'roses for you',
    captionColor: '#FFD9E1',
    vignette: true,
  },
  {
    id: 'veil',
    label: 'Wedding Day',
    emoji: '👰',
    category: 'love',
    css: 'saturate(0.95) brightness(1.1) contrast(0.98)',
    tint: 'rgba(255,255,255,0.12)',
    features: ['veil', 'blush', 'crown'],
    stickers: [
      { glyph: '💍', x: 82, y: 72, size: 0.12 },
      { glyph: '🤍', x: 16, y: 68, size: 0.08 },
    ],
    caption: 'forever starts with us',
    captionColor: '#ffffff',
    vignette: true,
  },
  {
    id: 'clown',
    label: 'Silly Clown',
    emoji: '🤡',
    category: 'funny',
    css: 'saturate(1.3) contrast(1.12) brightness(1.04)',
    tint: 'rgba(255,80,80,0.05)',
    features: ['clown-nose', 'blush'],
    stickers: [
      { glyph: '🤡', x: 84, y: 22, size: 0.14, rotate: 14 },
      { glyph: '🎈', x: 14, y: 26, size: 0.12 },
      { glyph: '🎪', x: 84, y: 78, size: 0.11 },
    ],
    caption: 'you make me silly',
    captionColor: '#FFE98A',
  },
  {
    id: 'mustache',
    label: 'Mr. Handsome',
    emoji: '🥸',
    category: 'funny',
    css: 'sepia(0.28) saturate(1.05) contrast(1.08) brightness(0.98)',
    tint: 'rgba(80,50,20,0.08)',
    features: ['mustache', 'monocle'],
    stickers: [
      { glyph: '🎩', x: 50, y: 8, size: 0.14 },
      { glyph: '🫧', x: 82, y: 24, size: 0.1 },
    ],
    caption: 'm’lady / m’lord',
    captionColor: '#F5E6C8',
    vignette: true,
  },
  {
    id: 'funny-glasses',
    label: 'Nerd Mode',
    emoji: '🤓',
    category: 'funny',
    css: 'saturate(1.15) contrast(1.08)',
    tint: 'rgba(120,180,255,0.06)',
    features: ['hearts-eyes', 'blush'],
    stickers: [
      { glyph: '📚', x: 84, y: 74, size: 0.11, rotate: 8 },
      { glyph: '🧮', x: 14, y: 72, size: 0.09 },
      { glyph: '🤓', x: 84, y: 22, size: 0.11 },
    ],
    caption: 'love is our favourite subject',
    captionColor: '#DDE4FF',
  },
  {
    id: 'date-stamp',
    label: 'Us, Forever',
    emoji: '📸',
    category: 'love',
    css: 'contrast(1.06) saturate(1.12) sepia(0.06)',
    tint: 'rgba(255,255,255,0.03)',
    vignette: true,
    features: [],
    caption: 'us, forever ♥',
    captionColor: '#FFE9D6',
    stickers: [
      { glyph: '💞', x: 84, y: 18, size: 0.12, rotate: 10 },
      { glyph: '💌', x: 14, y: 74, size: 0.1, rotate: -10 },
    ],
  },
  {
    id: 'kiss-cam',
    label: 'Kiss Cam',
    emoji: '😘',
    category: 'love',
    css: 'saturate(1.18) contrast(1.05) brightness(1.04)',
    tint: 'rgba(255,92,140,0.08)',
    features: ['blush'],
    stickers: [
      { glyph: '💋', x: 50, y: 16, size: 0.12, rotate: -6 },
      { glyph: '💕', x: 18, y: 30, size: 0.1 },
      { glyph: '💘', x: 82, y: 34, size: 0.1 },
      { glyph: '😘', x: 84, y: 76, size: 0.13, rotate: 8 },
    ],
    caption: 'kiss cam 😘',
    captionColor: '#e3f0ff',
    vignette: true,
  },
  {
    id: 'miss-cam',
    label: 'Distance Hug',
    emoji: '🫂',
    category: 'miss',
    css: 'saturate(1.08) contrast(1.03) brightness(1.05)',
    tint: 'linear-gradient(180deg, rgba(255,170,190,0.16), rgba(80,110,255,0.14))',
    features: ['blush'],
    stickers: [
      { glyph: '🫂', x: 80, y: 26, size: 0.15 },
      { glyph: '🤍', x: 18, y: 26, size: 0.1 },
      { glyph: '💗', x: 82, y: 72, size: 0.12 },
      { glyph: '✈️', x: 16, y: 72, size: 0.11, rotate: -18 },
    ],
    caption: 'long distance, short heart',
    captionColor: '#FFD9E8',
    vignette: true,
  },
  {
    id: 'warm-day',
    label: 'Warm Day',
    emoji: '?',
    category: 'cute',
    css: 'saturate(1.1) brightness(1.06) contrast(1.02)',
    tint: 'linear-gradient(180deg, rgba(255,190,120,0.14), rgba(255,120,80,0.1))',
    vignette: true,
  },
  {
    id: 'cool-night',
    label: 'Cool Night',
    emoji: '??',
    category: 'love',
    css: 'saturate(0.9) brightness(1.04) contrast(1.03) hue-rotate(8deg)',
    tint: 'linear-gradient(180deg, rgba(120,180,255,0.14), rgba(60,80,220,0.12))',
    vignette: true,
  },
  {
    id: 'vivid-pop',
    label: 'Vivid Pop',
    emoji: '?',
    category: 'funny',
    css: 'saturate(1.5) contrast(1.1) brightness(1.05)',
    tint: 'linear-gradient(180deg, rgba(255,45,85,0.14), rgba(120,60,255,0.12))',
    vignette: true,
  },
  {
    id: 'dreamy',
    label: 'Dreamy',
    emoji: '??',
    category: 'love',
    css: 'brightness(1.12) contrast(0.94) saturate(0.92) hue-rotate(-6deg)',
    tint: 'linear-gradient(180deg, rgba(200,180,255,0.12), rgba(140,120,255,0.1))',
    vignette: true,
  },
  {
    id: 'noir',
    label: 'Noir',
    emoji: '??',
    category: 'miss',
    css: 'grayscale(1) contrast(1.15) brightness(0.92)',
    tint: 'linear-gradient(180deg, rgba(0,0,0,0.18), rgba(0,0,0,0.22))',
    vignette: true,
  },
];

export const SNAP_FILTER_CATEGORIES: { id: SnapFilterCategory | 'all'; label: string; emoji: string }[] = [
  { id: 'all', label: 'All', emoji: '✨' },
  { id: 'cute', label: 'Cute', emoji: '🎀' },
  { id: 'love', label: 'Love', emoji: '💖' },
  { id: 'miss', label: 'Missing you', emoji: '🥺' },
  { id: 'funny', label: 'Funny', emoji: '🤪' },
];

/**
 * Generated catalogue: every grade × feature-set × sticker-set combination.
 * 12 grades × 10 face-feature sets × 9 sticker sets = 1,080 looks, plus the
 * 23 hand-crafted filters above. They are plain data (the same shape as the
 * hand-crafted ones), so the overlay, the canvas bake and the call filters
 * all render them identically. The tray searches this list instead of
 * rendering all of it at once.
 */
const GENERATED_GRADES: { name: string; css: string; tint: string; beauty: number }[] = [
  { name: 'Rosy Glow', css: 'saturate(1.22) contrast(1.05) brightness(1.07)', tint: 'rgba(255,130,170,0.1)', beauty: 0.7 },
  { name: 'Soft Skin', css: 'saturate(1.08) brightness(1.1) contrast(0.97)', tint: 'rgba(255,220,200,0.08)', beauty: 1 },
  { name: 'Golden Hour', css: 'sepia(0.18) saturate(1.15) brightness(1.03) contrast(1.04)', tint: 'rgba(255,180,90,0.12)', beauty: 0.6 },
  { name: 'Pastel Dream', css: 'saturate(0.92) brightness(1.12) contrast(0.94) hue-rotate(-6deg)', tint: 'rgba(200,180,255,0.1)', beauty: 0.8 },
  { name: 'Love Letter', css: 'saturate(1.18) sepia(0.1) contrast(1.06)', tint: 'linear-gradient(135deg, rgba(255, 45, 85,0.16), rgba(255,150,120,0.1))', beauty: 0.5 },
  { name: 'Moonlight', css: 'saturate(0.85) brightness(1.05) contrast(1.08) hue-rotate(8deg)', tint: 'linear-gradient(180deg, rgba(90,120,255,0.18), rgba(140,90,255,0.12))', beauty: 0.4 },
  { name: 'Peachy', css: 'saturate(1.28) brightness(1.06) contrast(1.02)', tint: 'rgba(255,165,120,0.1)', beauty: 0.75 },
  { name: 'Clean Pop', css: 'saturate(1.3) contrast(1.12) brightness(1.04)', tint: 'rgba(255,255,255,0.05)', beauty: 0.45 },
  { name: 'Vintage Us', css: 'sepia(0.32) saturate(1.05) contrast(1.08) brightness(0.99)', tint: 'rgba(150,100,50,0.1)', beauty: 0.3 },
  { name: 'Star Kissed', css: 'saturate(1.16) brightness(1.09) contrast(1.03)', tint: 'rgba(255,200,230,0.12)', beauty: 0.9 },
  { name: 'Cuddle Warm', css: 'saturate(1.12) sepia(0.08) brightness(1.05)', tint: 'linear-gradient(180deg, rgba(255,170,190,0.14), rgba(255,190,140,0.1))', beauty: 0.65 },
  { name: 'Fresh Face', css: 'saturate(1.1) brightness(1.13) contrast(1.0)', tint: 'rgba(180,255,230,0.06)', beauty: 0.85 },
];

const GENERATED_FEATURE_SETS: { name: string; emoji: string; features: SnapFaceFeature[] }[] = [
  { name: 'Kitty', emoji: '🐱', features: ['cat-ears', 'whiskers', 'nose', 'blush'] },
  { name: 'Bunny', emoji: '🐰', features: ['bunny-ears', 'nose', 'blush'] },
  { name: 'Teddy', emoji: '🧸', features: ['bear-ears', 'nose', 'blush'] },
  { name: 'Puppy', emoji: '🐶', features: ['dog-ears', 'nose', 'blush'] },
  { name: 'Blush', emoji: '☺️', features: ['blush'] },
  { name: 'Royal', emoji: '👑', features: ['crown', 'blush'] },
  { name: 'Angel', emoji: '😇', features: ['halo', 'wings', 'blush'] },
  { name: 'Heart Eyes', emoji: '😍', features: ['hearts-eyes', 'blush'] },
  { name: 'Silly', emoji: '🤡', features: ['clown-nose', 'blush'] },
  { name: 'Gentleman', emoji: '🥸', features: ['mustache', 'monocle'] },
];

const GENERATED_STICKER_SETS: { name: string; stickers: SnapSticker[] }[] = [
  { name: 'Hearts', stickers: HEARTS },
  { name: 'Sparkles', stickers: SPARKLES },
  {
    name: 'Kisses',
    stickers: [
      { glyph: '💋', x: 80, y: 24, size: 0.14, rotate: 14 },
      { glyph: '💋', x: 18, y: 70, size: 0.11, rotate: -16, opacity: 0.85 },
      { glyph: '💄', x: 16, y: 22, size: 0.1, rotate: -10 },
    ],
  },
  {
    name: 'Roses',
    stickers: [
      { glyph: '🌹', x: 14, y: 74, size: 0.15, rotate: -18 },
      { glyph: '🌹', x: 86, y: 72, size: 0.13, rotate: 18 },
      { glyph: '💗', x: 18, y: 26, size: 0.08 },
    ],
  },
  {
    name: 'Flowers',
    stickers: [
      { glyph: '🌸', x: 22, y: 16, size: 0.11, rotate: -12 },
      { glyph: '🌷', x: 36, y: 10, size: 0.1 },
      { glyph: '🌼', x: 50, y: 8, size: 0.1 },
      { glyph: '🌺', x: 64, y: 10, size: 0.11 },
      { glyph: '🌸', x: 78, y: 16, size: 0.11, rotate: 12 },
    ],
  },
  {
    name: 'Stars',
    stickers: [
      { glyph: '🌙', x: 82, y: 20, size: 0.14 },
      { glyph: '✨', x: 18, y: 24, size: 0.09 },
      { glyph: '⭐', x: 26, y: 68, size: 0.08 },
      { glyph: '💫', x: 82, y: 46, size: 0.09 },
    ],
  },
  {
    name: 'Letters',
    stickers: [
      { glyph: '💌', x: 82, y: 22, size: 0.16, rotate: 12 },
      { glyph: '💗', x: 16, y: 30, size: 0.11, rotate: -10 },
      { glyph: '🤍', x: 78, y: 74, size: 0.1, rotate: 8 },
    ],
  },
  {
    name: 'Sweet',
    stickers: [
      { glyph: '🍯', x: 84, y: 24, size: 0.12, rotate: 8 },
      { glyph: '🍓', x: 14, y: 76, size: 0.1 },
      { glyph: '🧁', x: 84, y: 78, size: 0.11, rotate: -8 },
    ],
  },
  { name: 'None', stickers: [] },
];

const GENERATED_CATEGORIES: SnapFilterCategory[] = ['cute', 'love', 'miss', 'funny'];
const GENERATED_CAPTIONS = ['for you ♡', 'us, always', 'my favourite', 'xoxo', 'thinking of you', 'forever us', 'you + me', 'my person', 'missing you', 'love you more'];

for (let gi = 0; gi < GENERATED_GRADES.length; gi += 1) {
  for (let fi = 0; fi < GENERATED_FEATURE_SETS.length; fi += 1) {
    for (let si = 0; si < GENERATED_STICKER_SETS.length; si += 1) {
      const grade = GENERATED_GRADES[gi];
      const face = GENERATED_FEATURE_SETS[fi];
      const set = GENERATED_STICKER_SETS[si];
      SNAP_FILTERS.push({
        id: `gen-g${gi}-f${fi}-s${si}`,
        label: `${grade.name} ${face.name}`,
        emoji: face.emoji,
        category: GENERATED_CATEGORIES[(gi + fi + si) % GENERATED_CATEGORIES.length],
        css: grade.css,
        tint: grade.tint,
        features: face.features,
        stickers: set.stickers,
        caption: GENERATED_CAPTIONS[(gi * 3 + fi + si) % GENERATED_CAPTIONS.length],
        captionColor: '#e3f0ff',
        vignette: si % 2 === 0,
        beauty: grade.beauty,
      });
    }
  }
}

// ------------------------------------------------------- custom filters ----

const CUSTOM_FILTERS_KEY = 'luminova.customSnapFilters.v1';
let customFiltersCache: SnapFilter[] | null = null;

/** Filters the couple created themselves (kept on this device). */
export function loadCustomSnapFilters(): SnapFilter[] {
  if (customFiltersCache) return customFiltersCache;
  try {
    const raw = window.localStorage.getItem(CUSTOM_FILTERS_KEY);
    const parsed = raw ? (JSON.parse(raw) as SnapFilter[]) : [];
    customFiltersCache = Array.isArray(parsed) ? parsed.filter((f) => f && typeof f.id === 'string') : [];
  } catch {
    customFiltersCache = [];
  }
  return customFiltersCache;
}

export function saveCustomSnapFilter(filter: SnapFilter): SnapFilter[] {
  const next = [filter, ...loadCustomSnapFilters().filter((f) => f.id !== filter.id)];
  customFiltersCache = next;
  try {
    window.localStorage.setItem(CUSTOM_FILTERS_KEY, JSON.stringify(next));
  } catch {
    /* storage full/blocked: the filter still works this session */
  }
  return next;
}

export function deleteCustomSnapFilter(id: string): SnapFilter[] {
  const next = loadCustomSnapFilters().filter((f) => f.id !== id);
  customFiltersCache = next;
  try {
    window.localStorage.setItem(CUSTOM_FILTERS_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

/** Built-in catalogue plus this device's custom filters (custom first). */
export function getAllSnapFilters(): SnapFilter[] {
  return [...loadCustomSnapFilters(), ...SNAP_FILTERS];
}

const FILTER_MAP = new Map(SNAP_FILTERS.map((filter) => [filter.id, filter]));

export function getSnapFilter(id: string | null | undefined): SnapFilter {
  const key = id ?? '';
  const custom = loadCustomSnapFilters().find((f) => f.id === key);
  if (custom) return custom;
  return FILTER_MAP.get(key) ?? SNAP_FILTERS[0];
}

/** CSS style for a live video element showing this filter. */
export function filterVideoStyle(id: string | null | undefined): string {
  const css = getSnapFilter(id).css;
  return css === 'none' ? 'none' : css;
}

// ------------------------------------------------------------ canvas bake ----

/**
 * Draw one face feature. Coordinates are relative to the FACE BOX (w × h is
 * the box, origin at its top-left): ears sit above the head, blush on the
 * cheeks, mustache under the nose — anchored to the person, not the frame.
 * `m` is the box width.
 */
function drawFeature(
  ctx: CanvasRenderingContext2D,
  feature: SnapFaceFeature,
  w: number,
  h: number,
  m: number,
) {
  const cx = w / 2;
  ctx.save();
  ctx.lineCap = 'round';
  switch (feature) {
    case 'cat-ears': {
      const fill = 'rgba(60,40,50,0.82)';
      const inner = 'rgba(255,170,190,0.9)';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cx + side * m * 0.28, h * 0.3);
        ctx.lineTo(cx + side * m * 0.42, h * 0.02);
        ctx.lineTo(cx + side * m * 0.48, h * 0.34);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(cx + side * m * 0.34, h * 0.28);
        ctx.lineTo(cx + side * m * 0.42, h * 0.09);
        ctx.lineTo(cx + side * m * 0.44, h * 0.3);
        ctx.closePath();
        ctx.fillStyle = inner;
        ctx.fill();
      }
      break;
    }
    case 'bunny-ears': {
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(cx + side * m * 0.24, h * 0.18);
        ctx.rotate(side * 0.16);
        ctx.beginPath();
        ctx.ellipse(0, -m * 0.22, m * 0.08, m * 0.26, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(245,235,240,0.95)';
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(0, -m * 0.2, m * 0.04, m * 0.19, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,170,200,0.95)';
        ctx.fill();
        ctx.restore();
      }
      break;
    }
    case 'bear-ears': {
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(cx + side * m * 0.38, h * 0.16, m * 0.13, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(120,80,55,0.88)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(cx + side * m * 0.38, h * 0.16, m * 0.07, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(230,190,150,0.9)';
        ctx.fill();
      }
      break;
    }
    case 'dog-ears': {
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(cx + side * m * 0.42, h * 0.2);
        ctx.rotate(side * 0.35);
        ctx.beginPath();
        ctx.ellipse(0, m * 0.1, m * 0.1, m * 0.22, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(110,72,45,0.88)';
        ctx.fill();
        ctx.restore();
      }
      break;
    }
    case 'whiskers': {
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = Math.max(2, m * 0.008);
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i += 1) {
          ctx.beginPath();
          ctx.moveTo(cx + side * m * 0.14, h * 0.64 + i * m * 0.04);
          ctx.lineTo(cx + side * m * 0.46, h * 0.6 + i * m * 0.06);
          ctx.stroke();
        }
      }
      break;
    }
    case 'nose': {
      ctx.beginPath();
      ctx.moveTo(cx - m * 0.045, h * 0.58);
      ctx.lineTo(cx + m * 0.045, h * 0.58);
      ctx.lineTo(cx, h * 0.64);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,130,160,0.95)';
      ctx.fill();
      break;
    }
    case 'clown-nose': {
      const grad = ctx.createRadialGradient(cx - m * 0.025, h * 0.6 - m * 0.02, m * 0.01, cx, h * 0.62, m * 0.1);
      grad.addColorStop(0, '#ff8a8a');
      grad.addColorStop(1, '#d51f2f');
      ctx.beginPath();
      ctx.arc(cx, h * 0.62, m * 0.1, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
      break;
    }
    case 'blush': {
      for (const side of [-1, 1]) {
        const grad = ctx.createRadialGradient(
          cx + side * m * 0.3, h * 0.66, 0,
          cx + side * m * 0.3, h * 0.66, m * 0.16,
        );
        grad.addColorStop(0, 'rgba(255,120,150,0.55)');
        grad.addColorStop(1, 'rgba(255,120,150,0)');
        ctx.beginPath();
        ctx.ellipse(cx + side * m * 0.3, h * 0.66, m * 0.17, m * 0.1, 0, 0, Math.PI * 2);
        ctx.fillStyle = grad;
        ctx.fill();
      }
      break;
    }
    case 'halo': {
      ctx.beginPath();
      ctx.ellipse(cx, h * 0.02, m * 0.3, m * 0.07, 0, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,225,120,0.95)';
      ctx.lineWidth = Math.max(4, m * 0.03);
      ctx.shadowColor = 'rgba(255,220,100,0.9)';
      ctx.shadowBlur = m * 0.09;
      ctx.stroke();
      break;
    }
    case 'crown': {
      ctx.beginPath();
      ctx.moveTo(cx - m * 0.3, h * 0.14);
      ctx.lineTo(cx - m * 0.36, h * -0.02);
      ctx.lineTo(cx - m * 0.15, h * 0.06);
      ctx.lineTo(cx, h * -0.06);
      ctx.lineTo(cx + m * 0.15, h * 0.06);
      ctx.lineTo(cx + m * 0.36, h * -0.02);
      ctx.lineTo(cx + m * 0.3, h * 0.14);
      ctx.closePath();
      ctx.fillStyle = '#ffb020';
      ctx.fill();
      ctx.strokeStyle = '#C9A227';
      ctx.lineWidth = Math.max(2, m * 0.01);
      ctx.stroke();
      ctx.fillStyle = '#1d7aff';
      ctx.beginPath();
      ctx.arc(cx, h * 0.08, m * 0.025, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'veil': {
      const grad = ctx.createLinearGradient(0, h * 0.02, 0, h * 1.05);
      grad.addColorStop(0, 'rgba(255,255,255,0.55)');
      grad.addColorStop(1, 'rgba(255,255,255,0.05)');
      ctx.fillStyle = grad;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cx + side * m * 0.1, h * 0.1);
        ctx.quadraticCurveTo(cx + side * m * 0.56, h * 0.55, cx + side * m * 0.46, h * 1.08);
        ctx.lineTo(cx + side * m * 0.24, h * 1.04);
        ctx.quadraticCurveTo(cx + side * m * 0.28, h * 0.55, cx + side * m * 0.06, h * 0.14);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'mustache': {
      ctx.fillStyle = 'rgba(45,28,22,0.9)';
      const y = h * 0.7;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(cx + side * m * 0.09, y, m * 0.11, m * 0.05, side * 0.32, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(cx + side * m * 0.19, y + m * 0.035, m * 0.06, m * 0.028, side * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'wings': {
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i += 1) {
          ctx.beginPath();
          ctx.ellipse(
            cx + side * (m * 0.5 + i * m * 0.06),
            h * 0.6 + i * m * 0.08,
            m * 0.16 - i * m * 0.025,
            m * 0.06,
            side * (-0.5 + i * 0.25),
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      }
      break;
    }
    case 'hearts-eyes': {
      ctx.fillStyle = '#ff2d55';
      for (const side of [-1, 1]) {
        const x = cx + side * m * 0.17;
        const y = h * 0.5;
        const s = m * 0.065;
        ctx.beginPath();
        ctx.moveTo(x, y + s * 0.9);
        ctx.bezierCurveTo(x - s * 1.7, y - s * 0.3, x - s * 0.6, y - s * 1.5, x, y - s * 0.45);
        ctx.bezierCurveTo(x + s * 0.6, y - s * 1.5, x + s * 1.7, y - s * 0.3, x, y + s * 0.9);
        ctx.fill();
      }
      break;
    }
    case 'monocle': {
      ctx.strokeStyle = 'rgba(255,215,120,0.95)';
      ctx.lineWidth = Math.max(3, m * 0.016);
      ctx.beginPath();
      ctx.arc(cx + m * 0.17, h * 0.5, m * 0.13, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + m * 0.26, h * 0.58);
      ctx.quadraticCurveTo(cx + m * 0.34, h * 0.76, cx + m * 0.3, h * 0.86);
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

/**
 * Draw a (optionally mirrored) video frame with the colour grade baked in,
 * then paint the overlay features/stickers/caption on top.
 */
export function drawSnapVideoFrame(
  ctx: CanvasRenderingContext2D,
  video: CanvasImageSource,
  filterId: string | null | undefined,
  w: number,
  h: number,
  mirror = true,
) {
  const filter = getSnapFilter(filterId);
  ctx.save();
  if (mirror) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  ctx.filter = filter.css === 'none' ? 'none' : filter.css;
  ctx.drawImage(video, 0, 0, w, h);
  ctx.restore();
  drawSnapFilter(ctx, filterId, w, h);
}

/**
 * Draw the video frame + filter onto a 2D canvas. Used to bake photos and
 * canvas-recorded videos so the filter travels with the snap.
 */
export function drawSnapFilter(
  ctx: CanvasRenderingContext2D,
  filterId: string | null | undefined,
  w: number,
  h: number,
) {
  const filter = getSnapFilter(filterId);
  const m = Math.min(w, h);
  if (filter.css && filter.css !== 'none') {
    ctx.save();
    ctx.filter = filter.css;
    // The caller has already drawn the frame; re-applying CSS filters to the
    // existing pixels is not possible, so tint/vignette/overlays below handle
    // the look and the caller passes ctx.filter before drawImage.
    ctx.restore();
  }
  if (filter.tint) {
    const tint = filter.tint;
    if (tint.startsWith('linear-gradient')) {
      // Approximate the gradient with a diagonal gradient using parsed rgba stops.
      const stops = Array.from(tint.matchAll(/rgba?\([^)]+\)/g)).map((match) => match[0]);
      if (stops.length >= 2) {
        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, stops[0]);
        grad.addColorStop(1, stops[stops.length - 1]);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }
    } else {
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, w, h);
    }
  }
  if (filter.vignette) {
    const grad = ctx.createRadialGradient(w / 2, h / 2, m * 0.3, w / 2, h / 2, m * 0.78);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.38)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
  // Face box: features + beauty glow anchor to the person, not the frame.
  const box = DEFAULT_FACE_BOX;
  const fw = Math.max(1, w * box.w);
  const fh = Math.max(1, h * box.h);
  const fx = w * box.x;
  const fy = h * box.y;
  if (filter.beauty && filter.beauty > 0) {
    ctx.save();
    const glow = ctx.createRadialGradient(fx + fw / 2, fy + fh * 0.42, 0, fx + fw / 2, fy + fh * 0.42, Math.max(fw, fh) * 0.62);
    glow.addColorStop(0, `rgba(255,235,240,${(filter.beauty * 0.22).toFixed(3)})`);
    glow.addColorStop(1, 'rgba(255,235,240,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(fx - fw * 0.2, fy - fh * 0.15, fw * 1.4, fh * 1.25);
    ctx.restore();
  }
  ctx.save();
  ctx.translate(fx, fy);
  for (const feature of filter.features ?? []) drawFeature(ctx, feature, fw, fh, fw);
  ctx.restore();
  for (const sticker of filter.stickers ?? []) {
    ctx.save();
    ctx.globalAlpha = sticker.opacity ?? 1;
    ctx.translate((sticker.x / 100) * w, (sticker.y / 100) * h);
    ctx.rotate(((sticker.rotate ?? 0) * Math.PI) / 180);
    const size = sticker.size * m;
    ctx.font = `${size}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(sticker.glyph, 0, 0);
    ctx.restore();
  }
  if (filter.caption) {
    ctx.save();
    const fontSize = Math.max(18, m * 0.075);
    ctx.font = `700 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(3, fontSize * 0.14);
    ctx.strokeStyle = 'rgba(20,8,30,0.55)';
    ctx.fillStyle = filter.captionColor ?? '#ffffff';
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = fontSize * 0.25;
    const y = h * 0.88;
    ctx.strokeText(filter.caption, w / 2, y);
    ctx.fillText(filter.caption, w / 2, y);
    ctx.restore();
  }
}
