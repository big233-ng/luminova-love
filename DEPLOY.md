# Luminova Love — deployment runbook

## Services
- **Web** (Next.js, `apps/web`) — deploy to any Node host or Vercel.
- **Realtime** (Socket.IO, `services/realtime`) — must run as a long-lived Node process (bare metal, Fly.io, Render, Railway, Docker…). In production it **requires** `DATABASE_URL` (Supabase/Postgres via Prisma); JSON persistence is dev-only and the server refuses to start without it.

## Environment
Copy `.env.example` and fill in:
- `DATABASE_URL` - Postgres connection string (rotate any credential that was ever committed).
- `CLIENT_ORIGIN` - public web origin allowed by CORS (e.g. `https://yourdomain.com`).
- `NEXT_PUBLIC_SERVER_URL` - public realtime URL the browser should connect to.
- Optional: `TMDB_API_KEY`, `YOUTUBE_API_KEY` (richer Latest lanes), `AI_API_KEY`, `STRIPE_SECRET_KEY`.
- Push: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`. Generate a pair once with
  `node services/realtime/node_modules/web-push/src/cli.js generate-vapid-keys` (or `npx web-push generate-vapid-keys`)
  and put the **public** key in both `VAPID_PUBLIC_KEY` and `NEXT_PUBLIC_VAPID_PUBLIC_KEY` if your host splits web/realtime env.
- `PRESENCE_TTL_MS` - how long a silent member keeps a room seat (default `120000`). Raise for flaky mobile
  networks, lower if ghost seats annoy you.

## Database migration (required for the co-watch queue)
The shared watch queue adds `Room.queue Json @default("[]")`:
```bash
cd services/realtime
npx prisma migrate deploy      # production, with DATABASE_URL set
# or during development:
npx prisma db push
npx prisma generate
```
Deploy the migration **before** rolling out the new realtime build, otherwise `setQueue` fails on the missing column.


## Commands
```bash
npm install
npm run build          # typecheck + web production build
npm run prisma:validate -w @luminova/realtime   # optional, with DATABASE_URL set
npm run start          # realtime server (:4000)
node apps/web/node_modules/next/dist/bin/next start -p 3000   # web (from apps/web)
```

## Notes
- **Chat encryption is end-to-end.** The AES-GCM room key is created in the browser and travels only in the
  invite link fragment (`/room/CODE?token=...\#k=...`). Servers store ciphertext (`e2ee1.…`) and cannot read it.
  If both partners lose the invite link/key, and the browser storage is cleared, old history is unrecoverable by design.
- Room seats are reclaimed after `PRESENCE_TTL_MS`; a closed laptop no longer blocks a partner from rejoining.
- PWA: the web app registers `public/sw.js`, serves `/manifest.webmanifest`, and supports Web Push (messages + calls).
  Push requires HTTPS (or localhost) and the VAPID keys above.
  The realtime service also loads `services/realtime/.env` (process env always wins), so a local
  `.env` with the VAPID keys is enough to run `npm run dev:server` without exporting variables manually.
  The service worker re-subscribes automatically if the browser drops a push subscription
  (`pushsubscriptionchange`), and notification taps focus the already-open room window.
- WebRTC calls use public STUN servers; add a TURN server in `CallPanel.tsx` (`ICE_SERVERS`) if your users sit behind strict corporate NATs.
- MediaPipe live face tracking and the Deezer/iTunes music search load from public CDNs at runtime - ensure your content-security policy allows `cdn.jsdelivr.net` and `storage.googleapis.com` if you set one.
- Rotate the Supabase password that previously appeared in `.env.example` history before going public.

## Billing webhooks
- Create the endpoint in Stripe (Developers → Webhooks) pointing at `https://<realtime-host>/api/billing/webhook`
  with the `checkout.session.completed` event, and set `STRIPE_WEBHOOK_SECRET`.
- The route verifies the `stripe-signature` HMAC against the raw body and marks matching checkout
  records complete (`db.completeBillingCheckout`); Prisma deployments use a batched `updateMany`.

## Android app + download page
- CI: `.github/workflows/android.yml` builds the Expo app for Android with EAS (`npx eas-cli build --platform android --profile preview --non-interactive`), requires the `EXPO_TOKEN` repo secret, and the run attaches the APK to GitHub Releases.
- Web: `/download` always exists. It links the APK at `NEXT_PUBLIC_ANDROID_DOWNLOAD_URL` when that env is
  set, otherwise it links the project's latest GitHub release, and documents PWA installation meanwhile.
- The homepage also links the releases page, and a `beforeinstallprompt` banner offers the native install on
  Android Chrome. iOS needs "Add to Home screen" instructions (see `/download`).
- Mobile parity note: building and testing the React Native app locally needs the Android SDK/Java;
  the workspace typecheck runs everywhere, the APK build runs in CI.

## Publishing the repository
- Data files (`services/realtime/data/*.json`, root `data/*.json`) and every `.env*` except the example
  are git-ignored: room history, push subscriptions and invite tokens never get published.
- After the first push, set the repo's visibility to public in GitHub settings (or `gh repo edit --visibility public`).

