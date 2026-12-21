import type { PushSubscriptionRecord } from '@luminova/types';
import {
  db as jsonDb,
  flushPersistence as jsonFlush,
  roomSnapshot as jsonRoomSnapshot,
} from './store';
import {
  prisma,
  prismaDb,
  prismaFlush,
  prismaRoomSnapshot,
} from './prisma-store';

const jsonDbAsync = {
  createUser: async (...args: Parameters<typeof jsonDb.createUser>) =>
    jsonDb.createUser(...args),
  getUser: async (...args: Parameters<typeof jsonDb.getUser>) =>
    jsonDb.getUser(...args),
  setPresence: async (...args: Parameters<typeof jsonDb.setPresence>) =>
    jsonDb.setPresence(...args),
  resetPresence: async () => jsonDb.resetPresence(),
  setCharacter: async (...args: Parameters<typeof jsonDb.setCharacter>) =>
    jsonDb.setCharacter(...args),
  createRoom: async (...args: Parameters<typeof jsonDb.createRoom>) =>
    jsonDb.createRoom(...args),
  findRoom: async (...args: Parameters<typeof jsonDb.findRoom>) =>
    jsonDb.findRoom(...args),
  joinRoom: async (...args: Parameters<typeof jsonDb.joinRoom>) =>
    jsonDb.joinRoom(...args),
  setActivity: async (...args: Parameters<typeof jsonDb.setActivity>) =>
    jsonDb.setActivity(...args),
  evictMember: async (...args: Parameters<typeof jsonDb.evictMember>) =>
    jsonDb.evictMember(...args),
  evictStaleMembers: async (...args: Parameters<typeof jsonDb.evictStaleMembers>) =>
    jsonDb.evictStaleMembers(...args),
  allRooms: async (...args: Parameters<typeof jsonDb.allRooms>) =>
    jsonDb.allRooms(...args),
  setQueue: async (...args: Parameters<typeof jsonDb.setQueue>) =>
    jsonDb.setQueue(...args),
  queue: async (...args: Parameters<typeof jsonDb.queue>) =>
    jsonDb.queue(...args),
  addMessage: async (...args: Parameters<typeof jsonDb.addMessage>) =>
    jsonDb.addMessage(...args),
  reactToMessage: async (...args: Parameters<typeof jsonDb.reactToMessage>) =>
    jsonDb.reactToMessage(...args),
  deleteMessage: async (...args: Parameters<typeof jsonDb.deleteMessage>) =>
    jsonDb.deleteMessage(...args),
  editMessage: async (...args: Parameters<typeof jsonDb.editMessage>) =>
    jsonDb.editMessage(...args),
  messages: async (...args: Parameters<typeof jsonDb.messages>) =>
    jsonDb.messages(...args),
  addTimeline: async (...args: Parameters<typeof jsonDb.addTimeline>) =>
    jsonDb.addTimeline(...args),
  timeline: async (...args: Parameters<typeof jsonDb.timeline>) =>
    jsonDb.timeline(...args),
  setMovie: async (...args: Parameters<typeof jsonDb.setMovie>) =>
    jsonDb.setMovie(...args),
  movie: async (...args: Parameters<typeof jsonDb.movie>) =>
    jsonDb.movie(...args),
  setMusic: async (...args: Parameters<typeof jsonDb.setMusic>) =>
    jsonDb.setMusic(...args),
  music: async (...args: Parameters<typeof jsonDb.music>) =>
    jsonDb.music(...args),
  addStroke: async (...args: Parameters<typeof jsonDb.addStroke>) =>
    jsonDb.addStroke(...args),
  clearDrawing: async (...args: Parameters<typeof jsonDb.clearDrawing>) =>
    jsonDb.clearDrawing(...args),
  drawing: async (...args: Parameters<typeof jsonDb.drawing>) =>
    jsonDb.drawing(...args),
  patchGame: async (...args: Parameters<typeof jsonDb.patchGame>) =>
    jsonDb.patchGame(...args),
  openGame: async (...args: Parameters<typeof jsonDb.openGame>) =>
    jsonDb.openGame(...args),
  tapGame: async (...args: Parameters<typeof jsonDb.tapGame>) =>
    jsonDb.tapGame(...args),
  resetGame: async (...args: Parameters<typeof jsonDb.resetGame>) =>
    jsonDb.resetGame(...args),
  game: async (...args: Parameters<typeof jsonDb.game>) =>
    jsonDb.game(...args),
  patchWorld: async (...args: Parameters<typeof jsonDb.patchWorld>) =>
    jsonDb.patchWorld(...args),
  world: async (...args: Parameters<typeof jsonDb.world>) =>
    jsonDb.world(...args),
  patchWave: async (...args: Parameters<typeof jsonDb.patchWave>) =>
    jsonDb.patchWave(...args),
  resetWave: async (...args: Parameters<typeof jsonDb.resetWave>) =>
    jsonDb.resetWave(...args),
  wave: async (...args: Parameters<typeof jsonDb.wave>) =>
    jsonDb.wave(...args),
  waves: async (...args: Parameters<typeof jsonDb.waves>) =>
    jsonDb.waves(...args),
  addAiResponse: async (...args: Parameters<typeof jsonDb.addAiResponse>) =>
    jsonDb.addAiResponse(...args),
  addBiometricSample: async (...args: Parameters<typeof jsonDb.addBiometricSample>) =>
    jsonDb.addBiometricSample(...args),
  addBillingCheckout: async (...args: Parameters<typeof jsonDb.addBillingCheckout>) =>
    jsonDb.addBillingCheckout(...args),
  completeBillingCheckout: async (sessionId: string) =>
    jsonDb.completeBillingCheckout(sessionId),
  addSubscription: async (record: PushSubscriptionRecord) => record,
  removeSubscription: async (_endpoint: string) => undefined,
  subscriptions: async (): Promise<PushSubscriptionRecord[]> => [],
  shelf: async (roomId: string) => jsonDb.shelf(roomId),
  addShelfEntries: async (roomId: string, entries: Parameters<typeof jsonDb.addShelfEntries>[1]) =>
    jsonDb.addShelfEntries(roomId, entries),
  updateShelfEntry: async (
    roomId: string,
    id: string,
    patch: Parameters<typeof jsonDb.updateShelfEntry>[2],
  ) => jsonDb.updateShelfEntry(roomId, id, patch),
  removeShelfEntry: async (roomId: string, id: string) => jsonDb.removeShelfEntry(roomId, id),
};

