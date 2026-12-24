import type {
  AccessoryId,
  BlushStyle,
  BodyShape,
  BrowStyle,
  Character,
  EyeSize,
  EyeStyle,
  FaceShape,
  FacialHair,
  LashStyle,
  LipStyle,
  NoseStyle,
  OutfitPattern,
  PersonalityId,
  Presentation,
  StylePackId,
} from '@luminova/types';

/** Every option the avatar studio can offer, shared by the page and preview. */

export const SKIN_TONES = [
  '#FFE9DA',
  '#e3f0ff',
  '#FFD3B6',
  '#F7C6A3',
  '#F3C99B',
  '#E3AF7E',
  '#D69A68',
  '#C68B5B',
  '#A46B45',
  '#8F5A3A',
  '#7C4A2D',
  '#5A3420',
  '#4A2A18',
];

export const HAIR_COLORS = [
  '#0a2148',
  '#2B2F45',
  '#102c59',
  '#123468',
  '#6B4A3A',
  '#8A4B33',
  '#C98B4B',
  '#E8C77A',
  '#B23A48',
  '#7B5BA8',
  '#D9D4E0',
  '#E8A6C4',
  '#9ED1E8',
  '#9ADBB8',
  '#F2A65A',
  '#C9C9D4',
  '#5A3A78',
];

export const EYE_COLORS = [
  '#102c59', '#153463', '#3B6E8F', '#4E7A5A', '#7A5AA8', '#6B5A2E',
  '#6E7A86', '#0a2148', '#3FA7A0', '#C98B4B', '#8A4B33', '#5CA7E8',
];

export const ACCENTS = ['#ff2d55', '#1d7aff', '#3b82f6', '#7dd3fc', '#ffb020', '#FF8A50', '#A855F7', '#F472B6'];

export const OUTFIT_COLORS = [
  '#123468',
  '#2F3E6B',
  '#3E5B4A',
  '#6B3B2F',
  '#4A2F6B',
  '#8A2B3E',
  '#1E1E2A',
  '#E8DCCB',
  '#D94F70',
  '#2E7D8A',
  '#E8B84B',
  '#7C9A6D',
];

export const SHOE_COLORS = ['#0a2148', '#ffffff', '#ff2d55', '#8A2B3E', '#3E5B4A', '#C98B4B', '#ffb020'];

export const BODY_SHAPES: { id: BodyShape; label: string; emoji: string; hint: string }[] = [
  { id: 'chibi', label: 'Chibi', emoji: '🧸', hint: 'big head, tiny body' },
  { id: 'classic', label: 'Classic', emoji: '🧍', hint: 'balanced proportions' },
  { id: 'tall', label: 'Tall', emoji: '🦒', hint: 'small head, long body' },
];

export interface HairOption {
  id: string;
  label: string;
  visibleFor: Presentation[];
}

export const HAIR_OPTIONS: HairOption[] = [
  { id: 'long-wave', label: 'Long waves', visibleFor: ['feminine', 'neutral'] },
  { id: 'wavy-bob', label: 'Wavy bob', visibleFor: ['feminine', 'neutral'] },
  { id: 'bob', label: 'Bob', visibleFor: ['feminine', 'neutral'] },
  { id: 'ponytail', label: 'Ponytail', visibleFor: ['feminine', 'neutral'] },
  { id: 'twin-tails', label: 'Twin tails', visibleFor: ['feminine', 'neutral'] },
  { id: 'space-buns', label: 'Space buns', visibleFor: ['feminine', 'neutral'] },
  { id: 'braids', label: 'Braids', visibleFor: ['feminine', 'neutral'] },
  { id: 'bun', label: 'Top bun', visibleFor: ['feminine', 'neutral', 'masculine'] },
  { id: 'curly', label: 'Curly', visibleFor: ['feminine', 'neutral', 'masculine'] },
  { id: 'afro', label: 'Afro', visibleFor: ['feminine', 'neutral', 'masculine'] },
  { id: 'pixie', label: 'Pixie', visibleFor: ['feminine', 'neutral', 'masculine'] },
  { id: 'short', label: 'Short crop', visibleFor: ['masculine', 'neutral'] },
  { id: 'side-part', label: 'Side part', visibleFor: ['masculine', 'neutral'] },
  { id: 'slick-back', label: 'Slick back', visibleFor: ['masculine', 'neutral'] },
  { id: 'wolf-cut', label: 'Wolf cut', visibleFor: ['feminine', 'neutral', 'masculine'] },
];

