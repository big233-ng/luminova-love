import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Privacy & terms - Luminova Love',
  description: 'How Luminova keeps your room private: end-to-end encrypted messages, device-held keys, official media embeds and the data you control.',
};

const CONTACT = process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? 'hello@luminova.love';

const SECTIONS: { title: string; body: string[] }[] = [
  {
    title: 'What we keep',
    body: [
      'Your display name, the name and code of each space you create, and the character you design. These sync so both partners see the same room.',
      'Shared state inside a room: moods and emotes, drawings, game boards, the watch queue, timeline entries and a short presence heartbeat that tells your partner you are online.',
      'If you enable notifications, a push subscription for that browser. We store the endpoint only, and call/message pushes arrive with the encrypted body redacted.',
    ],
  },
  {
    title: 'Messages are end-to-end encrypted',
    body: [
      'A room key is generated inside your browser when a space is created. It travels in the invite link fragment (the part after #), which browsers never send to a server, and it is saved in this browser\u2019s storage per room.',
      'Everything you type is encrypted with AES-GCM before it leaves your device. The server stores ciphertext (prefixed e2ee1.) and cannot read your conversation, your journal or your drawings\u2019 captions.',
      'That privacy has one honest trade-off: if both of you lose the invite link, and the browser storage is cleared, the old history cannot be recovered by us or by anyone else. Secrets are not stored anywhere we can reach.',
    ],
  },
  {
    title: 'Films, music and other media',
    body: [
      'Luminova does not host, mirror or re-stream films, series or music. Playback uses official embed players and public or openly licensed sources: YouTube and YouTube Music embeds, Internet Archive and Wikimedia Commons public-domain or Creative Commons items, and public catalogue metadata from AniList, Kitsu, TVMaze and Wikidata.',
      'Each provider\u2019s own player and terms apply while you watch or listen, including its ads, region rules and account requirements. If a title is unavailable in your region or has been taken down, the player tells you instead of showing a broken frame.',
      'When you screen-share a call, the shared window stays on your devices through WebRTC. Audio and video are peer-to-peer wherever the network allows it; a relay is used only when a direct path cannot be found.',
    ],
  },
  {
    title: 'Notifications',
    body: [
      'Notifications are opt-in and per browser. You can turn them off in the header of your room, or in your browser\u2019s site settings, at any time. The switch shows blocked when the browser has denied permission, so you are never left guessing.',
    ],
  },
  {
    title: 'Cookies and local storage',
    body: [
      'We do not run advertising trackers or third-party analytics. The app stores your session, saved spaces, room keys and player preferences in local storage so a refresh does not lose your place, and a small service worker caches the app shell for offline-friendly loading.',
      'Clearing site data removes those keys from this browser. Because the room key lives there, clearing it also means this browser can no longer decrypt that room until it is given the invite link again.',
    ],
  },
  {
    title: 'Your controls',
    body: [
      'You can leave a space, remove a saved space from the home page, and clear site data at any time. Leaving frees your seat immediately for your partner.',
      'To ask for deletion of room records or a push subscription, write to the contact address below from the email you used. We remove what we can identify without ever needing to read your encrypted messages.',
    ],
  },
  {
    title: 'A safe place for two',
    body: [
      'Luminova is built for couples. You must be old enough to consent to online services in your country, and at least 16 everywhere. Do not use a room to harass, impersonate or share someone else\u2019s private material.',
      'Rooms are private by design, but a person you invite can always screenshot what is on their own screen. Share the invite link the way you would share a house key.',
    ],
  },
  {
    title: 'Changes and contact',
    body: [
      'If these practices change in a way that matters, the update appears here with a new date and, for material changes, a note inside the app.',
      `Questions, deletion requests or a security report: ${CONTACT}. We read every message.`,
    ],
  },
];

export default function LegalPage() {
  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-5 py-10 sm:px-8">
      <Link
        href="/"
        className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-4 py-2 text-sm text-white/80 transition hover:bg-white/10"
      >
        <span aria-hidden="true">&larr;</span> Back to Luminova
      </Link>

      <header className="mt-8">
        <p className="font-hand text-2xl text-rose-200/80">the fine print, softly</p>
        <h1 className="mt-1 font-heading text-4xl font-semibold sm:text-5xl">Privacy &amp; terms</h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-white/60">
          Plain-language notes on what a room remembers, what stays encrypted on your own device, and where the
          films and songs actually come from. Last updated December 2026.
        </p>
        <div className="mt-5 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full border border-emerald-300/25 bg-emerald-300/10 px-3 py-1 text-emerald-100/90">
            End-to-end encrypted messages
          </span>
          <span className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-white/70">No ad trackers</span>
          <span className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-white/70">Official media embeds only</span>
        </div>
      </header>

      <div className="mt-8 space-y-4">
        {SECTIONS.map((section) => (
          <section key={section.title} className="rounded-3xl border border-white/10 bg-white/[0.045] p-5 sm:p-6">
            <h2 className="font-heading text-lg font-semibold text-white">{section.title}</h2>
            {section.body.map((paragraph) => (
              <p key={paragraph.slice(0, 40)} className="mt-2.5 text-sm leading-relaxed text-white/65">
                {paragraph}
              </p>
            ))}
          </section>
        ))}
      </div>

      <div className="mt-8 flex flex-col items-start gap-3 rounded-3xl border border-rose-300/20 bg-rose-400/[0.07] p-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-white/70">
          Want the short version? Your words are yours, the key stays with you, and we never host the movies.
        </p>
        <Link
          href="/"
          className="rounded-full bg-gradient-to-r from-rose-500 to-fuchsia-500 px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110"
        >
          Back to our space
        </Link>
      </div>
    </main>
  );
}
