export const gradients = {
  romance: 'linear-gradient(135deg, #FF4D67 0%, #FF5CF0 52%, #6A1B9A 100%)',
  midnight: 'linear-gradient(160deg, #120B22 0%, #2A1246 48%, #0B0716 100%)',
  aurora: 'linear-gradient(135deg, #4DA6FF 0%, #7FFFD4 50%, #FF5CF0 100%)',
  sunset: 'linear-gradient(135deg, #FF8A50 0%, #FF4D67 55%, #6A1B9A 100%)',
  glass: 'linear-gradient(135deg, rgba(255,255,255,0.18), rgba(255,255,255,0.04))',
  button: 'linear-gradient(135deg, #FF4D67, #FF5CF0 55%, #8A2BE2)',
  shimmer: 'linear-gradient(100deg, transparent 20%, rgba(255,255,255,0.35) 50%, transparent 80%)',
} as const;

export type GradientName = keyof typeof gradients;
