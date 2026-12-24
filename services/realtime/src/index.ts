import './env';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import cors from 'cors';
import express from 'express';
import { Server, type Socket } from 'socket.io';
import {
  acceptCommand,
  createWatchInvite,
  orchestrate,
  parseMediaUrl,
  sanitizeTime,
} from '@luminova/engines';
import type {
  ActivityType,
  BiometricSample,
  Character,
  DrawingStroke,
  EmoteType,
  GameState,
  InteractionAction,
  MediaCategory,
  MediaShelfEntry,
  MediaType,
  MovieQueueItem,
  MovieSyncState,
  MusicQueueItem,
  MusicRepeatMode,
  MusicState,
  Room,
  StylePackId,
  WaveId,
} from '@luminova/types';
import { MEDIA_CATEGORIES, MEDIA_TYPES } from '@luminova/types';
import { Events, parseMusicUrl } from '@luminova/engines';
import { db, dbMode, dbPing, flushPersistence, roomSnapshot } from './database';
import {
  addSubscription,
  notifyRoom,
  pushConfigured,
  removeSubscription,
  webPushPublicKey,
} from './push';
import { issueUploadToken } from './upload-token';
import { startReminderScheduler } from './reminders';
import { askCompanion, CompanionProviderError } from './ai';
import {
  BillingProviderError,
  createStripeCheckout,
  verifyStripeSignature,
} from './billing';

const PORT = Number(process.env.PORT ?? 4000);
const CONFIGURED_ORIGINS = (process.env.CLIENT_ORIGIN ?? 'http://localhost:3000')
  .split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);
const CLIENT_ORIGIN = CONFIGURED_ORIGINS[0] ?? 'http://localhost:3000';

/**
 * Browsers only send `Origin` on cross-origin requests; native apps, curl and
 * the Android WebView bridge often send none. Allow the configured origins
 * plus local dev (any localhost port), private LAN (testing from a phone on
 * the same Wi-Fi) and any HTTPS Render subdomain. Supabase is never called
 * from a browser, so database credentials stay entirely server-side.
 */
function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  const normalized = origin.trim().replace(/\/+$/, '');
  if (CONFIGURED_ORIGINS.includes('*') || CONFIGURED_ORIGINS.includes(normalized)) return true;
  let url: URL;
  try {
    url = new URL(normalized);
  } catch {
    return false;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  const host = url.hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1') return true;
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return true;
  if (host.endsWith('.local') || host.endsWith('.localhost')) return true;
  if (url.protocol === 'https:' && host.endsWith('.onrender.com')) return true;
  return false;
}

/** How long a silent member keeps their seat (2 min ≈ 6 missed heartbeats). */
const PRESENCE_TTL_MS = Number(process.env.PRESENCE_TTL_MS ?? 120_000);
// Last message each member has seen, per room. Session-scoped (no DB column):
// read receipts are a live nicety, not history.
const seenByRoom = new Map<string, Map<string, string>>();
// At join time a seat with no live socket can be freed after this short grace
// instead of waiting the full presence TTL.
const JOIN_EVICT_GRACE_MS = 15_000;
const SWEEP_INTERVAL_MS = Math.min(60_000, Math.max(10_000, PRESENCE_TTL_MS / 4));

// Passive interactions are mirrored onto the characters, but they are too
// frequent to record in the shared timeline.
const AMBIENT_INTERACTIONS = new Set<InteractionAction>([
  'TAP',
  'FAST_TAP',
  'SCROLL',
  'SWIPE',
  'DRAG',
  'PINCH',
  'ZOOM',
  'TEXTING',
  'FAST_TYPING',
  'PAUSE',
  'DELETE',
  'IDLE',
]);

const app = express();
app.use(
  cors({
    origin: (origin, callback) => callback(null, isAllowedOrigin(origin)),
    credentials: false,
  }),
);
// Keep the raw bytes around so Stripe webhook signatures can be verified.
app.use(express.json({
  limit: '1mb',
  verify: (req: express.Request, _res: express.Response, buffer: Buffer) => {
    (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buffer);
  },
}));

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) =>
      callback(null, isAllowedOrigin(origin)),
    methods: ['GET', 'POST'],
  },
  // Long proxy idle timeouts (Render/Cloudflare) can drop quiet sockets;
  // tighten the heartbeat so dead peers are noticed within ~30s.
  pingInterval: 20000,
  pingTimeout: 15000,
});

// ---------------------------------------------------------------- REST -----
app.get('/health', async (_req, res) => {
  const database = await dbPing();
  res.status(database.ok ? 200 : 503).json({
    ok: database.ok,
    service: 'luminova-realtime',
    db: database.mode,
    dbOk: database.ok,
    ...(database.error ? { dbError: database.error } : {}),
    uptimeSec: Math.round(process.uptime()),
    at: Date.now(),
  });
});

// ------------------------------------------------------------ push --------
app.get('/api/push/config', (_req, res) => {
  res.json({ enabled: pushConfigured(), publicKey: webPushPublicKey() });
});

app.post('/api/push/subscribe', async (req, res) => {
  const { subscription, userId } = req.body as {
    subscription?: { endpoint: string; keys: { p256dh: string; auth: string } };
    userId?: string;
  };
  if (!subscription?.endpoint || !subscription.keys?.p256dh || !subscription.keys?.auth) {
    res.status(400).json({ error: 'Invalid subscription' });
    return;
  }
  await addSubscription({ ...subscription, kind: 'web', userId });
  res.json({ ok: true });
});

app.post('/api/push/mobile', async (req, res) => {
  const { token, userId } = req.body as { token?: string; userId?: string };
  if (!token) {
    res.status(400).json({ error: 'Missing push token' });
    return;
  }
  await addSubscription({
    endpoint: token,
    keys: { p256dh: '', auth: '' },
    kind: 'mobile',
    userId,
  });
  res.json({ ok: true });
});

app.post('/api/push/unsubscribe', async (req, res) => {
  const { endpoint } = req.body as { endpoint?: string };
  if (endpoint) await removeSubscription(endpoint);
  res.json({ ok: true });
});

app.post('/api/billing/checkout', async (req, res) => {
  const { priceId, roomId, userId } = req.body as {
    priceId?: string;
    roomId?: string;
    userId?: string;
  };
  if (!priceId || !roomId || !userId) {
    res.status(400).json({ error: 'priceId, roomId and userId are required.' });
    return;
  }
  const room = await db.findRoom(roomId);
  if (!room || !room.members.includes(userId)) {
    res.status(403).json({ error: 'User is not a member of this room.' });
    return;
  }
  try {
    const checkout = await createStripeCheckout(priceId, room.id, userId);
    await db.addBillingCheckout({
      id: randomUUID(),
      sessionId: checkout.sessionId,
      roomId: room.id,
      userId,
      priceId,
      url: checkout.url,
      status: 'pending',
      createdAt: Date.now(),
    });
    res.json({ ok: true, ...checkout });
  } catch (error) {
    const message = error instanceof BillingProviderError
      ? error.message
      : 'Billing provider request failed.';
    res.status(error instanceof BillingProviderError ? 503 : 502).json({ error: message });
  }
});

app.post('/api/billing/webhook', async (req, res) => {
  const raw = (req as express.Request & { rawBody?: Buffer }).rawBody;
  const signature = req.header('stripe-signature') ?? '';
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    res.status(503).json({ error: 'Billing webhooks are not configured. Set STRIPE_WEBHOOK_SECRET.' });
    return;
  }
  if (!raw) {
    res.status(400).json({ error: 'Raw webhook body missing.' });
    return;
  }
  try {
    const event = verifyStripeSignature(raw, signature, secret);
    if (event.type === 'checkout.session.completed') {
      const sessionId = event.data?.object?.id ?? '';
      if (sessionId) {
        const updated = await db.completeBillingCheckout(sessionId);
        if (updated) console.log(`[billing] completed ${updated} checkout(s) for ${sessionId}`);
      }
    }
    res.json({ received: true });
  } catch (error) {
    const message = error instanceof BillingProviderError
      ? error.message
      : 'Webhook could not be processed.';
    res.status(400).json({ error: message });
  }
});

app.post('/api/rooms', async (req, res) => {
  const { name, ownerId, activity, season } = req.body as {
    name?: string;
    ownerId?: string;
    activity?: ActivityType;
    season?: 'winter' | 'spring' | 'summer' | 'autumn';
  };
  if (!ownerId || !await db.getUser(ownerId)) {
    res.status(400).json({ error: 'Identify a user first (socket user:identify).' });
    return;
  }
  const room = await db.createRoom({
    name: name || 'Our room',
    ownerId,
    activity: validateActivity(activity),
    season: validateSeason(season),
  });
  res.status(201).json({
    room,
    inviteUrl: `${CLIENT_ORIGIN}/room/${room.code}?token=${room.inviteToken}`,
  });
});

/**
 * Issues a short-lived upload token for a verified room member. The Next.js
 * upload endpoint verifies the HMAC and uses the claims for quota/abuse
 * protection, so arbitrary visitors cannot write to the shared disk.
 */
app.post('/api/rooms/:code/uploads/token', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const { roomId, token, userId } = (req.body ?? {}) as {
    roomId?: string;
    token?: string;
    userId?: string;
  };
  const room = await db.findRoom(req.params.code);
  if (!room) {
    res.status(404).json({ ok: false, error: 'Room not found.' });
    return;
  }
  if (!token || room.inviteToken !== token) {
    res.status(403).json({ ok: false, error: 'Invalid room invite token.' });
    return;
  }
  if (roomId && room.id !== roomId) {
    res.status(403).json({ ok: false, error: 'Room mismatch.' });
    return;
  }
  if (!userId || !room.members.includes(userId)) {
    res.status(403).json({ ok: false, error: 'Join this room before uploading.' });
    return;
  }
  const issued = issueUploadToken(room.id, userId);
  res.json({ ok: true, ...issued });
});

app.get('/api/rooms/:code', async (req, res) => {
  const room = await db.findRoom(req.params.code);
  if (!room) {
    res.status(404).json({ error: 'Room not found' });
    return;
  }
  const { inviteToken: _inviteToken, ...publicRoom } = room;
  res.json({ ...await roomSnapshot(room), room: publicRoom });
});

app.get('/api/rooms/:code/messages', async (req, res) => {
  const room = await db.findRoom(req.params.code);
  if (!room) {
    res.status(404).json({ error: 'Room not found' });
    return;
  }
  res.json({ messages: await db.messages(room.id) });
});

app.get('/api/rooms/:code/timeline', async (req, res) => {
  const room = await db.findRoom(req.params.code);
  if (!room) {
    res.status(404).json({ error: 'Room not found' });
    return;
  }
  res.json({ timeline: await db.timeline(room.id) });
});

// ------------------------------------------------------------- helpers -----
type SocketUser = NonNullable<Awaited<ReturnType<typeof db.getUser>>>;

interface SocketData {
  userId?: string;
  /** Cached user row for this socket — avoids a DB round-trip on every action. */
  user?: SocketUser;
  /** Rooms this socket has joined, keyed by room id and code. */
  rooms?: Map<string, Room>;
}

function userIdOf(socket: Socket): string | null {
  return (socket.data as SocketData).userId ?? null;
}

function rememberRoom(socket: Socket, room: Room, extraKey?: string): void {
  const data = socket.data as SocketData;
  if (!data.rooms) data.rooms = new Map();
  data.rooms.set(room.id, room);
  data.rooms.set(room.code.toUpperCase(), room);
  if (extraKey) data.rooms.set(extraKey, room);
}