/** Extra face/hair/body option catalogues used by the avatar studio. */
export const EYE_STYLES: { id: EyeStyle; label: string }[] = [
  { id: 'round', label: 'Round' },
  { id: 'almond', label: 'Almond' },
  { id: 'cat', label: 'Cat' },
  { id: 'sleepy', label: 'Sleepy' },
  { id: 'wide', label: 'Wide' },
];

export const EYE_SIZES: { id: EyeSize; label: string }[] = [
  { id: 'small', label: 'Small' },
  { id: 'medium', label: 'Medium' },
  { id: 'large', label: 'Large' },
];

export const LIP_STYLES: { id: LipStyle; label: string }[] = [
  { id: 'natural', label: 'Natural' },
  { id: 'soft', label: 'Soft' },
  { id: 'full', label: 'Full' },
  { id: 'gloss', label: 'Glossy' },
  { id: 'heart', label: 'Heart' },
  { id: 'smirk', label: 'Smirk' },
];

export const LIP_COLORS = [
  '#c42d4f', '#D95770', '#E86A82', '#C94F6D', '#A63A56', '#F08FA5',
  '#a51d3a', '#D98A7A', '#B25E6E', '#E8A0A8', '#7A2A42', '#FF9FB2',
];

export const BLUSH_STYLES: { id: BlushStyle; label: string; emoji: string }[] = [
  { id: 'soft', label: 'Soft', emoji: '🌸' },
  { id: 'none', label: 'None', emoji: '·' },
  { id: 'sunburn', label: 'Sun-kissed', emoji: '☀️' },
  { id: 'stripes', label: 'Blush lines', emoji: '〃' },
  { id: 'hearts', label: 'Heart cheeks', emoji: '💗' },
];

export const BLUSH_COLORS = ['#FF6F91', '#ff9db0', '#FFA3B5', '#F472B6', '#FF5C8A', '#ffc2ce', '#E85D8A', '#FF7A8A'];

export const NOSE_STYLES: { id: NoseStyle; label: string }[] = [
  { id: 'button', label: 'Button' },
  { id: 'soft', label: 'Soft' },
  { id: 'straight', label: 'Straight' },
  { id: 'tiny', label: 'Tiny' },
];

export const FACIAL_HAIR_STYLES: { id: FacialHair; label: string }[] = [
  { id: 'none', label: 'Clean' },
  { id: 'stubble', label: 'Stubble' },
  { id: 'mustache', label: 'Mustache' },
  { id: 'goatee', label: 'Goatee' },
  { id: 'beard', label: 'Beard' },
];

export const OUTFIT_PATTERNS: { id: OutfitPattern; label: string; emoji: string }[] = [
  { id: 'plain', label: 'Plain', emoji: '⬜' },
  { id: 'stripes', label: 'Stripes', emoji: '📏' },
  { id: 'hearts', label: 'Hearts', emoji: '💗' },
  { id: 'stars', label: 'Stars', emoji: '⭐' },
  { id: 'plaid', label: 'Plaid', emoji: '🧶' },
  { id: 'dots', label: 'Dots', emoji: '•' },
  { id: 'gradient', label: 'Ombré', emoji: '🌅' },
];

export const FACE_SHAPES: { id: FaceShape; label: string }[] = [
  { id: 'round', label: 'Round' },
  { id: 'oval', label: 'Oval' },
  { id: 'heart', label: 'Heart' },
  { id: 'square', label: 'Angular' },
];

export interface OutfitOption {
  id: string;
  label: string;
  emoji: string;
  visibleFor: Presentation[];
}

