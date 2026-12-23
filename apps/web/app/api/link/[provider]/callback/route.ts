import { NextResponse, type NextRequest } from 'next/server';
import {
  asProvider,
  isSecure,
  linkCookie,
  linkCookieOptions,
  oauthConfigured,
  providerConfig,
  publicOrigin,
  sealLink,
  unseal,
} from '@/lib/oauth';

export const dynamic = 'force-dynamic';

/**
 * Small branded page for direct visits. Google's consent-screen checker (and
 * anyone opening the callback URL) gets a real 200 HTML response instead of a
 * redirect, so the URL is never reported as "unresponsive".
 */
function callbackPage(origin: string, provider: 'google' | 'spotify'): NextResponse {
  const label = provider === 'google' ? 'Google / YouTube' : 'Spotify';
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Luminova Love - ${label} link callback</title>
    <style>
      :root { color-scheme: dark; }
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #120b1e; color: #f7eef6; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
      main { max-width: 34rem; margin: 1rem; text-align: center; }
      h1 { font-size: 1.4rem; margin: 0 0 .75rem; }
      p { line-height: 1.6; color: #cbbfd4; margin: .5rem 0; }
      a { color: #ff8fc4; }
      .card { border: 1px solid rgba(255,255,255,.12); background: rgba(255,255,255,.04); border-radius: 1.25rem; padding: 1.5rem; }
    </style>
  </head>
  <body>
    <main class="card">
      <h1>💗 Luminova Love</h1>
      <p>This address is the <strong>${label} account-linking callback</strong> for Luminova Love.
        It only works as the last step of the "Connect ${provider === 'google' ? 'Google' : 'Spotify'}" flow inside the app - opening it directly has nothing to link.</p>
      <p>Open the app and press <strong>Connect ${provider === 'google' ? 'Google' : 'Spotify'}</strong> on the shared shelf to link your account.</p>
      <p><a href="${origin}/">Go to Luminova Love</a> · <a href="${origin}/privacy">Privacy</a> · <a href="${origin}/terms">Terms</a></p>
    </main>
  </body>
</html>`;
  return new NextResponse(html, {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/** OAuth callback: exchanges the code and stores the encrypted token cookie. */
export async function GET(request: NextRequest, { params }: { params: { provider: string } }) {
  const provider = asProvider(params.provider);
  const origin = publicOrigin(request);
  if (!provider) return NextResponse.redirect(`${origin}/`);

  const rawState = request.nextUrl.searchParams.get('state') ?? '';
  const code = request.nextUrl.searchParams.get('code');
  // Direct visit (no OAuth round-trip in progress): explain the URL instead
  // of bouncing a redirect at Google's checker.
  if (!code && !rawState) return callbackPage(origin, provider);

  const state = unseal<{ p?: string; room?: string; exp?: number }>(rawState);
  const room = state?.room && state.room.startsWith('/') ? state.room : '/';
  const separator = room.includes('?') ? '&' : '?';
  const fail = (reason: string) =>
    NextResponse.redirect(`${origin}${room}${separator}linkError=${encodeURIComponent(reason)}`);

  const stateCookie = request.cookies.get('luminova_link_state')?.value;
  if (
    !code
    || !state
    || state.p !== provider
    || (state.exp ?? 0) < Date.now()
    || (stateCookie && stateCookie !== rawState)
    || !oauthConfigured(provider)
  ) {
    return fail('state');
  }

  const config = providerConfig(provider);
  try {
    const tokenResponse = await fetch(config.tokenUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: config.clientId as string,
        client_secret: config.clientSecret as string,
        redirect_uri: `${origin}/api/link/${provider}/callback`,
        grant_type: 'authorization_code',
      }),
      cache: 'no-store',
    });
    const payload = (await tokenResponse.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
      error?: string;
    };
    if (!tokenResponse.ok || !payload.access_token) return fail(payload.error ?? 'token');

    const response = NextResponse.redirect(`${origin}${room}${separator}linked=${provider}`);
    response.cookies.set(
      linkCookie(provider),
      sealLink({
        accessToken: payload.access_token,
        refreshToken: payload.refresh_token,
        expiresAt: Date.now() + (payload.expires_in ?? 3600) * 1000,
        scope: payload.scope,
      }),
      linkCookieOptions(isSecure(request)),
    );
    response.cookies.set('luminova_link_state', '', { path: '/', maxAge: 0 });
    return response;
  } catch {
    return fail('token');
  }
}
