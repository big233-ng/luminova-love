import type { Config } from 'tailwindcss';

/**
 * Luminova palette: vibrant royal-blue night, crisp white type/surfaces and a
 * vivid red heartbeat. Legacy `pink` / `fuchsia` / `violet` / `purple` keys are
 * intentionally remapped onto the blue family so every existing panel inherits
 * the new theme without changing behaviour.
 */
const blue = {
  50: '#eff6ff',
  100: '#dbeafe',
  200: '#bfdbfe',
  300: '#93c5fd',
  400: '#60a5fa',
  500: '#3b82f6',
  600: '#2563eb',
  700: '#1d4ed8',
  800: '#1e40af',
  900: '#1e3a8a',
  950: '#172554',
};

const red = {
  50: '#fff1f3',
  100: '#ffe0e6',
  200: '#ffc5d0',
  300: '#ff9db0',
  400: '#ff5c7a',
  500: '#ff2d55',
  600: '#e11d48',
  700: '#be123c',
  800: '#9f1239',
  900: '#881337',
  950: '#4c0519',
};

const config: Config = {
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    '../../packages/ui/src/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        love: '#FF2D55',
        rose: blue,
        pink: blue,
        fuchsia: blue,
        violet: blue,
        purple: blue,
        mint: '#38BDF8',
        ink: '#04122B',
        royal: '#0B2A63',
        electric: '#1D7AFF',
      },
      fontFamily: {
        heading: ['Poppins', 'Inter', 'sans-serif'],
        body: ['Inter', 'sans-serif'],
        hand: ['Caveat', 'cursive'],
      },
      keyframes: {
        float: {
          '0%': { transform: 'translateY(0)', opacity: '0.8' },
          '100%': { transform: 'translateY(-60px)', opacity: '0' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        'float-slow': {
          '0%, 100%': { transform: 'translateY(0) rotate(-1deg)' },
          '50%': { transform: 'translateY(-8px) rotate(1deg)' },
        },
      },
      animation: {
        float: 'float 6s linear infinite',
        shimmer: 'shimmer 3s linear infinite',
        'float-slow': 'float-slow 7s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};

export default config;
