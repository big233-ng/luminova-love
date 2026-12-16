import type { Metadata } from 'next';
import Link from 'next/link';
import { GlassPanel } from '@luminova/ui';

export const metadata: Metadata = {
  title: 'Get the app - Luminova Love',
  description: 'Install Luminova Love on Android: progressive web app today, packaged APK from published releases.',
};

const RELEASES_URL = 'https://github.com/big233-ng/luminova-love/releases/latest';

export default function DownloadPage() {
  const apkUrl = process.env.NEXT_PUBLIC_ANDROID_DOWNLOAD_URL || RELEASES_URL;

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-6 px-4 py-10 sm:px-6">
      <div>
        <p className="font-hand text-3xl text-white/70">take us everywhere ♡</p>
        <h1 className="mt-1 font-heading text-4xl font-semibold">Get the app</h1>
      </div>

      <GlassPanel padded>
        <h2 className="font-heading text-xl font-semibold">Android</h2>
        <p className="mt-2 text-sm text-white/65">
          Every published build attaches a sideloadable APK to the project&apos;s GitHub release.
          Download it, allow installs from this source when Android asks, and sign in with your room.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <a className="btn-primary" href={apkUrl} download>
            Download the APK <span aria-hidden="true">↓</span>
          </a>
          <a
            className="btn-ghost"
            href={RELEASES_URL}
            target="_blank"
            rel="noreferrer"
          >
            Browse all releases
          </a>
        </div>
        <p className="mt-3 text-xs text-white/40">
          Operators can point installs at a self-hosted APK by setting
          NEXT_PUBLIC_ANDROID_DOWNLOAD_URL; until then this button opens the latest release.
        </p>
      </GlassPanel>

      <GlassPanel padded>
        <h2 className="font-heading text-xl font-semibold">Install as an app today (PWA)</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-white/65">
          <li>Open the Luminova Love site in Chrome on your Android phone.</li>
          <li>Tap the browser menu and choose <strong>Add to Home screen</strong>.</li>
          <li>Launch it from your home screen — it runs full-screen with offline shell and push notifications.</li>
        </ol>
        <p className="mt-2 text-xs text-white/40">
          Notifications for messages, reactions, emotes, calls and queue additions arrive even when the app is closed.
        </p>
      </GlassPanel>

      <Link className="btn-ghost w-fit" href="/">← Back to our space</Link>
    </main>
  );
}
