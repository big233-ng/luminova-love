import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import webpush from 'web-push';
import type { PushSubscriptionRecord } from '@luminova/types';
import { db } from './database';

const FILE = resolve(process.cwd(), 'data', 'push.json');
const PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY;
const PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY;
const SUBJECT = process.env.VAPID_SUBJECT ?? 'mailto:hello@luminova.local';

let jsonSubscriptions: PushSubscriptionRecord[] = existsSync(FILE)
  ? (() => { try { return JSON.parse(readFileSync(FILE, 'utf8')) as PushSubscriptionRecord[]; } catch { return []; } })()
  : [];

if (PUBLIC_KEY && PRIVATE_KEY) {
  webpush.setVapidDetails(SUBJECT, PUBLIC_KEY, PRIVATE_KEY);
}

function persist(): void {
  mkdirSync(dirname(FILE), { recursive: true });
  writeFileSync(FILE, JSON.stringify(jsonSubscriptions, null, 2), 'utf8');
}

export function webPushPublicKey(): string | null {
  return PUBLIC_KEY ?? null;
}

export function pushConfigured(): boolean {
  return Boolean(PUBLIC_KEY && PRIVATE_KEY);
}

export async function addSubscription(record: PushSubscriptionRecord): Promise<void> {
  if (process.env.DATABASE_URL) {
    await db.addSubscription(record);
    return;
  }
  const key = record.kind === 'mobile' ? record.endpoint : record.keys.p256dh;
  jsonSubscriptions = jsonSubscriptions.filter((s) =>
    (s.kind === 'mobile' ? s.endpoint : s.keys.p256dh) !== key,
  );
  jsonSubscriptions.push(record);
  persist();
}

export async function removeSubscription(endpoint: string): Promise<void> {
  if (process.env.DATABASE_URL) {
    await db.removeSubscription(endpoint);
    return;
  }
  jsonSubscriptions = jsonSubscriptions.filter((s) => s.endpoint !== endpoint);
  persist();
}

export interface NotificationInput {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

/** Best-effort: notifications must never break the realtime flow. */
export async function notifyAll(input: NotificationInput): Promise<void> {
  const payload = JSON.stringify({
    title: input.title,
    body: input.body,
    url: input.url ?? '/',
    tag: input.tag ?? 'luminova',
  });

  const subscriptions = process.env.DATABASE_URL
    ? await db.subscriptions()
    : jsonSubscriptions;

  await Promise.allSettled([
    ...subscriptions.filter((s) => s.kind === 'web' && pushConfigured()).map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: sub.keys },
          payload,
        );
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await removeSubscription(sub.endpoint);
      }
    }),
    ...subscriptions.filter((s) => s.kind === 'mobile').map(async (sub) => {
      try {
        await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: sub.endpoint,
            title: input.title,
            body: input.body,
            sound: 'default',
            data: { url: input.url ?? '/' },
          }),
        });
      } catch {
        // offline partner — no action needed
      }
    }),
  ]);
}