/** User ids with a live socket in this room on this server instance. */
function liveUserIdsIn(roomId: string): Set<string> {
  const ids = new Set<string>();
  const sockets = io.sockets.adapter.rooms.get(roomId);
  if (!sockets) return ids;
  for (const socketId of sockets) {
    const member = io.sockets.sockets.get(socketId);
    const userId = member ? userIdOf(member) : null;
    if (userId) ids.add(userId);
  }
  return ids;
}

async function requireUser(socket: Socket, ack?: (payload: unknown) => void) {
  const data = socket.data as SocketData;
  if (data.user) return data.user;
  const id = data.userId;
  if (!id) {
    ack?.({ ok: false, error: 'Identify first.' });
    return null;
  }
  const user = await db.getUser(id);
  if (!user) {
    ack?.({ ok: false, error: 'Unknown user.' });
    return null;
  }
  data.user = user;
  return user;
}

async function resolveRoom(socket: Socket, roomId: string, ack?: (payload: unknown) => void) {
  const data = socket.data as SocketData;
  let room: Room | null = data.rooms?.get(roomId) ?? null;
  if (!room) {
    room = await db.findRoom(roomId);
    if (room) rememberRoom(socket, room, roomId);
  }
  if (!room) {
    ack?.({ ok: false, error: 'Room not found.' });
    return null;
  }
  if (!socket.rooms.has(room.id)) {
    // Self-heal after a reconnect blip or a lost server-side membership: a
    // member keeps their seat in the room, so re-attach instead of turning
    // their next action into "Join this room first".
    const userId = userIdOf(socket);
    if (userId && room.members.includes(userId)) {
      socket.join(room.id);
    } else {
      ack?.({ ok: false, error: 'Join this room first.' });
      return null;
    }
  }
  return room;
}

function validateString(value: unknown, maxLength: number, defaultValue: string): string {
  if (typeof value !== 'string') return defaultValue;
  return value.trim().slice(0, maxLength) || defaultValue;
}

function validateBoolean(value: unknown): boolean {
  return value === true;
}

function validateNumber(value: unknown, min: number, max: number, defaultValue: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return defaultValue;
  return Math.max(min, Math.min(max, n));
}

function validateActivity(value: unknown): ActivityType {
  const activities: ActivityType[] = [
    'movie', 'anime', 'games', 'chat', 'world', 'characters', 'music', 'drawing', 'snap', 'waves',
    'browse', 'studio', 'dates',
  ];
  return activities.includes(value as ActivityType) ? value as ActivityType : 'movie';
}

function validateRepeat(value: unknown, fallback: MusicRepeatMode = 'off'): MusicRepeatMode {
  return value === 'all' || value === 'one' || value === 'off' ? value : fallback;
}

function validateWaveId(value: unknown): WaveId | null {
  const id = Number(value);
  return Number.isInteger(id) && id >= 1 && id <= 71 ? id as WaveId : null;
}

function validateWavePatch(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (JSON.stringify(value).length > 16384) return null;
  return value as Record<string, unknown>;
}

function validateSeason(value: unknown): 'winter' | 'spring' | 'summer' | 'autumn' {
  const seasons = ['winter', 'spring', 'summer', 'autumn'] as const;
  return seasons.includes(value as (typeof seasons)[number])
    ? value as (typeof seasons)[number]
    : 'spring';
}

function validateMediaType(value: unknown): MediaType {
  return MEDIA_TYPES.includes(value as MediaType) ? value as MediaType : 'movie';
}

function validateMediaCategory(value: unknown): MediaCategory {
  return MEDIA_CATEGORIES.includes(value as MediaCategory)
    ? value as MediaCategory
    : 'other';
}

function validateInteraction(value: unknown): InteractionAction {
  const actions: InteractionAction[] = [
    'CUDDLE', 'TAP', 'FAST_TAP', 'LONG_PRESS', 'HOLD', 'SWIPE', 'SCROLL', 'DRAG', 'PINCH', 'ZOOM',
    'TEXTING', 'FAST_TYPING', 'PAUSE', 'DELETE', 'HEART_EMOJI', 'LAUGH_EMOJI', 'SHY_EMOJI',
    'STICKER', 'MUSIC_PLAY', 'SLEEP_MODE', 'TRAVEL_UPDATE', 'WORLD_DECORATE', 'GAME_ACTION',
    'INVESTING', 'SHY_STICKER', 'IDLE',
  ];
  return actions.includes(value as InteractionAction) ? value as InteractionAction : 'IDLE';
}

function validateEmote(value: unknown): EmoteType | null {
  const emotes: EmoteType[] = ['laugh', 'cry', 'kiss', 'blush', 'sleep', 'wave', 'dance', 'surprise', 'hug', 'wink', 'love', 'angry', 'think', 'celebrate', 'flirt', 'smug', 'excited', 'dab', 'shy', 'pout', 'cheer'];
  return emotes.includes(value as EmoteType) ? (value as EmoteType) : null;
}

function validateCharacter(value: unknown, fallback: Character): Character {
  const raw = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<string, unknown>;
  const pick = <T extends string>(input: unknown, allowed: readonly T[], fallbackValue: T): T =>
    allowed.includes(input as T) ? (input as T) : fallbackValue;
  const color = (input: unknown, fallbackValue: string): string =>
    typeof input === 'string' && /^#[0-9a-f]{6}$/i.test(input) ? input : fallbackValue;
  return {
    ...fallback,
    presentation: pick(raw.presentation, ['feminine', 'masculine', 'neutral'] as const, fallback.presentation ?? 'neutral'),
    hairStyle: pick(
      raw.hairStyle,
      ['long-wave', 'bob', 'bun', 'curly', 'pixie', 'ponytail', 'braids', 'short', 'side-part', 'wave',
        'wavy-bob', 'twin-tails', 'space-buns', 'afro', 'slick-back', 'wolf-cut'] as const,
      fallback.hairStyle,
    ),
    hairColor: color(raw.hairColor, fallback.hairColor ?? '#5B3148'),
    skinTone: color(raw.skinTone, fallback.skinTone),
    eyeColor: color(raw.eyeColor, fallback.eyeColor ?? '#6A3B4C'),
    faceShape: pick(raw.faceShape, ['round', 'oval', 'heart', 'square'] as const, fallback.faceShape ?? 'round'),
    outfit: pick(
      raw.outfit,
      ['cozy-hoodie', 'sweater', 'dress', 'shirt', 'boss-suit', 'cardigan', 'jacket', 'overalls', 'pajamas', 'sporty'] as const,
      fallback.outfit,
    ),
    outfitColor: color(raw.outfitColor, fallback.outfitColor ?? '#5A2A4A'),
    outfitPattern: pick(
      raw.outfitPattern,
      ['plain', 'stripes', 'hearts', 'stars', 'plaid', 'dots', 'gradient'] as const,
      fallback.outfitPattern ?? 'plain',
    ),
    accessory: pick(
      raw.accessory,
      ['none', 'glasses', 'sunglasses', 'bow', 'flower', 'headphones', 'cap', 'beanie', 'crown', 'earrings',
        'tie', 'scarf', 'pacifier', 'beret', 'bandana', 'halo', 'star-clip', 'monocle', 'horns'] as const,
      fallback.accessory ?? 'none',
    ),
    personality: pick(raw.personality, ['sunny', 'shy', 'sassy', 'dreamy', 'calm'] as const, fallback.personality ?? 'sunny'),
    stylePack: validateStylePack(raw.stylePack),
    accent: color(raw.accent, fallback.accent),
    bodyShape: pick(raw.bodyShape, ['chibi', 'classic', 'tall'] as const, fallback.bodyShape ?? 'chibi'),
    shoeColor: color(raw.shoeColor, fallback.shoeColor ?? '#2A1622'),
    ...(typeof raw.freckles === 'boolean' ? { freckles: raw.freckles } : {}),
    ...(typeof raw.beautyMark === 'boolean' ? { beautyMark: raw.beautyMark } : {}),
    browStyle: pick(raw.browStyle, ['soft', 'bold', 'arched', 'straight'] as const, fallback.browStyle ?? 'soft'),
    lashStyle: pick(raw.lashStyle, ['natural', 'glam', 'none', 'cat'] as const, fallback.lashStyle ?? 'none'),
    eyeStyle: pick(raw.eyeStyle, ['round', 'almond', 'cat', 'sleepy', 'wide'] as const, fallback.eyeStyle ?? 'round'),
    eyeSize: pick(raw.eyeSize, ['small', 'medium', 'large'] as const, fallback.eyeSize ?? 'medium'),
    lipStyle: pick(raw.lipStyle, ['natural', 'soft', 'full', 'gloss', 'heart', 'smirk'] as const, fallback.lipStyle ?? 'natural'),
    lipColor: color(raw.lipColor, fallback.lipColor ?? '#B84A64'),
    blushStyle: pick(raw.blushStyle, ['soft', 'none', 'sunburn', 'stripes', 'hearts'] as const, fallback.blushStyle ?? 'soft'),
    blushColor: color(raw.blushColor, fallback.blushColor ?? '#FF8FA3'),
    noseStyle: pick(raw.noseStyle, ['button', 'soft', 'straight', 'tiny'] as const, fallback.noseStyle ?? 'button'),
    facialHair: pick(raw.facialHair, ['none', 'stubble', 'mustache', 'goatee', 'beard'] as const, fallback.facialHair ?? 'none'),
  };
}

function validateStylePack(value: unknown): StylePackId {
  return value === 'calm' || value === 'playful' ? value : 'cute';
}

// ------------------------------------------------------------- socket ------
// ---------------------------------------------------- playback write-behind --
// High-frequency frames (music every second, movie seeks, play/pause) must
// never wait on the database: the latest frame lives in memory, is broadcast
// instantly, and is persisted a moment later. A slow pool can therefore not
// delay what the partner sees.
type Persisted<T> = { value: T; timer: NodeJS.Timeout | null };
const moviePlayback = new Map<string, Persisted<MovieSyncState | null>>();
const musicPlayback = new Map<string, Persisted<MusicState | null>>();

function persistSoon<T>(
  cache: Map<string, Persisted<T>>,
  roomId: string,
  write: (value: T) => Promise<unknown>,
): void {
  const hit = cache.get(roomId);
  if (!hit) return;
  if (hit.timer) clearTimeout(hit.timer);
  hit.timer = setTimeout(() => {
    hit.timer = null;
    void write(hit.value).catch((error) => console.warn('[sync] background save failed:', error));
  }, 500);
  hit.timer.unref?.();
}

async function movieStateFor(roomId: string): Promise<MovieSyncState | null> {
  const hit = moviePlayback.get(roomId);
  if (hit) return hit.value;
  const fromDb = await db.movie(roomId).catch(() => null);
  moviePlayback.set(roomId, { value: fromDb, timer: null });
  return fromDb;
}

async function musicStateFor(roomId: string): Promise<MusicState | null> {
  const hit = musicPlayback.get(roomId);
  if (hit) return hit.value;
  const fromDb = await db.music(roomId).catch(() => null);
  musicPlayback.set(roomId, { value: fromDb, timer: null });
  return fromDb;
}

function rememberMovie(roomId: string, state: MovieSyncState): void {
  const hit = moviePlayback.get(roomId) ?? { value: null, timer: null };
  hit.value = state;
  moviePlayback.set(roomId, hit);
}

function rememberMusic(roomId: string, state: MusicState): void {
  const hit = musicPlayback.get(roomId) ?? { value: null, timer: null };
  hit.value = state;
  musicPlayback.set(roomId, hit);
}

