# REST API

Base URL: `http://localhost:4000`

## `GET /health`

```json
{ "ok": true, "service": "luminova-realtime", "at": 1700000000000 }
```

## `POST /api/rooms`

Creates a room. A user must have identified over the socket first.

**Body**
```json
{
  "name": "Our movie night",
  "ownerId": "<user id from user:identify>",
  "activity": "movie",
  "season": "spring"
}
```

**Response `201`**
```json
{
  "room": {
    "id": "uuid",
    "code": "K7M2QX",
    "inviteToken": "abcdefghijklmnopqrstuvwx",
    "name": "Our movie night",
    "createdAt": 1700000000000,
    "members": ["uuid"],
    "activity": "movie",
    "season": "spring"
  },
  "inviteUrl": "http://localhost:3000/room/K7M2QX?token=abcdefghijklmnopqrstuvwx"
}
```

> In practice the web app creates rooms over the socket (`room:create`) so the caller and the
> socket connection stay in sync. This endpoint is useful for tooling and integration tests.

## `GET /api/rooms/:code`

Returns the room plus `roomSnapshot`:

```json
{
  "room": { "...": "..." },
  "messages": [],
  "timeline": [],
  "movie": null,
  "music": null,
  "drawing": [],
  "waves": [],
  "world": { "roomId": "uuid", "season": "spring", "tint": "#2A1246", "weather": "clear", "decoration": {}, "updatedAt": 0 },
  "game": null,
  "members": []
}
```

## `POST /api/billing/checkout`

Creates a real Stripe Checkout session. Requires `STRIPE_SECRET_KEY`,
`STRIPE_SUCCESS_URL`, and `STRIPE_CANCEL_URL`.

```json
{
  "priceId": "price_...",
  "roomId": "<room uuid>",
  "userId": "<identified user uuid>"
}
```

The server verifies room membership before contacting Stripe.

The REST room response deliberately omits `inviteToken`. Use the socket join flow with the
invite token; do not expose room credentials in unauthenticated read APIs.

## `GET /api/rooms/:code/messages`

```json
{ "messages": [{ "id": "uuid", "roomId": "uuid", "senderId": "uuid", "senderName": "Ava", "text": "hi ❤️", "kind": "text", "createdAt": 1700000000000, "reactions": {} }] }
```

## `GET /api/rooms/:code/timeline`

```json
{ "timeline": [{ "id": "uuid", "roomId": "uuid", "type": "action:HEART_EMOJI", "label": "Ava · heart emoji", "animation": "heart_pop", "particles": "heart_sparkles", "createdAt": 1700000000000 }] }
```

## Shared systems

Music and drawing are available through Socket.io events:

- `music:load` / `music:sync` / `music:state`
- `drawing:stroke` / `drawing:clear` / `drawing:state`
- `game:action` / `game:state`
- `room:activity` / `room:activity:update`

## Errors

All errors are `{ "error": "message" }` with a 4xx status. Common cases:

| Status | Cause |
| --- | --- |
| 400 | No identified user |
| 404 | Room code not found |
| 500 | Persistence failure (logged server-side) |
