# 70-wave Couple OS

The complete 70-wave catalog lives in `packages/types/src/waves.ts`. Every wave has persistent
realtime status, notes, and progress. Those shared fields are a tracking surface, not 70 separate
feature implementations.

The web wave panel adds specialized controls for camera, motion samples, the character rig,
configured AI, and Stripe Checkout. The Android wave panel currently exposes the shared tracking
surface; it does not yet include native equivalents for those specialized controls. Core app
activities (chat, music, games, drawing, and world) are separate room panels, not all separate
screens inside the 70-wave catalog.

**Implementation rule:** a status toggle does not activate a device capability or provider.
Camera, sensor, health, AI, and payment behavior is available only through the real adapters and
requires explicit permission or configuration. Unsupported or unconfigured capabilities must be
shown as unavailable; they must never fabricate data or successful provider responses.

The tables below are the capability map for the intended wave catalog, not a claim that every
listed capability has a complete cross-platform workflow.

## Foundation waves (1–20)

| Wave | Feature | Implementation |
| --- | --- | --- |
| 1 | Core architecture | Shared monorepo, types, engines, UI and realtime service |
| 2 | Realtime sync | Socket.io acknowledgements, reconnection and room membership |
| 3 | Heartbeat sync | Real HealthKit/Google Fit/camera-PPG samples accepted by server |
| 4 | Breathing sync | Real microphone/accelerometer samples accepted by server |
| 5 | Warmth and haptics | Real device haptics for explicit shared actions |
| 6 | Shared touch | Real tap, hold, swipe, drag and gesture mirroring |
| 7 | Sleep mode | Persisted shared calm mode and sleep-curl character animation |
| 8 | Shared presence | Live online, typing and heartbeat presence |
| 9 | Couple characters | Custom web/RN characters with shared style packs |
| 10 | Shared journaling | Persisted shared note and progress state |
| 11 | Shared music | Direct audio and YouTube playback with server clock |
| 12 | Shared games | Three server-authoritative cooperative games |
| 13 | Shared world | Persistent season, weather, tint and decoration |
| 14 | AR shared reality | Real camera stream with shared overlay |
| 15 | AI companion | OpenAI-compatible provider with `AI_API_KEY` |
| 16 | Rituals | Persisted shared ritual state and progress |
| 17 | Calendar and life sync | Persisted shared dates, reminders and milestones |
| 18 | Health and wellness | Real samples only; no fabricated readings |
| 19 | Travel mode | Real location/travel status adapter |
| 20 | Unified Couple OS | One room and state contract for every wave |

## Character waves (21–40)

| Wave | Feature | Implementation |
| --- | --- | --- |
| 21 | Action animation | Deterministic action-to-animation map |
| 22 | Expression mirroring | Explicit texting, heart, shy and laughter actions |
| 23 | Interaction listener | Real pointer, scroll, key and gesture input |
| 24 | Particle system | Procedural particle bursts |
| 25 | Character rig | Real procedural Three.js 3D rig with pose controls |
| 26 | Gesture animation | Real swipe, drag, pinch and zoom mapping |
| 27 | World animation bridge | Character action world effects |
| 28 | Unified orchestrator | One deterministic action pipeline |
| 29 | Style packs | Cute, calm and playful styles |
| 30 | AR character presence | Real camera stream plus character overlay |
| 31 | Animated timeline | Persisted private activity history |
| 32 | Cooperative mini-games | Server-authoritative shared counters |
| 33 | Decoratable home | Persisted shared decoration state |
| 34 | Seasonal themes | Four seasons with matching particles |
| 35 | Monorepo integration | Shared packages across web, mobile and server |
| 36 | Interaction chooser | Deterministic action selection |
| 37 | Two-character reactions | Two live characters with paired reactions |
| 38 | World weather | Clear, sunny, rain and snow states |
| 39 | Outfits | Persisted character outfit state |
| 40 | Full AR world | Real camera stream with shared world overlays |

## Platform waves (41–60)

| Wave | Feature | Implementation |
| --- | --- | --- |
| 41 | UI and UX | Responsive web and Expo mobile surfaces |
| 42 | API layer | REST and validated Socket.io contracts |
| 43 | Database layer | Replaceable JSON persistence with atomic updates |
| 44 | Socket event map | Canonical shared event constants |
| 45 | Animation assets | Procedural animation assets |
| 46 | Particle assets | Procedural particle palettes and shapes |
| 47 | AR asset library | Procedural camera overlays and character assets |
| 48 | Settings | Persistent character, style and room settings |
| 49 | Performance | Debounced persistence and bounded realtime updates |
| 50 | Documentation | Architecture, API, events and wave docs |
| 51 | Non-verbal SFX | Real Web Audio tones for explicit actions |
| 52 | Music visualizer | Real Web Audio analyser for direct audio |
| 53 | Camera | Real browser camera permission and stream |
| 54 | Photo album | Persisted shared photo URL/caption state |
| 55 | Stickers | Persisted shared sticker state |
| 56 | Shop | Persisted shared shop balance/item state |
| 57 | Seasonal events | Persisted shared event state |
| 58 | AR games | Real camera-aware shared game overlay |
| 59 | Mocap | Real device motion samples mapped to pose |
| 60 | Cross-platform engine | Same engine across web, mobile and server |

## Creative waves (61–70)

| Wave | Feature | Implementation |
| --- | --- | --- |
| 61 | Crafting | Persisted shared crafting state |
| 62 | Garden | Persisted shared garden state |
| 63 | Constellations | Persisted shared constellation state |
| 64 | Pets | Persisted shared pet state |
| 65 | AR zones | Real camera-based shared zone overlay |
| 66 | Puzzles | Persisted shared puzzle state |
| 67 | Builders | Persisted shared object/layout state |
| 68 | Editors | Persisted shared editor state |
| 69 | Monetisation | Real Stripe Checkout adapter |
| 70 | Advanced AI | Provider-backed companion context and response |

## Provider boundaries

- **AI:** set `AI_API_KEY`, optionally `AI_API_URL` and `AI_MODEL`.
- **Billing:** set `STRIPE_SECRET_KEY`, `STRIPE_SUCCESS_URL`, and `STRIPE_CANCEL_URL`.
- **Camera:** browser/device permission is required.
- **Motion:** browser permission is required; real accelerometer data only.
- **Health:** HealthKit/Google Fit/camera-PPG samples must come from a real source.
- **AR:** camera permission and a supported browser/device are required.

The system reports provider/configuration errors explicitly. It never substitutes mock output.
