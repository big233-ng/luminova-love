import type {
  AccessoryId,
  BodyShape,
  BrowStyle,
  Character,
  FaceShape,
  LashStyle,
  PersonalityId,
  Presentation,
  StylePackId,
} from '@luminova/types';

/** Every option the avatar studio can offer, shared by the page and preview. */

export const SKIN_TONES = [
  '#FFE9DA',
  '#FFE6D2',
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
  '#221621',
  '#2B2F45',
  '#3B2331',
  '#5B3148',
  '#6B4A3A',
  '#8A4B33',
  '#C98B4B',
  '#E8C77A',
  '#B23A48',
  '#7B5BA8',
  '#D9D4E0',
];

export const EYE_COLORS = ['#3E2A33', '#5B3646', '#3B6E8F', '#4E7A5A', '#7A5AA8', '#6B5A2E', '#6E7A86', '#2A1622'];

export const ACCENTS = ['#FF4D67', '#FF5CF0', '#4DA6FF', '#7FFFD4', '#FFD93D', '#FF8A50', '#A855F7', '#F472B6'];

export const OUTFIT_COLORS = [
  '#5A2A4A',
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

export const SHOE_COLORS = ['#2A1622', '#FFFFFF', '#FF4D67', '#8A2B3E', '#3E5B4A', '#C98B4B', '#FFD93D'];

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
  { id: 'bob', label: 'Bob', visibleFor: ['feminine', 'neutral'] },
  { id: 'ponytail', label: 'Ponytail', visibleFor: ['feminine', 'neutral'] },
  { id: 'braids', label: 'Braids', visibleFor: ['feminine', 'neutral'] },
  { id: 'bun', label: 'Top bun', visibleFor: ['feminine', 'neutral', 'masculine'] },
  { id: 'curly', label: 'Curly', visibleFor: ['feminine', 'neutral', 'masculine'] },
  { id: 'pixie', label: 'Pixie', visibleFor: ['feminine', 'neutral', 'masculine'] },
  { id: 'short', label: 'Short crop', visibleFor: ['masculine', 'neutral'] },
  { id: 'side-part', label: 'Side part', visibleFor: ['masculine', 'neutral'] },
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
  { id: 'dress', label: 'Dress', emoji: '👗', visibleFor: ['feminine'] },
  { id: 'shirt', label: 'Shirt', emoji: '👔', visibleFor: ['neutral', 'masculine'] },
  { id: 'boss-suit', label: 'Boss suit', emoji: '🎩', visibleFor: ['feminine', 'neutral', 'masculine'] },
];

export const ACCESSORIES: { id: AccessoryId; label: string; emoji: string }[] = [
  { id: 'none', label: 'None', emoji: '·' },
  { id: 'glasses', label: 'Glasses', emoji: '👓' },
  { id: 'sunglasses', label: 'Shades', emoji: '🕶️' },
  { id: 'bow', label: 'Bow', emoji: '🎀' },
  { id: 'flower', label: 'Flower', emoji: '🌸' },
  { id: 'headphones', label: 'Headphones', emoji: '🎧' },
  { id: 'cap', label: 'Cap', emoji: '🧢' },
  { id: 'beanie', label: 'Beanie', emoji: '🧶' },
  { id: 'crown', label: 'Crown', emoji: '👑' },
  { id: 'earrings', label: 'Earrings', emoji: '💎' },
  { id: 'tie', label: 'Tie', emoji: '👔' },
  { id: 'scarf', label: 'Scarf', emoji: '🧣' },
  { id: 'pacifier', label: 'Paci', emoji: '🍼' },
];

export const BROW_STYLES: { id: BrowStyle; label: string; emoji: string }[] = [
  { id: 'soft', label: 'Soft', emoji: '〰️' },
  { id: 'bold', label: 'Bold', emoji: '➖' },
  { id: 'arched', label: 'Arched', emoji: '⌒' },
];

export const LASH_STYLES: { id: LashStyle; label: string; emoji: string }[] = [
  { id: 'natural', label: 'Natural', emoji: 'ᵕ' },
  { id: 'glam', label: 'Glam', emoji: '⁂' },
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
    shoeColor: '#2A1622',
  };

  if (presentation === 'masculine') {
    return {
      ...base,
      presentation,
      skinTone: '#E3AF7E',
      hairStyle: 'short',
      hairColor: '#221621',
      eyeColor: '#3E2A33',
      faceShape: 'square',
      outfit: 'shirt',
      outfitColor: '#2F3E6B',
      accessory: 'none',
      personality: 'sassy',
      accent: '#4DA6FF',
    };
  }

  if (presentation === 'neutral') {
    return {
      ...base,
      presentation,
      skinTone: '#F3C99B',
      hairStyle: 'bob',
      hairColor: '#3B2331',
      eyeColor: '#3B6E8F',
      faceShape: 'oval',
      outfit: 'cozy-hoodie',
      outfitColor: '#4A2F6B',
      accessory: 'headphones',
      personality: 'calm',
      accent: '#FF5CF0',
    };
  }

  return {
    ...base,
    presentation,
    skinTone: '#FFE6D2',
    hairStyle: 'long-wave',
    hairColor: '#5B3148',
    eyeColor: '#5B3646',
    faceShape: 'heart',
    outfit: 'dress',
    outfitColor: '#5A2A4A',
    accessory: 'bow',
    personality: 'sunny',
    accent: '#FF4D67',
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
    accessory: sample(ACCESSORIES).id,
    personality: sample(PERSONALITIES).id,
    accent: sample(ACCENTS),
    bodyShape: sample(BODY_SHAPES).id,
    shoeColor: sample(SHOE_COLORS),
  };
}
