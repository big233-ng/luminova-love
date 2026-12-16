// One-off smoke: verify queue persistence through the realtime socket API.
import { io } from 'socket.io-client';

const url = process.env.SERVER_URL ?? 'http://localhost:4000';
const code = process.argv[2];
const token = process.argv[3];

const socket = io(url, { transports: ['websocket'] });
const ack = (event, payload) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} timed out`)), 8000);
    socket.emit(event, payload, (reply) => {
      clearTimeout(timer);
      resolve(reply);
    });
  });

socket.on('connect_error', (error) => {
  console.error('connect_error', error.message);
  process.exit(1);
});

socket.on('connect', async () => {
  try {
    const identified = await ack('user:identify', { name: 'Queue Smoke' });
    if (!identified?.ok) throw new Error(JSON.stringify(identified));
    const joined = await ack('room:join', { code, token });
    if (!joined?.ok) throw new Error(JSON.stringify(joined));
    const queued = await ack('queue:update', {
      roomId: joined.room.id,
      queue: [
        {
          id: 'smoke-1',
          url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          title: 'Smoke test title',
          mediaType: 'movie',
          category: 'romance',
          addedBy: identified.user.id,
          addedAt: Date.now(),
        },
      ],
    });
    console.log('queue:update ->', JSON.stringify(queued));
    socket.close();
    process.exit(queued?.ok ? 0 : 1);
  } catch (error) {
    console.error('smoke failed:', error.message);
    socket.close();
    process.exit(1);
  }
});
