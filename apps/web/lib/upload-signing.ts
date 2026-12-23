import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Signs upload capabilities and verifies short-lived upload tokens issued by
 * the realtime service. Keep the secret derivation in sync with
 * `services/realtime/src/upload-token.ts`.
 */
function uploadSecret(): string {
  return process.env.UPLOAD_SIGNING_SECRET?.trim() || 'luminova-local-upload-signing-key-v1';
}

function safeEqual(expected: string, actual: string): boolean {
  const a = Buffer.from(expected);
  const b = Buffer.from(actual);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Stable per-file URL signature, so media links work across logins. */
export function signUploadFile(filename: string): string {
  return createHmac('sha256', uploadSecret()).update(`file:${filename}`).digest('base64url');
}

export function verifyUploadFileSignature(filename: string, signature: string | null): boolean {
  if (!signature || signature.length > 256) return false;
  return safeEqual(signUploadFile(filename), signature);
}

export interface UploadTokenClaims {
  roomId: string;
  userId: string;
  exp: number;
}

export function verifyUploadToken(token: string | null | undefined): UploadTokenClaims | null {
  if (!token || token.length > 2048) return null;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  const expected = createHmac('sha256', uploadSecret()).update(`upload:${payload}`).digest('base64url');
  if (!safeEqual(expected, signature)) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as UploadTokenClaims;
    if (
      !claims?.roomId ||
      !claims?.userId ||
      typeof claims.exp !== 'number' ||
      !Number.isFinite(claims.exp) ||
      claims.exp < Date.now()
    ) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
}
