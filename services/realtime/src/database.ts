import type { PushSubscriptionRecord } from '@luminova/types';
import {
  db as jsonDb,
  flushPersistence as jsonFlush,
  roomSnapshot as jsonRoomSnapshot,
} from './store';
import {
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
};

const usePrisma = Boolean(process.env.DATABASE_URL);

if (process.env.NODE_ENV === 'production' && !usePrisma) {
  throw new Error('DATABASE_URL must be configured in production; JSON persistence is for local development only.');
}

export const db = usePrisma ? prismaDb : jsonDbAsync;

export async function roomSnapshot(room: Parameters<typeof jsonRoomSnapshot>[0]) {
  if (usePrisma) return prismaRoomSnapshot(room);
  return jsonRoomSnapshot(room);
}

export async function flushPersistence(): Promise<void> {
  if (usePrisma) {
    await prismaFlush();
    return;
  }
  jsonFlush();
}
