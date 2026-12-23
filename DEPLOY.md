# Luminova Love — deployment runbook

## Services
- **Combined (default, live)**: one Node process (`scripts/serve.mjs`) serves the Next.js web app (`apps/web`) and the Socket.IO realtime API (`services/realtime`) on the same public origin. `npm run start` proxies `/socket.io`, `/health`, `/api/push`, `/api/billing` and `/api/rooms` to the internal realtime server and everything else to Next.js. Live URL: `https://luminova-love.onrender.com`.
- **Split (optional)**: Web (Next.js, `apps/web`) on any Node host/Vercel plus Realtime (Socket.IO, `services/realtime`) as a long-lived Node process (bare metal, Fly.io, Render, Railway, Docker…). In production realtime **requires** `DATABASE_URL` (Supabase/Postgres via Prisma); JSON persistence is dev-only and the server refuses to start without it. Set `NEXT_PUBLIC_SERVER_URL` at web build time when split.

## Environment
Copy `.env.example` and fill in:
- `DATABASE_URL` - Postgres connection string (rotate any credential that was ever committed).
- `CLIENT_ORIGIN` - public web origin allowed by CORS (`https://luminova-love.onrender.com` for the hosted service).
- `NEXT_PUBLIC_SERVER_URL` - optional; leave blank for the combined/same-origin server. The browser probes same-origin `/health` first, then `NEXT_PUBLIC_SERVER_URL`, then derived defaults (`<name>-web.onrender.com` → `<name>-realtime.onrender.com`, LAN `:4000`). `?server=` or the in-app server box overrides everything.
- Optional: `TMDB_API_KEY`, `YOUTUBE_API_KEY` (richer Latest lanes), `AI_API_KEY`, `STRIPE_SECRET_KEY`.
- Push: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`. Generate a pair once with
  `node services/realtime/node_modules/web-push/src/cli.js generate-vapid-keys` (or `npx web-push generate-vapid-keys`)
  and put the **public** key in both `VAPID_PUBLIC_KEY` and `NEXT_PUBLIC_VAPID_PUBLIC_KEY` if your host splits web/realtime env.
- `PRESENCE_TTL_MS` - how long a silent member keeps a room seat (default `120000`). Raise for flaky mobile
  networks, lower if ghost seats annoy you.

## Database setup (schema, migrations, RLS)
The checked-in Prisma migrations create all 15 app tables and 7 enums, add
`Room.queue` (for the shared co-watch queue), and enable Row Level Security on every app
table so a leaked Supabase `anon`/`authenticated` key cannot read or modify app data
(the realtime service connects as the owner through Prisma).
```bash
cd services/realtime
npx prisma migrate deploy      # applies 0001_init, 0002_room_queue, 0003_enable_rls
npx prisma migrate status      # should say "Database schema is up to date!"
```
From the repo root, `npm run db:check` checks the pooled credentials and
`npm run db:migrate -w @luminova/realtime` applies migrations. That script
(`services/realtime/src/migrate.ts`) loads `src/env.ts` first, derives `DIRECT_URL`
from a 6543 `DATABASE_URL` when blank, and then runs `prisma migrate deploy`. Do not use
`db:push` against production. On Render the single `luminova-love` service's pre-deploy step runs
this migration, and `render.yaml` uses `region: frankfurt` to stay close to Supabase `eu-west-1`;
if your Supabase project lives in another region, change the Render region to match so room
actions stay fast.


## Commands
```bash
npm install            # also runs prisma generate via scripts/postinstall.mjs
npm run build          # prisma generate + typecheck + web production build
npm run prisma:validate -w @luminova/realtime   # optional, with DATABASE_URL set

# Combined web + realtime on one port (Render "luminova-love" service, local too)
npm run start          # = node scripts/serve.mjs (listens on $PORT, default 3000; internal children only on 127.0.0.1)

# Web only (for a split deployment)
npm run start:web      # = npm run start -w @luminova/web

