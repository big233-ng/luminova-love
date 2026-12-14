# Socket.io event map

`services/realtime/src/events.ts` and `apps/web/lib/events.ts` are the canonical constant lists.

## Connection

| Event | Direction | Payload | Notes |
| --- | --- | --- | --- |
| `user:identify` | client → server → ack | `{ name, character }` | Creates a user, returns `{ ok, user }` |
| `user:resume` | client → server → ack | `{ userId }` | Reattaches an existing session after reload |
| `user:connected` | server → client | `{ user }` | Fired after identify/resume |

## Rooms

| Event | Direction | Payload | Notes |
| --- | --- | --- | --- |
| `room:create` | client → server → ack | `{ name, activity, season }` | Returns snapshot + `inviteUrl` |
| `room:join` | client → server → ack | `{ code, token }` | Requires both; returns full snapshot |
| `room:member-joined` | server → room | `{ user }` | Sent to everyone except the joiner |
| `room:member-left` | server → room | `{ userId }` | On disconnect |
| `room:activity` | client → server → ack | `{ roomId, activity }` | Persists the selected room activity |
| `room:activity:update` | server → room | `{ activity }` | Keeps every open panel aligned |
| `presence:heartbeat` | client → server | `{ roomId, typing? }` | Every 5 s from clients |
| `presence:update` | server → room | `{ userId, online, typing?, lastSeen }` | |

## Chat

| Event | Direction | Payload |
| --- | --- | --- |
| `chat:send` | client → server → ack | `{ roomId, text, kind }` |
| `chat:new` | server → room | `ChatMessage` |
| `chat:reaction:update` | server → room | `{ messageId, reactions }` |
| `chat:typing` | client → server → room | `{ roomId, typing }` |

## Media & playback

| Event | Direction | Payload |
| --- | --- | --- |
| `media:load` | client → server → ack | `{ roomId, url }` → `{ ok, source, state }` |
| `media:loaded` | server → room | `{ source, state }` |
| `movie:sync` | client → server → ack | `{ roomId, playing, time }` |
| `movie:state` | server → room | `MovieSyncState` |
| `movie:state:request` | client → server | `{ roomId }` |

`MovieSyncState = { roomId, url, playing, time, updatedAt, updatedBy }`

## Character mirroring

| Event | Direction | Payload |
| --- | --- | --- |
| `interaction:trigger` | client → server → ack | `{ roomId, action, stylePack }` |
| `character:update` | server → room | `{ userId, userName, event, particles, world, entry }` |
| `reaction:send` | client → server | `{ roomId, emoji }` |
| `reaction:new` | server → room | `{ userId, emoji, at }` |
| `timeline:new` | server → room | `TimelineEntry` |

`action` is one of the explicit `InteractionAction` values (e.g. `TAP`, `TEXTING`,
`HEART_EMOJI`, `SHY_STICKER`, `MUSIC_PLAY`). It never represents an inferred feeling.

## Shared games & world

| Event | Direction | Payload |
| --- | --- | --- |
| `game:action` | client → server → ack | `{ roomId, game, action: 'tap' \| 'reset' }` |
| `game:state` | server → room | `GameState` |
| `world:update` | client → server → ack | `{ roomId, patch }` |
| `world:state` | server → room | `WorldState` |

## Couple OS waves

| Event | Direction | Payload |
| --- | --- | --- |
| `wave:update` | client → server → ack | `{ roomId, waveId, patch }` |
| `wave:state` | server → room | `WaveState` |
| `wave:state:request` | client → server → ack | `{ roomId }` |
| `ai:request` | client → server → ack | `{ roomId, prompt, context? }` |
| `ai:response` | server → room | `{ userId, response }` |
| `biometric:sample` | client → server → ack | `{ roomId, sample }` |
| `biometric:state` | server → room | `BiometricSample` |

## Music & drawing

| Event | Direction | Payload |
| --- | --- | --- |
| `music:load` | client → server → ack | `{ roomId, url, kind }` |
| `music:sync` | client → server → ack | `{ roomId, playing, time }` |
| `music:state` | server → room | `MusicState`; `updatedBy` identifies the partner whose client publishes playback progress |
| `drawing:stroke` | client → server → ack | `{ roomId, stroke }` |
| `drawing:clear` | client → server → ack | `{ roomId }` |
| `drawing:state` | client → server → ack | `{ roomId }` |

## Ack convention

All `→ ack` events accept a callback as the last argument and respond with
`{ ok: boolean, ...data }` or `{ ok: false, error: string }`. The web helper is
`request<T>(event, payload)` in `apps/web/lib/socket.ts`.
