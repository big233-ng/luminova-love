import { io } from 'socket.io-client';

const serverUrl = process.env.SMOKE_SERVER_URL ?? 'http://localhost:4000';

function connect() {
  return new Promise((resolve, reject) => {
    const socket = io(serverUrl, {
      transports: ['websocket'],
      reconnection: false,
      timeout: 5000,
    });
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

function request(socket, event, payload, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} timed out`)), timeoutMs);
    socket.emit(event, payload, (response) => {
      clearTimeout(timer);
      resolve(response);
    });
  });
}

function waitFor(socket, event, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} timed out`)), timeoutMs);
    socket.once(event, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const first = await connect();
const second = await connect();

try {
  const firstIdentity = await request(first, 'user:identify', {
    name: 'Smoke One',
    character: {
      id: 'smoke-one',
      userId: 'smoke-one',
      name: 'Smoke One',
      skinTone: '#FFD9BE',
      hairStyle: 'wave',
      outfit: 'cozy-hoodie',
      stylePack: 'cute',
      accent: '#FF4D67',
    },
  });
  const secondIdentity = await request(second, 'user:identify', {
    name: 'Smoke Two',
    character: {
      id: 'smoke-two',
      userId: 'smoke-two',
      name: 'Smoke Two',
      skinTone: '#E8B58F',
      hairStyle: 'curly',
      outfit: 'cozy-hoodie',
      stylePack: 'playful',
      accent: '#4DA6FF',
    },
  });

  assert(firstIdentity.ok && firstIdentity.user, 'first identify failed');
  assert(secondIdentity.ok && secondIdentity.user, 'second identify failed');

  const created = await request(first, 'room:create', {
    name: 'Smoke Room',
    activity: 'movie',
    season: 'spring',
  });
  assert(created.ok && created.room, 'room create failed');

  const joined = await request(second, 'room:join', {
    code: created.room.code,
    token: created.room.inviteToken,
  });
  assert(joined.ok && joined.room?.id === created.room.id, 'room join failed');
  assert(joined.members?.length === 2, 'room join did not return two members');

  // Upload capability token endpoint: valid room member gets a signed token,
  // an invalid invite token is rejected.
  const uploadTokenResponse = await fetch(
    `${serverUrl}/api/rooms/${created.room.code}/uploads/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomId: created.room.id,
        token: created.room.inviteToken,
        userId: firstIdentity.user.id,
      }),
    },
  );
  const uploadToken = await uploadTokenResponse.json();
  assert(
    uploadTokenResponse.ok && uploadToken.ok && uploadToken.token && uploadToken.expiresAt > Date.now(),
    'upload token issue failed',
  );
  const badUploadTokenResponse = await fetch(
    `${serverUrl}/api/rooms/${created.room.code}/uploads/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomId: created.room.id,
        token: 'not-the-invite-token',
        userId: firstIdentity.user.id,
      }),
    },
  );
  const badUploadToken = await badUploadTokenResponse.json();
  assert(
    badUploadTokenResponse.status === 403 && !badUploadToken.ok,
    'upload token endpoint accepted an invalid invite token',
  );

  const typingFromFirst = waitFor(first, 'chat:typing');
  second.emit('chat:typing', { roomId: created.room.id, typing: true });
  const typingUpdate = await typingFromFirst;
  assert(typingUpdate.userId === secondIdentity.user.id, 'room membership mismatch');

  const chatFromSecond = waitFor(second, 'chat:new');
  const sent = await request(first, 'chat:send', {
    roomId: created.room.id,
    text: 'hello from smoke test',
    kind: 'text',
  });
  assert(sent.ok && sent.message?.id, 'chat send failed');
  const delivered = await chatFromSecond;
  assert(delivered.id === sent.message.id, 'chat delivery mismatch');

  // Video snap messages use the `video` chat kind.
  const videoFromSecond = waitFor(second, 'chat:new');
  const sentVideo = await request(first, 'chat:send', {
    roomId: created.room.id,
    text: 'https://example.test/snap.webm?s=smoke&f=hearts',
    kind: 'video',
    replyToId: null,
  });
  assert(sentVideo.ok && sentVideo.message?.kind === 'video', 'video chat send failed');
  const deliveredVideo = await videoFromSecond;
  assert(
    deliveredVideo.id === sentVideo.message.id && deliveredVideo.kind === 'video',
    'video chat delivery mismatch',
  );

  // Snap live co-host signaling relay (used for filters + co-host renegotiation).
  const snapSignalFromSecond = waitFor(second, 'snap:signal');
  const snapRelayed = await request(first, 'snap:signal', {
    roomId: created.room.id,
    toUserId: secondIdentity.user.id,
    signal: { type: 'filter', filterId: 'hearts' },
  });
  assert(snapRelayed.ok, 'snap signal relay failed');
  const snapSignal = await snapSignalFromSecond;
  assert(
    snapSignal.fromUserId === firstIdentity.user.id &&
      snapSignal.toUserId === secondIdentity.user.id &&
      snapSignal.signal?.type === 'filter' &&
      snapSignal.signal?.filterId === 'hearts',
    'snap signal payload mismatch',
  );

  const reactionFromSecond = waitFor(second, 'chat:reaction:update');
  const reacted = await request(first, 'reaction:send', {
    roomId: created.room.id,
    messageId: sent.message.id,
    emoji: '❤️',
  });
  assert(reacted.ok, 'chat reaction failed');
  const reactionUpdate = await reactionFromSecond;
  assert(reactionUpdate.reactions?.['❤️'] === 1, 'reaction count mismatch');

  const gameFromSecond = waitFor(second, 'game:state');
  const tapped = await request(first, 'game:action', {
    roomId: created.room.id,
    game: 'glow-sync',
    action: 'tap',
  });
  assert(tapped.ok && tapped.state, 'game tap failed');
  const gameUpdate = await gameFromSecond;
  assert(gameUpdate.state.taps?.[firstIdentity.user.id] === 1, 'server game tap mismatch');

  const waveFromSecond = waitFor(second, 'wave:state');
  const waveUpdate = await request(first, 'wave:update', {
    roomId: created.room.id,
    waveId: 10,
    patch: { active: true, note: 'Smoke journal note', value: 1 },
  });
  assert(waveUpdate.ok && waveUpdate.state?.state.note === 'Smoke journal note', 'wave update failed');
  const waveBroadcast = await waveFromSecond;
  assert(waveBroadcast.state.note === 'Smoke journal note', 'wave broadcast mismatch');

  const biometric = await request(first, 'biometric:sample', {
    roomId: created.room.id,
    sample: {
      userId: firstIdentity.user.id,
      kind: 'breathing',
      value: 18,
      unit: 'brpm',
      source: 'accelerometer',
      sampledAt: Date.now(),
    },
  });
  assert(biometric.ok && biometric.sample?.source === 'accelerometer', 'biometric sample failed');

  const ai = await request(first, 'ai:request', {
    roomId: created.room.id,
    prompt: 'Give me one simple shared ritual.',
  });
  assert(!ai.ok && ai.error?.includes('not configured'), 'AI configuration error was not explicit');

  const billingResponse = await fetch(`${serverUrl}/api/billing/checkout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      priceId: 'price_smoke',
      roomId: created.room.id,
      userId: firstIdentity.user.id,
    }),
  });
  const billing = await billingResponse.json();
  assert(billingResponse.status === 503 && billing.error, 'billing configuration error was not explicit');

  // Leaving must update the partner: online → false and a member-left broadcast.
  const presenceLeft = waitFor(first, 'presence:update');
  const memberLeft = waitFor(first, 'room:member-left');
  second.disconnect();
  const leftPresence = await presenceLeft;
  const leftMember = await memberLeft;
  assert(leftPresence.userId === secondIdentity.user.id && leftPresence.online === false, 'presence did not go offline');
  assert(leftMember.userId === secondIdentity.user.id, 'member-left broadcast mismatch');

  console.log(JSON.stringify({
    ok: true,
    roomCode: created.room.code,
    members: joined.members.length,
    chat: delivered.text,
    reactionCount: reactionUpdate.reactions['❤️'],
    gameTaps: gameUpdate.state.taps[firstIdentity.user.id],
    waveNote: waveBroadcast.state.note,
    biometricSource: biometric.sample.source,
    partnerLeft: leftMember.userId === secondIdentity.user.id,
    aiConfigured: ai.ok,
    billingConfigured: billingResponse.ok,
  }));
} finally {
  first.disconnect();
  second.disconnect();
}