# Realtime only (for a split deployment, or local dev: `npm run dev:server`)
npm run start:realtime # = npm run start -w @luminova/realtime (Socket.IO server :4000)
```
On Render, the root-level build command is `npm run build`, the pre-deploy command is
`npm run db:migrate -w @luminova/realtime`, and the start command is `npm run start`
(combined web + realtime). Node 20.x is required.

> Trouble connecting? If the home page says **server unreachable**, check the realtime URL shown
> next to it. The combined server answers `GET /health` with `service: "luminova-realtime"` and
> `db: "postgres"`; if `/health` returns Next.js 404 HTML, the service is running `start:web`
> instead of `npm run start`. A Render response of `404` with `x-render-routing: no-server` means
> the service is suspended or not deployed — resume/redeploy `luminova-love` in the Render dashboard.
> If `db` is `json` or `/health` returns 503 with a missing-database error, add `DATABASE_URL`
> (Supabase transaction pooler, port 6543) in Render → Environment and redeploy.
> Two people testing in two tabs of the same browser share one saved profile; use two browsers
> (or a private window) to simulate two people.

### Verify a deployment
`npm run verify:deploy` (or `node scripts/verify-deploy.mjs`) probes the hosted service: web app,
realtime `/health`, the Socket.IO handshake, `/download` and the APK. By default it targets the
combined service `https://luminova-love.onrender.com` for both web and realtime. It recognises
Render's `x-render-routing: no-server` response and tells you when a service is suspended.
Override targets with `WEB_URL` / `REALTIME_URL` (set `REALTIME_URL` only for a split deployment).

