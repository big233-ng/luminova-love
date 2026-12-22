export const CONTACT = process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? 'hello@luminova.love';

export type LegalSection = { id: string; title: string; body: string[] };

export const PRIVACY_SECTIONS: LegalSection[] = [
  {
    id: 'what-we-keep',
    title: 'What we keep',
    body: [
      'Your display name, the name and code of each space you create, and the character you design. These sync so both partners see the same room.',
      'Shared state inside a room: moods and emotes, drawings, game boards, the watch queue, timeline entries and a short presence heartbeat that tells your partner you are online.',
      'If you enable notifications, a push subscription for that browser. We store the endpoint only, and call/message pushes arrive with the encrypted body redacted.',
    ],
  },
  {
    id: 'encryption',
    title: 'Messages are end-to-end encrypted',
    body: [
      'A room key is generated inside your browser when a space is created. It travels in the invite link fragment (the part after #), which browsers never send to a server, and it is saved in this browser\u2019s storage per room.',
      'Everything you type is encrypted with AES-GCM before it leaves your device. The server stores ciphertext (prefixed e2ee1.) and cannot read your conversation, your journal or your drawings\u2019 captions.',
      'That privacy has one honest trade-off: if both of you lose the invite link, and browser storage is cleared, the old history cannot be recovered by us or by anyone else. Secrets are not stored anywhere we can reach.',
    ],
  },
  {
    id: 'linked-accounts',
    title: 'Linked Google and Spotify accounts',
    body: [
      'Linking is optional. If you connect Google/YouTube or Spotify, we request read-only access (YouTube: your liked videos and playlists; Spotify: your top and recently played tracks) only to copy the items you choose into your shared shelf.',
      'OAuth tokens are kept in an encrypted, httpOnly cookie on your own device. They are never shown to the page, never sent to your partner and never stored in the room database. You can unlink at any time from the shelf, which deletes the cookie.',
      'We never sell this data, never use it for advertising or profiling, and never share it with third parties. Luminova\u2019s use of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements.',
    ],
  },
  {
    id: 'media',
    title: 'Films, music and other media',
    body: [
      'Luminova does not host, mirror or re-stream films, series or music. Playback uses official embed players and public or openly licensed sources: YouTube and YouTube Music embeds, Internet Archive and Wikimedia Commons public-domain or Creative Commons items, and public catalogue metadata from AniList, Kitsu, TVMaze and Wikidata.',
      'Each provider\u2019s own player and terms apply while you watch or listen, including its ads, region rules and account requirements. If a title is unavailable in your region or has been taken down, the player tells you instead of showing a broken frame.',
      'When you screen-share a call, the shared window stays on your devices through WebRTC. Audio and video are peer-to-peer wherever the network allows it; a relay is used only when a direct path cannot be found.',
    ],
  },
  {
    id: 'notifications',
    title: 'Notifications',
    body: [
      'Notifications are opt-in and per browser. You can turn them off in the header of your room, or in your browser\u2019s site settings, at any time. The switch shows blocked when the browser has denied permission, so you are never left guessing.',
    ],
  },
  {
    id: 'storage',
    title: 'Cookies and local storage',
    body: [
      'We do not run advertising trackers or third-party analytics. The app stores your session, saved spaces, room keys and player preferences in local storage so a refresh does not lose your place, and a small service worker caches the app shell for offline-friendly loading.',
      'Clearing site data removes those keys from this browser. Because the room key lives there, clearing it also means this browser can no longer decrypt that room until it is given the invite link again.',
    ],
  },
  {
    id: 'controls',
    title: 'Your controls',
    body: [
      'You can leave a space, remove a saved space from the home page, unlink a Google or Spotify account, and clear site data at any time. Leaving frees your seat immediately for your partner.',
      'To ask for deletion of room records or a push subscription, write to the contact address below from the email you used. We remove what we can identify without ever needing to read your encrypted messages.',
    ],
  },
  {
    id: 'changes',
    title: 'Changes and contact',
    body: [
      'If these practices change in a way that matters, the update appears here with a new date and, for material changes, a note inside the app.',
      `Questions, deletion requests or a security report: ${CONTACT}. We read every message.`,
    ],
  },
];

export const TERMS_SECTIONS: LegalSection[] = [
  {
    id: 'who-can-use',
    title: 'Who can use Luminova',
    body: [
      'Luminova is a shared space for couples. You must be old enough to consent to online services in your country, and at least 16 everywhere. By creating or joining a room you confirm that.',
      'A room is protected by its invite link. Treat it like a house key: anyone holding the link can enter, and you are responsible for who you share it with.',
    ],
  },
  {
    id: 'your-content',
    title: 'Your content',
    body: [
      'Everything you write, draw or design is yours. Messages are encrypted on your device before they are stored, and we cannot read them.',
      'You give us only the permission needed to store and deliver your content to the other person in the room. We do not use it for advertising, profiling or training.',
    ],
  },
  {
    id: 'acceptable-use',
    title: 'Acceptable use',
    body: [
      'Do not use a room to harass, threaten, impersonate, or share someone else\u2019s private material without consent, and do not attempt to break, overload or reverse the service\u2019s security.',
      'We may suspend a room that violates these rules or the law. Rooms are private by design, but a person you invite can always screenshot their own screen - share accordingly.',
    ],
  },
  {
    id: 'third-party',
    title: 'Third-party media and accounts',
    body: [
      'Films, series and music play through official embeds (YouTube, YouTube Music, Spotify, Internet Archive, Wikimedia Commons and others). Those services have their own terms and privacy policies, and availability can change without notice.',
      'Optional account linking uses read-only access and can be revoked at any time from the shelf or from the provider\u2019s own settings.',
    ],
  },
  {
    id: 'availability',
    title: 'Availability and changes',
    body: [
      'The service is provided as-is while it keeps evolving: features may change, pause or be removed, and no uptime guarantee is given. Keep a copy of anything you cannot bear to lose.',
      'We may update these terms; the current version always lives on this page with its date. Continuing to use Luminova after a change means you accept it.',
    ],
  },
  {
    id: 'liability',
    title: 'Liability',
    body: [
      'To the extent permitted by law, Luminova is not liable for indirect or consequential damages, or for content that users or third-party players make available. Nothing here limits rights you have under mandatory law.',
    ],
  },
  {
    id: 'contact',
    title: 'Contact',
    body: [
      `Questions about these terms, a deletion request or a security report: ${CONTACT}.`,
    ],
  },
];
