import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
  generateInviteToken,
  generateRoomCode,
  normalizeCode,
} from '@luminova/engines';
import type {
  ActivityType,
  AiResponseRecord,
  BillingCheckoutRecord,
  BiometricSample,
  ChatMessage,
  Character,
  DrawingStroke,
  GameState,
  MediaShelfEntry,
  MusicState,
  MovieSyncState,
  Room,
  SeasonId,
  TimelineEntry,
  User,
  WaveId,
  WaveState,
  WorldState,
} from '@luminova/types';

export interface StoredUser extends User {
  online: boolean;
  typing: boolean;
  lastSeen: number;
}

interface Database {
  rooms: Record<string, Room>;
  aiResponses: Record<string, AiResponseRecord[]>;
  biometricSamples: Record<string, BiometricSample[]>;
  billingCheckouts: Record<string, BillingCheckoutRecord[]>;
  messages: Record<string, ChatMessage[]>;
  timeline: Record<string, TimelineEntry[]>;
  movie: Record<string, MovieSyncState>;
  music: Record<string, MusicState>;
  drawings: Record<string, DrawingStroke[]>;
  /** roomId -> game id -> state, so games never overwrite each other. */
  games: Record<string, Record<string, GameState>>;
  worlds: Record<string, WorldState>;
  waves: Record<string, Record<number, WaveState>>;
  shelf: Record<string, MediaShelfEntry[]>;
  users: Record<string, StoredUser>;
}

const FILE = resolve(process.cwd(), 'data', 'db.json');

function empty(): Database {
  return {
    rooms: {}, messages: {}, timeline: {}, movie: {}, music: {}, drawings: {}, games: {}, worlds: {}, waves: {}, users: {}, shelf: {},
    aiResponses: {}, biometricSamples: {}, billingCheckouts: {},
  };
}

function load(): Database {
  if (!existsSync(FILE)) return empty();
  try {
    const parsed = JSON.parse(readFileSync(FILE, 'utf8')) as Partial<Database>;
    const data = { ...empty(), ...parsed } as Database;
    // Older files stored one game per room; move it under its game id.
    for (const [roomId, value] of Object.entries(data.games ?? {})) {
      const legacy = value as unknown as GameState & Record<string, unknown>;
      if (legacy && typeof legacy === 'object' && typeof legacy.game === 'string' && 'state' in legacy) {
        data.games[roomId] = { [legacy.game]: legacy as unknown as GameState };
      }
    }
    return data;
  } catch {
    return empty();
  }
}

const data = load();
let saveTimer: NodeJS.Timeout | null = null;

/** Debounced persistence so high-frequency sync events never block the event loop. */
function persistNow(): void {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  try {
    mkdirSync(dirname(FILE), { recursive: true });
    writeFileSync(FILE, JSON.stringify(data, null, 2), 'utf8');
  } catch (error) {
    console.error('[store] failed to persist:', error);
  }
}

function persist(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(persistNow, 350);
}

function ensureRoomList(map: Record<string, unknown[]>, id: string) {
  if (!map[id]) map[id] = [];
  return map[id];
}

