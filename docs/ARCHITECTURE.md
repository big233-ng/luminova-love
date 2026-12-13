# Architecture

## Layers

```
┌─────────────────────────────────────────────────────────────┐
│  CLIENTS                                                    │
│  Next.js web (App Router)      Expo / React Native mobile   │
│  Tailwind + Framer Motion      RN Animated + haptics        │
└──────────────────┬──────────────────────┬────────────────────┘
                   │ socket.io-client    │ socket.io-client
┌──────────────────▼──────────────────────▼────────────────────┐
│  SHARED PACKAGES                                            │
│  tokens · types · engines · ui                              │
│  engines: invite, media, sync, interaction, animation,       │
│           particles, orchestrator                            │
└──────────────────┬───────────────────────────────────────────┘
                   │ imports
┌──────────────────▼───────────────────────────────────────────┐
│  REALTIME SERVICE (Express + Socket.io)                     │
│  room:create/join · chat · media/movie/music sync · events   │
│  presence · games · world · drawing · timeline · 70 waves    │
└──────────────────┬───────────────────────────────────────────┘
                   │ debounced writes
┌──────────────────▼───────────────────────────────────────────┐
│  PERSISTENCE  data/db.json                                  │
│  Swap for Postgres/Redis by replacing store.ts only         │
└──────────────────────────────────────────────────────────────┘
```

## Key design decisions

### 1. Server-authoritative playback
Every movie sync frame has `updatedAt` and `updatedBy`. `acceptCommand` resolves competing
commands by timestamp, and `projectTime` estimates the current position from the last frame.
A client that drifts more than 1.25 s gets a corrective seek. No peer-to-peer guessing.

### 2. Embed, never re-stream
`parseMediaUrl` converts known platforms to public embed URLs. Sites that don't expose an
embed return `embedUrl: null` and the UI shows a clearly-labelled "Open in a synced window"
mode. The app never fabricates a stream or hosts copyrighted content.

### 3. Action → animation, not emotion → animation
`InteractionTracker.classify()` only reads what the user did (keys, emojis, gestures, modules).
`orchestrate()` maps those actions to cute animations and particles. There is no mood inference,
no sentiment analysis, and no emotional advice.

### 4. One orchestrator for every surface
The same `orchestrate()` output is consumed by:
- the web `CharacterView` (Framer Motion)
- the mobile `CharacterViewRN` (RN Animated)
- the shared world panel (tint/effect)
- the timeline (entry)

This keeps web and mobile visually consistent.

### 5. Couple OS wave state

Every wave has a persisted `WaveState` keyed by room and wave ID. The web and mobile clients
render the same 70-wave catalog, and server handlers validate every patch before broadcasting
`wave:state`. Camera, sensor and 3D rig state are real browser/device state; provider-backed
AI and Stripe state are only created when the provider is configured.

### 6. Replaceable persistence
`services/realtime/src/store.ts` is the only file that touches storage. Its interface is small
(`createRoom`, `addMessage`, `setMovie`, `patchWorld`, ...). Replacing the JSON file with Prisma
and Postgres does not require touching any socket handler.

Shared game taps are resolved by the server, not by client patches. This prevents simultaneous
players from overwriting one another's counters. Drawing points are normalized and capped before
storage, and chat reactions update persisted message counts.

### 7. Invite security
Room codes are 6 chars from an unambiguous alphabet; invite tokens are 24 random chars from a
URL-safe alphabet. Both use `crypto.getRandomValues` with rejection sampling for uniform
distribution. Joining requires **both** the code and the matching token.

## Data flow example: sending a heart

```
Web: user types ❤️ and presses Enter
  → ChatPanel emits CHAT_SEND + action HEART_EMOJI
  → server validates membership, stores message, broadcasts chat:new
  → server orchestrates HEART_EMOJI → heart_pop + heart_sparkles + world_heart_floating
  → server broadcasts character:update + timeline:new to the room
  → both web clients animate CharacterView; mobile vibrates on heart animations
```

## Failure handling

- Unknown invite → `room:error` with a friendly message; UI shows a recovery screen.
- Lost socket → `request()` rejects after 8 s; web auto-reconnects and resumes via `user:resume`.
- Malformed media URL → `media:load` returns an error; no state is changed.
- Conflicting playback commands → older timestamp loses.
- Negative/absurd seek times → `sanitizeTime` clamps to `[0, 86400]`.
