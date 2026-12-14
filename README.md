# 💗 Luminova Love

A real, runnable platform that helps long-distance couples feel closer through **shared presence**:
a private room with invite links, chat, synced movie/anime watching, cooperative games, a shared
world, and animated couple characters that mirror what each partner actually does in the app.

> Scope note: the original design conversation described 70 waves. All 70 definitions have
> persisted realtime status/notes/progress, but the catalog does not represent 70 separate
> feature modules. The web panel includes real camera, motion, rig, AI-provider, and Stripe
> adapters; the Android wave panel currently provides shared state tracking only. Provider- and
> permission-dependent capabilities are surfaced explicitly and never fabricate data.

---

## What actually works today

| Feature | Status | Where |
| --- | --- | --- |
| Create a private room + cryptographic invite code/token | ✅ real | `services/realtime` |
| Join via link, presence, member list | ✅ real | Socket.io gateway |
| Real-time chat with typing indicator + reactions | ✅ real | `ChatPanel` + server |
| Movie/anime link parsing (YouTube, Vimeo, Dailymotion, MP4) | ✅ real | `packages/engines/src/media.ts` |
| Synced play/pause/seek with server-authoritative clock | ✅ real | `sync.ts` + `MovieStage` |
| Cute characters that mirror taps, typing, hearts, shy stickers, laughter, dance, sleep | ✅ real | `orchestrator.ts` + `CharacterView` |
| Particle bursts + non-verbal SFX per action | ✅ real | `particle-engine.ts`, `expression-map.ts` |
| Cooperative shared games with shared state | ✅ real | `GamesPanel` |
| Shared music with synchronized playback | ✅ real | `MusicPanel` |
| Collaborative drawing with persisted strokes | ✅ real | `DrawingPanel` |
| Shared world (season, weather, tint) | ✅ real | `WorldPanel` |
| Relationship timeline of everything you do | ✅ real | `TimelinePanel` |
| Custom character look + style packs | ✅ real | `HomeClient` |
| Mobile app (Expo) with same room, chat, characters, haptics | ✅ real | `apps/mobile` |
| JSON persistence (survives server restart) | ✅ real | `services/realtime/data/db.json` |
| 70-wave catalog with persisted shared tracking | ✅ real | `WAVE_CATALOG` + web/mobile wave panels |
| Real camera / AR overlays | ✅ real adapter | `WavesPanel` + browser camera permission |
| Procedural 3D character rig | ✅ real | `RigPanel` + Three.js |
| Real motion / biometric samples | ✅ real adapter | `biometric:sample` + device permission |
| Provider-backed AI companion | ✅ real adapter | `AI_API_KEY` + `ai:request` |
| Stripe Checkout monetisation | ✅ real adapter | `STRIPE_*` + `/api/billing/checkout` |

---

## Quick start

Requirements: **Node 18+** and npm.

```powershell
Set-Location luminova-love
npm.cmd install
npm.cmd run dev
```

On Windows PowerShell, use `npm.cmd` rather than `npm` if the `npm.ps1` wrapper reports that
`$LASTEXITCODE` is unset. This works around the shell-wrapper error without changing the global
Node.js installation. On macOS/Linux, run the same commands with `npm` instead.

- Web app → http://localhost:3000
- Realtime API → http://localhost:4000
- Health check → http://localhost:4000/health

Open two browser windows (or the web + the Expo app), create a room in one, copy the invite link,
and open it in the other. Everything you do should appear on both screens.

### Running mobile

```powershell
npm.cmd run start -w @luminova/mobile
```

For a physical device, set `EXPO_PUBLIC_SERVER_URL` to your computer's LAN address:

```powershell
$env:EXPO_PUBLIC_SERVER_URL = 'http://192.168.1.10:4000'
npm.cmd run start -w @luminova/mobile
```

### Render and Supabase deployment

The root `render.yaml` provisions a Render realtime service and a Next.js web service. Before
deploying, configure the secrets on the realtime service:

- `DATABASE_URL`: Supabase transaction-pooler URL (port 6543, `pgbouncer=true`).
- `DIRECT_URL`: Supabase direct/session connection URL for migrations.

The blueprint runs Prisma generation during the realtime build and applies checked-in migrations
as its pre-deploy command. It deliberately refuses to start the realtime server in production
without `DATABASE_URL`; the local JSON fallback is not production persistence. Set the web
service's `NEXT_PUBLIC_ANDROID_DOWNLOAD_URL` only after a real signed APK has been published.
Do not commit either Supabase URL or any provider credentials.

