import { NextResponse, type NextRequest } from 'next/server';
import { importLinkedData } from '@/lib/account-import';
import { asProvider, getLink, isSecure, linkCookie, linkCookieOptions, oauthConfigured, refreshLink, sealLink } from '@/lib/oauth';

export const dynamic = 'force-dynamic';

/**
 * Pulls the linked account's real data (YouTube likes/playlists, Spotify top
 * and recent tracks) as shelf items. Tokens stay server-side.
 */
export async function GET(request: NextRequest, { params }: { params: { provider: string } }) {
  const provider = asProvider(params.provider);
  if (!provider || !oauthConfigured(provider)) {
    return NextResponse.json({ ok: false, error: 'Account linking is not set up on this server yet.' }, { status: 503 });
  }
  const link = getLink(provider);
  if (!link) {
    return NextResponse.json({ ok: false, error: 'Link your account first.' }, { status: 401 });
  }
  const fresh = await refreshLink(provider, link);
  if (!fresh) {
    return NextResponse.json({ ok: false, error: 'Your session expired — link the account again.' }, { status: 401 });
  }
  try {
    const items = await importLinkedData(provider, fresh);
    const response = NextResponse.json({ ok: true, provider, items });
    if (fresh !== link) {
      response.cookies.set(linkCookie(provider), sealLink(fresh), linkCookieOptions(isSecure(request)));
    }
    return response;
  } catch (error) {
    console.error(`[link:${provider}] import failed`, error);
    return NextResponse.json(
      { ok: false, error: 'Could not read that account right now. Try again in a moment.' },
      { status: 502 },
    );
  }
}
