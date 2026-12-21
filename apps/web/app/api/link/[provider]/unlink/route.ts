import { NextResponse, type NextRequest } from 'next/server';
import { asProvider, linkCookie } from '@/lib/oauth';

export const dynamic = 'force-dynamic';

/** Forgets a linked account on this device (the token cookie is deleted). */
export async function POST(_request: NextRequest, { params }: { params: { provider: string } }) {
  const provider = asProvider(params.provider);
  if (!provider) {
    return NextResponse.json({ ok: false, error: 'Unknown provider.' }, { status: 404 });
  }
  const response = NextResponse.json({ ok: true, provider, linked: false });
  response.cookies.set(linkCookie(provider), '', { path: '/', maxAge: 0 });
  return response;
}
