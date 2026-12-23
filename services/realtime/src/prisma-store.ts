import { randomUUID } from 'node:crypto';
import {
  PrismaClient,
  Prisma,
  ActivityType as PrismaActivityType,
  SeasonId as PrismaSeasonId,
  ChatKind,
  PushKind,
  BiometricKind,
  BiometricSource,
  CheckoutStatus,
} from '@prisma/client';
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
  DrawingPoint,
  DrawingStroke,
  GameState,
  MediaShelfEntry,
  MusicState,
  MediaCategory,
  MediaType,
  MovieQueueItem,
  MovieSyncState,
  PushSubscriptionRecord,
  Room,
  SeasonId,
  TimelineEntry,
  User,
  WaveId,
  WaveState,
  WorldState,
} from '@luminova/types';

interface StoredUser extends User {
  online: boolean;
  typing: boolean;
  lastSeen: number;
}

type RoomWithMembers = Prisma.RoomGetPayload<{ include: { members: true } }>;

const globalForPrisma = globalThis as typeof globalThis & { prisma?: PrismaClient };
export const prisma = globalForPrisma.prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

function jsonObject(value: unknown): Prisma.JsonObject {
  return JSON.parse(JSON.stringify(value)) as Prisma.JsonObject;
}

function jsonRecord(value: Prisma.JsonValue): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function toCharacter(value: Prisma.JsonValue): Character {
  return JSON.parse(JSON.stringify(value)) as Character;
}

function toShelfEntry(row: {
  id: string;
  roomId: string;
  addedBy: string;
  addedByName: string;
  source: string;
  kind: string;
  title: string;
  url: string;
  note: string;
  status: string;
  progress: number;
  positionSec: number;
  durationSec: number;
  createdAt: Date;
  updatedAt: Date;
}): MediaShelfEntry {
  return {
    id: row.id,
    roomId: row.roomId,
    addedBy: row.addedBy,
    addedByName: row.addedByName,
    source: row.source as MediaShelfEntry['source'],
    kind: row.kind as MediaShelfEntry['kind'],
    title: row.title,
    url: row.url,
    note: row.note,
    status: row.status as MediaShelfEntry['status'],
    progress: row.progress,
    positionSec: row.positionSec,
    durationSec: row.durationSec,
    createdAt: row.createdAt.getTime(),
    updatedAt: row.updatedAt.getTime(),
  };
}

function toRoom(row: RoomWithMembers): Room {
  return {
    id: row.id,
    code: row.code,
    inviteToken: row.inviteToken,
    name: row.name,
    createdAt: row.createdAt.getTime(),
    members: row.members.map((member) => member.userId),
    activity: row.activity as ActivityType,
    season: row.season as SeasonId,
    mediaUrl: row.mediaUrl ?? undefined,
    // `queue` is added to the schema; the cast keeps older generated clients
    // compiling until `prisma generate` runs against the new schema.
    queue: Array.isArray((row as unknown as { queue?: unknown }).queue)
      ? ((row as unknown as { queue: MovieQueueItem[] }).queue)
      : [],
  };
}

function toStoredUser(row: Prisma.UserGetPayload<{}>): StoredUser {
  return {
    id: row.id,
    name: row.name,
    character: toCharacter(row.character),
    online: row.online,
    typing: row.typing,
    lastSeen: row.lastSeen.getTime(),
  };
}

function toChatMessage(row: Prisma.ChatMessageGetPayload<{}>): ChatMessage {
  return {
    id: row.id,
    roomId: row.roomId,
    senderId: row.senderId,
    senderName: row.senderName,
    text: row.text,
    kind: row.kind as ChatMessage['kind'],
    createdAt: row.createdAt.getTime(),
    reactions: jsonRecord(row.reactions) as Record<string, number>,
    replyToId: row.replyToId ?? null,
    deletedAt: row.deletedAt ? row.deletedAt.getTime() : null,
    editedAt: row.editedAt ? row.editedAt.getTime() : null,
  };
}

function toTimelineEntry(row: Prisma.TimelineEntryGetPayload<{}>): TimelineEntry {
  return {
    id: row.id,
    roomId: row.roomId,
    type: row.type,
    label: row.label,
    animation: row.animation as TimelineEntry['animation'],
    particles: row.particles as TimelineEntry['particles'],
    createdAt: row.createdAt.getTime(),
  };
}

function toMovie(row: Prisma.MovieStateGetPayload<{}>): MovieSyncState {
  return {
    roomId: row.roomId,
    url: row.url,
    playing: row.playing,
    time: row.time,
    updatedAt: row.updatedAt.getTime(),
    updatedBy: row.updatedBy,
    mediaType: row.mediaType as MediaType,
    category: row.category as MediaCategory,
    title: row.title,
  };
}