`.env.production.example` lists every production variable for the combined service — copy the
values into the Render dashboard (or your host's secret store) rather than committing them.

### Device movie uploads
- Device uploads go through `POST /api/rooms/<roomCode>/uploads/token` (short-lived room-scoped
  token) and `POST /api/uploads` (authenticated by that token), then stream to disk. Files shown in
  chat/snaps are end-to-end encrypted in the browser, and `GET/HEAD /api/uploads/<id>?exp=…&sig=…`
  serves protected media with short-lived signed URLs and HTTP Range support (the legacy unsigned
  `/api/uploads/<id>` form is rejected with 403). Direct video sync uses the signed URL.
- Storage location: `UPLOAD_DIR` if set, otherwise `<cwd>/data/uploads` (writable local disk), falling back
  to `os.tmpdir()/luminova-uploads` on read-only hosts.
- On Render's ephemeral filesystem, uploaded files survive until the next deploy/restart. The
  checked-in `render.yaml` already provisions a 10 GB Render Disk mounted at `/var/data`
  (`UPLOAD_DIR=/var/data/uploads`) for the web service, so uploads persist across deploys there.
  Self-hosting? Point `UPLOAD_DIR` at a persistent volume or network mount.
- Uploads are protected by authenticated upload tokens and short-lived signed media URLs; do not share
  signed URLs outside the room. Do not upload content you don't have the right to share.

### Watch parties across external sites
- When a catalog title has no legal in-app stream, pressing Play shares its official page with the room as
  a watch-party card on both screens.
- "🎬 Start watch party · call + share" opens the official page in a new browser tab (on Android in the
  system browser, keeping the APK in the room), starts the call and asks the browser to share that tab.
  The other partner answers, presses "Share screen"/"Join watch party" on their own card, and both keep
  Luminova chat, reactions, queue and games around them. Whoever is on the page shares their screen; the
  partner watches it inside the call card. This works for any site and any device/browser, because
  Luminova never embeds or bypasses the third-party service.
- Screen capture is requested synchronously inside the click gesture so pop-up/screen pickers appear
  reliably. Camera/mic/screen requests are always shown to the user by the browser; the app never
  self-rejects a permission prompt.

### Permissions
- The "🔐 Permissions" button in the room header requests camera+microphone, notifications and location on
  explicit taps and reports the browser's real permission state. Screen share is asked each time you host.

### Music catalogue
- `GET /api/music?q=...` searches Deezer previews/artist catalogues (expanded with pagination and common
  artist aliases), falls back to iTunes previews and full-song YouTube matches when needed, and returns all
  matching songs for artist searches. Shelves cover John Michael Howell, Vaultboy, K-drama/C-drama/anime OSTs,
  Afrobeats & Amapiano, K-pop, Bollywood, Latin, R&B, gospel, classical, indie, country, hip-hop, EDM and
  throwbacks.
- Shared playback keeps the room playlist/queue in server state (`queue`, `queueIndex`, `autoplay`): the first
  song played seeds the queue from its shelf/search list, and when a track ends both partners auto-advance in
  sync. During a call, `CallPanel` offers a compact "In-call music" dock so both people hear the same song
  while call filters remain available and usable.

### Google sign-in / account linking (OAuth consent screen)
- In Google Cloud Console → APIs & Services → OAuth consent screen:
  - **App home page**: `https://luminova-love.onrender.com` (the site root - do **not** use the callback URL).
  - **Privacy policy**: `https://luminova-love.onrender.com/privacy`
  - **Terms of service**: `https://luminova-love.onrender.com/terms`
  - **Authorized domain**: `onrender.com`
  - **Authorized redirect URI** (Credentials → your OAuth client → Web application):
    `https://luminova-love.onrender.com/api/link/google/callback`
- Google must also be able to confirm the home page belongs to you ("website ... is not registered to you"):
  1. Add a **URL-prefix** property for `https://luminova-love.onrender.com/` in [Search Console](https://search.google.com/search-console).
  2. Choose the **HTML tag** verification method and copy the token.
  3. Set `GOOGLE_SITE_VERIFICATION=<token>` in Render → Environment. The root layout renders
     `<meta name="google-site-verification" content="...">` when it is set.
  4. Redeploy, open the property and press **Verify** in Search Console.
  5. Google asks you to wait 24 hours before retrying the OAuth consent-screen verification.
- "Connect Google" also needs `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `OAUTH_SECRET` in the Render environment.
- Direct visits to `/api/link/google/callback` return a friendly 200 page (not a redirect), so the URL is never
  reported as "unresponsive"; use the site root as the home page URL anyway.
- If the service runs on Render's free plan it sleeps after ~15 idle minutes and a cold start is slower than
  Google's checker waits. The `keepalive` workflow pings `/health` every 10 minutes (`.github/workflows/keepalive.yml`),
  keeping the home page responsive during verification; a paid instance or uptime monitor does the same.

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
- WebRTC calls use public STUN plus a TURN relay: `NEXT_PUBLIC_TURN_URL/_USERNAME/_CREDENTIAL` when set,
  otherwise the public Open Relay fallback (so calls still work on strict mobile NATs). For a private
  relay, set the three TURN variables at web build time.
- MediaPipe live face tracking and the Deezer/iTunes music search load from public CDNs at runtime - ensure your content-security policy allows `cdn.jsdelivr.net` and `storage.googleapis.com` if you set one.
- Rotate the Supabase password that previously appeared in `.env.example` history before going public.

## Billing webhooks
- Create the endpoint in Stripe (Developers → Webhooks) pointing at `https://<realtime-host>/api/billing/webhook`
  with the `checkout.session.completed` event, and set `STRIPE_WEBHOOK_SECRET`.
- The route verifies the `stripe-signature` HMAC against the raw body and marks matching checkout
  records complete (`db.completeBillingCheckout`); Prisma deployments use a batched `updateMany`.

## Android app + download page
- A prebuilt, installable APK ships with the site at `apps/web/public/luminova-love.apk`, served at
  `/luminova-love.apk` and linked from `/download`.
- The APK (`apps/mobile`) is a full-screen WebView shell around the deployed Luminova web app
  (`https://luminova-love.onrender.com` by default). It forwards Android camera/microphone/location
  runtime permission dialogs and the Android file picker (for movie uploads from Files/Downloads), and opens
  external watch-party sites in the system browser so the room and call stay alive in the app. The ⚙ Server
  button inside the app can point it at any self-hosted Luminova URL (persisted on the device).
- Rebuild the APK locally (Windows, Android SDK + JDK 17/21, Node 20+):
  ```bash
  cd apps/mobile
  npx expo prebuild --platform android --no-install
  cd android
  gradlew.bat assembleRelease       # Windows; use ./gradlew on macOS/Linux
  # -> app/build/outputs/apk/release/app-release.apk
  ```
  Copy that file to `apps/web/public/luminova-love.apk`. To bake in another default server at build time,
  set `EXPO_PUBLIC_WEB_URL` before `assembleRelease`.
- Release builds are signed with the committed keystore at
  `apps/mobile/keystore/luminova-release.keystore` (alias `luminova`) so upgrades keep the same
  signature. Override the defaults with `-PLUMINOVA_RELEASE_STORE_PASSWORD=...`,
  `-PLUMINOVA_RELEASE_KEY_ALIAS=...`, `-PLUMINOVA_RELEASE_KEY_PASSWORD=...`.
- The checked-in Android project builds `arm64-v8a` only (`reactNativeArchitectures` in
  `apps/mobile/android/gradle.properties`) to keep build time and disk use down; every modern phone is
  arm64. Add `armeabi-v7a` back (or pass `-PreactNativeArchitectures=armeabi-v7a,arm64-v8a`) for very old
  32-bit devices.
- If Gradle cannot reach `dl.google.com`, drop the missing artifacts into
  `apps/mobile/android/local-maven` (standard Maven layout, gitignored) — Gradle checks that mirror first.
- `/download` links `/luminova-love.apk` unless `NEXT_PUBLIC_ANDROID_DOWNLOAD_URL` is set, and also
  offers the GitHub releases page and PWA "Add to Home screen" instructions.
- PWA: `beforeinstallprompt` offers home-screen installation on Android Chrome; iOS uses the instructions
  on `/download`.

## Publishing the repository
- Data files (`services/realtime/data/*.json`, root `data/*.json`) and every `.env*` except the example
  are git-ignored: room history, push subscriptions and invite tokens never get published.
- After the first push, set the repo's visibility to public in GitHub settings (or `gh repo edit --visibility public`).

