# Luminova Love — deployment runbook

## Services
- **Web** (Next.js, `apps/web`) — deploy to any Node host or Vercel.
- **Realtime** (Socket.IO, `services/realtime`) — must run as a long-lived Node process (bare metal, Fly.io, Render, Railway, Docker…). In production it **requires** `DATABASE_URL` (Supabase/Postgres via Prisma); JSON persistence is dev-only and the server refuses to start without it.

## Environment
Copy `.env.example` and fill in:
- `DATABASE_URL` — Postgres connection string (rotate any credential that was ever committed).
- `CLIENT_ORIGIN` — public web origin allowed by CORS (e.g. `https://yourdomain.com`).
- `NEXT_PUBLIC_SERVER_URL` — public realtime URL the browser should connect to.
- Optional: `TMDB_API_KEY`, `YOUTUBE_API_KEY` (richer Latest lanes), `AI_API_KEY`, `STRIPE_SECRET_KEY`, VAPID keys for push.

## Commands
```bash
npm install
npm run build          # typecheck + web production build
npm run prisma:validate -w @luminova/realtime   # optional, with DATABASE_URL set
npm run start          # realtime server (:4000)
node apps/web/node_modules/next/dist/bin/next start -p 3000   # web (from apps/web)
```

## Notes
- WebRTC calls use public STUN servers; add a TURN server in `CallPanel.tsx` (`ICE_SERVERS`) if your users sit behind strict corporate NATs.
- MediaPipe live face tracking and the Deezer/iTunes music search load from public CDNs at runtime — ensure your content-security policy allows `cdn.jsdelivr.net` and `storage.googleapis.com` if you set one.
- Rotate the Supabase password that previously appeared in `.env.example` history before going public.
