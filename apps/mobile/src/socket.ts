import { io, type Socket } from 'socket.io-client';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Character } from '@luminova/types';

declare const process: {
  env: {
    EXPO_PUBLIC_SERVER_URL?: string;
  };
};

// Hosted realtime service. Local dev can override with EXPO_PUBLIC_SERVER_URL
// (e.g. http://<your-computer-LAN-IP>:4000) — never leave physical devices
// pointing at localhost, which means the phone itself. The combined
// luminova-love service serves the web app and Socket.IO on the same host.
const SERVER_URL = process.env.EXPO_PUBLIC_SERVER_URL ?? 'https://luminova-love.onrender.com';
const SESSION_KEY = 'luminova.session';

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(SERVER_URL, {
      transports: ['polling', 'websocket'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });
  }
  return socket;
}

export function request<T>(event: string, payload: unknown, timeoutMs = 8000): Promise<T> {
  return new Promise((resolve, reject) => {
    const client = getSocket();
    let timer: ReturnType<typeof setTimeout>;
    let settled = false;
    let onConnect: (() => void) | null = null;

    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      client.off('disconnect', onDisconnect);
      if (onConnect) client.off('connect', onConnect);
      callback();
    };
    const onDisconnect = () => finish(() => reject(new Error('Socket disconnected')));
    const emit = () => {
      client.emit(event, payload, (response: T) => finish(() => resolve(response)));
    };

    client.on('disconnect', onDisconnect);
    timer = setTimeout(() => finish(() => reject(new Error('Request timed out'))), timeoutMs);
    if (client.connected) emit();
    else {
      onConnect = () => {
        const connectHandler = onConnect;
        if (connectHandler) client.off('connect', connectHandler);
        emit();
      };
      client.once('connect', onConnect);
    }
  });
}

export interface MobileSession {
  id: string;
  name: string;
  character: Character;
}

export async function saveSession(session: MobileSession): Promise<void> {
  try {
    await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch (error) {
    console.error('[socket] Failed to save session:', error);
  }
}

export async function loadSession(): Promise<MobileSession | null> {
  try {
    const raw = await AsyncStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as MobileSession;
  } catch (error) {
    console.error('[socket] Failed to load session:', error);
    return null;
  }
}

export async function clearSession(): Promise<void> {
  try {
    await AsyncStorage.removeItem(SESSION_KEY);
  } catch (error) {
    console.error('[socket] Failed to clear session:', error);
  }
}

// Re-export Events from shared location for consistency
export { Events } from '@luminova/engines';
