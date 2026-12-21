import { NextResponse, type NextRequest } from 'next/server';
import { asProvider, oauthConfigured, providerConfig, publicOrigin, seal } from '@/lib/oauth';

export const dynamic = 'force-dynamic';

/** Starts OAuth: bounces to Google/Spotify with a sealed state payload. */
export async function GET(request: NextRequest, { params }: { params: { provider: string } }) {
  const provider = asProvider(params.provider);
  const origin = publicOrigin(request);
  const returnToRaw = request.nextUrl.searchParams.get('returnTo') ?? '/';
  const returnTo = returnToRaw.startsWith('/') ? returnToRaw.slice(0, 400) : '/';
  if (!provider || !oauthConfigured(provider)) {
    return NextResponse.redirect(`${origin}${returnTo}${returnTo.includes('?') ? '&' : '?'}linkError=not-configured`);
  }
  const config = providerConfig(provider);
  const state = seal({ p: provider, room: returnTo, exp: Date.now() + 10 * 60 * 1000 });
  const auth = new URL(config.authUrl);
  auth.searchParams.set('client_id', config.clientId as string);
  auth.searchParams.set('redirect_uri', `${origin}/api/link/${provider}/callback`);
  auth.searchParams.set('response_type', 'code');
  auth.searchParams.set('scope', config.scopes.join(' '));
  auth.searchParams.set('state', state);
  for (const [key, value] of Object.entries(config.extraAuthParams ?? {})) {
    auth.searchParams.set(key, value);
  }
  const response = NextResponse.redirect(auth.toString());
  response.cookies.set('luminova_link_state', state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: origin.startsWith('https'),
    path: '/',
    maxAge: 600,
  });
  return response;
}