export const dbMode: 'postgres' | 'json' = process.env.DATABASE_URL ? 'postgres' : 'json';

if (process.env.NODE_ENV === 'production' && dbMode !== 'postgres') {
  throw new Error(
    'DATABASE_URL must be configured in production; JSON persistence is for local development only. ' +
      'Set DATABASE_URL (and DIRECT_URL) on the realtime service — see docs/SUPABASE.md.',
  );
}

export const db = dbMode === 'postgres' ? prismaDb : jsonDbAsync;

function sanitizeDbError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw
    .replace(/postgres(?:ql)?:\/\/[^@\s]+@/gi, 'postgresql://***@')
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .slice(-3)
    .join(' ')
    .slice(0, 300);
}

/** Quick database reachability check for /health and db:check. */
export async function dbPing(): Promise<{ ok: boolean; mode: 'postgres' | 'json'; error?: string }> {
  if (dbMode !== 'postgres') return { ok: true, mode: 'json' };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Database did not answer within 5s')), 5000);
      }),
    ]);
    return { ok: true, mode: 'postgres' };
  } catch (error) {
    return { ok: false, mode: 'postgres', error: sanitizeDbError(error) };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function roomSnapshot(room: Parameters<typeof jsonRoomSnapshot>[0]) {
  if (dbMode === 'postgres') return prismaRoomSnapshot(room);
  return jsonRoomSnapshot(room);
}

export async function flushPersistence(): Promise<void> {
  if (dbMode === 'postgres') {
    await prismaFlush();
    return;
  }
  jsonFlush();
}
