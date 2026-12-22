# Account linking (Google / YouTube and Spotify)

The shared shelf can import what you actually liked, played or saved from a
linked account. Everything is read-only and optional - without credentials the
buttons simply show "needs setup".

## Is it free?

Yes, for personal use:

| API | Cost | Limits |
| --- | --- | --- |
| Google OAuth | free | none |
| YouTube Data API v3 | free (quota based) | 10,000 units/day by default |
| Spotify Web API | free for apps | per-app rate limits, no payment |

YouTube quota per call: `videos.list`, `playlists.list`, `playlistItems.list`
cost **1 unit** each; `search.list` costs **100 units**. The app's YouTube
search also has a key-less fallback (YouTube's own web endpoint), so
`YOUTUBE_API_KEY` is optional. A couple's normal usage stays far below the
daily quota.

## Google / YouTube

1. Open <https://console.cloud.google.com> and create (or pick) a project.
2. **APIs & Services → Library** → enable **YouTube Data API v3**.
3. **OAuth consent screen**: choose External, set the app name and support
   email, add the scope `.../auth/youtube.readonly`, and add your own Google
   account as a test user (or publish the app).
4. **Credentials → Create credentials → OAuth client ID → Web application**.
5. Add this authorized redirect URI:
   - `https://luminova-love.onrender.com/api/link/google/callback`
   - `http://localhost:3000/api/link/google/callback` (for local testing)
6. Copy the client ID and secret into the Render environment:
   `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
7. Optional: create an API key too and set `YOUTUBE_API_KEY` for the official
   search path.

## Spotify

1. Open <https://developer.spotify.com/dashboard> and create an app.
2. Add the redirect URI:
   - `https://luminova-love.onrender.com/api/link/spotify/callback`
   - `http://localhost:3000/api/link/spotify/callback` (local)
3. Copy the client ID and secret into the environment:
   `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`.

## OAUTH_SECRET

Any long random string (for example `openssl rand -base64 32`). It encrypts the
OAuth token cookies - tokens are never readable by the browser. Changing it
just means both partners link their accounts again.

The link is stored on the device where you signed in (an encrypted httpOnly
cookie), so link and import on the same device.

`PUBLIC_APP_URL` sets the origin used to build redirect URIs. It is optional -
when empty the origin of the incoming request is used - and is set to
`https://luminova-love.onrender.com` for the Render service, so linking on the
deployed site always redirects back to the deployed site (never localhost).
Only register the `http://localhost:3000` redirect URIs if you also want to
test linking on your own machine.

## Consent screen links (needed to publish)

Google asks for public links when you move the app to production. Use:

- Application home page: `https://luminova-love.onrender.com`
- Privacy policy: `https://luminova-love.onrender.com/privacy`
- Terms of service: `https://luminova-love.onrender.com/terms`

The privacy policy includes the required Google API data disclosure
(read-only access, no sale or sharing, Limited Use).

## Troubleshooting

- **The button says "needs setup"** - the shelf shows which variable is missing
  (for example `Missing on server: GOOGLE_CLIENT_ID`). Add it on Render and
  make sure the service restarted after the change.
- **Google says `redirect_uri_mismatch`** - the URI registered in Google Cloud
  must match exactly, including `https` and the `/api/link/google/callback`
  path.
- **Google says `invalid_client`** - the client secret does not match the
  client ID (or belongs to another project).
- **"Access blocked: has not completed the Google verification process"
  (Error 403: access_denied)** - the OAuth consent screen is still in
  *Testing* mode and the Google account you sign in with is not a test user.
  In Google Cloud: **OAuth consent screen → Audience → Test users → Add
  users** and add the exact Google address (e.g. `adminat233@gmail.com`).
  Alternatively press **Publish app**; with the sensitive `youtube.readonly`
  scope Google then shows an "unverified app" warning you can bypass via
  *Advanced → Go to app*. Test-mode refresh tokens also expire after 7 days,
  so publishing is nicer for long-term use.
- **After approving, you land back in the room with "Sign-in failed"** - the
  message includes Google's reason; check the secret and redirect URI.
- **"Link your account first" when importing** - the sign-in never finished;
  press Continue with Google again and approve the consent screen.

## What gets imported

- **YouTube**: liked videos (music is filed under Music), and your playlists
  (including Watch Later when YouTube allows it).
- **Spotify**: your top tracks and recently played songs.

YouTube does not expose a user's watch history through its API (it is private),
so likes, playlists and Spotify's top/recent lists are the deepest data
available. The paste / Google Takeout import stays available for everything
else.