function toMusic(row: Prisma.MusicStateGetPayload<{}>): MusicState {
  return {
    roomId: row.roomId,
    url: row.url,
    kind: row.kind as MusicState['kind'],
    playing: row.playing,
    time: row.time,
    updatedAt: row.updatedAt.getTime(),
    updatedBy: row.updatedBy,
  };
}

function toDrawing(row: Prisma.DrawingStrokeGetPayload<{}>): DrawingStroke {
  return {
    id: row.id,
    roomId: row.roomId,
    userId: row.userId,
    userName: row.userName,
    color: row.color,
    width: row.width,
    points: JSON.parse(JSON.stringify(row.points)) as DrawingPoint[],
    createdAt: row.createdAt.getTime(),
  };
}

function toGame(row: Prisma.GameStateGetPayload<{}>): GameState {
  return {
    roomId: row.roomId,
    game: row.game,
    state: jsonRecord(row.state),
    updatedAt: row.updatedAt.getTime(),
  };
}

function toWorld(row: Prisma.WorldStateGetPayload<{}>): WorldState {
  return {
    roomId: row.roomId,
    season: row.season as SeasonId,
    tint: row.tint,
    weather: row.weather,
    decoration: jsonRecord(row.decoration) as Record<string, string>,
    updatedAt: row.updatedAt.getTime(),
  };
}

function toWave(row: Prisma.WaveStateGetPayload<{}>): WaveState {
  return {
    roomId: row.roomId,
    waveId: row.waveId as WaveId,
    state: jsonRecord(row.state),
    updatedAt: row.updatedAt.getTime(),
    updatedBy: row.updatedBy,
  };
}

function toPush(row: Prisma.PushSubscriptionGetPayload<{}>): PushSubscriptionRecord {
  return {
    endpoint: row.endpoint,
    keys: jsonRecord(row.keys) as PushSubscriptionRecord['keys'],
    kind: row.kind as PushSubscriptionRecord['kind'],
    userId: row.userId ?? undefined,
  };
}

function toAiResponse(row: Prisma.AiResponseGetPayload<{}>): AiResponseRecord {
  return {
    id: row.id,
    roomId: row.roomId,
    userId: row.userId,
    prompt: row.prompt,
    response: jsonRecord(row.response),
    model: row.model,
    provider: row.provider,
    createdAt: row.createdAt.getTime(),
  };
}

function toBiometric(row: Prisma.BiometricSampleGetPayload<{}>): BiometricSample {
  return {
    userId: row.userId,
    kind: row.kind as BiometricSample['kind'],
    value: row.value,
    unit: row.unit as BiometricSample['unit'],
    source: (row.source === 'camera_ppg' ? 'camera-ppg' : row.source) as BiometricSample['source'],
    sampledAt: row.sampledAt.getTime(),
  };
}

function toBilling(row: Prisma.BillingCheckoutGetPayload<{}>): BillingCheckoutRecord {
  return {
    id: row.id,
    sessionId: row.sessionId,
    roomId: row.roomId,
    userId: row.userId,
    priceId: row.priceId,
    url: row.url,
    status: row.status as BillingCheckoutRecord['status'],
    createdAt: row.createdAt.getTime(),
  };
}

async function findRoomByCodeOrId(codeOrId: string): Promise<RoomWithMembers | null> {
  const code = normalizeCode(codeOrId);
  const byCode = await prisma.room.findUnique({
    where: { code },
    include: { members: true },
  });
  if (byCode) return byCode;
  return prisma.room.findUnique({
    where: { id: codeOrId },
    include: { members: true },
  });
}

