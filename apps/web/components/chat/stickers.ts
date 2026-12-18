/**
 * Built-in sticker packs for the couple chat.
 *
 * A sticker message is sent as `sticker:<pack>:<id>` inside the normal text
 * payload (so it stays E2EE like everything else). Older sticker messages that
 * are just an emoji still render as a big emoji.
 */

export interface Sticker {
  id: string;
  emoji: string;
  label: string;
}

export interface StickerPack {
  id: string;
  name: string;
  cover: string;
  stickers: Sticker[];
}

export const STICKER_PACKS: StickerPack[] = [
  {
    id: 'love',
    name: 'Love',
    cover: '❤️',
    stickers: [
      { id: 'heart', emoji: '❤️', label: 'love' },
      { id: 'pink-heart', emoji: '🩷', label: 'pink love' },
      { id: 'sparkle-heart', emoji: '💖', label: 'sparkling love' },
      { id: 'arrow-heart', emoji: '💘', label: 'cupid' },
      { id: 'growing-heart', emoji: '💗', label: 'growing love' },
      { id: 'flame-heart', emoji: '❤️‍🔥', label: 'burning love' },
      { id: 'gift-heart', emoji: '💝', label: 'love gift' },
      { id: 'love-letter', emoji: '💌', label: 'love letter' },
      { id: 'kiss', emoji: '💋', label: 'kiss' },
      { id: 'ring', emoji: '💍', label: 'forever' },
    ],
  },
  {
    id: 'cuddles',
    name: 'Cuddles',
    cover: '🤗',
    stickers: [
      { id: 'hug', emoji: '🤗', label: 'hug' },
      { id: 'hugging', emoji: '🫂', label: 'hugging you' },
      { id: 'kiss-face', emoji: '😘', label: 'kiss' },
      { id: 'heart-eyes', emoji: '😍', label: 'heart eyes' },
      { id: 'smitten', emoji: '🥰', label: 'smitten' },
      { id: 'shy-kiss', emoji: '😚', label: 'shy kiss' },
      { id: 'hand-hold', emoji: '🫶', label: 'hand in hand' },
      { id: 'sleepy', emoji: '😴', label: 'sleepy' },
    ],
  },
  {
    id: 'moods',
    name: 'Moods',
    cover: '🥺',
    stickers: [
      { id: 'laugh', emoji: '😂', label: 'laughing' },
      { id: 'pleading', emoji: '🥺', label: 'pleading' },
      { id: 'cry', emoji: '😭', label: 'crying' },
      { id: 'sweat', emoji: '😅', label: 'oops' },
      { id: 'grumpy', emoji: '😤', label: 'grumpy' },
      { id: 'shy', emoji: '🙈', label: 'shy' },
      { id: 'smirk', emoji: '😏', label: 'smirk' },
      { id: 'mind-blown', emoji: '🤯', label: 'mind blown' },
    ],
  },
  {
    id: 'cuties',
    name: 'Cuties',
    cover: '🐻',
    stickers: [
      { id: 'bear', emoji: '🐻', label: 'bear hug' },
      { id: 'bunny', emoji: '🐰', label: 'bunny' },
      { id: 'cat', emoji: '🐱', label: 'kitty' },
      { id: 'puppy', emoji: '🐶', label: 'puppy' },
      { id: 'fox', emoji: '🦊', label: 'fox' },
      { id: 'panda', emoji: '🐼', label: 'panda' },
      { id: 'unicorn', emoji: '🦄', label: 'unicorn' },
      { id: 'blossom', emoji: '🌸', label: 'blossom' },
    ],
  },
  {
    id: 'hype',
    name: 'Hype',
    cover: '🔥',
    stickers: [
      { id: 'fire', emoji: '🔥', label: 'fire' },
      { id: 'sparkles', emoji: '✨', label: 'sparkles' },
      { id: 'hundred', emoji: '💯', label: '100' },
      { id: 'party', emoji: '🎉', label: 'party' },
      { id: 'crown', emoji: '👑', label: 'royal' },
      { id: 'star', emoji: '🌟', label: 'star' },
      { id: 'clap', emoji: '👏', label: 'applause' },
      { id: 'muscle', emoji: '💪', label: 'strong' },
    ],
  },
];

const STICKER_INDEX = new Map<string, Sticker & { pack: StickerPack }>();
for (const pack of STICKER_PACKS) {
  for (const sticker of pack.stickers) {
    STICKER_INDEX.set(`${pack.id}:${sticker.id}`, { ...sticker, pack });
  }
}

/** Encodes a sticker for the wire: `sticker:<pack>:<id>`. */
export function encodeSticker(packId: string, stickerId: string): string {
  return `sticker:${packId}:${stickerId}`;
}

export interface ResolvedSticker {
  emoji: string;
  label: string;
  packName?: string;
}

/**
 * Resolves the text of a `sticker` chat message. Accepts encoded stickers,
 * raw emoji (legacy / MovieStage stickers) and any short text.
 */
export function resolveSticker(text: string): ResolvedSticker | null {
  if (!text) return null;
  if (text.startsWith('sticker:')) {
    const [, packId, stickerId] = text.split(':');
    const found = STICKER_INDEX.get(`${packId}:${stickerId}`);
    if (!found) return null;
    return { emoji: found.emoji, label: found.label, packName: found.pack.name };
  }
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 16) return null;
  return { emoji: trimmed, label: trimmed };
}