export const OUTFITS: OutfitOption[] = [
  { id: 'cozy-hoodie', label: 'Hoodie', emoji: '🧸', visibleFor: ['feminine', 'neutral', 'masculine'] },
  { id: 'sweater', label: 'Sweater', emoji: '🧶', visibleFor: ['feminine', 'neutral', 'masculine'] },
  { id: 'cardigan', label: 'Cardigan', emoji: '🪡', visibleFor: ['feminine', 'neutral', 'masculine'] },
  { id: 'dress', label: 'Dress', emoji: '👗', visibleFor: ['feminine'] },
  { id: 'shirt', label: 'Shirt', emoji: '👔', visibleFor: ['neutral', 'masculine'] },
  { id: 'boss-suit', label: 'Boss suit', emoji: '🎩', visibleFor: ['feminine', 'neutral', 'masculine'] },
  { id: 'jacket', label: 'Jacket', emoji: '🧥', visibleFor: ['feminine', 'neutral', 'masculine'] },
  { id: 'overalls', label: 'Overalls', emoji: '👖', visibleFor: ['feminine', 'neutral'] },
  { id: 'pajamas', label: 'Pajamas', emoji: '🌙', visibleFor: ['feminine', 'neutral', 'masculine'] },
  { id: 'sporty', label: 'Sporty', emoji: '⚡', visibleFor: ['feminine', 'neutral', 'masculine'] },
];

export const ACCESSORIES: { id: AccessoryId; label: string; emoji: string }[] = [
  { id: 'none', label: 'None', emoji: '·' },
  { id: 'glasses', label: 'Glasses', emoji: '👓' },
  { id: 'sunglasses', label: 'Shades', emoji: '🕶️' },
  { id: 'monocle', label: 'Monocle', emoji: '🧐' },
  { id: 'bow', label: 'Bow', emoji: '🎀' },
  { id: 'flower', label: 'Flower', emoji: '🌸' },
  { id: 'star-clip', label: 'Star clip', emoji: '⭐' },
  { id: 'headphones', label: 'Headphones', emoji: '🎧' },
  { id: 'cap', label: 'Cap', emoji: '🧢' },
  { id: 'beanie', label: 'Beanie', emoji: '🧶' },
  { id: 'beret', label: 'Beret', emoji: '🎨' },
  { id: 'bandana', label: 'Bandana', emoji: '🧣' },
  { id: 'crown', label: 'Crown', emoji: '👑' },
  { id: 'halo', label: 'Halo', emoji: '😇' },
  { id: 'horns', label: 'Devil horns', emoji: '😈' },
  { id: 'earrings', label: 'Earrings', emoji: '💎' },
  { id: 'tie', label: 'Tie', emoji: '👔' },
  { id: 'scarf', label: 'Scarf', emoji: '🧣' },
  { id: 'pacifier', label: 'Paci', emoji: '🍼' },
];

export const BROW_STYLES: { id: BrowStyle; label: string; emoji: string }[] = [
  { id: 'soft', label: 'Soft', emoji: '〰️' },
  { id: 'bold', label: 'Bold', emoji: '➖' },
  { id: 'arched', label: 'Arched', emoji: '⌒' },
  { id: 'straight', label: 'Straight', emoji: '━' },
];

export const LASH_STYLES: { id: LashStyle; label: string; emoji: string }[] = [
  { id: 'natural', label: 'Natural', emoji: 'ᵕ' },
  { id: 'glam', label: 'Glam', emoji: '⁂' },
  { id: 'cat', label: 'Cat eye', emoji: '≋' },
  { id: 'none', label: 'None', emoji: '·' },
];

export const PERSONALITIES: {
  id: PersonalityId;
  label: string;
  emoji: string;
  tagline: string;
}[] = [
  { id: 'sunny', label: 'Sunny', emoji: '☀️', tagline: 'Always the first to say good morning.' },
  { id: 'shy', label: 'Shy', emoji: '🫣', tagline: 'Blushes when you look too long.' },
  { id: 'sassy', label: 'Sassy', emoji: '🍓', tagline: 'Will roast you, then cuddle you.' },
  { id: 'dreamy', label: 'Dreamy', emoji: '✨', tagline: 'Collects constellations for you.' },
  { id: 'calm', label: 'Calm', emoji: '🌙', tagline: 'Your quiet place after a long day.' },
];

export const PRESENTATIONS: { id: Presentation; label: string; hint: string }[] = [
  { id: 'feminine', label: 'Feminine', hint: 'soft fits & flowy hair' },
  { id: 'neutral', label: 'Neutral', hint: 'the whole wardrobe' },
  { id: 'masculine', label: 'Masculine', hint: 'sharp fits & crops' },
];

export const STYLE_PACKS: { id: StylePackId; label: string }[] = [
  { id: 'cute', label: 'Cute' },
  { id: 'calm', label: 'Calm' },
  { id: 'playful', label: 'Playful' },
];