export const prismaDb = {
  async createUser(name: string, character: Character): Promise<StoredUser> {
    const row = await prisma.user.create({
      data: {
        id: randomUUID(),
        name,
        character: jsonObject(character),
        online: false,
        typing: false,
        lastSeen: new Date(),
      },
    });
    return toStoredUser(row);
  },

  async getUser(id: string): Promise<StoredUser | null> {
    const row = await prisma.user.findUnique({ where: { id } });
    return row ? toStoredUser(row) : null;
  },

  async setCharacter(id: string, character: Character): Promise<StoredUser | null> {
    try {
      const row = await prisma.user.update({ where: { id }, data: { character: jsonObject(character) } });
      return toStoredUser(row);
    } catch {
      return null;
    }
  },

  async setPresence(
    id: string,
    patch: Partial<Pick<StoredUser, 'online' | 'typing' | 'lastSeen'>>,
  ): Promise<StoredUser | null> {
    const data: Prisma.UserUpdateInput = {};
    if (patch.online !== undefined) data.online = patch.online;
    if (patch.typing !== undefined) data.typing = patch.typing;
    if (patch.lastSeen !== undefined) data.lastSeen = new Date(patch.lastSeen);
    const row = await prisma.user.update({ where: { id }, data });
    return toStoredUser(row);
  },

  /** Clears presence flags left over from a previous process (no sockets survive a restart). */
  async resetPresence(): Promise<void> {
    await prisma.user.updateMany({ data: { online: false, typing: false } });
  },

  async createRoom(input: {
    name: string;
    ownerId: string;
    activity: ActivityType;
    season: SeasonId;
  }): Promise<Room> {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      try {
        const row = await prisma.room.create({
          data: {
            id: randomUUID(),
            code: generateRoomCode(),
            inviteToken: generateInviteToken(),
            name: input.name,
            activity: input.activity as PrismaActivityType,
            season: input.season as PrismaSeasonId,
            members: {
              create: {
                userId: input.ownerId,
                role: 'owner',
              },
            },
            world: {
              create: {
                season: input.season as PrismaSeasonId,
                tint: '#2A1246',
                weather: 'clear',
                decoration: jsonObject({}),
              },
            },
          },
          include: { members: true },
        });
        return toRoom(row);
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError
          && error.code === 'P2002'
        ) continue;
        throw error;
      }
    }
    throw new Error('Could not allocate a unique room code.');
  },

  async findRoom(codeOrId: string): Promise<Room | null> {
    const row = await findRoomByCodeOrId(codeOrId);
    return row ? toRoom(row) : null;
  },

  async joinRoom(code: string, token: string, userId: string): Promise<Room | null> {
    const row = await prisma.room.findUnique({
      where: { code: normalizeCode(code) },
      include: { members: true },
    });
    if (!row) return null;
    // A member keeps access to their room even after losing the invite link or
    // token (the URL may have been cleaned, the link overwritten, etc.), so a
    // room never looks "expired" to the people already inside it.
    const alreadyMember = row.members.some((member) => member.userId === userId);
    if (row.inviteToken !== token && !alreadyMember) return null;
    await prisma.roomMember.upsert({
      where: { roomId_userId: { roomId: row.id, userId } },
      create: { roomId: row.id, userId, role: 'member' },
      update: {},
    });
    // Avoid a third round-trip: we already have the room and know the member.
    const room = toRoom(row);
    if (!room.members.includes(userId)) room.members = [...room.members, userId];
    return room;
  },

  async setActivity(roomId: string, activity: ActivityType): Promise<Room | null> {
    const row = await prisma.room.update({
      where: { id: roomId },
      data: { activity: activity as PrismaActivityType },
      include: { members: true },
    });
    return toRoom(row);
  },

  async evictMember(roomId: string, userId: string): Promise<Room | null> {
    await prisma.roomMember.deleteMany({ where: { roomId, userId } });
    return this.findRoom(roomId);
  },

  async evictStaleMembers(roomId: string, ttlMs: number, now = Date.now(), liveUserIds?: Set<string>, lastSeenOf?: (userId: string) => number | null): Promise<string[]> {
    const members = await prisma.roomMember.findMany({
      where: { roomId },
      include: { user: true },
    });
    const stale = members.filter((member) => {
      // A member with a live socket in this room is never evicted; a seat with
      // no socket behind it is freed once its last heartbeat is older than ttl.
      const hasSession = liveUserIds ? liveUserIds.has(member.userId) : member.user.online;
      const lastSeen = lastSeenOf?.(member.userId) ?? member.user.lastSeen.getTime();
      return !hasSession && now - lastSeen > ttlMs;
    });
    if (stale.length) {
      await prisma.roomMember.deleteMany({
        where: { roomId, userId: { in: stale.map((member) => member.userId) } },
      });
    }
    return stale.map((member) => member.userId);
  },

  async allRooms(): Promise<Room[]> {
    const rows = await prisma.room.findMany({ include: { members: true } });
    return rows.map(toRoom);
  },

  async setQueue(roomId: string, items: MovieQueueItem[]): Promise<Room | null> {
    const row = await prisma.room.update({
      where: { id: roomId },
      data: { queue: (items ?? []) as unknown as Prisma.InputJsonValue } as unknown as Prisma.RoomUpdateInput,
      include: { members: true },
    });
    return toRoom(row);
  },

  async queue(roomId: string): Promise<MovieQueueItem[]> {
    const row = await prisma.room.findUnique({ where: { id: roomId } });
    const value = (row as unknown as { queue?: unknown } | null)?.queue;
    return Array.isArray(value) ? (value as MovieQueueItem[]) : [];
  },

  // shared media shelf -------------------------------------------------------
  async shelf(roomId: string): Promise<MediaShelfEntry[]> {
    const rows = await prisma.mediaShelfEntry.findMany({
      where: { roomId },
      orderBy: { updatedAt: 'desc' },
      take: 300,
    });
    return rows.map(toShelfEntry);
  },

  async addShelfEntries(roomId: string, entries: MediaShelfEntry[]): Promise<MediaShelfEntry[]> {
    for (const entry of entries) {
      await prisma.mediaShelfEntry.upsert({
        where: { roomId_url: { roomId, url: entry.url } },
        create: {
          id: entry.id,
          roomId,
          addedBy: entry.addedBy,
          addedByName: entry.addedByName,
          source: entry.source,
          kind: entry.kind,
          title: entry.title,
          url: entry.url,
          note: entry.note,
          status: entry.status,
          progress: entry.progress,
          positionSec: entry.positionSec,
          durationSec: entry.durationSec,
          createdAt: new Date(entry.createdAt),
          updatedAt: new Date(entry.updatedAt),
        },
        update: {
          addedBy: entry.addedBy,
          addedByName: entry.addedByName,
          ...(entry.title ? { title: entry.title } : {}),
          ...(entry.note ? { note: entry.note } : {}),
          updatedAt: new Date(entry.updatedAt),
        },
      });
    }
    const rows = await prisma.mediaShelfEntry.findMany({
      where: { roomId },
      orderBy: { updatedAt: 'desc' },
      take: 300,
    });
    return rows.map(toShelfEntry);
  },

  async updateShelfEntry(
    roomId: string,
    id: string,
    patch: Partial<Pick<MediaShelfEntry, 'title' | 'note' | 'status' | 'progress' | 'positionSec' | 'durationSec'>>,
  ): Promise<MediaShelfEntry | null> {
    const existing = await prisma.mediaShelfEntry.findFirst({ where: { id, roomId } });
    if (!existing) return null;
    const row = await prisma.mediaShelfEntry.update({
      where: { id },
      data: { ...patch, updatedAt: new Date() },
    });
    return toShelfEntry(row);
  },

  async removeShelfEntry(roomId: string, id: string): Promise<boolean> {
    const result = await prisma.mediaShelfEntry.deleteMany({ where: { id, roomId } });
    return result.count > 0;
  },

  async addMessage(message: ChatMessage): Promise<ChatMessage> {
    const row = await prisma.chatMessage.create({
      data: {
        id: message.id,
        roomId: message.roomId,
        senderId: message.senderId,
        senderName: message.senderName,
        text: message.text,
        kind: message.kind as ChatKind,
        reactions: jsonObject(message.reactions),
        replyToId: message.replyToId ?? null,
        createdAt: new Date(message.createdAt),
      },
    });
    return toChatMessage(row);
  },

  async deleteMessage(roomId: string, messageId: string, senderId: string): Promise<ChatMessage | null> {
    // Sender-only soft delete: keep the row so replies keep their context,
    // blank the text so the ciphertext is gone, and mark the tombstone.
    const current = await prisma.chatMessage.findFirst({ where: { id: messageId, roomId } });
    if (!current || current.senderId !== senderId || current.deletedAt) return null;
    const row = await prisma.chatMessage.update({
      where: { id: messageId },
      data: { text: '', deletedAt: new Date(), reactions: jsonObject({}) },
    });
    return toChatMessage(row);
  },

  async editMessage(
    roomId: string,
    messageId: string,
    senderId: string,
    text: string,
  ): Promise<ChatMessage | null> {
    const current = await prisma.chatMessage.findFirst({ where: { id: messageId, roomId } });
    if (!current || current.senderId !== senderId || current.deletedAt) return null;
    const row = await prisma.chatMessage.update({
      where: { id: messageId },
      data: { text, editedAt: new Date() },
    });
    return toChatMessage(row);
  },

  async reactToMessage(
    roomId: string,
    messageId: string,
    emoji: string,
  ): Promise<ChatMessage | null> {
    const current = await prisma.chatMessage.findFirst({
      where: { id: messageId, roomId },
    });
    if (!current) return null;
    const reactions = jsonRecord(current.reactions) as Record<string, number>;
    reactions[emoji] = Math.min(99, (reactions[emoji] ?? 0) + 1);
    const row = await prisma.chatMessage.update({
      where: { id: messageId },
      data: { reactions: jsonObject(reactions) },
    });
    return toChatMessage(row);
  },

  async messages(roomId: string): Promise<ChatMessage[]> {
    const rows = await prisma.chatMessage.findMany({
      where: { roomId },
      orderBy: { createdAt: 'asc' },
      take: 500,
    });
    return rows.map(toChatMessage);
  },

  async addTimeline(entry: TimelineEntry): Promise<TimelineEntry> {
    const row = await prisma.timelineEntry.create({
      data: {
        id: entry.id,
        roomId: entry.roomId,
        type: entry.type,
        label: entry.label,
        animation: entry.animation,
        particles: entry.particles,
        createdAt: new Date(entry.createdAt),
      },
    });
    return toTimelineEntry(row);
  },

  async timeline(roomId: string): Promise<TimelineEntry[]> {
    const rows = await prisma.timelineEntry.findMany({
      where: { roomId },
      orderBy: { createdAt: 'asc' },
      take: 1000,
    });
    return rows.map(toTimelineEntry);
  },

  async setMovie(roomId: string, state: MovieSyncState): Promise<MovieSyncState> {
    const row = await prisma.movieState.upsert({
      where: { roomId },
      create: {
        roomId,
        url: state.url,
        playing: state.playing,
        time: state.time,
        updatedAt: new Date(state.updatedAt),
        updatedBy: state.updatedBy,
        mediaType: state.mediaType,
        category: state.category,
        title: state.title,
      },
      update: {
        url: state.url,
        playing: state.playing,
        time: state.time,
        updatedAt: new Date(state.updatedAt),
        updatedBy: state.updatedBy,
        mediaType: state.mediaType,
        category: state.category,
        title: state.title,
      },
    });
    return toMovie(row);
  },

  async movie(roomId: string): Promise<MovieSyncState | null> {
    const row = await prisma.movieState.findUnique({ where: { roomId } });
    return row ? toMovie(row) : null;
  },

  async setMusic(roomId: string, state: MusicState): Promise<MusicState> {
    const row = await prisma.musicState.upsert({
      where: { roomId },
      create: {
        roomId,
        url: state.url,
        kind: state.kind,
        playing: state.playing,
        time: state.time,
        updatedAt: new Date(state.updatedAt),
        updatedBy: state.updatedBy,
      },
      update: {
        url: state.url,
        kind: state.kind,
        playing: state.playing,
        time: state.time,
        updatedAt: new Date(state.updatedAt),
        updatedBy: state.updatedBy,
      },
    });
    return toMusic(row);
  },

  async music(roomId: string): Promise<MusicState | null> {
    const row = await prisma.musicState.findUnique({ where: { roomId } });
    return row ? toMusic(row) : null;
  },

  async addStroke(stroke: DrawingStroke): Promise<DrawingStroke> {
    const row = await prisma.drawingStroke.create({
      data: {
        id: stroke.id,
        roomId: stroke.roomId,
        userId: stroke.userId,
        userName: stroke.userName,
        color: stroke.color,
        width: stroke.width,
        points: jsonObject(stroke.points),
        createdAt: new Date(stroke.createdAt),
      },
    });
    return toDrawing(row);
  },

  async clearDrawing(roomId: string): Promise<void> {
    await prisma.drawingStroke.deleteMany({ where: { roomId } });
  },

  async drawing(roomId: string): Promise<DrawingStroke[]> {
    const rows = await prisma.drawingStroke.findMany({
      where: { roomId },
      orderBy: { createdAt: 'asc' },
      take: 2000,
    });
    return rows.map(toDrawing);
  },

  async patchGame(
    roomId: string,
    game: string,
    patch: Record<string, unknown>,
  ): Promise<GameState> {
    // One statement instead of find + upsert: the JSON merge happens in Postgres,
    // which halves the round trips on every game click.
    const rows = await prisma.$queryRaw<Array<{ roomId: string; game: string; state: Prisma.JsonValue; updatedAt: Date }>>`
      INSERT INTO "GameState" ("roomId", "game", "state", "updatedAt")
      VALUES (${roomId}, ${game}, ${JSON.stringify(patch)}::jsonb, now())
      ON CONFLICT ("roomId", "game") DO UPDATE
        SET "state" = "GameState"."state" || ${JSON.stringify(patch)}::jsonb,
            "updatedAt" = now()
      RETURNING "roomId", "game", "state", "updatedAt"
    `;
    return toGame(rows[0]);
  },

  async openGame(roomId: string, game: string): Promise<GameState> {
    const rows = await prisma.$queryRaw<Array<{ roomId: string; game: string; state: Prisma.JsonValue; updatedAt: Date }>>`
      INSERT INTO "GameState" ("roomId", "game", "state", "updatedAt")
      VALUES (${roomId}, ${game}, '{}'::jsonb, now())
      ON CONFLICT ("roomId", "game") DO UPDATE
        SET "updatedAt" = "GameState"."updatedAt"
      RETURNING "roomId", "game", "state", "updatedAt"
    `;
    return toGame(rows[0]);
  },

  async tapGame(roomId: string, game: string, userId: string): Promise<GameState> {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        const row = await prisma.$transaction(async (tx) => {
          const key = { roomId_game: { roomId, game } };
          const current = await tx.gameState.findUnique({ where: key });
          const state = current ? jsonRecord(current.state) : {};
          const taps = jsonRecord(state.taps as Prisma.JsonValue) as Record<string, number>;
          const nextTaps = (taps[userId] ?? 0) + 1;
          taps[userId] = nextTaps;
          const target = game === 'tap-race' ? 20 : 100;
          const glowIncrement = game === 'heart-link' ? 6 : game === 'tap-race' ? 5 : 4;
          const glow = game === 'tap-race'
            ? Math.min(100, nextTaps * 5)
            : Math.min(100, (Number(state.glow) || 0) + glowIncrement);
          const winner = game === 'tap-race' && nextTaps >= target
            ? userId
            : (state.winner as string | null) ?? null;
          return tx.gameState.upsert({
            where: key,
            create: {
              roomId,
              game,
              state: jsonObject({ glow, taps, target, winner }),
            },
            update: {
              state: jsonObject({ glow, taps, target, winner }),
            },
          });
        }, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        });
        return toGame(row);
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError
          && error.code === 'P2034'
        ) continue;
        throw error;
      }
    }
    throw new Error('Could not commit game tap after concurrent updates.');
  },

  async resetGame(roomId: string, game: string): Promise<GameState> {
    const row = await prisma.gameState.upsert({
      where: { roomId_game: { roomId, game } },
      create: {
        roomId,
        game,
        state: jsonObject({
          glow: 0,
          taps: {},
          target: game === 'tap-race' ? 20 : 100,
          winner: null,
        }),
      },
      update: {
        state: jsonObject({
          glow: 0,
          taps: {},
          target: game === 'tap-race' ? 20 : 100,
          winner: null,
        }),
      },
    });
    return toGame(row);
  },

  async game(roomId: string): Promise<GameState | null> {
    // The join snapshot carries the most recently played game; every other
    // game's state is fetched when it is opened.
    const row = await prisma.gameState.findFirst({
      where: { roomId },
      orderBy: { updatedAt: 'desc' },
    });
    return row ? toGame(row) : null;
  },

  async patchWorld(
    roomId: string,
    patch: Partial<WorldState>,
  ): Promise<WorldState> {
    const current = await prisma.worldState.findUnique({ where: { roomId } });
    const currentDecoration = current ? jsonRecord(current.decoration) : {};
    const row = await prisma.worldState.upsert({
      where: { roomId },
      create: {
        roomId,
        season: (patch.season ?? 'spring') as PrismaSeasonId,
        tint: patch.tint ?? '#2A1246',
        weather: patch.weather ?? 'clear',
        decoration: jsonObject({
          ...currentDecoration,
          ...(patch.decoration ?? {}),
        }),
      },
      update: {
        season: patch.season as PrismaSeasonId | undefined,
        tint: patch.tint,
        weather: patch.weather,
        decoration: jsonObject({
          ...currentDecoration,
          ...(patch.decoration ?? {}),
        }),
      },
    });
    return toWorld(row);
  },

  async world(roomId: string): Promise<WorldState | null> {
    const row = await prisma.worldState.findUnique({ where: { roomId } });
    return row ? toWorld(row) : null;
  },

  async patchWave(
    roomId: string,
    waveId: WaveId,
    patch: Record<string, unknown>,
    updatedBy: string,
  ): Promise<WaveState> {
    const current = await prisma.waveState.findUnique({
      where: { roomId_waveId: { roomId, waveId } },
    });
    const currentState = current ? jsonRecord(current.state) : {};
    const row = await prisma.waveState.upsert({
      where: { roomId_waveId: { roomId, waveId } },
      create: {
        roomId,
        waveId,
        state: jsonObject({ ...currentState, ...patch }),
        updatedBy,
      },
      update: {
        state: jsonObject({ ...currentState, ...patch }),
        updatedBy,
      },
    });
    return toWave(row);
  },

  async resetWave(
    roomId: string,
    waveId: WaveId,
    updatedBy: string,
  ): Promise<WaveState> {
    const row = await prisma.waveState.upsert({
      where: { roomId_waveId: { roomId, waveId } },
      create: {
        roomId,
        waveId,
        state: jsonObject({ active: false, value: 0, note: '', payload: {} }),
        updatedBy,
      },
      update: {
        state: jsonObject({ active: false, value: 0, note: '', payload: {} }),
        updatedBy,
      },
    });
    return toWave(row);
  },

  async wave(roomId: string, waveId: WaveId): Promise<WaveState | null> {
    const row = await prisma.waveState.findUnique({
      where: { roomId_waveId: { roomId, waveId } },
    });
    return row ? toWave(row) : null;
  },

  async waves(roomId: string): Promise<WaveState[]> {
    const rows = await prisma.waveState.findMany({
      where: { roomId },
      orderBy: { waveId: 'asc' },
    });
    return rows.map(toWave);
  },

  async addAiResponse(record: AiResponseRecord): Promise<AiResponseRecord> {
    const row = await prisma.aiResponse.create({
      data: {
        id: record.id,
        roomId: record.roomId,
        userId: record.userId,
        prompt: record.prompt,
        response: jsonObject(record.response),
        model: record.model,
        provider: record.provider,
        createdAt: new Date(record.createdAt),
      },
    });
    return toAiResponse(row);
  },

  async addBiometricSample(
    roomId: string,
    record: BiometricSample,
  ): Promise<BiometricSample> {
    const row = await prisma.biometricSample.create({
      data: {
        id: randomUUID(),
        roomId,
        userId: record.userId,
        kind: record.kind as BiometricKind,
        value: record.value,
        unit: record.unit,
        source: (record.source === 'camera-ppg'
          ? 'camera_ppg'
          : record.source) as BiometricSource,
        sampledAt: new Date(record.sampledAt),
      },
    });
    return toBiometric(row);
  },

  async addBillingCheckout(record: BillingCheckoutRecord): Promise<BillingCheckoutRecord> {
    const row = await prisma.billingCheckout.create({
      data: {
        id: record.id,
        sessionId: record.sessionId,
        roomId: record.roomId,
        userId: record.userId,
        priceId: record.priceId,
        url: record.url,
        status: record.status as CheckoutStatus,
        createdAt: new Date(record.createdAt),
      },
    });
    return toBilling(row);
  },

  async completeBillingCheckout(sessionId: string): Promise<number> {
    const result = await prisma.billingCheckout.updateMany({
      where: { sessionId, status: { not: 'complete' } },
      data: { status: 'complete' },
    });
    return result.count;
  },

  async addSubscription(record: PushSubscriptionRecord): Promise<PushSubscriptionRecord> {
    const row = await prisma.pushSubscription.upsert({
      where: { endpoint: record.endpoint },
      create: {
        endpoint: record.endpoint,
        keys: jsonObject(record.keys),
        kind: record.kind as PushKind,
        userId: record.userId,
      },
      update: {
        keys: jsonObject(record.keys),
        kind: record.kind as PushKind,
        userId: record.userId,
      },
    });
    return toPush(row);
  },

  async removeSubscription(endpoint: string): Promise<void> {
    await prisma.pushSubscription.deleteMany({ where: { endpoint } });
  },

  async subscriptions(): Promise<PushSubscriptionRecord[]> {
    const rows = await prisma.pushSubscription.findMany();
    return rows.map(toPush);
  },
};

