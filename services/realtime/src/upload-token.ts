import { createHmac } from 'node:crypto';

/**
 * Issues short-lived upload tokens bound to a room member. The Next.js upload
 * route verifies them with the same signing secret. Keep the secret
 * derivation in sync with `apps/web/lib/upload-signing.ts`.
 */
function uploadSecret(): string {
  return process.env.UPLOAD_SIGNING_SECRET?.trim() || 'luminova-local-upload-signing-key-v1';
}

export function issueUploadToken(
  roomId: string,
  userId: string,
  ttlMs = 2 * 60 * 60 * 1000,
): { token: string; expiresAt: number } {
  const exp = Date.now() + ttlMs;
  const payload = Buffer.from(JSON.stringify({ roomId, userId, exp })).toString('base64url');
  const signature = createHmac('sha256', uploadSecret()).update(`upload:${payload}`).digest('base64url');
  return { token: `${payload}.${signature}`, expiresAt: exp };
}
