// Audit: a member sending presence heartbeats must survive multiple stale-seat
// sweeps (sweep runs at PRESENCE_TTL_MS/4, 30s by default) without being evicted.
// Usage: node scripts/presence-audit.mjs [durationMs]
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { io } from 'socket.io-client';

const serverUrl = process.env.SMOKE_SERVER_URL ?? 'http://localhost:4000';
const durationMs = Number(process.argv[2] ?? 45_000);
const dbFile = resolve(process.cwd(), 'services', 'realtime', 'data', 'db.json');

function request(socket, event, payload, timeoutMs = 5000) {
  return new Promise((resolvePromise, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} timed out`)), timeoutMs);
    socket.emit(event, payload, (response) => {
      clearTimeout(timer);
      resolvePromise(response);
    });
  });
}

const socket = io(serverUrl, { transports: ['websocket'], reconnection: false, timeout: 5000 });
socket.once('connect_error', (error) => {
  console.error('connect_error', error.message);
  process.exit(1);
});

socket.once('connect', async () => {
  try {
    const identified = await request(socket, 'user:identify', { name: 'Presence Audit' });
    if (!identified?.ok) throw new Error('identify failed');
    const created = await request(socket, 'room:create', { name: 'Presence Audit Room', activity: 'chat', season: 'spring' });
    if (!created?.ok) throw new Error('room create failed');
    const roomId = created.room.id;
    const userId = identified.user.id;

    const startedAt = Date.now();
    let beats = 0;
    while (Date.now() - startedAt < durationMs) {
      await new Promise((done) => setTimeout(done, 5000));
      socket.emit('presence:heartbeat', { roomId });
      beats += 1;
    }

    // Give any sweep that raced the final heartbeat a moment to (wrongly) act.
    await new Promise((done) => setTimeout(done, 1500));

    if (!existsSync(dbFile)) throw new Error('db.json missing');
    const data = JSON.parse(readFileSync(dbFile, 'utf8'));
    const user = data.users?.[userId];
    const room = Object.values(data.rooms ?? {}).find((entry) => entry.id === roomId);
    const online = Boolean(user?.online);
    const seated = Boolean(room?.members?.includes(userId));
    console.log(JSON.stringify({
      ok: online && seated,
      beats,
      secondsOnline: Math.round((Date.now() - startedAt) / 1000),
      sweepIntervalDefault: 30_000,
      presenceOnline: online,
      seatKept: seated,
      roomCode: created.room.code,
      auditUserId: userId,
    }));
    socket.close();
    process.exit(online && seated ? 0 : 1);
  } catch (error) {
    console.error('audit failed:', error.message);
    socket.close();
    process.exit(1);
  }
});
