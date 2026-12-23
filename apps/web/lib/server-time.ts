'use client';

import { request } from './socket';
import { Events } from './events';

/**
 * Shared server clock.
 *
 * Both partners' devices can have wildly different clocks (and skewed
 * timezones), which used to make turn timers expire early or late on one
 * side. Every timer game stores server-clock timestamps; serverNow() maps
 * this device's clock onto the realtime server's clock using a round-trip
 * corrected offset from the TIME_SYNC handshake.
 */

let offsetMs = 0;

export function serverNow(): number {
  return Date.now() + offsetMs;
}

export function getServerTimeOffset(): number {
  return offsetMs;
}

export function resetServerTime(): void {
  offsetMs = 0;
}

type TimeSyncAck = { ok?: boolean; t0?: number; serverNow?: number };

/**
 * Measures the clock offset against the realtime server. Sends a few quick
 * probes and keeps the one with the lowest round-trip time so a lag spike
 * cannot pull the shared clock off course. Failures keep the previous offset.
 */
export async function syncServerTime(samples = 3): Promise<number> {
  let best: { rtt: number; offset: number } | null = null;
  for (let i = 0; i < Math.max(1, Math.min(samples, 5)); i += 1) {
    const t0 = Date.now();
    try {
      const ack = await request<TimeSyncAck>(Events.TIME_SYNC, { t0 }, 8000);
      const t1 = Date.now();
      if (!ack || typeof ack.serverNow !== 'number' || !Number.isFinite(ack.serverNow)) continue;
      const rtt = Math.max(0, t1 - t0);
      // The server answered roughly halfway through the round trip.
      const offset = ack.serverNow + rtt / 2 - t1;
      if (!best || rtt < best.rtt) best = { rtt, offset };
    } catch {
      // Offline or cold start: keep the last known offset.
    }
  }
  if (best) offsetMs = best.offset;
  return offsetMs;
}
