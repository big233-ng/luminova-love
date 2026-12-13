export interface CheckoutResult {
  url: string;
  sessionId: string;
}

export class BillingProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BillingProviderError';
  }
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