// Music frames arrive from both partners (play/pause, seeks, heartbeats and
// auto-advance). Serializing them per room keeps a load and a stale sync from
// landing out of order during the async database write.
const musicLocks = new Map<string, Promise<void>>();

// Sneak mode: a partner who taps the "sneak in" push link joins the room
// invisibly for 20 seconds — presence/activity broadcasts about them are
// suppressed server-side — then reveals themselves with a presence true.
// In-memory only (a restart simply ends every sneak silently).
const SNEAK_SECONDS = 20;
const stealth = new Map<string, { roomId: string; until: number; timer: NodeJS.Timeout }>();
const aloneNotifyAt = new Map<string, number>();

function stealthActive(userId: string): boolean {
  const entry = stealth.get(userId);
  if (!entry) return false;
  if (entry.until <= Date.now()) {
    clearTimeout(entry.timer);
    stealth.delete(userId);
    return false;
  }
  return true;
}

function clearStealth(userId: string, announce: boolean): void {
  const entry = stealth.get(userId);
  if (!entry) return;
  clearTimeout(entry.timer);
  stealth.delete(userId);
  if (announce) {
    // A sneaker who already left must not pop back "online" from the timer.
    if (!liveUserIdsIn(entry.roomId).has(userId)) return;
    void db.setPresence(userId, { online: true, lastSeen: Date.now() }).catch(() => undefined);
    io.to(entry.roomId).emit(Events.PRESENCE_UPDATE, { userId, online: true });
  }
}

function armStealth(userId: string, roomId: string): void {
  clearStealth(userId, false);
  const timer = setTimeout(() => clearStealth(userId, true), SNEAK_SECONDS * 1000);
  timer.unref?.();
  stealth.set(userId, { roomId, until: Date.now() + SNEAK_SECONDS * 1000, timer });
}
function withMusicLock<T>(roomId: string, task: () => Promise<T>): Promise<T> {
  const previous = musicLocks.get(roomId) ?? Promise.resolve();
  const run = previous.then(task, task);
  const settled = run.then(() => undefined, () => undefined);
  musicLocks.set(roomId, settled);
  void settled.then(() => {
    if (musicLocks.get(roomId) === settled) musicLocks.delete(roomId);
  });
  return run;
}

const MUSIC_QUEUE_MAX = 80;

function sanitizeMusicQueue(raw: unknown): MusicQueueItem[] {
  if (!Array.isArray(raw)) return [];
  const items: MusicQueueItem[] = [];
  for (const entry of raw.slice(0, MUSIC_QUEUE_MAX)) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const r = entry as Record<string, unknown>;
    const title = validateString(r.title, 160, '');
    const artist = validateString(r.artist, 120, 'Unknown artist');
    const preview = validateString(r.preview, 1600, '');
    if (!title || !preview) continue;
    let previewOk = false;
    try {
      const url = new URL(preview);
      previewOk = url.protocol === 'https:'
        || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
    } catch {
      previewOk = false;
    }
    if (!previewOk) continue;

    const youtubeIdRaw = validateString(r.youtubeId, 20, '');
    const youtubeId = /^[\w-]{11}$/.test(youtubeIdRaw) ? youtubeIdRaw : undefined;
    const kindRaw = r.kind;
    const kind = kindRaw === 'audio' || kindRaw === 'youtube' || kindRaw === 'soundcloud' || kindRaw === 'spotify'
      ? kindRaw
      : undefined;
    const coverRaw = validateString(r.cover, 1600, '');
    let cover: string | undefined;
    if (coverRaw) {
      try {
        const coverUrl = new URL(coverRaw);
        if (coverUrl.protocol === 'https:') cover = coverUrl.href;
      } catch {
        cover = undefined;
      }
    }
    const idRaw = validateString(r.id, 80, '').replace(/[^\w.-]/g, '_');
    const durationRaw = Number(r.duration);
    items.push({
      id: idRaw || `track-${items.length}`,
      title,
      artist,
      preview,
      ...(cover ? { cover } : {}),
      ...(Number.isFinite(durationRaw) && durationRaw > 0 ? { duration: sanitizeTime(durationRaw) } : {}),
      ...(r.full === true ? { full: true } : {}),
      ...(youtubeId ? { youtubeId } : {}),
      ...(kind ? { kind } : {}),
    });
  }
  return items;
}

function sanitizeQueueIndex(value: unknown, length: number): number {
  const index = Number(value);
  if (!Number.isInteger(index) || index < 0 || index >= length) return -1;
  return index;
}

// ----------------------------------------------------------- presence ------
// Last-seen lives in memory too: a failed database write must never make a
// connected partner look offline or get their seat reclaimed by the sweep.
// Games: keep the newest state in memory so both partners see a move the
// instant it happens, while the database write happens right after (debounced
// but never dropping keys — each flush sends every key changed since the last
// one).
type GameMemory = {
  state: GameState;
  pending: Record<string, unknown> | null;
  timer: NodeJS.Timeout | null;
};
const gameMemory = new Map<string, GameMemory>();
const gameKey = (roomId: string, game: string) => `${roomId}:${game}`;

function gameCachePut(roomId: string, game: string, state: GameState) {
  const key = gameKey(roomId, game);
  const existing = gameMemory.get(key);
  if (existing) {
    existing.state = state;
    return existing;
  }
  const entry: GameMemory = { state, pending: null, timer: null };
  gameMemory.set(key, entry);
  return entry;
}

function gameCacheGet(roomId: string, game: string): GameState | null {
  return gameMemory.get(gameKey(roomId, game))?.state ?? null;
}

function queueGamePersist(roomId: string, game: string, patch: Record<string, unknown>) {
  const key = gameKey(roomId, game);
  const entry = gameMemory.get(key);
  if (!entry) return;
  entry.pending = { ...(entry.pending ?? {}), ...patch };
  if (entry.timer) return;
  entry.timer = setTimeout(() => {
    const pending = entry.pending;
    entry.pending = null;
    entry.timer = null;
    if (!pending) return;
    void db.patchGame(roomId, game, pending).catch((error) => {
      console.warn('[game] background save failed:', error);
    });
  }, 250);
}

const presenceMemory = new Map<string, number>();
function markSeen(userId: string): void {
  presenceMemory.set(userId, Date.now());
}

