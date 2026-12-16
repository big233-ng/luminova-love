import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Luminova Love',
    short_name: 'Luminova',
    description: 'A shared room for long-distance couples: watch, chat, play and feel present together.',
    start_url: '/',
    display: 'standalone',
    background_color: '#140B1E',
    theme_color: '#FF4D67',
    orientation: 'portrait-primary',
    categories: ['social', 'entertainment', 'lifestyle'],
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'maskable',
      },
    ],
  };
}
