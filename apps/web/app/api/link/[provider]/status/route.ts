import { NextResponse, type NextRequest } from 'next/server';
import { asProvider, getLink, oauthSetup } from '@/lib/oauth';

export const dynamic = 'force-dynamic';

/** Tells the shelf UI whether a provider can be linked and is linked already. */
export async function GET(_request: NextRequest, { params }: { params: { provider: string } }) {
  const provider = asProvider(params.provider);
  if (!provider) {
    return NextResponse.json({ ok: false, error: 'Unknown provider.' }, { status: 404 });
  }
  const link = getLink(provider);
  const setup = oauthSetup(provider);
  return NextResponse.json({
    ok: true,
    provider,
    configured: setup.configured,
    missing: setup.missing,
    linked: Boolean(link),
    expiresAt: link?.expiresAt ?? null,
  });
}