io.on('connection', (socket) => {
  // Lightweight clock handshake: lets clients map local time onto server time
  // so shared timers (typing race, staring contest, blind portrait, rapid
  // fire) agree on deadlines regardless of device clock skew.
  socket.on(Events.TIME_SYNC, (payload: { t0?: unknown }, ack) => {
    const now = Date.now();
    const t0 = typeof payload?.t0 === 'number' && Number.isFinite(payload.t0) ? payload.t0 : now;
    if (typeof ack === 'function') ack({ ok: true, t0, serverNow: now });
  });

  socket.on(Events.IDENTIFY, async (payload: { name?: string; character?: Character }, ack) => {
    try {
      const name = validateString(payload?.name, 40, 'Guest');
      const character: Character = payload?.character ?? {
        id: randomUUID(),
        userId: '',
        name,
        skinTone: '#FFD9BE',
        hairStyle: 'wave',
        outfit: 'cozy-hoodie',
        stylePack: 'cute',
        accent: '#FF4D67',
      };
      const user = await db.createUser(name, character);
      const data = socket.data as SocketData;
      data.userId = user.id;
      data.user = user;
      data.rooms = new Map();
      await db.setPresence(user.id, { online: true, lastSeen: Date.now() });
      ack?.({ ok: true, user });
      socket.emit(Events.CONNECTED, { user });
    } catch (error) {
      ack?.({ ok: false, error: 'Failed to identify.' });
      console.error('[identify] Error:', error);
    }
  });

  socket.on(Events.RESUME, async (payload: { userId?: string }, ack) => {
    try {
      const userId = validateString(payload?.userId, 64, '');
      const user = await db.getUser(userId);
      if (!user) {
        ack?.({ ok: false, error: 'Session expired. Please start again.' });
        return;
      }
      const data = socket.data as SocketData;
      data.userId = user.id;
      data.user = user;
      data.rooms = new Map();
      await db.setPresence(user.id, { online: true, lastSeen: Date.now() });
      ack?.({ ok: true, user });
      socket.emit(Events.CONNECTED, { user });
    } catch (error) {
      ack?.({ ok: false, error: 'Failed to resume session.' });
      console.error('[resume] Error:', error);
    }
  });

  socket.on(
    Events.ROOM_CREATE,
    async (payload: { name?: string; activity?: ActivityType; season?: 'winter' | 'spring' | 'summer' | 'autumn' }, ack) => {
      try {
        const user = await requireUser(socket, ack);
        if (!user) return;
        const room = await db.createRoom({
          name: validateString(payload?.name, 60, 'Our room'),
          ownerId: user.id,
          activity: validateActivity(payload?.activity),
          season: validateSeason(payload?.season),
        });
        socket.join(room.id);
        rememberRoom(socket, room);
        ack?.({
          ok: true,
          ...await roomSnapshot(room),
          inviteUrl: `${CLIENT_ORIGIN}/room/${room.code}?token=${room.inviteToken}`,
        });
        io.to(room.id).emit(Events.PRESENCE_UPDATE, { userId: user.id, online: true });
      } catch (error) {
        ack?.({ ok: false, error: 'Failed to create room.' });
        console.error('[room:create] Error:', error);
      }
    },
  );

  socket.on(
    Events.ROOM_JOIN,
    async (payload: { code?: string; token?: string; sneak?: boolean | string }, ack) => {
      try {
        const user = await requireUser(socket, ack);
        if (!user) return;
        const code = validateString(payload?.code, 12, '');
        const token = validateString(payload?.token, 64, '');
        let existingRoom = await db.findRoom(code);
        if (existingRoom && !existingRoom.members.includes(user.id) && existingRoom.members.length >= 2) {
          // A hard disconnect can leave a ghost holding a seat. Free seats whose
          // socket is gone (or whose heartbeat stopped long ago) before turning
          // the partner away.
          const evicted = await db.evictStaleMembers(
            existingRoom.id,
            JOIN_EVICT_GRACE_MS,
            Date.now(),
            liveUserIdsIn(existingRoom.id),
          );
          evicted.forEach((evictedId) => {
            socket.to(existingRoom!.id).emit(Events.ROOM_MEMBER_LEFT, { userId: evictedId });
            socket.to(existingRoom!.id).emit(Events.PRESENCE_UPDATE, { userId: evictedId, online: false });
          });
          // Re-read: the previous check used the pre-eviction member list and
          // rejected partners even after a seat had been freed.
          existingRoom = await db.findRoom(existingRoom.id);
          if (existingRoom && existingRoom.members.length >= 2 && !existingRoom.members.includes(user.id)) {
            ack?.({ ok: false, error: 'This room already has two members. Ask them to close the room on their other device.' });
            return;
          }
        }
        const room = await db.joinRoom(code, token, user.id);
        if (!room) {
          ack?.({ ok: false, error: 'Invalid invite code or token.' });
          return;
        }
        socket.join(room.id);
        rememberRoom(socket, room);
        markSeen(user.id);
        const sneak = payload?.sneak === true || payload?.sneak === '1';
        if (sneak) armStealth(user.id, room.id);
        // Presence write and the one-shot snapshot run in parallel (one RTT
        // each on the pool) so joining never waits on a long query chain.
        const [, snapshot] = await Promise.all([
          db.setPresence(user.id, { online: !sneak, lastSeen: Date.now() }).catch(() => undefined),
          roomSnapshot(room),
        ]);
        ack?.({ ok: true, ...snapshot });
        if (!sneak) {
          socket.to(room.id).emit(Events.ROOM_MEMBER_JOINED, { user });
          io.to(room.id).emit(Events.PRESENCE_UPDATE, { userId: user.id, online: true });
          // Partner alone in the room? Alert them (max once per 5 minutes per
          // room) with a link that even offers a 20-second sneak peek 🥷.
          const other = snapshot.members.find((member) => member.id !== user.id);
          const otherOnline = Boolean(other && (other as { online?: unknown }).online === true);
          const lastNotified = aloneNotifyAt.get(room.id) ?? 0;
          if (other && !otherOnline && Date.now() - lastNotified > 5 * 60_000) {
            aloneNotifyAt.set(room.id, Date.now());
            void notifyRoom(room, user.id, {
              title: `💘 ${user.name} is in your room waiting for you`,
              body: 'Join them now — or sneak in quietly for 20 seconds to peek 🥷',
              url: `/room/${room.code}?token=${room.inviteToken}&sneak=1`,
              tag: 'alone',
            });
          }
        } else {
          io.to(room.id).emit(Events.PRESENCE_UPDATE, { userId: user.id, online: false });
        }
      } catch (error) {
        ack?.({ ok: false, error: 'Failed to join room.' });
        console.error('[room:join] Error:', error);
      }
    },
  );

  socket.on(
    Events.CHAT_SEND,
    async (payload: { roomId?: string; text?: string; kind?: string; replyToId?: string }, ack) => {
      try {
        const user = await requireUser(socket, ack);
        if (!user) return;
        const roomId = validateString(payload?.roomId, 64, '');
        const room = await resolveRoom(socket, roomId, ack);
        if (!room) return;
        // 8000 so an E2EE ciphertext of a long sweet message still fits.
        const text = validateString(payload?.text, 8000, '');
        if (!text) {
          ack?.({ ok: false, error: 'Message cannot be empty.' });
          return;
        }
        const CHAT_KINDS = ['text', 'sticker', 'gif', 'image', 'video', 'audio'] as const;
        const kind = CHAT_KINDS.includes(payload?.kind as (typeof CHAT_KINDS)[number])
          ? (payload.kind as (typeof CHAT_KINDS)[number])
          : 'text';
        const replyToId = validateString(payload?.replyToId, 64, '') || null;
        const [message] = await Promise.all([
          db.addMessage({
            id: randomUUID(),
            roomId: room.id,
            senderId: user.id,
            senderName: user.name,
            text,
            kind,
            createdAt: Date.now(),
            reactions: {},
            replyToId,
          }),
          db.setPresence(user.id, { typing: false }),
        ]);
        ack?.({ ok: true, message });
        io.to(room.id).emit(Events.CHAT_NEW, message);
        const isSnap = kind === 'image' || kind === 'video';
        void notifyRoom(room, user.id, {
          title: isSnap ? `${user.name} sent you a snap 📸` : `${user.name} sent you something 💗`,
          // Ciphertext must never leak into a lock-screen notification.
          body: isSnap
            ? 'Open your room to see it.'
            : text.startsWith('e2ee1.')
              ? 'A new private message — open your room to read it.'
              : text.slice(0, 140),
          url: `/room/${room.code}?token=${room.inviteToken}${isSnap ? '&tab=snap' : ''}`,
          tag: isSnap ? 'snap' : 'chat',
        });
      } catch (error) {
        ack?.({ ok: false, error: 'Failed to send message.' });
        console.error('[chat:send] Error:', error);
      }
    },
  );

  socket.on(Events.CHAT_DELETE, async (payload: { roomId?: string; messageId?: string }, ack) => {
    try {
      const user = await requireUser(socket, ack);
      if (!user) return;
      const roomId = validateString(payload?.roomId, 64, '');
      const room = await resolveRoom(socket, roomId, ack);
      if (!room) return;
      const messageId = validateString(payload?.messageId, 64, '');
      if (!messageId) {
        ack?.({ ok: false, error: 'Missing message id.' });
        return;
      }
      const deleted = await db.deleteMessage(room.id, messageId, user.id);
      if (!deleted) {
        ack?.({ ok: false, error: 'You can only delete your own messages.' });
        return;
      }
      io.to(room.id).emit(Events.CHAT_DELETED, {
        messageId: deleted.id,
        deletedAt: deleted.deletedAt ?? Date.now(),
      });
      ack?.({ ok: true });
    } catch (error) {
      ack?.({ ok: false, error: 'Failed to delete message.' });
      console.error('[chat:delete] Error:', error);
    }
  });

  socket.on(Events.CHAT_EDIT, async (payload: { roomId?: string; messageId?: string; text?: string }, ack) => {
    try {
      const user = await requireUser(socket, ack);
      if (!user) return;
      const roomId = validateString(payload?.roomId, 64, '');
      const room = await resolveRoom(socket, roomId, ack);
      if (!room) return;
      const messageId = validateString(payload?.messageId, 64, '');
      const text = validateString(payload?.text, 8000, '');
      if (!messageId || !text) {
        ack?.({ ok: false, error: 'Nothing to edit.' });
        return;
      }
      const edited = await db.editMessage(room.id, messageId, user.id, text);
      if (!edited) {
        ack?.({ ok: false, error: 'You can only edit your own messages.' });
        return;
      }
      io.to(room.id).emit(Events.CHAT_EDITED, {
        messageId: edited.id,
        text: edited.text,
        editedAt: edited.editedAt ?? Date.now(),
      });
      ack?.({ ok: true });
    } catch (error) {
      ack?.({ ok: false, error: 'Failed to edit message.' });
      console.error('[chat:edit] Error:', error);
    }
  });

  // Read receipts: remember the last message each member has seen per room
  // (session-only) and relay it so the sender can show "Seen".
  socket.on(Events.CHAT_SEEN, async (payload: { roomId?: string; messageId?: string }) => {
    try {
      const user = await requireUser(socket);
      if (!user) return;
      const roomId = validateString(payload?.roomId, 64, '');
      const room = await resolveRoom(socket, roomId);
      if (!room) return;
      const messageId = validateString(payload?.messageId, 64, '');
      if (!messageId) return;
      let seen = seenByRoom.get(room.id);
      if (!seen) {
        seen = new Map();
        seenByRoom.set(room.id, seen);
      }
      seen.set(user.id, messageId);
      io.to(room.id).emit(Events.CHAT_SEEN, { userId: user.id, messageId, at: Date.now() });
    } catch (error) {
      console.error('[chat:seen] Error:', error);
    }
  });

  socket.on(Events.CHAT_TYPING, async (payload: { roomId?: string; typing?: boolean }) => {
    try {
      const user = await requireUser(socket);
      if (!user) return;
      const roomId = validateString(payload?.roomId, 64, '');
      const room = await resolveRoom(socket, roomId);
      if (!room) return;
      await db.setPresence(user.id, { typing: validateBoolean(payload?.typing), lastSeen: Date.now() });
      socket.to(room.id).emit(Events.CHAT_TYPING, { userId: user.id, typing: validateBoolean(payload?.typing) });
    } catch (error) {
      console.error('[chat:typing] Error:', error);
    }
  });

  socket.on(
    Events.MEDIA_LOAD,
    async (
      payload: {
        roomId?: string;
        url?: string;
        mode?: 'movie' | 'anime';
        mediaType?: MediaType;
        category?: MediaCategory;
        title?: string;
      },
      ack,
    ) => {
      try {
        const user = await requireUser(socket, ack);
        if (!user) return;
        const roomId = validateString(payload?.roomId, 64, '');
        const room = await resolveRoom(socket, roomId, ack);
        if (!room) return;
        const url = validateString(payload?.url, 2000, '');
        const source = parseMediaUrl(url);
        if (!source) {
          ack?.({ ok: false, error: 'That link could not be parsed.' });
          return;
        }
        const [, state] = await Promise.all([
          db.setActivity(room.id, payload?.mode === 'anime' ? 'anime' : 'movie'),
          db.setMovie(room.id, {
            roomId: room.id,
            url: source.embedUrl ?? url,
            playing: false,
            time: 0,
            updatedAt: Date.now(),
            updatedBy: user.id,
            mediaType: validateMediaType(payload?.mediaType ?? payload?.mode),
            category: validateMediaCategory(payload?.category),
            title: validateString(payload?.title, 160, source.title),
          }),
          db.addTimeline({
            id: randomUUID(),
            roomId: room.id,
            type: 'media',
            label: `Added ${source.title}`,
            createdAt: Date.now(),
          }),
        ]);
        ack?.({ ok: true, source, state });
        rememberMovie(room.id, state);
        io.to(room.id).emit(Events.MEDIA_LOADED, { source, state });
      } catch (error) {
        ack?.({ ok: false, error: 'Failed to load media.' });
        console.error('[media:load] Error:', error);
      }
    },
  );

  // ---------------------------------------------------- shared media shelf --
  // Titles and songs imported from the couple's other apps (YouTube & YT Music
  // history, Spotify, MovieBox, Netflix, pasted links) and kept in Postgres so
  // both partners can pick up where they left off on any device.
  const shelfSources = new Set([
    'youtube', 'youtube-music', 'spotify', 'moviebox', 'netflix', 'archive', 'soundcloud', 'link',
  ]);
  const shelfKinds = new Set(['video', 'music', 'link']);
  const shelfStatuses = new Set(['wanted', 'watching', 'finished']);
  const isHttpUrl = (value: string) => /^https?:\/\//i.test(value);

  socket.on(Events.SHELF_REQUEST, async (payload: { roomId?: string }, ack) => {
    try {
      const roomId = validateString(payload?.roomId, 64, '');
      const room = await resolveRoom(socket, roomId);
      if (!room) return;
      const entries = await db.shelf(room.id);
      ack?.({ ok: true, entries });
      socket.emit(Events.SHELF_STATE, { entries });
    } catch (error) {
      ack?.({ ok: false, error: 'Could not load your saved shelf.' });
      console.error('[shelf:request] Error:', error);
    }
  });

  socket.on(Events.SHELF_IMPORT, async (payload: { roomId?: string; items?: unknown }, ack) => {
    try {
      const user = await requireUser(socket, ack);
      if (!user) return;
      const roomId = validateString(payload?.roomId, 64, '');
      const room = await resolveRoom(socket, roomId, ack);
      if (!room) return;
      const rawItems = Array.isArray(payload?.items) ? payload.items.slice(0, 80) : [];
      if (rawItems.length === 0) {
        ack?.({ ok: false, error: 'Nothing to import.' });
        return;
      }
      const now = Date.now();
      const entries: MediaShelfEntry[] = [];
      for (const raw of rawItems) {
        const item = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
        const url = validateString(item.url, 2000, '');
        if (!url || !isHttpUrl(url)) continue;
        const title = validateString(item.title, 180, url);
        const source = shelfSources.has(String(item.source)) ? (String(item.source) as MediaShelfEntry['source']) : 'link';
        const kind = shelfKinds.has(String(item.kind)) ? (String(item.kind) as MediaShelfEntry['kind']) : 'link';
        entries.push({
          id: randomUUID(),
          roomId: room.id,
          addedBy: user.id,
          addedByName: user.name,
          source,
          kind,
          title,
          url,
          note: validateString(item.note, 240, ''),
          status: 'wanted',
          progress: 0,
          positionSec: 0,
          durationSec: 0,
          createdAt: now,
          updatedAt: now,
        });
      }
      if (entries.length === 0) {
        ack?.({ ok: false, error: 'No valid http(s) links found in that import.' });
        return;
      }
      const shelf = await db.addShelfEntries(room.id, entries);
      ack?.({ ok: true, entries: shelf, added: entries.length });
      io.to(room.id).emit(Events.SHELF_STATE, { entries: shelf, updatedBy: user.id });
      void notifyRoom(room, user.id, {
        title: `${user.name} linked something new for you two`,
        body: `${entries.length} title${entries.length === 1 ? '' : 's'} from ${entries[0].source.replace('-', ' ')} — open them together`,
        url: `/room/${room.code}?token=${room.inviteToken}`,
        tag: 'shelf',
      });
    } catch (error) {
      ack?.({ ok: false, error: 'Could not import into your shared shelf.' });
      console.error('[shelf:import] Error:', error);
    }
  });

  socket.on(
    Events.SHELF_UPDATE,
    async (payload: { roomId?: string; id?: string; patch?: unknown }, ack) => {
      try {
        const user = await requireUser(socket, ack);
        if (!user) return;
        const roomId = validateString(payload?.roomId, 64, '');
        const room = await resolveRoom(socket, roomId, ack);
        if (!room) return;
        const id = validateString(payload?.id, 64, '');
        if (!id) {
          ack?.({ ok: false, error: 'Missing shelf item.' });
          return;
        }
        const raw = (payload?.patch && typeof payload.patch === 'object' && !Array.isArray(payload.patch)
          ? payload.patch
          : {}) as Record<string, unknown>;
        const patch: Partial<Pick<MediaShelfEntry, 'title' | 'note' | 'status' | 'progress' | 'positionSec' | 'durationSec'>> = {};
        if (typeof raw.title === 'string' && raw.title.trim()) patch.title = raw.title.trim().slice(0, 180);
        if (typeof raw.note === 'string') patch.note = raw.note.slice(0, 240);
        if (shelfStatuses.has(String(raw.status))) patch.status = String(raw.status) as MediaShelfEntry['status'];
        if (raw.progress !== undefined) patch.progress = validateNumber(raw.progress, 0, 1, 0);
        if (raw.positionSec !== undefined) patch.positionSec = validateNumber(raw.positionSec, 0, 86400, 0);
        if (raw.durationSec !== undefined) patch.durationSec = validateNumber(raw.durationSec, 0, 86400, 0);
        if (Object.keys(patch).length === 0) {
          ack?.({ ok: false, error: 'Nothing to update.' });
          return;
        }
        const updated = await db.updateShelfEntry(room.id, id, patch);
        if (!updated) {
          ack?.({ ok: false, error: 'That shelf item is gone.' });
          return;
        }
        const shelf = await db.shelf(room.id);
        ack?.({ ok: true, entry: updated, entries: shelf });
        io.to(room.id).emit(Events.SHELF_STATE, { entries: shelf, updatedBy: user.id });
      } catch (error) {
        ack?.({ ok: false, error: 'Could not update your shelf.' });
        console.error('[shelf:update] Error:', error);
      }
    },
  );

  socket.on(Events.SHELF_REMOVE, async (payload: { roomId?: string; id?: string }, ack) => {
    try {
      const user = await requireUser(socket, ack);
      if (!user) return;
      const roomId = validateString(payload?.roomId, 64, '');
      const room = await resolveRoom(socket, roomId, ack);
      if (!room) return;
      const id = validateString(payload?.id, 64, '');
      if (!id) {
        ack?.({ ok: false, error: 'Missing shelf item.' });
        return;
      }
      await db.removeShelfEntry(room.id, id);
      const shelf = await db.shelf(room.id);
      ack?.({ ok: true, entries: shelf });
      io.to(room.id).emit(Events.SHELF_STATE, { entries: shelf, updatedBy: user.id });
    } catch (error) {
      ack?.({ ok: false, error: 'Could not remove that item.' });
      console.error('[shelf:remove] Error:', error);
    }
  });

  socket.on(
    Events.QUEUE_UPDATE,
    async (payload: { roomId?: string; queue?: unknown }, ack) => {
      try {
        const user = await requireUser(socket, ack);
        if (!user) return;
        const roomId = validateString(payload?.roomId, 64, '');
        const room = await resolveRoom(socket, roomId, ack);
        if (!room) return;
        const items: MovieQueueItem[] = (Array.isArray(payload?.queue) ? payload.queue : [])
          .slice(0, 40)
          .map((raw) => {
            const item = raw as Partial<MovieQueueItem>;
            const source = parseMediaUrl(validateString(item.url, 2000, ''));
            if (!source) return null;
            return {
              id: validateString(item.id, 64, randomUUID()),
              url: source.embedUrl ?? validateString(item.url, 2000, ''),
              title: validateString(item.title, 160, source.title),
              mediaType: validateMediaType(item.mediaType),
              category: validateMediaCategory(item.category),
              addedBy: validateString(item.addedBy, 64, user.id),
              addedAt: validateNumber(item.addedAt, 0, Number.MAX_SAFE_INTEGER, Date.now()),
            };
          })
          .filter((item): item is MovieQueueItem => Boolean(item));
        const previousQueue = await db.queue(room.id);
        const previousIds = new Set(previousQueue.map((item) => item.id));
        const added = items.filter((item) => !previousIds.has(item.id));
        await db.setQueue(room.id, items);
        ack?.({ ok: true, queue: items });
        io.to(room.id).emit(Events.QUEUE_STATE, { queue: items, updatedBy: user.id });
        if (added.length > 0) {
          void notifyRoom(room, user.id, {
            title: `${user.name} added to your watch queue`,
            body: `“${added[0].title}” is ready to watch together`,
            url: `/room/${room.code}?token=${room.inviteToken}`,
            tag: 'queue',
          });
        }
      } catch (error) {
        ack?.({ ok: false, error: 'Failed to update the watch queue.' });
        console.error('[queue:update] Error:', error);
      }
    },
  );

  socket.on(
    Events.MOVIE_SYNC,
    async (payload: { roomId?: string; playing?: boolean; time?: unknown; url?: string }, ack) => {
      try {
        const user = await requireUser(socket, ack);
        if (!user) return;
        const roomId = validateString(payload?.roomId, 64, '');
        const room = await resolveRoom(socket, roomId, ack);
        if (!room) return;
        const current = await movieStateFor(room.id);
        // A late seek/pause from the previous title must not yank the new
        // movie's position. Clients tag every frame with the title it belongs
        // to; frames for another title are acknowledged but ignored.
        const syncUrl = validateString(payload?.url, 1600, '');
        if (syncUrl && current && current.url !== syncUrl) {
          ack?.({ ok: true, state: current, stale: true });
          return;
        }
        const incoming = {
          roomId: room.id,
          url: current?.url ?? '',
          mediaType: current?.mediaType ?? 'movie',
          category: current?.category ?? 'other',
          title: current?.title ?? '',
          playing: validateBoolean(payload?.playing),
          time: sanitizeTime(payload?.time),
          updatedAt: Date.now(),
          updatedBy: user.id,
        };
        const decision = acceptCommand(
          current ?? { ...incoming, updatedAt: 0 },
          incoming,
        );
        if (!decision.accepted) {
          ack?.({ ok: true, state: current, note: 'Command superseded by newer sync.' });
          return;
        }
        const state: MovieSyncState = {
          ...decision.frame,
          roomId: room.id,
          url: current?.url ?? '',
          mediaType: current?.mediaType ?? 'movie',
          category: current?.category ?? 'other',
          title: current?.title ?? '',
        };
        rememberMovie(room.id, state);
        persistSoon(moviePlayback, room.id, (value) =>
          value ? db.setMovie(room.id, value) : Promise.resolve());
        ack?.({ ok: true, state });
        socket.to(room.id).emit(Events.MOVIE_STATE, state);
      } catch (error) {
        ack?.({ ok: false, error: 'Failed to sync playback.' });
        console.error('[movie:sync] Error:', error);
      }
    },
  );

  socket.on(Events.MOVIE_REQUEST, async (payload: { roomId?: string }, ack) => {
    try {
      const roomId = validateString(payload?.roomId, 64, '');
      const room = await resolveRoom(socket, roomId);
      if (!room) return;
      const state = await movieStateFor(room.id);
      ack?.({ ok: true, state });
      if (state) socket.emit(Events.MOVIE_STATE, state);
    } catch (error) {
      console.error('[movie:state:request] Error:', error);
    }
  });

  socket.on(
    Events.INTERACTION,
    async (payload: { roomId?: string; action?: InteractionAction; emote?: unknown; stylePack?: StylePackId }, ack) => {
      try {
        const user = await requireUser(socket, ack);
        if (!user) return;
        const roomId = validateString(payload?.roomId, 64, '');
        const room = await resolveRoom(socket, roomId, ack);
        if (!room) return;
        const action = validateInteraction(payload?.action);
        const emote = validateEmote(payload?.emote);
        const output = orchestrate(action, user.id, validateStylePack(payload?.stylePack));
        // Ambient mirroring (taps, scrolls, typing…) drives the characters but
        // would flood "Our little history" with noise, so it isn't persisted.
        // The entry is built locally and written in the background: a click
        // must never wait on a database round trip.
        const entry = AMBIENT_INTERACTIONS.has(action)
          ? null
          : {
              id: randomUUID(),
              roomId: room.id,
              type: emote ? `emote:${emote}` : output.timelineType,
              label: emote ? `${user.name} · ${emote} emote` : `${user.name} · ${action.toLowerCase().replaceAll('_', ' ')}`,
              animation: output.event.animation,
              particles: output.particles?.type,
              createdAt: Date.now(),
            };
        if (entry) void db.addTimeline(entry).catch(() => undefined);
        const update = {
          userId: user.id,
          userName: user.name,
          ...output,
          emote,
          entry,
        };
        ack?.({ ok: true, update });
        io.to(room.id).emit(Events.CHARACTER_UPDATE, update);
        if (entry) {
          io.to(room.id).emit(Events.TIMELINE_NEW, entry);
          // Push keeps the offline partner in the loop for what the other "did".
          void notifyRoom(room, user.id, {
            title: `${user.name} ${emote ? `sent ${emote}` : 'did something'}`,
            body: entry.label,
            url: `/room/${room.code}?token=${room.inviteToken}`,
            tag: 'room',
          });
        }
      } catch (error) {
        ack?.({ ok: false, error: 'Failed to process interaction.' });
        console.error('[interaction:trigger] Error:', error);
      }
    },
  );

  socket.on(
    Events.CHARACTER_SET,
    async (payload: { roomId?: string; character?: unknown }, ack) => {
      try {
        const user = await requireUser(socket, ack);
        if (!user) return;
        const roomId = validateString(payload?.roomId, 64, '');
        const room = await resolveRoom(socket, roomId, ack);
        if (!room) return;
        const next = validateCharacter(payload?.character, user.character);
        const updated = await db.setCharacter(user.id, next);
        if (!updated) {
          ack?.({ ok: false, error: 'Could not save your look.' });
          return;
        }
        // Keep this socket's cached user in sync so later actions see the new look.
        (socket.data as SocketData).user = updated;
        ack?.({ ok: true, character: updated.character });
        io.to(room.id).emit(Events.CHARACTER_CHANGED, { userId: user.id, character: updated.character });
      } catch (error) {
        ack?.({ ok: false, error: 'Failed to update character.' });
        console.error('[character:set] Error:', error);
      }
    },
  );

  socket.on(
    Events.CALL_SIGNAL,
    async (payload: { roomId?: string; toUserId?: string; signal?: unknown }, ack) => {
      try {
        const user = await requireUser(socket, ack);
        if (!user) return;
        const roomId = validateString(payload?.roomId, 64, '');
        const room = await resolveRoom(socket, roomId, ack);
        if (!room) return;
        const toUserId = validateString(payload?.toUserId, 64, '');
        const signal = payload?.signal;
        if (!toUserId || toUserId === user.id || !signal || typeof signal !== 'object' || Array.isArray(signal)) {
          ack?.({ ok: false, error: 'Invalid call signal.' });
          return;
        }
        if (JSON.stringify(signal).length > 32768) {
          ack?.({ ok: false, error: 'Call signal too large.' });
          return;
        }
        ack?.({ ok: true });
        io.to(room.id).emit(Events.CALL_SIGNAL, { fromUserId: user.id, toUserId, signal });
        // Ring the partner's phone even if the tab is closed.
        const type = (signal as { type?: string }).type;
        if (type === 'offer') {
          void notifyRoom(room, user.id, {
            title: `${user.name} is calling you 💞`,
            body: 'Tap to join the call.',
            url: `/room/${room.code}?token=${room.inviteToken}`,
            tag: 'call',
          });
        }
      } catch (error) {
        ack?.({ ok: false, error: 'Failed to relay call signal.' });
        console.error('[call:signal] Error:', error);
      }
    },
  );

  socket.on(
    Events.CALL_HANGUP,
    async (payload: { roomId?: string; toUserId?: string }, ack) => {
      try {
        const user = await requireUser(socket, ack);
        if (!user) return;
        const roomId = validateString(payload?.roomId, 64, '');
        const room = await resolveRoom(socket, roomId, ack);
        if (!room) return;
        const toUserId = validateString(payload?.toUserId, 64, '');
        if (toUserId && toUserId !== user.id) {
          io.to(room.id).emit(Events.CALL_HANGUP, { fromUserId: user.id, toUserId });
        }
        ack?.({ ok: true });
      } catch (error) {
        ack?.({ ok: false, error: 'Failed to end call.' });
        console.error('[call:hangup] Error:', error);
      }
    },
  );

  socket.on(
    Events.SNAP_SIGNAL,
    async (payload: { roomId?: string; toUserId?: string; signal?: unknown }, ack) => {
      try {
        const user = await requireUser(socket, ack);
        if (!user) return;
        const roomId = validateString(payload?.roomId, 64, '');
        const room = await resolveRoom(socket, roomId, ack);
        if (!room) return;
        const toUserId = validateString(payload?.toUserId, 64, '');
        const signal = payload?.signal;
        if (!toUserId || toUserId === user.id || !signal || typeof signal !== 'object' || Array.isArray(signal)) {
          ack?.({ ok: false, error: 'Invalid snap signal.' });
          return;
        }
        if (JSON.stringify(signal).length > 32768) {
          ack?.({ ok: false, error: 'Snap signal too large.' });
          return;
        }
        ack?.({ ok: true });
        io.to(room.id).emit(Events.SNAP_SIGNAL, { fromUserId: user.id, toUserId, signal });
        const type = (signal as { type?: string }).type;
        if (type === 'invite') {
          void notifyRoom(room, user.id, {
            title: `${user.name} wants to Snap together 📸`,
            body: 'Tap to join the live snap with filters.',
            url: `/room/${room.code}?token=${room.inviteToken}&tab=snap`,
            tag: 'snap',
          });
        }
      } catch (error) {
        ack?.({ ok: false, error: 'Failed to relay snap signal.' });
        console.error('[snap:signal] Error:', error);
      }
    },
  );

  socket.on(
    Events.LIVE_FACE,
    async (payload: { roomId?: string; weights?: Record<string, unknown> }, ack) => {
      try {
        const user = await requireUser(socket, ack);
        if (!user) return;
        const roomId = validateString(payload?.roomId, 64, '');
        const room = await resolveRoom(socket, roomId, ack);
        if (!room) return;
        const raw = (payload?.weights && typeof payload.weights === 'object' ? payload.weights : {}) as Record<string, unknown>;
        const weights = {
          jaw: validateNumber(raw.jaw, 0, 1, 0),
          smile: validateNumber(raw.smile, 0, 1, 0),
          blink: validateNumber(raw.blink, 0, 1, 0),
          brow: validateNumber(raw.brow, 0, 1, 0),
          rotX: validateNumber(raw.rotX, -1, 1, 0),
          rotY: validateNumber(raw.rotY, -1, 1, 0),
        };
        ack?.({ ok: true });
        io.to(room.id).emit(Events.LIVE_FACE, { fromUserId: user.id, weights });
      } catch (error) {
        ack?.({ ok: false, error: 'Failed to relay live face.' });
        console.error('[live:face] Error:', error);
      }
    },
  );

  socket.on(Events.REACTION_SEND, async (
    payload: { roomId?: string; messageId?: string; emoji?: string },
    ack,
  ) => {
    try {
      const user = await requireUser(socket);
      if (!user) return;
      const roomId = validateString(payload?.roomId, 64, '');
      const room = await resolveRoom(socket, roomId);
      if (!room) return;
      const emoji = validateString(payload?.emoji, 8, '❤️');
      const allowedEmoji = ['❤️', '😂', '😮', '🥺', '🔥', '✨', '👏', '💗'];
      // Curated reactions plus the wider chat picker set.
      const extraEmoji = ['❤️','😂','🥺','😍','😘','🔥','👀','💯','🙈','✨','💋','🤗','😭','😅','🤍','💖','🥰','😏','🫶','💌','😴','😤'];
      if (!allowedEmoji.includes(emoji) && !extraEmoji.includes(emoji)) {
        ack?.({ ok: false, error: 'Unsupported reaction.' });
        return;
      }
      const messageId = validateString(payload.messageId, 64, '');
      if (messageId) {
        const message = await db.reactToMessage(room.id, messageId, emoji);
        if (!message) {
          ack?.({ ok: false, error: 'Message not found.' });
          return;
        }
        io.to(room.id).emit(Events.CHAT_REACTION_UPDATE, {
          messageId: message.id,
          reactions: message.reactions,
        });
      }
      io.to(room.id).emit(Events.REACTION_NEW, {
        userId: user.id,
        emoji,
        at: Date.now(),
      });
      void notifyRoom(room, user.id, {
        title: `${user.name} reacted ${emoji}`,
        body: messageId ? 'They reacted to your message 💞' : `A floating ${emoji} crossed your room`,
        url: `/room/${room.code}?token=${room.inviteToken}`,
        tag: 'reaction',
      });
      ack?.({ ok: true });
    } catch (error) {
      console.error('[reaction:send] Error:', error);
    }
  });

  let presenceWriteInFlight = false;
  socket.on(Events.PRESENCE_HEARTBEAT, async (payload: { roomId?: string; typing?: boolean }) => {
    try {
      const user = await requireUser(socket);
      if (!user) return;
      const roomId = validateString(payload?.roomId, 64, '');
      const room = await resolveRoom(socket, roomId);
      if (!room) return;
      // Presence is cosmetic: never make this socket wait on (or queue behind)
      // a struggling database, and never pile up overlapping writes.
      const typing = validateBoolean(payload?.typing);
      markSeen(user.id);
      if (stealthActive(user.id)) {
        // Sneaking: stay invisible — no presence broadcast, DB stays offline.
        if (presenceWriteInFlight) return;
        presenceWriteInFlight = true;
        void db.setPresence(user.id, { online: false, typing: false, lastSeen: Date.now() })
          .catch(() => undefined)
          .finally(() => {
            presenceWriteInFlight = false;
          });
        return;
      }
      // Broadcast from memory first - the database write can take its time.
      io.to(room.id).emit(Events.PRESENCE_UPDATE, { userId: user.id, online: true, typing });
      if (presenceWriteInFlight) return;
      presenceWriteInFlight = true;
      void db.setPresence(user.id, {
        online: true,
        typing,
        lastSeen: Date.now(),
      })
        .catch(() => undefined)
        .finally(() => {
          presenceWriteInFlight = false;
        });
    } catch (error) {
      console.error('[presence:heartbeat] Error:', error);
    }
  });

  // Sneak peek: join invisibly for 20s, then reveal (presence flips online).
  socket.on(Events.SNEAK_START, async (payload: { roomId?: string }, ack) => {
    try {
      const user = await requireUser(socket, ack);
      if (!user) return;
      const roomId = validateString(payload?.roomId, 64, '');
      const room = await resolveRoom(socket, roomId, ack);
      if (!room) return;
      armStealth(user.id, room.id);
      await db.setPresence(user.id, { online: false, typing: false, lastSeen: Date.now() }).catch(() => undefined);
      io.to(room.id).emit(Events.PRESENCE_UPDATE, { userId: user.id, online: false });
      ack?.({ ok: true, seconds: SNEAK_SECONDS });
    } catch (error) {
      ack?.({ ok: false, error: 'Could not start sneak mode.' });
      console.error('[sneak:start] Error:', error);
    }
  });

  socket.on(Events.SNEAK_END, async (_payload: { roomId?: string }, ack) => {
    try {
      const user = await requireUser(socket, ack);
      if (!user) return;
      clearStealth(user.id, true);
      ack?.({ ok: true });
    } catch (error) {
      ack?.({ ok: false, error: 'Could not end sneak mode.' });
      console.error('[sneak:end] Error:', error);
    }
  });

  socket.on(
    Events.GAME_ACTION,
    async (payload: {
      roomId?: string;
      game?: string;
      action?: 'tap' | 'reset' | 'patch' | 'open';
      patch?: Record<string, unknown>;
    }, ack) => {
      try {
        const user = await requireUser(socket, ack);
        if (!user) return;
        const roomId = validateString(payload?.roomId, 64, '');
        const room = await resolveRoom(socket, roomId, ack);
        if (!room) return;
        const game = validateString(payload?.game, 40, 'glow-sync');
        const allowed = new Set([
          'glow-sync', 'heart-link', 'tap-race',
          'question-ladder', 'truth-dare', 'know-me', 'story-madlibs',
          'compliment-duel', 'pictionary', 'would-you-rather', 'twenty-questions',
          'two-truths-wish', 'memory-capsule', 'gratitude-jar', 'date-roulette',
          'love-dice', 'vibe-guess', 'dream-board',
          'geo-guess', 'blind-portrait', 'pillow-fort', 'escape-clues',
          'trivia-showdown', 'try-not-laugh', 'word-chain', 'staring-contest',
          'memory-match', 'tic-tac-toe', 'connect-four', 'love-fleet', 'typing-race', 'rapid-fire', 'custom-create',
          'reversi', 'wordle-duo', 'hangman', 'stickman-duel', 'love-coupons',
          'chess-duel', 'duo-2048', 'minesweeper',
          'checkers', 'dots-boxes', 'mancala',
        ]);
        if (!allowed.has(game)) {
          ack?.({ ok: false, error: 'Unsupported game.' });
          return;
        }
        if (!payload?.action) {
          ack?.({ ok: false, error: 'A game action is required.' });
          return;
        }
        let state: GameState;
        if (payload.action === 'reset') {
          const cached = gameMemory.get(gameKey(room.id, game));
          if (cached?.timer) clearTimeout(cached.timer);
          if (cached) {
            cached.timer = null;
            cached.pending = null;
          }
          state = await db.resetGame(room.id, game);
          gameCachePut(room.id, game, state);
          ack?.({ ok: true, state });
          io.to(room.id).emit(Events.GAME_STATE, state);
          return;
        } else if (payload.action === 'open') {
          state = gameCacheGet(room.id, game) ?? await db.openGame(room.id, game);
          gameCachePut(room.id, game, state);
          ack?.({ ok: true, state });
          io.to(room.id).emit(Events.GAME_STATE, state);
          return;
        } else if (payload.action === 'patch') {
          const raw = payload.patch && typeof payload.patch === 'object' && !Array.isArray(payload.patch)
            ? (payload.patch as Record<string, unknown>)
            : null;
          if (!raw) {
            ack?.({ ok: false, error: 'A patch object is required.' });
            return;
          }
          // Bound payload size and only allow JSON-safe primitives/arrays/objects.
          const safe = JSON.parse(JSON.stringify(raw)) as Record<string, unknown>;
          const bytes = JSON.stringify(safe).length;
          if (bytes > 32000) {
            ack?.({ ok: false, error: 'Game update is too large.' });
            return;
          }
          const current = gameCacheGet(room.id, game);
          if (current) {
            // Instant: merge in memory, broadcast now, persist just after.
            state = {
              roomId: room.id,
              game,
              state: { ...current.state, ...safe },
              updatedAt: Date.now(),
            } satisfies GameState;
            gameCachePut(room.id, game, state);
            queueGamePersist(room.id, game, safe);
            ack?.({ ok: true, state });
            io.to(room.id).emit(Events.GAME_STATE, state);
            return;
          }
          state = await db.patchGame(room.id, game, safe);
          gameCachePut(room.id, game, state);
          ack?.({ ok: true, state });
          io.to(room.id).emit(Events.GAME_STATE, state);
          return;
        } else {
          // tap: supported by all games; for prompt games it increments a generic counter.
          const current = gameCacheGet(room.id, game);
          if (current) {
            const taps = { ...((current.state.taps as Record<string, number> | undefined) ?? {}) };
            const nextTaps = (taps[user.id] ?? 0) + 1;
            taps[user.id] = nextTaps;
            const target = game === 'tap-race' ? 20 : 100;
            const glowIncrement = game === 'heart-link' ? 6 : game === 'tap-race' ? 5 : 4;
            const glow = game === 'tap-race'
              ? Math.min(100, nextTaps * 5)
              : Math.min(100, (Number(current.state.glow) || 0) + glowIncrement);
            const winner = game === 'tap-race' && nextTaps >= target
              ? user.id
              : ((current.state.winner as string | null) ?? null);
            const patch = { glow, taps, target, winner };
            state = {
              roomId: room.id,
              game,
              state: { ...current.state, ...patch },
              updatedAt: Date.now(),
            } satisfies GameState;
            gameCachePut(room.id, game, state);
            queueGamePersist(room.id, game, patch);
            ack?.({ ok: true, state });
            io.to(room.id).emit(Events.GAME_STATE, state);
            return;
          }
          state = await db.tapGame(room.id, game, user.id);
          gameCachePut(room.id, game, state);
          ack?.({ ok: true, state });
          io.to(room.id).emit(Events.GAME_STATE, state);
          return;
        }
      } catch (error) {
        ack?.({ ok: false, error: 'Failed to update game.' });
        console.error('[game:action] Error:', error);
      }
    },
  );

  socket.on(
    Events.ROOM_ACTIVITY,
    async (payload: { roomId?: string; activity?: ActivityType }, ack) => {
      try {
        const user = await requireUser(socket, ack);
        if (!user) return;
        const roomId = validateString(payload?.roomId, 64, '');
        const room = await resolveRoom(socket, roomId, ack);
        if (!room) return;
        if (stealthActive(user.id)) {
          // Sneaking partners look without changing the room's activity.
          ack?.({ ok: true, activity: validateActivity(payload?.activity) });
          return;
        }
        const activity = validateActivity(payload?.activity);
        await db.setActivity(room.id, activity);
        ack?.({ ok: true, activity });
        io.to(room.id).emit(Events.ROOM_ACTIVITY_UPDATE, { activity });
      } catch (error) {
        ack?.({ ok: false, error: 'Failed to change activity.' });
        console.error('[room:activity] Error:', error);
      }
    },
  );

  socket.on(
    Events.WAVE_UPDATE,
    async (payload: { roomId?: string; waveId?: unknown; patch?: unknown }, ack) => {
      try {
        const user = await requireUser(socket, ack);
        if (!user) return;
        const roomId = validateString(payload?.roomId, 64, '');
        const room = await resolveRoom(socket, roomId, ack);
        if (!room) return;
        const waveId = validateWaveId(payload?.waveId);
        const patch = validateWavePatch(payload?.patch);
        if (!waveId || !patch) {
          ack?.({ ok: false, error: 'A valid wave ID and state patch are required.' });
          return;
        }
        const state = await db.patchWave(room.id, waveId, patch, user.id);
        ack?.({ ok: true, state });
        io.to(room.id).emit(Events.WAVE_STATE, state);
      } catch (error) {
        ack?.({ ok: false, error: 'Failed to update Couple OS wave.' });
        console.error('[wave:update] Error:', error);
      }
    },
  );

  socket.on(Events.WAVE_REQUEST, async (payload: { roomId?: string }, ack) => {
    try {
      const roomId = validateString(payload?.roomId, 64, '');
      const room = await resolveRoom(socket, roomId);
      if (!room) return;
      ack?.({ ok: true, waves: await db.waves(room.id) });
    } catch (error) {
      console.error('[wave:state:request] Error:', error);
    }
  });

  socket.on(
    Events.AI_REQUEST,
    (
      payload: { roomId?: string; prompt?: string; context?: string[] },
      ack,
    ) => {
      void (async () => {
        try {
          const user = await requireUser(socket, ack);
          if (!user) return;
          const roomId = validateString(payload?.roomId, 64, '');
          const room = await resolveRoom(socket, roomId, ack);
          if (!room) return;
          const prompt = validateString(payload?.prompt, 1000, '');
          if (!prompt) {
            ack?.({ ok: false, error: 'A companion prompt is required.' });
            return;
          }
          const context = Array.isArray(payload?.context)
            ? payload.context.slice(0, 12).map((item) => validateString(item, 500, ''))
            : [];
          const response = await askCompanion(prompt, context);
          await db.addAiResponse({
            id: randomUUID(),
            roomId: room.id,
            userId: user.id,
            prompt,
            response: {
              text: response.text,
              createdAt: response.createdAt,
            },
            model: response.model,
            provider: response.provider,
            createdAt: response.createdAt,
          });
          await db.patchWave(room.id, 15, { response }, user.id);
          await db.patchWave(room.id, 70, { response }, user.id);
          ack?.({ ok: true, response });
          io.to(room.id).emit(Events.AI_RESPONSE, {
            userId: user.id,
            response,
          });
        } catch (error) {
          const message = error instanceof CompanionProviderError
            ? error.message
            : 'AI companion request failed.';
          ack?.({ ok: false, error: message });
          console.error('[ai:request] Error:', error);
        }
      })();
    },
  );

  socket.on(
    Events.BIOMETRIC_SAMPLE,
    async (payload: { roomId?: string; sample?: BiometricSample }, ack) => {
      try {
        const user = await requireUser(socket, ack);
        if (!user) return;
        const roomId = validateString(payload?.roomId, 64, '');
        const room = await resolveRoom(socket, roomId, ack);
        if (!room) return;
        const sample = payload?.sample;
        if (
          !sample
          || (sample.kind !== 'heartbeat' && sample.kind !== 'breathing')
          || !Number.isFinite(sample.value)
          || sample.value <= 0
          || !['healthkit', 'googlefit', 'camera-ppg', 'microphone', 'accelerometer'].includes(sample.source)
        ) {
          ack?.({ ok: false, error: 'A valid real biometric sample is required.' });
          return;
        }
        const normalized: BiometricSample = {
          userId: user.id,
          kind: sample.kind,
          value: validateNumber(sample.value, 0.1, 300, 0),
          unit: sample.kind === 'heartbeat' ? 'bpm' : 'brpm',
          source: sample.source,
          sampledAt: validateNumber(sample.sampledAt, 0, Date.now(), Date.now()),
        };
        const waveId: WaveId = normalized.kind === 'heartbeat' ? 3 : 4;
        await db.addBiometricSample(room.id, normalized);
        const categoryWave = await db.patchWave(room.id, waveId, { sample: normalized }, user.id);
        const healthWave = await db.patchWave(room.id, 18, { sample: normalized }, user.id);
        ack?.({ ok: true, sample: normalized });
        io.to(room.id).emit(Events.BIOMETRIC_STATE, normalized);
        io.to(room.id).emit(Events.WAVE_STATE, categoryWave);
        io.to(room.id).emit(Events.WAVE_STATE, healthWave);
      } catch (error) {
        ack?.({ ok: false, error: 'Failed to store biometric sample.' });
        console.error('[biometric:sample] Error:', error);
      }
    },
  );

  socket.on(
    Events.WORLD_UPDATE,
    async (payload: { roomId?: string; patch?: Record<string, unknown> }, ack) => {
      try {
        const user = await requireUser(socket, ack);
        if (!user) return;
        const roomId = validateString(payload?.roomId, 64, '');
        const room = await resolveRoom(socket, roomId, ack);
        if (!room) return;
        const state = await db.patchWorld(
          room.id,
          (payload?.patch ?? {}) as Partial<import('@luminova/types').WorldState>,
        );
        ack?.({ ok: true, state });
        io.to(room.id).emit(Events.WORLD_STATE, state);
      } catch (error) {
        ack?.({ ok: false, error: 'Failed to update world.' });
        console.error('[world:update] Error:', error);
      }
    },
  );

  // Drawing together
  socket.on(
    Events.DRAWING_STROKE,
    async (payload: { roomId?: string; stroke?: Omit<DrawingStroke, 'id' | 'roomId' | 'createdAt'> }, ack) => {
      try {
        const user = await requireUser(socket, ack);
        if (!user) return;
        const roomId = validateString(payload?.roomId, 64, '');
        const room = await resolveRoom(socket, roomId, ack);
        if (!room) return;
        if (!payload?.stroke) {
          ack?.({ ok: false, error: 'Stroke data required.' });
          return;
        }
        if (!Array.isArray(payload.stroke.points) || payload.stroke.points.length === 0) {
          ack?.({ ok: false, error: 'Stroke points required.' });
          return;
        }
        const points = payload.stroke.points
          .slice(0, 1000)
          .map((point) => ({
            x: validateNumber(point?.x, 0, 1, 0),
            y: validateNumber(point?.y, 0, 1, 0),
          }));
        const stroke: DrawingStroke = {
          id: randomUUID(),
          roomId: room.id,
          userId: user.id,
          userName: user.name,
          color: validateString(payload.stroke.color, 16, '#FF4D67'),
          width: validateNumber(payload.stroke.width, 1, 50, 4),
          points,
          createdAt: Date.now(),
        };
        await db.addStroke(stroke);
        ack?.({ ok: true, stroke });
        io.to(room.id).emit(Events.DRAWING_STROKE, stroke);
      } catch (error) {
        ack?.({ ok: false, error: 'Failed to add stroke.' });
        console.error('[drawing:stroke] Error:', error);
      }
    },
  );

  socket.on(Events.DRAWING_CLEAR, async (payload: { roomId?: string }, ack) => {
    try {
      const user = await requireUser(socket);
      if (!user) return;
      const roomId = validateString(payload?.roomId, 64, '');
      const room = await resolveRoom(socket, roomId);
      if (!room) return;
      await db.clearDrawing(room.id);
      ack?.({ ok: true });
      io.to(room.id).emit(Events.DRAWING_CLEAR, { clearedBy: user.id });
    } catch (error) {
      console.error('[drawing:clear] Error:', error);
    }
  });

  socket.on(Events.DRAWING_STATE, async (payload: { roomId?: string }, ack) => {
    try {
      const roomId = validateString(payload?.roomId, 64, '');
      const room = await resolveRoom(socket, roomId);
      if (!room) return;
      const strokes = await db.drawing(room.id);
      ack?.({ ok: true, strokes });
    } catch (error) {
      console.error('[drawing:state] Error:', error);
    }
  });

  // Shared music
  socket.on(
    Events.MUSIC_LOAD,
    async (
      payload: {
        roomId?: string;
        url?: string;
        kind?: unknown;
        playing?: unknown;
        time?: unknown;
        queue?: unknown;
        queueIndex?: unknown;
        autoplay?: unknown;
        repeat?: unknown;
        fromIndex?: unknown;
        fromUrl?: string;
      },
      ack,
    ) => {
      try {
        const user = await requireUser(socket, ack);
        if (!user) return;
        const roomId = validateString(payload?.roomId, 64, '');
        const room = await resolveRoom(socket, roomId, ack);
        if (!room) return;
        const parsed = parseMusicUrl(validateString(payload?.url, 2000, ''));
        if (!parsed) {
          ack?.({ ok: false, error: 'Use a YouTube Music/video, SoundCloud track, or direct secure audio link.' });
          return;
        }
        await withMusicLock(room.id, async () => {
          const previous = await musicStateFor(room.id);
          // Auto-advance / "next" carries the index it started from so the
          // second partner's identical click is ignored once the first lands.
          const fromIndexRaw = Number(payload?.fromIndex);
          const fromIndex = Number.isInteger(fromIndexRaw) ? fromIndexRaw : null;
          if (fromIndex !== null && previous && typeof previous.queueIndex === 'number') {
            const fromUrl = typeof payload?.fromUrl === 'string' ? payload.fromUrl : '';
            if (previous.queueIndex !== fromIndex || (fromUrl && previous.url !== fromUrl)) {
              ack?.({ ok: true, state: previous, stale: true });
              return;
            }
          }

          const queue = payload?.queue === undefined ? [] : sanitizeMusicQueue(payload.queue);
          let queueIndex = queue.length ? sanitizeQueueIndex(payload?.queueIndex, queue.length) : -1;
          if (queue.length && queueIndex < 0) {
            queueIndex = queue.findIndex((item) =>
              item.preview === parsed.url || (Boolean(item.youtubeId) && item.youtubeId === parsed.youtubeVideoId),
            );
            if (queueIndex < 0) queueIndex = 0;
          }
          const playing = payload?.playing === undefined ? false : validateBoolean(payload.playing);
          const autoplay = payload?.autoplay === undefined ? true : validateBoolean(payload.autoplay);
          const repeat = validateRepeat(payload?.repeat, previous?.repeat ?? 'off');
          const saved = await db.setMusic(room.id, {
            roomId: room.id,
            url: parsed.url,
            kind: parsed.kind,
            playing,
            time: sanitizeTime(payload?.time),
            updatedAt: Date.now(),
            updatedBy: user.id,
          });
          // The database row has no queue columns; keep the shared playlist in
          // the in-memory frame that both partners receive.
          const state: MusicState = {
            ...saved,
            queue,
            queueIndex,
            autoplay,
            repeat,
          };
          rememberMusic(room.id, state);
          ack?.({ ok: true, state });
          io.to(room.id).emit(Events.MUSIC_STATE, state);
        });
      } catch (error) {
        ack?.({ ok: false, error: 'Failed to load music.' });
        console.error('[music:load] Error:', error);
      }
    },
  );

  socket.on(
    Events.MUSIC_SYNC,
    async (
      payload: { roomId?: string; playing?: boolean; time?: unknown; autoplay?: unknown; repeat?: unknown; url?: string },
      ack,
    ) => {
      try {
        const user = await requireUser(socket, ack);
        if (!user) return;
        const roomId = validateString(payload?.roomId, 64, '');
        const room = await resolveRoom(socket, roomId, ack);
        if (!room) return;
        await withMusicLock(room.id, async () => {
          const current = await musicStateFor(room.id);
          if (!current) {
            ack?.({ ok: false, error: 'No music loaded.' });
            return;
          }
          // A heartbeat/seek from the previous track can arrive right after the
          // queue advanced. Applying it would pause or seek the new song, so
          // syncs are tagged with the track they belong to and stale ones are
          // ignored.
          const syncUrl = validateString(payload?.url, 1600, '');
          if (syncUrl && current.url !== syncUrl) {
            ack?.({ ok: true, state: current, stale: true });
            return;
          }
          const state: MusicState = {
            ...current,
            playing: validateBoolean(payload?.playing),
            time: sanitizeTime(payload?.time),
            ...(payload?.autoplay === undefined ? {} : { autoplay: validateBoolean(payload.autoplay) }),
            ...(payload?.repeat === undefined ? {} : { repeat: validateRepeat(payload.repeat, current.repeat ?? 'off') }),
            updatedAt: Date.now(),
            updatedBy: user.id,
          };
          rememberMusic(room.id, state);
          // Persist only the columns the database knows about; the queue stays
          // in the in-memory state above.
          persistSoon(musicPlayback, room.id, (value) =>
            value
              ? db.setMusic(room.id, {
                  roomId: value.roomId,
                  url: value.url,
                  kind: value.kind,
                  playing: value.playing,
                  time: value.time,
                  updatedAt: value.updatedAt,
                  updatedBy: value.updatedBy,
                })
              : Promise.resolve());
          ack?.({ ok: true, state });
          io.to(room.id).emit(Events.MUSIC_STATE, state);
        });
      } catch (error) {
        ack?.({ ok: false, error: 'Failed to sync music.' });
        console.error('[music:sync] Error:', error);
      }
    },
  );

  // Shared lyrics pad: both partners edit the same text while a track plays.
  // Kept in the in-memory music frame (like the queue) - no database columns.
  socket.on(
    Events.MUSIC_LYRICS,
    async (payload: { roomId?: string; lyrics?: unknown }, ack) => {
      try {
        const user = await requireUser(socket, ack);
        if (!user) return;
        const roomId = validateString(payload?.roomId, 64, '');
        const room = await resolveRoom(socket, roomId, ack);
        if (!room) return;
        const lyrics = typeof payload?.lyrics === 'string' ? payload.lyrics.slice(0, 4000) : '';
        await withMusicLock(room.id, async () => {
          const current = await musicStateFor(room.id);
          if (!current) {
            ack?.({ ok: false, error: 'Load a song first, then write lyrics.' });
            return;
          }
          const state: MusicState = { ...current, lyrics, updatedAt: Date.now(), updatedBy: user.id };
          rememberMusic(room.id, state);
          ack?.({ ok: true, state });
          io.to(room.id).emit(Events.MUSIC_STATE, state);
        });
      } catch (error) {
        ack?.({ ok: false, error: 'Failed to save the lyrics.' });
        console.error('[music:lyrics] Error:', error);
      }
    },
  );

  // Watch-together invitations
  socket.on(
    Events.WATCH_INVITE,
    async (payload: { roomId?: string; url?: string }, ack) => {
      try {
        const user = await requireUser(socket, ack);
        if (!user) return;
        const roomId = validateString(payload?.roomId, 64, '');
        const room = await resolveRoom(socket, roomId, ack);
        if (!room) return;
        const url = validateString(payload?.url, 2000, '');
        const source = parseMediaUrl(url);
        if (!source) {
          ack?.({ ok: false, error: 'Could not parse media URL.' });
          return;
        }
        const invite = createWatchInvite(room.code, room.inviteToken, source, CLIENT_ORIGIN);
        ack?.({ ok: true, invite });
      } catch (error) {
        ack?.({ ok: false, error: 'Failed to create watch invite.' });
        console.error('[watch:invite] Error:', error);
      }
    },
  );

  socket.on('disconnecting', () => {
    // Capture the room list synchronously: socket.io clears `socket.rooms`
    // as soon as the disconnect continues, so awaiting first would drop it.
    const userId = userIdOf(socket);
    if (!userId) return;
    const roomIds = [...socket.rooms].filter((roomId) => roomId !== socket.id);

    for (const roomId of roomIds) {
      socket.to(roomId).emit(Events.PRESENCE_UPDATE, { userId, online: false });
      socket.to(roomId).emit(Events.ROOM_MEMBER_LEFT, { userId });
    }

    void db
      .setPresence(userId, { online: false, lastSeen: Date.now() })
      .catch((error) => console.error('[disconnecting] Error:', error));
  });
});

