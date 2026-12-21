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

/** OAuth callback: exchanges the code and stores the encrypted token cookie. */
export async function GET(request: NextRequest, { params }: { params: { provider: string } }) {
  const provider = asProvider(params.provider);
  const origin = publicOrigin(request);
  if (!provider) return NextResponse.redirect(`${origin}/`);

  const rawState = request.nextUrl.searchParams.get('state') ?? '';
  const state = unseal<{ p?: string; room?: string; exp?: number }>(rawState);
  const room = state?.room && state.room.startsWith('/') ? state.room : '/';
  const separator = room.includes('?') ? '&' : '?';
  const fail = (reason: string) =>
    NextResponse.redirect(`${origin}${room}${separator}linkError=${encodeURIComponent(reason)}`);

  const code = request.nextUrl.searchParams.get('code');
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
