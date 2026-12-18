'use client';

import { io, type Socket } from 'socket.io-client';
import type { Character } from '@luminova/types';
import {
  clearServerUrlOverride,
  detectServerUrl,
  getServerUrl,
  getServerUrlOverride,
  normalizeServerUrl,
  probeRealtime,
  resolveServerUrl,
  setServerUrlOverride,
} from './server-url';

export {
  clearServerUrlOverride,
  detectServerUrl,
  getServerUrl,
  getServerUrlOverride,
  normalizeServerUrl,
  probeRealtime,
  resolveServerUrl,
  setServerUrlOverride,
};

interface SocketOptions {
  autoConnect?: boolean;
  reconnection?: boolean;
  reconnectionAttempts?: number;
  reconnectionDelay?: number;
}

let socket: Socket | null = null;
let socketUrl: string | null = null;

export function getSocket(options?: SocketOptions): Socket {
  const url = getServerUrl();
  if (!socket || socketUrl !== url) {
    if (socket) {
      socket.removeAllListeners();
      socket.disconnect();
    }
    socketUrl = url;
    socket = io(url, {
      autoConnect: options?.autoConnect ?? true,
      // Polling handshake first (works through strict proxies), then upgrade
      // to WebSocket automatically.
      transports: ['polling', 'websocket'],
      timeout: 12000,
      reconnection: options?.reconnection ?? true,
      // Keep trying while the user is on the page; the UI shows a clear
      // "server unreachable" state with Retry instead of giving up silently.
      reconnectionAttempts: options?.reconnectionAttempts ?? Infinity,
      reconnectionDelay: options?.reconnectionDelay ?? 800,
      reconnectionDelayMax: 5000,
      randomizationFactor: 0.4,
    });

    socket.on('connect', () => {
      console.log('[socket] Connected to server', socketUrl);
    });

    socket.on('disconnect', (reason) => {
      console.log('[socket] Disconnected:', reason);
    });

    socket.on('connect_error', (error) => {
      console.warn('[socket] Connection error:', error.message);
    });

    socket.io.on('reconnect', (attempt) => {
      console.log('[socket] Reconnected after', attempt, 'attempts');
    });

    socket.io.on('reconnect_failed', () => {
      console.error('[socket] Reconnection failed');
    });
  }
  return socket;
}

/** Drops the current socket so the next getSocket() uses the new server URL. */
export function resetSocket(): void {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
  }
  socket = null;
  socketUrl = null;
}

export function disconnectSocket(): void {
  resetSocket();
}

export function isSocketConnected(): boolean {
  return socket?.connected ?? false;
}

export interface SocketResponse<T = unknown> {
  ok: boolean;
  error?: string;
  data?: T;
}

/**
 * Emits an event and resolves with its ack. If the socket is not connected yet
 * (cold start, mobile network handoff, fresh reconnect) it waits for the next
 * connection instead of failing immediately, and rejects with an actionable
 * message including the server URL if the server cannot be reached.
 */
export function request<T>(
  event: string,
  payload: unknown,
  timeoutMs = 15000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const client = getSocket();
    const url = socketUrl ?? getServerUrl();
    // Cold-starting hosts (e.g. Render) can take longer than a normal ack.
    const connectWaitMs = Math.max(timeoutMs, 25000);
    let settled = false;
    let connectTimer: ReturnType<typeof setTimeout> | null = null;
    let ackTimer: ReturnType<typeof setTimeout> | null = null;
    let lastConnectError = '';

    const cleanup = () => {
      if (connectTimer) clearTimeout(connectTimer);
      if (ackTimer) clearTimeout(ackTimer);
      client.off('connect', onConnect);
      client.off('connect_error', onConnectError);
    };
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback();
    };
    const fail = (error: Error) => finish(() => reject(error));

    const emitNow = () => {
      if (settled) return;
      client.off('connect', onConnect);
      client.off('connect_error', onConnectError);
      if (connectTimer) {
        clearTimeout(connectTimer);
        connectTimer = null;
      }
      ackTimer = setTimeout(
        () => fail(new Error(`The realtime server did not answer "${event}" in time.`)),
        timeoutMs,
      );
      client.emit(event, payload, (response: T) => {
        finish(() => resolve(response));
      });
    };

    function onConnect() {
      emitNow();
    }
    function onConnectError(error: Error) {
      lastConnectError = error?.message || 'connection failed';
    }

    if (client.connected) {
      emitNow();
      return;
    }

    client.on('connect', onConnect);
    client.on('connect_error', onConnectError);
    connectTimer = setTimeout(() => {
      const detail = lastConnectError ? ` (${lastConnectError})` : '';
      fail(new Error(`Cannot reach the realtime server at ${url}${detail}. Check your connection or change the server address.`));
    }, connectWaitMs);
  });
}

export interface SessionUser {
  id: string;
  name: string;
  character: Character;
}

const SESSION_KEY = 'luminova.session';
const ROOMS_KEY = 'luminova.rooms';

/**
 * Sessions live in localStorage so closing the tab no longer signs you out
 * (and your character survives a browser restart). sessionStorage is still
 * written as a fallback for private windows that block persistent storage.
 */
export function saveSession(user: SessionUser): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(user));
  } catch {
    /* fall through */
  }
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(user));
  } catch (error) {
    console.error('[socket] Failed to save session:', error);
  }
}

export function loadSession(): SessionUser | null {
  if (typeof window === 'undefined') return null;
  const read = (store: Storage): SessionUser | null => {
    const raw = store.getItem(SESSION_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as SessionUser;
    } catch {
      return null;
    }
  };
  try {
    const persisted = read(localStorage);
    if (persisted) return persisted;
  } catch {
    /* blocked storage */
  }
  try {
    return read(sessionStorage);
  } catch (error) {
    console.error('[socket] Failed to load session:', error);
    return null;
  }
}

export function clearSession(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch (error) {
    console.error('[socket] Failed to clear session:', error);
  }
}

// ------------------------------------------------------------ my spaces ---

export interface SavedRoom {
  code: string;
  token: string;
  name: string;
  key?: string;
  lastSeen: number;
}

export function rememberRoom(room: Omit<SavedRoom, 'lastSeen'>): void {
  if (typeof window === 'undefined') return;
  try {
    const rooms = listRooms().filter((item) => item.code !== room.code.toUpperCase());
    rooms.unshift({ ...room, code: room.code.toUpperCase(), lastSeen: Date.now() });
    localStorage.setItem(ROOMS_KEY, JSON.stringify(rooms.slice(0, 8)));
  } catch {
    /* storage blocked */
  }
}

export function listRooms(): SavedRoom[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(ROOMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedRoom[];
    return Array.isArray(parsed) ? parsed.filter((item) => item?.code && item?.token) : [];
  } catch {
    return [];
  }
}

export function forgetRoom(code: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      ROOMS_KEY,
      JSON.stringify(listRooms().filter((item) => item.code !== code.toUpperCase())),
    );
  } catch {
    /* ignore */
  }
}
