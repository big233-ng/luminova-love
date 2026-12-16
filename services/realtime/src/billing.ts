import { createHmac, timingSafeEqual } from 'node:crypto';

export interface CheckoutResult {
  url: string;
  sessionId: string;
}

export interface StripeEvent {
  type: string;
  data?: { object?: { id?: string } | undefined } | undefined;
}

export class BillingProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BillingProviderError';
  }
}

/**
 * Verifies the `stripe-signature` header against the raw request body using the
 * webhook endpoint secret. Throws BillingProviderError on any mismatch.
 */
export function verifyStripeSignature(
  rawBody: Buffer,
  signatureHeader: string,
  secret: string,
): StripeEvent {
  const parts = new Map<string, string[]>();
  for (const piece of signatureHeader.split(',')) {
    const [key, ...rest] = piece.split('=');
    if (!key || rest.length === 0) continue;
    const value = rest.join('=');
    parts.set(key.trim(), [...(parts.get(key.trim()) ?? []), value]);
  }
  const timestamp = parts.get('t')?.[0];
  const signatures = parts.get('v1') ?? [];
  if (!timestamp || signatures.length === 0) {
    throw new BillingProviderError('Stripe webhook signature header is malformed.');
  }
  const expected = createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody.toString('utf8')}`)
    .digest('hex');
  const matched = signatures.some((candidate) => {
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(candidate, 'utf8');
    return a.length === b.length && timingSafeEqual(a, b);
  });
  if (!matched) {
    throw new BillingProviderError('Stripe webhook signature did not verify.');
  }
  const ageSeconds = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(ageSeconds) || ageSeconds > 60 * 10) {
    throw new BillingProviderError('Stripe webhook timestamp is outside the accepted window.');
  }
  return JSON.parse(rawBody.toString('utf8')) as StripeEvent;
}

export async function createStripeCheckout(
  priceId: string,
  roomId: string,
  userId: string,
): Promise<CheckoutResult> {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    throw new BillingProviderError(
      'Billing is not configured. Set STRIPE_SECRET_KEY, STRIPE_SUCCESS_URL and STRIPE_CANCEL_URL.',
    );
  }

  const successUrl = process.env.STRIPE_SUCCESS_URL;
  const cancelUrl = process.env.STRIPE_CANCEL_URL;
  if (!successUrl || !cancelUrl) {
    throw new BillingProviderError('Stripe success and cancel URLs are required.');
  }

  const params = new URLSearchParams({
    mode: 'subscription',
    'line_items[0][price]': priceId,
    'line_items[0][quantity]': '1',
    success_url: successUrl,
    cancel_url: cancelUrl,
    'metadata[room_id]': roomId,
    'metadata[user_id]': userId,
  });
  const response = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params,
  });
  const payload = await response.json() as { url?: string; id?: string; error?: { message?: string } };
  if (!response.ok || !payload.url || !payload.id) {
    throw new BillingProviderError(payload.error?.message ?? `Stripe returned ${response.status}.`);
  }
  return { url: payload.url, sessionId: payload.id };
}
