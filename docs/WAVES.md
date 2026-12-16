# Couple OS — 70-wave catalogue index

Live machine-readable copy: `GET /api/catalog` (web) or `WAVE_CATALOG` in `packages/types/src/waves.ts`.

Status legend: **live** = full realtime UI + persistence · **provider** = fully wired, needs an external account/key · **device** = fully wired, needs the hardware permission.

## Foundation (1–20)

| # | Wave | Status |
|---|------|--------|
| 1 | Core architecture | live |
| 2 | Realtime sync | live |
| 3 | Heartbeat sync | device (HealthKit / Google Fit source required) |
| 4 | Breathing sync | device (motion or microphone source required) |
| 5 | Warmth and haptics | device (`WarmthHapticsPanel`) |
| 6 | Shared touch | live (`SharedTouchPanel`) |
| 7 | Sleep mode | live (`SleepModePanel`) |
| 8 | Shared presence | live (heartbeats + stale-seat sweep) |
| 9 | Couple characters | live (studio + partner render) |
| 10 | Shared journaling | live (`JournalPanel`) |
| 11 | Shared music | live (YouTube / SoundCloud / direct audio sync) |
| 12 | Shared games | live (glow-sync, heart-link, tap-race, boards) |
| 13 | Shared world | live (season / weather / tint) |
| 14 | AR shared reality | device (camera) |
| 15 | AI companion | provider (`AI_API_KEY`) |
| 16 | Rituals and traditions | live (`RitualsPanel`) |
| 17 | Calendar and life sync | live (`CalendarPanel`) |
| 18 | Health and wellness | device (`HealthPanel`) |
| 19 | Travel mode | live (`TravelPanel`) |
| 20 | Unified Couple OS | live (single room state) |

## Character (21–40)

| # | Wave | Status |
|---|------|--------|
| 21 | Action animation | live (`CharacterActionsWavePanel`) |
| 22 | Expression mirroring | live (emotes incl. dab / shy / pout / cheer) |
| 23 | Interaction listener | live |
| 24 | Particle system | live |
| 25 | Character rig | live (`RigPanel` procedural 3D rig) |
| 26 | Gesture animation | live |
| 27 | World animation bridge | live (`WorldBridgeWavePanel`) |
| 28 | Unified orchestrator | live (engines orchestrator) |
| 29 | Style packs | live (cute / calm / playful) |
| 30 | AR character presence | device (camera) |
| 31 | Animated timeline | live (`TimelinePanel`) |
| 32 | Cooperative mini-games | live |
| 33 | Decoratable home | live (`DecorationsPanel`) |
| 34 | Seasonal themes | live (4 seasons + particles/palette) |
| 35 | Monorepo integration | live (npm workspaces) |
| 36 | Interaction chooser | live |
| 37 | Two-character reactions | live (`CharacterStage`) |
| 38 | World weather | live |
| 39 | Outfits | live (`OutfitsPanel`) |
| 40 | Full AR world | device (camera) |

## Platform (41–60)

| # | Wave | Status |
|---|------|--------|
| 41 | UI and UX screens | live (responsive web + mobile) |
| 42 | API layer | live (REST + socket contracts) |
| 43 | Database layer | live (JSON dev / Prisma prod) |
| 44 | Socket event map | live (`packages/engines/src/events.ts`) |
| 45 | Animation assets | live (procedural) |
| 46 | Particle assets | live (procedural) |
| 47 | AR asset library | device (camera) |
| 48 | Settings system | live (`SettingsWavePanel`) |
| 49 | Performance | live (debounced persistence, bounded payloads) |
| 50 | Documentation | live (README / DEPLOY / docs) |
| 51 | Non-verbal SFX | live (`SfxWavePanel` + Web Audio) |
| 52 | Music visualizer | live (`VisualizerWavePanel`) |
| 53 | Camera | device (explicit permission) |
| 54 | Photo album | live (`PhotoAlbumPanel`) |
| 55 | Stickers | live (`StickersPanel`) |
| 56 | Shop | live (`ShopPanel`, virtual balance) |
| 57 | Seasonal events | live (`SeasonalEventsPanel`) |
| 58 | AR games | device (camera) |
| 59 | Mocap | device (device motion) |
| 60 | Cross-platform engine | live (engines shared by web/mobile/server) |

## Creative (61–70)

| # | Wave | Status |
|---|------|--------|
| 61 | Crafting | live (`CraftingPanel`) |
| 62 | Garden | live (`GardenPanel`) |
| 63 | Constellations | live (`ConstellationsPanel`) |
| 64 | Pets | live (`PetsPanel`) |
| 65 | AR zones | device (`ArZonesPanel`, camera) |
| 66 | Puzzles | live (`PuzzlesPanel`) |
| 67 | Builders | live (`BuildersPanel`) |
| 68 | Editors | live (`EditorsPanel`) |
| 69 | Monetisation | provider (`STRIPE_SECRET_KEY` + webhook) |
| 70 | Advanced AI | provider (`AI_API_KEY`) |

## Verification harness

`/preview` renders the 3D and 2D renderers side by side with the Dab / Shy / Pout / Cheer buttons, and accepts `?e=dab|shy|pout|cheer` to auto-fire an emote shortly after load for screenshot audits.