The web app and Android client connect to the same realtime service; the server alone connects
to Supabase. For a first production rollout, deploy with the two Supabase URLs configured, check
the realtime `/health` endpoint and web homepage, then build and test an Android APK separately.
`npm run test:mobile` creates an Expo Android bundle, not an installable APK.
For a production Android build, set `EXPO_PUBLIC_SERVER_URL` to the Render realtime service URL
before running the Expo build; the APK and web app then connect to the same realtime backend.

### Validation

On Windows PowerShell, run the repository checks with:

```powershell
npm.cmd run test:all
```

This runs the shared engine tests, realtime typecheck and Prisma schema validation, web build,
and Android typecheck/export. It does not apply a live database migration or produce an APK.

### Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | Realtime server port |
| `CLIENT_ORIGIN` | `http://localhost:3000` | Allowed browser origin (CORS) |
| `NEXT_PUBLIC_SERVER_URL` | `http://localhost:4000` | Web app's socket server |
| `EXPO_PUBLIC_SERVER_URL` | `http://localhost:4000` | Mobile app's socket server |
| `DATABASE_URL` | unset | Supabase transaction pooler URL; enables Prisma/Postgres |
| `DIRECT_URL` | unset | Supabase direct/session URL for Prisma migrations |
| `NEXT_PUBLIC_ANDROID_DOWNLOAD_URL` | unset | Published Android APK URL shown by the web app |

---

## Repository layout

```
luminova-love/
├── apps/
│   ├── web/                  Next.js 14 + Tailwind + Framer Motion
│   │   ├── app/              routes (home, room/[id])
│   │   ├── components/       ChatPanel, MovieStage, CharacterStage, GamesPanel, ...
│   │   └── lib/              socket client, event names, shared view types
│   └── mobile/               Expo Router + React Native
│       ├── app/              home + room/[id]
│       └── src/              socket client, RN character renderer
├── packages/
│   ├── tokens/               Luminova Love design system (colours, motion, style packs, seasons)
│   ├── types/                Shared TypeScript domain types
│   ├── engines/              Invite codes, media parsing, sync, interaction → animation
│   └── ui/                   Web character renderer, particles, glass panels
├── services/
│   └── realtime/             Express + Socket.io + JSON persistence
│       └── src/              index.ts, store.ts, events.ts
├── docs/                     Architecture, API, socket events, wave roadmap
└── README.md
```

---

## How the character mirroring works

1. The user does something real: types a character, sends `❤️`, taps a button, opens music.
2. `InteractionTracker` (or an explicit emit) classifies it into an **action**, e.g. `HEART_EMOJI`.
   It only uses observable input — it never guesses feelings.
3. `orchestrate(action, userId, stylePack)` in `packages/engines` resolves:
   - the cute animation (`heart_pop`)
   - the matching particle burst (`heart_sparkles`)
   - the non-verbal sound (`heart-bloom`)
   - the world reaction (`world_heart_floating`)
   - a timeline entry
4. The realtime server broadcasts `character:update` to everyone in the room.
5. Both devices render the same animation with `CharacterView` (web) / `CharacterViewRN` (mobile).

This is the core "we're together" feeling: **your actions become their character's actions**.

---

## Design system

"Luminova Love UI" blends four styles: glassmorphism, neon playfulness, minimal luxury, and
romantic gradients. All tokens live in `packages/tokens`:

- `colors.ts` — love red, neon rose, royal purple, aurora mint, cyber blue
- `gradients.ts` — romance, midnight, aurora, sunset, glass, shimmer
- `motion.ts` — spring/ease curves, fade-up, pop, heartbeat, float
- `radii.ts` — rounded panels, blur glass, neon glows
- `typography.ts` — Poppins headings, Inter body, Caveat handwritten notes
- `style-packs.ts` — cute / calm / playful visual packs + four seasonal themes

---

## Docs

- `docs/ARCHITECTURE.md` — layers, data flow, design decisions
- `docs/API.md` — REST endpoints
- `docs/SOCKET_EVENTS.md` — every realtime event and payload
- `docs/WAVES.md` — the complete 70-wave implementation and provider boundaries
- `docs/SUPABASE.md` — shared Supabase/Postgres setup for web and Android

---

## A note on scope and safety

The platform is built around **shared activity, not emotional inference**. Characters mirror
explicit user actions; there is no mood detection, no relationship advice, and no dependency
on an AI companion. The goal is simply to make two people feel present together while apart.
