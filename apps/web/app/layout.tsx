import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ServiceWorker } from '@/components/ServiceWorker';
import { InstallPrompt } from '@/components/InstallPrompt';
import { DeviceProfile } from '@/components/DeviceProfile';
import { Ambience } from '@/components/Ambience';

export const metadata: Metadata = {
  title: 'Luminova Love - closer, together',
  description: 'A shared world for long-distance couples: watch, chat, play and feel present together.',
  applicationName: 'Luminova Love',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Luminova',
    statusBarStyle: 'black-translucent',
  },
  formatDetection: { telephone: false },
  // Google Search Console proof-of-ownership for the OAuth consent screen.
  // Set GOOGLE_SITE_VERIFICATION on the host (Render) to the token Search
  // Console shows for the "HTML tag" method, then redeploy and press Verify.
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION,
  },
};

export const viewport: Viewport = {
  themeColor: '#FF4D67',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Ambience />
        <DeviceProfile />
        {children}
        <ServiceWorker />
        <InstallPrompt />
      </body>
    </html>
  );
}
