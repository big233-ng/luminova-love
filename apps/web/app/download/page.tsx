import type { Metadata } from 'next';
import Link from 'next/link';
import { GlassPanel } from '@luminova/ui';

export const metadata: Metadata = {
  title: 'Get the app - Luminova Love',
  description: 'Download the Luminova Love Android APK: calls, watch parties, movies, music, couple games and your shared avatar studio.',
};

const RELEASES_URL = 'https://github.com/big233-ng/luminova-love/releases/latest';
const DEFAULT_APK_PATH = '/luminova-love.apk';

export default function DownloadPage() {
  const apkUrl = process.env.NEXT_PUBLIC_ANDROID_DOWNLOAD_URL || DEFAULT_APK_PATH;

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-6 px-4 py-10 sm:px-6">
      <div>
        <p className="font-hand text-3xl text-white/70">take us everywhere ♡</p>
        <h1 className="mt-1 font-heading text-4xl font-semibold">Get the app</h1>
      </div>

      <GlassPanel padded>
        <h2 className="font-heading text-xl font-semibold">Android APK</h2>
        <p className="mt-2 text-sm text-white/65">
          The installable Android build is hosted right here on the Luminova Love site — no store account needed.
          Download the APK, allow installs from this source when Android asks, then open the app and sign in to your
          room.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <a className="btn-primary" href={apkUrl} download="luminova-love.apk">
            Download Luminova Love APK <span aria-hidden="true">↓</span>
          </a>
          <a
            className="btn-ghost"
            href={RELEASES_URL}
            target="_blank"
            rel="noreferrer"
          >
            GitHub releases ↗
          </a>
        </div>
        <ul className="mt-4 list-disc space-y-1 pl-5 text-xs text-white/50">
          <li>Camera, microphone and notification permissions are requested explicitly when you first use them.</li>
          <li>Upload movies from Files / Downloads, join watch parties and answer calls.</li>
          <li>Already signed in on the web? You can also use “Add to Home screen” for the same room.</li>
        </ul>
        <p className="mt-3 text-xs text-white/40">
          Operators can point installs at another APK by setting NEXT_PUBLIC_ANDROID_DOWNLOAD_URL.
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