// Hard disconnects (closed laptop, lost signal) never fire "disconnecting".
// Sweep stale hearts to free the seat so a returning partner can rejoin.
// Never let a transient DB/pooler error here escape: an unhandled rejection
// inside an interval callback would take the whole realtime server down.
let sweepRunning = false;
const presenceSweep = setInterval(async () => {
  if (sweepRunning) return;
  sweepRunning = true;
  try {
    const now = Date.now();
    for (const room of await db.allRooms()) {
      try {
        const evicted = await db.evictStaleMembers(room.id, PRESENCE_TTL_MS, now, liveUserIdsIn(room.id), (userId) => presenceMemory.get(userId) ?? null);
        for (const userId of evicted) {
          presenceMemory.delete(userId);
          io.to(room.id).emit(Events.ROOM_MEMBER_LEFT, { userId });
          io.to(room.id).emit(Events.PRESENCE_UPDATE, { userId, online: false });
        }
        if (evicted.length) console.log(`[presence] reclaimed ${evicted.length} seat(s) in ${room.code}`);
      } catch (error) {
        console.error(`[presence] sweep failed for room ${room.code}:`, error);
      }
    }
  } catch (error) {
    console.error('[presence] sweep failed:', error);
  } finally {
    sweepRunning = false;
  }
}, SWEEP_INTERVAL_MS);
presenceSweep.unref?.();

