'use client';

import { io, type Socket } from 'socket.io-client';
import type { Character } from '@luminova/types';

const SERVER_URL = process.env.NEXT_PUBLIC_SERVER_URL ?? 'http://localhost:4000';
export const SOCKET_SERVER_URL = SERVER_URL;

interface SocketOptions {
  autoConnect?: boolean;
  reconnection?: boolean;
  reconnectionAttempts?: number;
  reconnectionDelay?: number;
}

let socket: Socket | null = null;
let connectionAttempts = 0;
const MAX_RECONNECTION_ATTEMPTS = 10;

export function getSocket(options?: SocketOptions): Socket {
  if (!socket) {
    socket = io(SERVER_URL, {
      autoConnect: options?.autoConnect ?? true,
      transports: ['websocket', 'polling'],
      reconnection: options?.reconnection ?? true,
      reconnectionAttempts: options?.reconnectionAttempts ?? MAX_RECONNECTION_ATTEMPTS,
      reconnectionDelay: options?.reconnectionDelay ?? 1000,
      reconnectionDelayMax: 5000,
    });

    socket.on('connect', () => {
      connectionAttempts = 0;
      console.log('[socket] Connected to server');
    });

    socket.on('disconnect', (reason) => {
      console.log('[socket] Disconnected:', reason);
    });

    socket.on('connect_error', (error) => {
      connectionAttempts++;
      console.error('[socket] Connection error:', error.message);
      if (connectionAttempts >= MAX_RECONNECTION_ATTEMPTS) {
        console.error('[socket] Max reconnection attempts reached');
      }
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

export function disconnectSocket(): void {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

export function isSocketConnected(): boolean {
  return socket?.connected ?? false;
}

export interface SocketResponse<T = unknown> {
  ok: boolean;
  error?: string;
  data?: T;
}

export function request<T>(
  event: string,
  payload: unknown,
  timeoutMs = 8000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const client = getSocket();
    
    if (!client.connected) {
      // Wait for connection with timeout
      const connectionTimeout = setTimeout(() => {
        reject(new Error('Connection timeout'));
      }, timeoutMs);

      client.once('connect', () => {
        clearTimeout(connectionTimeout);
        emitWithTimeout();
      });

      return;
    }

    emitWithTimeout();

    function emitWithTimeout() {
      const timer = setTimeout(() => {
        reject(new Error('Request timed out'));
      }, timeoutMs);

      client.emit(event, payload, (response: T) => {
        clearTimeout(timer);
        resolve(response);
      });
    }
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