interface RawSnapshot {
  messages: Array<Record<string, any>>;
  timeline: Array<Record<string, any>>;
  movie: Record<string, any> | null;
  music: Record<string, any> | null;
  drawing: Array<Record<string, any>>;
  world: Record<string, any> | null;
  waves: Array<Record<string, any>>;
  game: Record<string, any> | null;
  queue: unknown;
  members: Array<Record<string, any>>;
}

const asMs = (value: unknown): number => new Date(value as string | Date).getTime();
const asObject = <T>(value: unknown): T =>
  (value && typeof value === 'object' ? value : {}) as T;

/**
 * Loads the whole room snapshot in ONE database round-trip.
 *
 * The previous version issued 10 separate queries. With connections in another
 * region (e.g. Render in Frankfurt + Supabase eu-west-1, or a far-away client)
 * every round-trip costs real milliseconds, and Prisma's pooler defaults
 * serialized them — making "create room"/"join room" take several seconds.
 * Running the same shape of the JSON store's snapshot also keeps the joined
 * client booting instantly even on high-latency links.
 */
export async function prismaRoomSnapshot(room: Room) {
  const roomId = room.id;
  const rows = await prisma.$queryRaw<Array<{ snap: RawSnapshot }>>`
    SELECT json_build_object(
      'messages', COALESCE((
        SELECT json_agg(m ORDER BY m."createdAt" ASC) FROM (
          SELECT "id", "roomId", "senderId", "senderName", "text", "kind", "reactions", "replyToId", "deletedAt", "createdAt"
          FROM "ChatMessage" WHERE "roomId" = ${roomId}
          ORDER BY "createdAt" ASC LIMIT 500
        ) m
      ), '[]'::json),
      'timeline', COALESCE((
        SELECT json_agg(t ORDER BY t."createdAt" ASC) FROM (
          SELECT "id", "roomId", "type", "label", "animation", "particles", "createdAt"
          FROM "TimelineEntry" WHERE "roomId" = ${roomId}
          ORDER BY "createdAt" ASC LIMIT 1000
        ) t
      ), '[]'::json),
      'movie', (
        SELECT row_to_json(x) FROM (
          SELECT "roomId", "url", "playing", "time", "updatedAt", "updatedBy",
                 "mediaType", "category", "title"
          FROM "MovieState" WHERE "roomId" = ${roomId}
        ) x
      ),
      'music', (
        SELECT row_to_json(x) FROM (
          SELECT "roomId", "url", "kind", "playing", "time", "updatedAt", "updatedBy"
          FROM "MusicState" WHERE "roomId" = ${roomId}
        ) x
      ),
      'drawing', COALESCE((
        SELECT json_agg(d ORDER BY d."createdAt" ASC) FROM (
          SELECT "id", "roomId", "userId", "userName", "color", "width", "points", "createdAt"
          FROM "DrawingStroke" WHERE "roomId" = ${roomId}
          ORDER BY "createdAt" ASC LIMIT 2000
        ) d
      ), '[]'::json),
      'world', (
        SELECT row_to_json(x) FROM (
          SELECT "roomId", "season", "tint", "weather", "decoration", "updatedAt"
          FROM "WorldState" WHERE "roomId" = ${roomId}
        ) x
      ),
      'waves', COALESCE((
        SELECT json_agg(w ORDER BY w."waveId" ASC) FROM (
          SELECT "roomId", "waveId", "state", "updatedAt", "updatedBy"
          FROM "WaveState" WHERE "roomId" = ${roomId}
          ORDER BY "waveId" ASC
        ) w
      ), '[]'::json),
      'game', (
        SELECT row_to_json(x) FROM (
          SELECT "roomId", "game", "state", "updatedAt"
          FROM "GameState" WHERE "roomId" = ${roomId}
          ORDER BY "updatedAt" DESC LIMIT 1
        ) x
      ),
      'queue', COALESCE((
        SELECT "queue" FROM "Room" WHERE "id" = ${roomId}
      ), '[]'::jsonb),
      'members', COALESCE((
        SELECT json_agg(json_build_object(
          'id', u."id", 'name', u."name", 'character', u."character",
          'online', u."online", 'lastSeen', u."lastSeen"
        ) ORDER BY rm."joinedAt" ASC)
        FROM "RoomMember" rm
        JOIN "User" u ON u."id" = rm."userId"
        WHERE rm."roomId" = ${roomId}
      ), '[]'::json)
    ) AS snap
  `;
  const snap = rows[0]?.snap;
  if (!snap) throw new Error('Room snapshot query returned no rows');

  const messages = (snap.messages ?? [])
    .filter((m) => m && typeof m === 'object')
    .map((m) => ({
      id: m.id,
      roomId: m.roomId,
      senderId: m.senderId,
      senderName: m.senderName,
      text: m.text,
      kind: m.kind as ChatMessage['kind'],
      createdAt: asMs(m.createdAt),
      reactions: asObject<Record<string, number>>(m.reactions),
    }));

  const timeline = (snap.timeline ?? [])
    .filter((t) => t && typeof t === 'object')
    .map((t) => ({
      id: t.id,
      roomId: t.roomId,
      type: t.type,
      label: t.label,
      animation: t.animation as TimelineEntry['animation'],
      particles: t.particles as TimelineEntry['particles'],
      createdAt: asMs(t.createdAt),
    }));

  const movie: MovieSyncState | null = snap.movie
    ? {
        roomId: snap.movie.roomId,
        url: snap.movie.url,
        playing: snap.movie.playing,
        time: snap.movie.time,
        updatedAt: asMs(snap.movie.updatedAt),
        updatedBy: snap.movie.updatedBy,
        mediaType: snap.movie.mediaType as MediaType,
        category: snap.movie.category as MediaCategory,
        title: snap.movie.title,
      }
    : null;

  const music: MusicState | null = snap.music
    ? {
        roomId: snap.music.roomId,
        url: snap.music.url,
        kind: snap.music.kind as MusicState['kind'],
        playing: snap.music.playing,
        time: snap.music.time,
        updatedAt: asMs(snap.music.updatedAt),
        updatedBy: snap.music.updatedBy,
      }
    : null;

  const drawing = (snap.drawing ?? [])
    .filter((d) => d && typeof d === 'object')
    .map((d) => ({
      id: d.id,
      roomId: d.roomId,
      userId: d.userId,
      userName: d.userName,
      color: d.color,
      width: d.width,
      points: Array.isArray(d.points) ? (d.points as DrawingPoint[]) : [],
      createdAt: asMs(d.createdAt),
    }));

  const world: WorldState | null = snap.world
    ? {
        roomId: snap.world.roomId,
        season: snap.world.season as SeasonId,
        tint: snap.world.tint,
        weather: snap.world.weather,
        decoration: asObject<Record<string, string>>(snap.world.decoration),
        updatedAt: asMs(snap.world.updatedAt),
      }
    : null;

  const waves = (snap.waves ?? [])
    .filter((w) => w && typeof w === 'object')
    .map((w) => ({
      roomId: w.roomId,
      waveId: w.waveId as WaveId,
      state: asObject<Record<string, unknown>>(w.state),
      updatedAt: asMs(w.updatedAt),
      updatedBy: w.updatedBy,
    }));

  const game: GameState | null = snap.game
    ? {
        roomId: snap.game.roomId,
        game: snap.game.game,
        state: asObject<Record<string, unknown>>(snap.game.state),
        updatedAt: asMs(snap.game.updatedAt),
      }
    : null;

  const queue: MovieQueueItem[] = Array.isArray(snap.queue) ? (snap.queue as MovieQueueItem[]) : [];
  const members = (snap.members ?? [])
    .filter((u) => u && typeof u === 'object')
    .map((u) => ({
      id: u.id,
      name: u.name,
      character: u.character as Character,
      online: Boolean(u.online),
      lastSeen: asMs(u.lastSeen),
    }));

  return {
    room,
    messages,
    timeline,
    movie,
    music,
    drawing,
    world,
    waves,
    game,
    queue,
    members,
  };
}

export async function prismaFlush(): Promise<void> {
  await prisma.$disconnect();
}