// Background date reminders: sweep wave 71 plans every 20s and push even when
// neither partner has the app open.
startReminderScheduler();

// No sockets survive a restart, so any "online" row is a ghost that would
// otherwise hold a room seat forever. Clear them before accepting clients.
db.resetPresence()
  .catch((error) => console.error('[presence] Could not reset stale presence:', error))
  .finally(() => {
    console.log(
      `[luminova] persistence: ${
        dbMode === 'postgres' ? 'PostgreSQL via Prisma (Supabase pooler supported)' : 'local JSON (development only)'
      }`,
    );
    console.log(`[luminova] CORS allowed origins: ${CONFIGURED_ORIGINS.join(', ') || '(none)'} + localhost/LAN/*.onrender.com`);
    // No explicit host: Node binds dual-stack (:: / 0.0.0.0), so both
    // `localhost` and the machine's LAN IP work for phones on the same Wi-Fi.
    httpServer.listen(PORT, () => {
      console.log(`[luminova] realtime API ready at http://localhost:${PORT} (LAN: http://<this-computer-IP>:${PORT})`);
    });
  });

const shutdown = async () => {
  await flushPersistence();
  httpServer.close(() => process.exit(0));
};
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

// A transient pooler disconnect inside a background task must never crash the
// server for everyone in a room — log it and keep serving.
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason);
});