export function makeDefaultLook(presentation: Presentation, name = ''): Character {
  const base = {
    id: 'preview',
    userId: 'preview',
    name,
    stylePack: 'cute' as StylePackId,
    bodyShape: 'chibi' as BodyShape,
    shoeColor: '#0a2148',
  };

  if (presentation === 'masculine') {
    return {
      ...base,
      presentation,
      skinTone: '#E3AF7E',
      hairStyle: 'short',
      hairColor: '#0a2148',
      eyeColor: '#102c59',
      faceShape: 'square',
      outfit: 'shirt',
      outfitColor: '#2F3E6B',
      outfitPattern: 'plain',
      accessory: 'none',
      personality: 'sassy',
      accent: '#3b82f6',
      browStyle: 'bold',
      lashStyle: 'none',
      eyeStyle: 'almond',
      eyeSize: 'medium',
      lipStyle: 'natural',
      lipColor: '#B25E6E',
      blushStyle: 'soft',
      blushColor: '#ff9db0',
      noseStyle: 'straight',
      facialHair: 'none',
    };
  }

  if (presentation === 'neutral') {
    return {
      ...base,
      presentation,
      skinTone: '#F3C99B',
      hairStyle: 'bob',
      hairColor: '#102c59',
      eyeColor: '#3B6E8F',
      faceShape: 'oval',
      outfit: 'cozy-hoodie',
      outfitColor: '#4A2F6B',
      outfitPattern: 'stars',
      accessory: 'headphones',
      personality: 'calm',
      accent: '#1d7aff',
      browStyle: 'soft',
      lashStyle: 'natural',
      eyeStyle: 'almond',
      eyeSize: 'medium',
      lipStyle: 'soft',
      lipColor: '#C94F6D',
      blushStyle: 'soft',
      blushColor: '#ff9db0',
      noseStyle: 'button',
      facialHair: 'none',
    };
  }

  return {
    ...base,
    presentation,
    skinTone: '#e3f0ff',
    hairStyle: 'long-wave',
    hairColor: '#123468',
    eyeColor: '#153463',
    faceShape: 'heart',
    outfit: 'dress',
    outfitColor: '#123468',
    outfitPattern: 'hearts',
    accessory: 'bow',
    personality: 'sunny',
    accent: '#ff2d55',
    browStyle: 'soft',
    lashStyle: 'natural',
    eyeStyle: 'round',
    eyeSize: 'large',
    lipStyle: 'gloss',
    lipColor: '#D95770',
    blushStyle: 'soft',
    blushColor: '#FF6F91',
    noseStyle: 'button',
    facialHair: 'none',
  };
}

function sample<T>(list: T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}

export function randomLook(presentation: Presentation, name = ''): Character {
  const hairPool = HAIR_OPTIONS.filter((hair) => hair.visibleFor.includes(presentation));
  const outfitPool = OUTFITS.filter((outfit) => outfit.visibleFor.includes(presentation));
  return {
    id: 'preview',
    userId: 'preview',
    name,
    stylePack: sample(STYLE_PACKS).id,
    presentation,
    skinTone: sample(SKIN_TONES),
    hairStyle: sample(hairPool).id,
    hairColor: sample(HAIR_COLORS),
    eyeColor: sample(EYE_COLORS),
    faceShape: sample(FACE_SHAPES).id,
    outfit: sample(outfitPool).id,
    outfitColor: sample(OUTFIT_COLORS),
    outfitPattern: sample(OUTFIT_PATTERNS).id,
    accessory: sample(ACCESSORIES).id,
    personality: sample(PERSONALITIES).id,
    accent: sample(ACCENTS),
    bodyShape: sample(BODY_SHAPES).id,
    shoeColor: sample(SHOE_COLORS),
    browStyle: sample(BROW_STYLES).id,
    lashStyle: sample(LASH_STYLES).id,
    eyeStyle: sample(EYE_STYLES).id,
    eyeSize: sample(EYE_SIZES).id,
    lipStyle: sample(LIP_STYLES).id,
    lipColor: sample(LIP_COLORS),
    blushStyle: sample(BLUSH_STYLES).id,
    blushColor: sample(BLUSH_COLORS),
    noseStyle: sample(NOSE_STYLES).id,
    facialHair:
      presentation === 'feminine'
        ? 'none'
        : sample(['none', 'none', 'none', 'stubble', 'mustache', 'goatee', 'beard'] as FacialHair[]),
  };
}
