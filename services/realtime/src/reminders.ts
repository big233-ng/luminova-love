import type { WaveId } from '@luminova/types';
import { db } from './database';
import { notifyRoom } from './push';

/**
 * Background date-reminder scheduler.
 *
 * Date plans live in wave 71 (`state.plans`); when a partner arms a reminder
 * the client also stores `state.reminders = { [planId]: true }` on the server.
 * This sweep runs inside the realtime service, so reminders still fire as web /
 * Expo pushes when the app is closed — e.g. "your date starts in 30 minutes".
 *
 * Delivered plan ids are persisted in `state.reminderFired` so a restart never
 * double-notifies, and stale entries are pruned after 30 days.
 */

const REMINDER_WAVE = 71 as WaveId;
const POLL_MS = 20_000;
const GRACE_MS = 6 * 60 * 60 * 1000;
const KEEP_FIRED_MS = 30 * 24 * 60 * 60 * 1000;

interface PlanRecord {
  id: string;
  title?: string;
  when?: string;
  where?: string;
  surprise?: boolean;
  revealed?: boolean;
  status?: string;
  createdBy?: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function describePlan(plan: PlanRecord, whenMs: number, recipientId: string | null): string {
  const minutes = Math.max(0, Math.round((whenMs - Date.now()) / 60_000));
  const countdown = minutes <= 1 ? 'starting now' : `in ${minutes} min`;
  const lockedSurprise =
    Boolean(plan.surprise) && !plan.revealed && Boolean(plan.createdBy) && plan.createdBy !== recipientId;
  if (lockedSurprise) {
    return `A surprise date is ${countdown} 💝 Open Luminova to reveal it.`;
  }
  const where = plan.where ? ` · ${plan.where}` : '';
  return `${plan.title ?? 'Your date'} — ${countdown}${where}`;
}

export async function sweepReminders(now = Date.now()): Promise<number> {
  let sent = 0;
  let rooms;
  try {
    rooms = await db.allRooms();
  } catch (error) {
    console.error('[reminders] could not list rooms:', error);
    return 0;
  }

  for (const room of rooms) {
    try {
      const wave = await db.wave(room.id, REMINDER_WAVE);
      if (!wave?.state) continue;
      const state = wave.state as Record<string, unknown>;
      const plansRaw = Array.isArray(state.plans) ? state.plans : [];
      const reminders = asRecord(state.reminders);
      const fired = asRecord(state.reminderFired);
      const due: PlanRecord[] = [];

      for (const entry of plansRaw) {
        if (!entry || typeof entry !== 'object') continue;
        const plan = entry as PlanRecord;
        if (!plan.id || plan.status !== 'planned') continue;
        if (!reminders[plan.id]) continue;
        if (fired[plan.id]) continue;
        const whenMs = new Date(plan.when ?? '').getTime();
        if (!Number.isFinite(whenMs)) continue;
        if (whenMs > now || now - whenMs > GRACE_MS) continue;
        due.push(plan);
      }
      if (!due.length) continue;

      const nextFired: Record<string, number> = {};
      for (const [id, at] of Object.entries(fired)) {
        if (typeof at === 'number' && now - at < KEEP_FIRED_MS) nextFired[id] = at;
      }
      for (const plan of due) nextFired[plan.id] = now;

      // Persist before notifying so a crash/restart cannot replay the push.
      await db.patchWave(room.id, REMINDER_WAVE, { reminderFired: nextFired }, 'system');

      for (const plan of due) {
        const whenMs = new Date(plan.when ?? '').getTime();
        const members: string[] = Array.isArray(room.members) ? room.members : [];
        await notifyRoom(
          { members },
          null,
          {
            title: '💘 Your date is here',
            body: describePlan(plan, whenMs, null),
            url: `/room/${room.code}?token=${room.inviteToken}`,
            tag: `luminova-date-${plan.id}`,
          },
        );
        sent += 1;
      }
      console.log(`[reminders] sent ${due.length} reminder(s) for room ${room.code}`);
    } catch (error) {
      console.error(`[reminders] sweep failed for room ${room.code}:`, error);
    }
  }
  return sent;
}

export function startReminderScheduler(): void {
  const timer = setInterval(() => {
    void sweepReminders().catch((error) => console.error('[reminders] sweep crashed:', error));
  }, POLL_MS);
  timer.unref?.();
  // First sweep shortly after boot (covers reminders due while offline).
  const kick = setTimeout(() => {
    void sweepReminders().catch(() => undefined);
  }, 4_000);
  kick.unref?.();
}
