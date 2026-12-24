import { NextResponse } from 'next/server';

/**
 * ICE server configuration shared by calls and live snap co-hosting.
 *
 * TURN credentials are read on the server (never shipped in the bundle) from
 * env vars set in the Render dashboard:
 *   TURN_URL        one or more comma-separated turn: URLs
 *   TURN_USERNAME   TURN username (e.g. Twilio/Couldflare/Metered static auth)
 *   TURN_CREDENTIAL TURN credential / password
 * Also accepts TURN_URLS and NEXT_PUBLIC_TURN_* for backwards compatibility.
 *
 * Without credentials it falls back to Google STUN + the public Open Relay
 * so calls still connect on most networks. TURN only relays when a direct
 * path fails; media stays end-to-end DTLS-SRTP encrypted either way.
 */
export const dynamic = 'force-dynamic';

const FALLBACK_TURN: RTCIceServer = {
  urls: [
    'turn:openrelay.metered.ca:80',
    'turn:openrelay.metered.ca:443',
    'turn:openrelay.metered.ca:443?transport=tcp',
  ],
  username: 'openrelayproject',
  credential: 'openrelayproject',
};

function splitUrls(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
}

export async function GET() {
  const iceServers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ];

  const turnUrls = [
    ...splitUrls(process.env.TURN_URL),
    ...splitUrls(process.env.TURN_URLS),
    ...splitUrls(process.env.NEXT_PUBLIC_TURN_URL),
  ];
  const username =
    process.env.TURN_USERNAME ?? process.env.NEXT_PUBLIC_TURN_USERNAME ?? undefined;
  const credential =
    process.env.TURN_CREDENTIAL ?? process.env.NEXT_PUBLIC_TURN_CREDENTIAL ?? undefined;
  const configured = turnUrls.length > 0 && Boolean(username) && Boolean(credential);

  if (configured) {
    iceServers.push({ urls: turnUrls, username, credential });
  } else {
    iceServers.push(FALLBACK_TURN);
  }

  return NextResponse.json(
    {
      ok: true,
      configured,
      iceServers,
      source: configured ? 'env-turn' : 'openrelay-fallback',
    },
    { headers: { 'Cache-Control': 'public, max-age=300' } },
  );
}
