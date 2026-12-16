import type { EmoteType } from '@luminova/types';

export type AffectionMood = 'loving' | 'cute' | 'caring' | 'flirty' | 'bold' | 'shy' | 'laugh';

const MOOD_KEYWORDS: Record<AffectionMood, string[]> = {
  loving: ['love', 'heart', 'soulmate', 'forever', 'always', 'darling', 'sweetheart', 'beloved', 'together', 'miss you'],
  cute: ['cute', 'adorable', 'precious', 'cutie', 'baby', 'cuddly', 'hugs', 'snuggles', '🥺'],
  caring: ['care', 'support', 'feel better', 'comfort', 'worried', 'here for you', 'are you okay'],
  flirty: ['flirt', 'crush', 'dreamy', 'romantic', 'kiss', 'gorgeous', 'beautiful', 'handsome', 'wink', '😘'],
  bold: ['spicy', 'dare', 'passion', 'desire', 'yearning', '😏'],
  shy: ['shy', 'bashful', 'nervous', 'hehe', 'teehee', '🫣'],
  laugh: ['lol', 'haha', 'funny', 'joke', 'hilarious', 'laugh', 'lmao', 'rofl', '😂'],
};

export interface AffectionAnalysis {
  scores: Record<AffectionMood, number>;
  dominant: AffectionMood | null;
  total: number;
}

/** Keyword sentiment scoring for couple chat (no ML, fully deterministic). */
export function analyzeAffection(text: string): AffectionAnalysis {
  const lowered = text.toLowerCase();
  const scores = {} as Record<AffectionMood, number>;
  let dominant: AffectionMood | null = null;
  let total = 0;
  (Object.entries(MOOD_KEYWORDS) as Array<[AffectionMood, string[]]>).forEach(([mood, words]) => {
    const score = words.reduce((sum, word) => sum + (lowered.includes(word) ? 1 : 0), 0);
    scores[mood] = score;
    total += score;
    if (score > 0 && (dominant === null || score > scores[dominant])) dominant = mood;
  });
  return { scores, dominant, total };
}

const KEYWORD_EMOTES: Array<[RegExp, EmoteType]> = [
  [/kiss|mwah|😘|💋/, 'kiss'],
  [/hug|cuddle|snuggle|🤗/, 'hug'],
  [/love|heart|miss you|💗|❤️|😍/, 'love'],
  [/flirt|sexy|hot stuff|😉/, 'flirt'],
  [/smug|😏/, 'smug'],
  [/excited|can't wait|🤩/, 'excited'],
  [/cheer|let's go|go us|🙌/, 'cheer'],
  [/pout|hmph|not fair|😖/, 'pout'],
  [/dab|😎/, 'dab'],
  [/shy|embarrass|🙈/, 'shy'],
  [/cute|adorab|pretty|beautiful|handsome|gorgeous|🥺/, 'blush'],
  [/lol|haha|😂|🤣/, 'laugh'],
  [/good night|sleepy|sleep tight|😴/, 'sleep'],
  [/dance|💃/, 'dance'],
  [/angry|mad at you|😤/, 'angry'],
  [/hmm|thinking|🤔/, 'think'],
  [/yay|celebrat|🎉|woohoo/, 'celebrate'],
  [/wow|amazing|😮|omg/, 'surprise'],
];

/** Twitch-style keyword trigger: key words make the sender's avatar emote. */
export function keywordToEmote(text: string): EmoteType | null {
  const lowered = text.toLowerCase();
  for (const [pattern, emote] of KEYWORD_EMOTES) {
    if (pattern.test(lowered)) return emote;
  }
  return null;
}
