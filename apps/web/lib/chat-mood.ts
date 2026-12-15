import type { EmoteType, InteractionAction } from '@luminova/types';

export type ChatMood = 'loving' | 'cute' | 'caring' | 'flirty' | 'bold' | 'shy' | 'laugh';

const KEYWORDS: Record<ChatMood, string[]> = {
  loving: ['love', 'heart', 'soulmate', 'forever', 'always', 'darling', 'sweetheart', 'beloved', 'together'],
  cute: ['cute', 'adorable', 'precious', 'cutie', 'baby', 'cuddly', 'hugs', 'snuggles'],
  caring: ['care', 'support', 'feel better', 'comfort', 'worried', 'here for you'],
  flirty: ['flirt', 'crush', 'dreamy', 'romantic', 'kiss', 'gorgeous', 'beautiful', 'wink'],
  bold: ['spicy', 'dare', 'passion', 'miss you', 'desire', 'yearning'],
  shy: ['shy', 'bashful', 'nervous', 'hehe', 'teehee'],
  laugh: ['lol', 'haha', 'funny', 'joke', 'hilarious', 'laugh', 'lmao', 'rofl'],
};

export function classifyMood(text: string): ChatMood | 'neutral' {
  const lowered = text.toLowerCase();
  let best: ChatMood | null = null;
  let bestScore = 0;
  (Object.entries(KEYWORDS) as [ChatMood, string[]][]).forEach(([mood, words]) => {
    const score = words.reduce((sum, word) => sum + (lowered.includes(word) ? 1 : 0), 0);
    if (score > bestScore) { bestScore = score; best = mood; }
  });
  return best && bestScore > 0 ? best : 'neutral';
}

export function moodToAction(mood: ChatMood | 'neutral'): InteractionAction {
  const map: Partial<Record<ChatMood, InteractionAction>> = {
    loving: 'HEART_EMOJI', cute: 'SHY_STICKER', caring: 'HEART_EMOJI',
    flirty: 'HEART_EMOJI', bold: 'CUDDLE', shy: 'SHY_STICKER', laugh: 'LAUGH_EMOJI',
  };
  return mood === 'neutral' ? 'TAP' : map[mood] ?? 'TAP';
}

export function moodToEmote(mood: ChatMood | 'neutral'): EmoteType | null {
  const map: Partial<Record<ChatMood, EmoteType>> = {
    loving: 'kiss', cute: 'blush', caring: 'blush', flirty: 'kiss',
    bold: 'dance', shy: 'blush', laugh: 'laugh',
  };
  return mood === 'neutral' ? null : map[mood] ?? null;
}

const KEYWORD_EMOTES: Array<[RegExp, EmoteType]> = [
  [/kiss|mwah|😘|💋/, 'kiss'],
  [/hug|cuddle|snuggle|🤗/, 'hug'],
  [/love|heart|miss you|💗|❤️|😍/, 'love'],
  [/flirt|sexy|hot stuff|😉|😘/, 'flirt'],
  [/smug|😏/, 'smug'],
  [/excited|can't wait|🤩/, 'excited'],
  [/cute|adorab|pretty|beautiful|handsome|gorgeous|🥺/, 'blush'],
  [/lol|haha|😂|🤣/, 'laugh'],
  [/good night|sleepy|sleep tight|😴/, 'sleep'],
  [/dance|💃/, 'dance'],
  [/angry|mad at you|😤/, 'angry'],
  [/hmm|thinking|🤔/, 'think'],
  [/yay|celebrat|🎉|woohoo/, 'celebrate'],
  [/wow|amazing|😮|omg/, 'surprise'],
];

/** Twitch-style keyword trigger: key words make the sender's avatar pop and emote. */
export function keywordEmote(text: string): EmoteType | null {
  const lowered = text.toLowerCase();
  for (const [pattern, emote] of KEYWORD_EMOTES) {
    if (pattern.test(lowered)) return emote;
  }
  return null;
}

export function moodEmoji(mood: ChatMood | 'neutral'): string {
  const icons: Record<ChatMood, string> = {
    loving: '❤️', cute: '🧸', caring: '🤍', flirty: '💋', bold: '🔥', shy: '🥺', laugh: '😂',
  };
  return mood === 'neutral' ? '' : icons[mood];
}
