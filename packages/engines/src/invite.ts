/** Cryptographically strong room codes and invite tokens (web + node compatible). */

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no confusing 0/O/1/I
const TOKEN_ALPHABET = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ0123456789';

function randomInt(max: number): number {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj || !cryptoObj.getRandomValues) {
    throw new Error('Secure random source unavailable. Use a modern browser or Node 18+.');
  }
  const buffer = new Uint32Array(1);
  // Rejection sampling keeps the distribution uniform.
  const limit = Math.floor(0x100000000 / max) * max;
  do {
    cryptoObj.getRandomValues(buffer);
  } while (buffer[0] >= limit);
  return buffer[0] % max;
}

function randomString(length: number, alphabet: string): string {
  let out = '';
  for (let i = 0; i < length; i += 1) out += alphabet[randomInt(alphabet.length)];
  return out;
}

/** Short, human-shareable room code, e.g. "K7M2QX". */
export function generateRoomCode(length = 6): string {
  return randomString(length, ALPHABET);
}

/** Longer secret embedded in the invite link. */
export function generateInviteToken(length = 24): string {
  return randomString(length, TOKEN_ALPHABET);
}

export function normalizeCode(input: string): string {
  return input.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function isValidCode(code: string): boolean {
  return /^[A-Z2-9]{4,12}$/.test(normalizeCode(code));
}

export function isValidToken(token: string): boolean {
  return /^[A-Za-z0-9]{16,64}$/.test(token.trim());
}