export const db = {
  // users ------------------------------------------------------------------
  createUser(name: string, character: Character): StoredUser {
    const id = randomUUID();
    const user: StoredUser = {
      id,
      name,
      character,
      online: false,
      typing: false,
      lastSeen: Date.now(),
    };
    data.users[id] = user;
    persist();
    return user;
  },
  getUser(id: string) {
    return data.users[id] ?? null;
  },
  setPresence(id: string, patch: Partial<Pick<StoredUser, 'online' | 'typing' | 'lastSeen'>>) {
    const user = data.users[id];
    if (!user) return null;
    Object.assign(user, patch);
    persist();
    return user;
  },
  /** Clears presence flags left over from a previous process (no sockets survive a restart). */
  resetPresence() {
    for (const user of Object.values(data.users)) {
      user.online = false;
      user.typing = false;
    }
    persist();
  },
  setCharacter(id: string, character: Character) {
    const user = data.users[id];
    if (!user) return null;
    user.character = character;
    persist();
    return user;
  },

  // rooms ------------------------------------------------------------------
  createRoom(input: { name: string; ownerId: string; activity: ActivityType; season: SeasonId }): Room {
    codeLoop: while (true) {
      const code = generateRoomCode();
      if (data.rooms[code]) continue codeLoop;
      const room: Room = {
        id: randomUUID(),
        code,
        inviteToken: generateInviteToken(),
        name: input.name || `${input.ownerId.slice(0, 4)}'s room`,
        createdAt: Date.now(),
        members: [input.ownerId],
        activity: input.activity,
        season: input.season,
      };
      data.rooms[code] = room;
      ensureRoomList(data.messages, room.id);
      ensureRoomList(data.timeline, room.id);
      data.worlds[room.id] = {
        roomId: room.id,
        season: input.season,
        tint: '#2A1246',
        weather: 'clear',
        decoration: {},
        updatedAt: Date.now(),
      };
      persist();
      return room;
    }
  },
  allRooms(): Room[] {
    return Object.values(data.rooms);
  },
  findRoom(codeOrId: string): Room | null {
    const code = normalizeCode(codeOrId);
    if (data.rooms[code]) return data.rooms[code];
    return Object.values(data.rooms).find((room) => room.id === codeOrId) ?? null;
  },
  joinRoom(code: string, token: string, userId: string): Room | null {
    const room = this.findRoom(code);
    if (!room) return null;
    // Existing members keep access even after losing the invite link/token.
    if (room.inviteToken !== token && !room.members.includes(userId)) return null;
    if (!room.members.includes(userId)) room.members.push(userId);
    ensureRoomList(data.messages, room.id);
    ensureRoomList(data.timeline, room.id);
    persist();
    return room;
  },
  setActivity(roomId: string, activity: ActivityType) {
    const room = Object.values(data.rooms).find((r) => r.id === roomId);
    if (room) {
      room.activity = activity;
      persist();
    }
    return room ?? null;
  },
  evictMember(roomId: string, userId: string) {
    const room = Object.values(data.rooms).find((r) => r.id === roomId);
    if (!room) return null;
    if (room.members.includes(userId)) {
      room.members = room.members.filter((id) => id !== userId);
      persist();
    }
    return room;
  },
  /** Frees seats held by members whose hearts stopped > ttlMs ago. */
  evictStaleMembers(roomId: string, ttlMs: number, now = Date.now(), liveUserIds?: Set<string>, lastSeenOf?: (userId: string) => number | null): string[] {
    const room = Object.values(data.rooms).find((r) => r.id === roomId);
    if (!room) return [];
    const evicted: string[] = [];
    room.members = room.members.filter((id) => {
      const user = data.users[id];
      // A member with a live socket in this room is never evicted; a seat with
      // no socket behind it is freed once its last heartbeat is older than ttl.
      const hasSession = liveUserIds ? liveUserIds.has(id) : Boolean(user?.online);
      const lastSeen = lastSeenOf?.(id) ?? user?.lastSeen ?? 0;
      const stale = !user || (!hasSession && now - lastSeen > ttlMs);
      if (stale) evicted.push(id);
      return !stale;
    });
    if (evicted.length) persist();
    return evicted;
  },
  setQueue(roomId: string, items: Room['queue']) {
    const room = Object.values(data.rooms).find((r) => r.id === roomId);
    if (!room) return null;
    room.queue = (items ?? []).slice(0, 40);
    persist();
    return room;
  },
  queue(roomId: string) {
    const room = Object.values(data.rooms).find((r) => r.id === roomId);
    return room?.queue ?? [];
  },

  // chat -------------------------------------------------------------------
  addMessage(message: ChatMessage) {
    const list = ensureRoomList(data.messages, message.roomId) as ChatMessage[];
    list.push(message);
    if (list.length > 500) list.splice(0, list.length - 500);
    persist();
    return message;
  },
  reactToMessage(roomId: string, messageId: string, emoji: string): ChatMessage | null {
    const message = (ensureRoomList(data.messages, roomId) as ChatMessage[])
      .find((item) => item.id === messageId);
    if (!message) return null;
    message.reactions = {
      ...message.reactions,
      [emoji]: Math.min(99, (message.reactions[emoji] ?? 0) + 1),
    };
    persist();
    return message;
  },
  deleteMessage(roomId: string, messageId: string, senderId: string): ChatMessage | null {
    const message = (ensureRoomList(data.messages, roomId) as ChatMessage[])
      .find((item) => item.id === messageId);
    if (!message || message.senderId !== senderId || message.deletedAt) return null;
    message.text = '';
    message.deletedAt = Date.now();
    message.reactions = {};
    persist();
    return message;
  },
  editMessage(roomId: string, messageId: string, senderId: string, text: string): ChatMessage | null {
    const message = (ensureRoomList(data.messages, roomId) as ChatMessage[])
      .find((item) => item.id === messageId);
    if (!message || message.senderId !== senderId || message.deletedAt) return null;
    message.text = text;
    message.editedAt = Date.now();
    persist();
    return message;
  },
  messages(roomId: string): ChatMessage[] {
    return ensureRoomList(data.messages, roomId) as ChatMessage[];
  },

  // timeline ---------------------------------------------------------------
  addTimeline(entry: TimelineEntry) {
    const list = ensureRoomList(data.timeline, entry.roomId) as TimelineEntry[];
    list.push(entry);
    if (list.length > 1000) list.splice(0, list.length - 1000);
    persist();
    return entry;
  },
  timeline(roomId: string): TimelineEntry[] {
    return ensureRoomList(data.timeline, roomId) as TimelineEntry[];
  },

  // media ------------------------------------------------------------------
  setMovie(roomId: string, state: MovieSyncState) {
    data.movie[roomId] = state;
    persist();
    return state;
  },
  movie(roomId: string) {
    return data.movie[roomId] ?? null;
  },

  // shared music ------------------------------------------------------------
  setMusic(roomId: string, state: MusicState) {
    data.music[roomId] = state;
    persist();
    return state;
  },
  music(roomId: string) {
    return data.music[roomId] ?? null;
  },

  // drawing -----------------------------------------------------------------
  addStroke(stroke: DrawingStroke) {
    const list = ensureRoomList(data.drawings, stroke.roomId) as DrawingStroke[];
    list.push(stroke);
    if (list.length > 2000) list.splice(0, list.length - 2000);
    persist();
    return stroke;
  },
  clearDrawing(roomId: string) {
    data.drawings[roomId] = [];
    persist();
  },
  drawing(roomId: string) {
    return ensureRoomList(data.drawings, roomId) as DrawingStroke[];
  },

  // games / world ----------------------------------------------------------
  patchGame(roomId: string, game: string, patch: Record<string, unknown>): GameState {
    const games = (data.games[roomId] ??= {});
    const current = games[game] ?? {
      roomId,
      game,
      state: {},
      updatedAt: Date.now(),
    };
    const next: GameState = {
      ...current,
      game,
      state: { ...current.state, ...patch },
      updatedAt: Date.now(),
    };
    games[game] = next;
    persist();
    return next;
  },
  openGame(roomId: string, game: string): GameState {
    const games = (data.games[roomId] ??= {});
    const current = games[game];
    if (current) return current;
    const next: GameState = { roomId, game, state: {}, updatedAt: Date.now() };
    games[game] = next;
    persist();
    return next;
  },
  tapGame(roomId: string, game: string, userId: string): GameState {
    const games = (data.games[roomId] ??= {});
    const current = games[game] ?? { roomId, game, state: {}, updatedAt: Date.now() };
    const state = current.state as {
      glow?: number;
      taps?: Record<string, number>;
      winner?: string | null;
      target?: number;
    };
    const taps = { ...(state.taps ?? {}) };
    const nextTaps = (taps[userId] ?? 0) + 1;
    taps[userId] = nextTaps;

    const target = game === 'tap-race' ? 20 : 100;
    const glowIncrement = game === 'heart-link' ? 6 : game === 'tap-race' ? 5 : 4;
    const glow = game === 'tap-race'
      ? Math.min(100, nextTaps * 5)
      : Math.min(100, (state.glow ?? 0) + glowIncrement);
    const winner = game === 'tap-race' && nextTaps >= target ? userId : state.winner ?? null;
    const next: GameState = {
      roomId,
      game,
      state: {
        glow,
        taps,
        target,
        winner,
      },
      updatedAt: Date.now(),
    };
    games[game] = next;
    persist();
    return next;
  },
  resetGame(roomId: string, game: string): GameState {
    const games = (data.games[roomId] ??= {});
    const next: GameState = {
      roomId,
      game,
      state: {
        glow: 0,
        taps: {},
        target: game === 'tap-race' ? 20 : 100,
        winner: null,
      },
      updatedAt: Date.now(),
    };
    games[game] = next;
    persist();
    return next;
  },
  game(roomId: string) {
    const games = data.games[roomId] ?? {};
    return Object.values(games).sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null;
  },
  patchWorld(roomId: string, patch: Partial<WorldState>): WorldState {
    const current: WorldState = data.worlds[roomId] ?? {
      roomId,
      season: 'spring',
      tint: '#2A1246',
      weather: 'clear',
      decoration: {},
      updatedAt: Date.now(),
    };

    const next: WorldState = {
      ...current,
      ...patch,
      roomId,
      decoration: { ...current.decoration, ...(patch.decoration ?? {}) },
      updatedAt: Date.now(),
    };
    data.worlds[roomId] = next;
    persist();
    return next;
  },
  world(roomId: string) {
    return data.worlds[roomId] ?? null;
  },

  // Couple OS waves --------------------------------------------------------
  patchWave(
    roomId: string,
    waveId: WaveId,
    patch: Record<string, unknown>,
    updatedBy: string,
  ): WaveState {
    const roomWaves = data.waves[roomId] ?? {};
    const current = roomWaves[waveId] ?? {
      roomId,
      waveId,
      state: {},
      updatedAt: Date.now(),
      updatedBy,
    };
    const next: WaveState = {
      roomId,
      waveId,
      state: { ...current.state, ...patch },
      updatedAt: Date.now(),
      updatedBy,
    };
    roomWaves[waveId] = next;
    data.waves[roomId] = roomWaves;
    persist();
    return next;
  },
  resetWave(roomId: string, waveId: WaveId, updatedBy: string): WaveState {
    const next: WaveState = {
      roomId,
      waveId,
      state: { active: false, value: 0, note: '', payload: {} },
      updatedAt: Date.now(),
      updatedBy,
    };
    const roomWaves = data.waves[roomId] ?? {};
    roomWaves[waveId] = next;
    data.waves[roomId] = roomWaves;
    persist();
    return next;
  },
  wave(roomId: string, waveId: WaveId): WaveState | null {
    return data.waves[roomId]?.[waveId] ?? null;
  },
  waves(roomId: string): WaveState[] {
    return Object.values(data.waves[roomId] ?? {}).sort((a, b) => a.waveId - b.waveId);
  },

  addAiResponse(record: AiResponseRecord) {
    const list = ensureRoomList(data.aiResponses, record.roomId) as AiResponseRecord[];
    list.push(record);
    persist();
    return record;
  },
  addBiometricSample(_roomId: string, record: BiometricSample) {
    const list = ensureRoomList(data.biometricSamples, record.userId) as BiometricSample[];
    list.push(record);
    persist();
    return record;
  },
  addBillingCheckout(record: BillingCheckoutRecord) {
    const list = ensureRoomList(data.billingCheckouts, record.roomId) as BillingCheckoutRecord[];
    list.push(record);
    persist();
    return record;
  },
  /** Marks every pending checkout for a Stripe session as complete. */
  completeBillingCheckout(sessionId: string): number {
    let updated = 0;
    for (const list of Object.values(data.billingCheckouts)) {
      for (const record of list) {
        if (record.sessionId === sessionId && record.status !== 'complete') {
          record.status = 'complete';
          updated += 1;
        }
      }
    }
    if (updated) persist();
    return updated;
  },

  // shared media shelf ------------------------------------------------------
  shelf(roomId: string): MediaShelfEntry[] {
    return [...(data.shelf[roomId] ?? [])].sort((a, b) => b.updatedAt - a.updatedAt);
  },
  addShelfEntries(roomId: string, entries: MediaShelfEntry[]): MediaShelfEntry[] {
    const list = (data.shelf[roomId] ??= []);
    for (const entry of entries) {
      const existing = list.find((item) => item.url === entry.url);
      if (existing) {
        existing.title = entry.title || existing.title;
        existing.note = entry.note || existing.note;
        existing.addedBy = entry.addedBy;
        existing.addedByName = entry.addedByName;
        existing.updatedAt = entry.updatedAt;
      } else {
        list.push(entry);
      }
    }
    if (list.length > 300) list.splice(0, list.length - 300);
    persist();
    return [...list].sort((a, b) => b.updatedAt - a.updatedAt);
  },
  updateShelfEntry(
    roomId: string,
    id: string,
    patch: Partial<Pick<MediaShelfEntry, 'title' | 'note' | 'status' | 'progress' | 'positionSec' | 'durationSec'>>,
  ): MediaShelfEntry | null {
    const entry = (data.shelf[roomId] ?? []).find((item) => item.id === id);
    if (!entry) return null;
    Object.assign(entry, patch, { updatedAt: Date.now() });
    persist();
    return entry;
  },
  removeShelfEntry(roomId: string, id: string): boolean {
    const list = data.shelf[roomId] ?? [];
    const next = list.filter((item) => item.id !== id);
    if (next.length === list.length) return false;
    data.shelf[roomId] = next;
    persist();
    return true;
  },
};

export function flushPersistence(): void {
  persistNow();
}

export function roomSnapshot(room: Room) {
  return {
    room,
    messages: db.messages(room.id),
    timeline: db.timeline(room.id),
    movie: db.movie(room.id),
    music: db.music(room.id),
    drawing: db.drawing(room.id),
    world: db.world(room.id),
    waves: db.waves(room.id),
    game: db.game(room.id),
    queue: db.queue(room.id),
    members: room.members
      .map((id) => db.getUser(id))
      .filter((user): user is StoredUser => Boolean(user))
      .map(({ id, name, character, online, lastSeen }) => ({ id, name, character, online, lastSeen })),
  };
}
