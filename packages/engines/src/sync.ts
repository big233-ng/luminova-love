/** Playback sync helpers: server-authoritative clock with drift correction. */

export interface SyncFrame {
  playing: boolean;
  time: number;
  updatedAt: number;
  updatedBy: string;
}

/** Estimated position now, accounting for time elapsed since the last authoritative frame. */
export function projectTime(frame: SyncFrame, now = Date.now()): number {
  if (!frame.playing) return frame.time;
  return frame.time + Math.max(0, now - frame.updatedAt) / 1000;
}

/** True when a partner drifted beyond the tolerance and needs a corrective seek. */
export function needsCorrection(
  localTime: number,
  frame: SyncFrame,
  toleranceSeconds = 1.25,
  now = Date.now(),
): boolean {
  return Math.abs(localTime - projectTime(frame, now)) > toleranceSeconds;
}

/** Only one partner should own playback at a time; resolve competing commands by timestamp. */
export function acceptCommand(
  current: SyncFrame,
  incoming: SyncFrame,
): { accepted: boolean; frame: SyncFrame } {
  if (incoming.updatedAt >= current.updatedAt) return { accepted: true, frame: incoming };
  return { accepted: false, frame: current };
}

/** Reject absurd or negative times from malformed clients. */
export function sanitizeTime(value: unknown, maxSeconds = 86400): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, maxSeconds);
}

export function throttle<T extends (...args: never[]) => void>(fn: T, waitMs: number): T {
  let last = 0;
  return ((...args: Parameters<T>) => {
    const now = Date.now();
    if (now - last >= waitMs) {
      last = now;
      fn(...args);
    }
  }) as T;
}
