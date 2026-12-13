/**
 * Luminova Love UI — fusion palette.
 * Romantic warmth + neon playfulness + luxury depth + minimal clarity.
 */
export const colors = {
  love: '#FF4D67',
  neonRose: '#FF5CF0',
  royalPurple: '#6A1B9A',
  crystal: '#FFFFFF',
  cyberBlue: '#4DA6FF',
  auroraMint: '#7FFFD4',
  sunset: '#FF8A50',
  ink: '#14101C',
  inkSoft: '#1E1A2B',
  glass: 'rgba(255,255,255,0.14)',
  glassStrong: 'rgba(255,255,255,0.24)',
  glassBorder: 'rgba(255,255,255,0.22)',
  shadow: 'rgba(8,4,20,0.55)',
  text: '#FFF6FA',
  textMuted: 'rgba(255,246,250,0.62)',
  success: '#7FFFD4',
  warning: '#FFD93D',
  danger: '#FF6B6B',
} as const;

export type ColorName = keyof typeof colors;

/** Emotion colours used by characters and the shared world. */
export const emotionColors = {
  love: '#FF4D67',
  happy: '#FFD93D',
  shy: '#FF8FAB',
  calm: '#A3D8F4',
  excited: '#FF5CF0',
  longing: '#7B2CBF',
  playful: '#FFB3C6',
  neutral: '#E7DFF2',
} as const;

export type EmotionName = keyof typeof emotionColors;

/** Mood palette (explicit user selection only — never inferred). */
export const moodColors = {
  happy: '#FFD93D',
  sad: '#4D7EA8',
  stressed: '#FF6B6B',
  excited: '#FF3CAC',
  tired: '#A0AEC0',
  romantic: '#FF4D6D',
  playful: '#7B2CBF',
  neutral: '#CBD5E0',
} as const;
