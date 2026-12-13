import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Luminova Love — closer, together',
  description: 'A shared world for long-distance couples: watch, chat, play and feel present together.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
