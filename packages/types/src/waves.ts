export type WaveCategory = 'foundation' | 'character' | 'platform' | 'creative';
export type WaveRequirement = 'none' | 'camera' | 'sensor' | 'health' | 'provider' | 'payment';

export type WaveId =
  | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10
  | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20
  | 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30
  | 31 | 32 | 33 | 34 | 35 | 36 | 37 | 38 | 39 | 40
  | 41 | 42 | 43 | 44 | 45 | 46 | 47 | 48 | 49 | 50
  | 51 | 52 | 53 | 54 | 55 | 56 | 57 | 58 | 59 | 60
  | 61 | 62 | 63 | 64 | 65 | 66 | 67 | 68 | 69 | 70 | 71;

export interface WaveDefinition {
  id: WaveId;
  title: string;
  description: string;
  category: WaveCategory;
  requirement: WaveRequirement;
}

export interface WaveState {
  roomId: string;
  waveId: WaveId;
  state: Record<string, unknown>;
  updatedAt: number;
  updatedBy: string;
}

export const WAVE_CATALOG: readonly WaveDefinition[] = [
  { id: 1, title: 'Core architecture', description: 'One shared Couple OS across web, mobile, engines and realtime.', category: 'foundation', requirement: 'none' },
  { id: 2, title: 'Realtime sync', description: 'Server-authoritative room events with reconnection and acknowledgements.', category: 'foundation', requirement: 'none' },
  { id: 3, title: 'Heartbeat sync', description: 'Share real heartbeat samples from a configured health provider.', category: 'foundation', requirement: 'health' },
  { id: 4, title: 'Breathing sync', description: 'Share real motion or microphone-derived breathing samples.', category: 'foundation', requirement: 'sensor' },
  { id: 5, title: 'Warmth and haptics', description: 'Use real device haptics for explicit shared actions.', category: 'foundation', requirement: 'sensor' },
  { id: 6, title: 'Shared touch', description: 'Mirror real taps, holds and gestures into couple characters.', category: 'foundation', requirement: 'none' },
  { id: 7, title: 'Sleep mode', description: 'A shared calm mode that persists a real sleep ritual.', category: 'foundation', requirement: 'none' },
  { id: 8, title: 'Shared presence', description: 'Live online, typing and heartbeat presence for both partners.', category: 'foundation', requirement: 'none' },
  { id: 9, title: 'Couple characters', description: 'Custom character look, style packs and live partner rendering.', category: 'foundation', requirement: 'none' },
  { id: 10, title: 'Shared journaling', description: 'Write, save and revisit a private shared journal.', category: 'foundation', requirement: 'none' },
  { id: 11, title: 'Shared music', description: 'Load and synchronize real audio or YouTube playback.', category: 'foundation', requirement: 'none' },
  { id: 12, title: 'Shared games', description: 'Server-authoritative cooperative games for two players.', category: 'foundation', requirement: 'none' },
  { id: 13, title: 'Shared world', description: 'A persistent season, weather and decoration world.', category: 'foundation', requirement: 'none' },
  { id: 14, title: 'AR shared reality', description: 'Use a real camera stream with a shared character overlay.', category: 'foundation', requirement: 'camera' },
  { id: 15, title: 'AI companion', description: 'Optional OpenAI-compatible companion with explicit provider configuration.', category: 'foundation', requirement: 'provider' },
  { id: 16, title: 'Rituals and traditions', description: 'Create and complete real recurring couple rituals.', category: 'foundation', requirement: 'none' },
  { id: 17, title: 'Calendar and life sync', description: 'Share real dates, reminders and relationship milestones.', category: 'foundation', requirement: 'none' },
  { id: 18, title: 'Health and wellness', description: 'Accept only real samples from a configured health source.', category: 'foundation', requirement: 'health' },
  { id: 19, title: 'Travel mode', description: 'Share a real location or travel status with a partner.', category: 'foundation', requirement: 'sensor' },
  { id: 20, title: 'Unified Couple OS', description: 'A single room and shared state for every couple feature.', category: 'foundation', requirement: 'none' },
  { id: 21, title: 'Action animation', description: 'Map explicit actions to deterministic character animations.', category: 'character', requirement: 'none' },
  { id: 22, title: 'Expression mirroring', description: 'Mirror explicit texting, hearts, shy and laughter actions.', category: 'character', requirement: 'none' },
  { id: 23, title: 'Interaction listener', description: 'Capture real pointer, scroll, key and gesture input.', category: 'character', requirement: 'none' },
  { id: 24, title: 'Particle system', description: 'Render deterministic particle bursts for actions.', category: 'character', requirement: 'none' },
  { id: 25, title: 'Character rig', description: 'A real procedural 3D character rig with live pose updates.', category: 'character', requirement: 'none' },
  { id: 26, title: 'Gesture animation', description: 'Map real swipe, drag, pinch and zoom gestures.', category: 'character', requirement: 'none' },
  { id: 27, title: 'World animation bridge', description: 'Turn character actions into shared world effects.', category: 'character', requirement: 'none' },
  { id: 28, title: 'Unified orchestrator', description: 'One deterministic action-to-animation pipeline.', category: 'character', requirement: 'none' },
  { id: 29, title: 'Style packs', description: 'Cute, calm and playful visual systems.', category: 'character', requirement: 'none' },
  { id: 30, title: 'AR character presence', description: 'Place a live character over a real camera stream.', category: 'character', requirement: 'camera' },
  { id: 31, title: 'Animated timeline', description: 'Show every real shared action in a private history.', category: 'character', requirement: 'none' },
  { id: 32, title: 'Cooperative mini-games', description: 'Three real shared games with persisted counters.', category: 'character', requirement: 'none' },
  { id: 33, title: 'Decoratable home', description: 'Persist real shared room decorations.', category: 'character', requirement: 'none' },
  { id: 34, title: 'Seasonal themes', description: 'Four real seasons with matching particles and palette.', category: 'character', requirement: 'none' },
  { id: 35, title: 'Monorepo integration', description: 'Shared packages compile across web, mobile and server.', category: 'character', requirement: 'none' },
  { id: 36, title: 'Interaction chooser', description: 'Deterministic action selection without AI inference.', category: 'character', requirement: 'none' },
  { id: 37, title: 'Two-character reactions', description: 'Render two live characters with paired reactions.', category: 'character', requirement: 'none' },
  { id: 38, title: 'World weather', description: 'Persist clear, sunny, rain and snow world states.', category: 'character', requirement: 'none' },
  { id: 39, title: 'Outfits', description: 'Save and share real character outfit choices.', category: 'character', requirement: 'none' },
  { id: 40, title: 'Full AR world', description: 'Real camera stream with shared world overlays.', category: 'character', requirement: 'camera' },
  { id: 41, title: 'UI and UX screens', description: 'Professional responsive web and mobile surfaces.', category: 'platform', requirement: 'none' },
  { id: 42, title: 'API layer', description: 'REST and Socket.io contracts with validation.', category: 'platform', requirement: 'none' },
  { id: 43, title: 'Database layer', description: 'Replaceable JSON persistence with atomic state updates.', category: 'platform', requirement: 'none' },
  { id: 44, title: 'Socket event map', description: 'Canonical event names across every client.', category: 'platform', requirement: 'none' },
  { id: 45, title: 'Animation assets', description: 'Procedural animation assets with no missing files.', category: 'platform', requirement: 'none' },
  { id: 46, title: 'Particle assets', description: 'Procedural particle palettes and shapes.', category: 'platform', requirement: 'none' },
  { id: 47, title: 'AR asset library', description: 'Procedural camera overlays and 3D character assets.', category: 'platform', requirement: 'camera' },
  { id: 48, title: 'Settings system', description: 'Persistent character, style and room settings.', category: 'platform', requirement: 'none' },
  { id: 49, title: 'Performance', description: 'Debounced persistence and bounded realtime updates.', category: 'platform', requirement: 'none' },
  { id: 50, title: 'Documentation', description: 'Architecture, API, events and wave documentation.', category: 'platform', requirement: 'none' },
  { id: 51, title: 'Non-verbal SFX', description: 'Real Web Audio tones for explicit character actions.', category: 'platform', requirement: 'none' },
  { id: 52, title: 'Music visualizer', description: 'Live analyser output for direct audio playback.', category: 'platform', requirement: 'none' },
  { id: 53, title: 'Camera', description: 'Real camera stream access with explicit permission.', category: 'platform', requirement: 'camera' },
  { id: 54, title: 'Photo album', description: 'Save real photo URLs and captions in the room.', category: 'platform', requirement: 'none' },
  { id: 55, title: 'Stickers', description: 'Persist and send real shared sticker selections.', category: 'platform', requirement: 'none' },
  { id: 56, title: 'Shop', description: 'A real virtual shop with persisted balances and items.', category: 'platform', requirement: 'none' },
  { id: 57, title: 'Seasonal events', description: 'Create and complete real shared seasonal events.', category: 'platform', requirement: 'none' },
  { id: 58, title: 'AR games', description: 'Camera-aware shared game overlays.', category: 'platform', requirement: 'camera' },
  { id: 59, title: 'Mocap', description: 'Real device motion samples mapped to character pose.', category: 'platform', requirement: 'sensor' },
  { id: 60, title: 'Cross-platform engine', description: 'Same shared engine across web, mobile and server.', category: 'platform', requirement: 'none' },
  { id: 61, title: 'Crafting', description: 'Persist real shared crafting recipes and inventory.', category: 'creative', requirement: 'none' },
  { id: 62, title: 'Garden', description: 'Grow a real shared garden through persisted actions.', category: 'creative', requirement: 'none' },
  { id: 63, title: 'Constellations', description: 'Create shared constellation points and names.', category: 'creative', requirement: 'none' },
  { id: 64, title: 'Pets', description: 'Care for a real shared virtual pet state.', category: 'creative', requirement: 'none' },
  { id: 65, title: 'AR zones', description: 'Create camera-based shared AR zones.', category: 'creative', requirement: 'camera' },
  { id: 66, title: 'Puzzles', description: 'Solve real shared puzzle state together.', category: 'creative', requirement: 'none' },
  { id: 67, title: 'Builders', description: 'Build persistent shared objects and layouts.', category: 'creative', requirement: 'none' },
  { id: 68, title: 'Editors', description: 'Edit shared notes, outfits and world values.', category: 'creative', requirement: 'none' },
  { id: 69, title: 'Monetisation', description: 'Real Stripe Checkout adapter with explicit configuration.', category: 'creative', requirement: 'payment' },
  { id: 70, title: 'Advanced AI', description: 'Real provider-backed companion context and responses.', category: 'creative', requirement: 'provider' },
  { id: 71, title: 'Date planner & surprises', description: 'Plan virtual and real-life dates, keep surprises secret until reveal, and organise everything together.', category: 'creative', requirement: 'none' },
] as const;

export function waveDefinition(id: WaveId): WaveDefinition {
  return WAVE_CATALOG.find((wave) => wave.id === id) ?? WAVE_CATALOG[0];
}
