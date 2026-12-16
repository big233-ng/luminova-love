import { analyzeAffection, keywordToEmote } from '@luminova/engines';
import type { AffectionMood } from '@luminova/engines';
import type { EmoteType, InteractionAction } from '@luminova/types';

export type ChatMood = AffectionMood;

export { keywordToEmote };
export const keywordEmote = keywordToEmote;

export function classifyMood(text: string): ChatMood | 'neutral' {
  const analysis = analyzeAffection(text);
  return analysis.dominant ?? 'neutral';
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

export function moodEmoji(mood: ChatMood | 'neutral'): string {
  const icons: Record<ChatMood, string> = {
    loving: '❤️', cute: '🧸', caring: '🤍', flirty: '💋', bold: '🔥', shy: '🥺', laugh: '😂',
  };
  return mood === 'neutral' ? '' : icons[mood];
}
