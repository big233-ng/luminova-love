import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import type { Character } from '@luminova/types';
import { getSocket, loadSession, request, saveSession, Events, type MobileSession } from '../src/socket';
import { CharacterViewRN } from '../src/components/CharacterViewRN';

const DEFAULT_CHARACTER: Omit<Character, 'id' | 'userId' | 'name'> = {
  skinTone: '#FFD9BE',
  hairStyle: 'wave',
  outfit: 'cozy-hoodie',
  stylePack: 'cute',
  accent: '#FF4D67',
};

export default function HomeScreen() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [token, setToken] = useState('');
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const initSession = async () => {
      try {
        const session = await loadSession();
        if (session) {
          setName(session.name);
          const socket = getSocket();
          if (!socket.connected) {
            await new Promise<void>((resolve) => socket.once('connect', () => resolve()));
          }
          await request(Events.RESUME, { userId: session.id }).catch(() => null);
        }
      } catch (err) {
        console.error('[HomeScreen] Session init error:', err);
      }
    };
    
    void initSession();
    
    const socket = getSocket();
    setConnected(socket.connected);
    
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, []);

  const identify = useCallback(async (): Promise<MobileSession> => {
    const socket = getSocket();
    
    if (!socket.connected) {
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Connection timeout')), 10000);
        socket.once('connect', () => {
          clearTimeout(timeout);
          resolve();
        });
      });
    }
    
    const existing = await loadSession();
    if (existing) {
      const resumed = await request<{ ok: boolean; user?: MobileSession; error?: string }>(
        Events.RESUME,
        { userId: existing.id },
      );
      if (resumed.ok && resumed.user) {
        await saveSession(resumed.user);
        return resumed.user;
      }
    }

    const character: Character = {
      id: 'mobile-character',
      userId: 'mobile',
      name: name.trim() || 'Guest',
      ...DEFAULT_CHARACTER,
    };
    
    const response = await request<{ ok: boolean; user?: MobileSession; error?: string }>(
      Events.IDENTIFY,
      { name: name.trim() || 'Guest', character },
    );
    
    if (!response.ok || !response.user) {
      throw new Error(response.error ?? 'Could not start session');
    }
    
    await saveSession(response.user);
    return response.user;
  }, [name]);

  const create = useCallback(async () => {
    if (!connected) {
      setError('Waiting for connection...');
      return;
    }
    
    setBusy(true);
    setError('');
    
    try {
      await identify();
      
      const result = await request<{ ok: boolean; room?: { code: string; inviteToken: string }; error?: string }>(
        Events.ROOM_CREATE,
        { name: `${name || 'Our'}'s room`, activity: 'movie', season: 'spring' },
      );
      
      if (!result.ok || !result.room) {
        throw new Error(result.error ?? 'Could not create room');
      }
      
      router.push(`/room/${result.room.code}?token=${result.room.inviteToken}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }, [connected, identify, name, router]);

  const join = useCallback(async () => {
    if (!connected) {
      setError('Waiting for connection...');
      return;
    }
    
    if (!code.trim() || !token.trim()) {
      setError('Please enter room code and invite token');
      return;
    }
    
    setBusy(true);
    setError('');
    
    try {
      await identify();
      
      const result = await request<{ ok: boolean; error?: string }>(Events.ROOM_JOIN, {
        code: code.trim().toUpperCase(),
        token: token.trim(),
      });
      
      if (!result.ok) {
        throw new Error(result.error ?? 'Invite not valid');
      }
      
      router.push(`/room/${code.trim().toUpperCase()}?token=${encodeURIComponent(token.trim())}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }, [connected, identify, code, token, router]);

  const handleSubmit = useCallback(() => {
    if (busy) return;
    if (mode === 'create') {
      void create();
    } else {
      void join();
    }
  }, [busy, mode, create, join]);

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={styles.kicker}>CLOSER, TOGETHER</Text>
        <Text style={styles.title}>Luminova Love</Text>
        <Text style={styles.subtitle}>
          Watch, chat and play in one shared world — even from far away.
        </Text>

        <View style={styles.statusRow}>
          <View style={[styles.statusDot, { backgroundColor: connected ? '#7FFFD4' : '#FFD93D' }]} />
          <Text style={styles.statusText}>{connected ? 'Connected' : 'Connecting...'}</Text>
        </View>

        <CharacterViewRN name={name || 'You'} animation="idle_breathe" online={connected} />

        <View style={styles.tabs}>
          <TouchableOpacity
            style={[styles.tab, mode === 'create' && styles.tabActive]}
            onPress={() => setMode('create')}
            accessibilityRole="button"
            accessibilityState={{ selected: mode === 'create' }}
          >
            <Text style={styles.tabText}>Create room</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, mode === 'join' && styles.tabActive]}
            onPress={() => setMode('join')}
            accessibilityRole="button"
            accessibilityState={{ selected: mode === 'join' }}
          >
            <Text style={styles.tabText}>Join them</Text>
          </TouchableOpacity>
        </View>

        <TextInput
          style={styles.input}
          placeholder="Your nickname"
          placeholderTextColor="rgba(255,255,255,0.4)"
          value={name}
          onChangeText={setName}
          maxLength={40}
          autoCapitalize="words"
          autoCorrect={false}
        />

        {mode === 'join' && (
          <>
            <TextInput
              style={styles.input}
              placeholder="Room code"
              placeholderTextColor="rgba(255,255,255,0.4)"
              autoCapitalize="characters"
              value={code}
              onChangeText={setCode}
              maxLength={12}
              autoCorrect={false}
            />
            <TextInput
              style={styles.input}
              placeholder="Invite token"
              placeholderTextColor="rgba(255,255,255,0.4)"
              value={token}
              onChangeText={setToken}
              autoCorrect={false}
            />
          </>
        )}

        {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}

        <TouchableOpacity
          style={[styles.button, (!connected || busy) && styles.buttonDisabled]}
          disabled={busy || !connected}
          onPress={handleSubmit}
          accessibilityRole="button"
        >
          {busy ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.buttonText}>
              {mode === 'create' ? 'Create our room →' : 'Join them →'}
            </Text>
          )}
        </TouchableOpacity>

        <Text style={styles.foot}>Your little character mirrors everything you do ♡</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#120B22' },
  container: { padding: 24, paddingTop: 50, alignItems: 'center' },
  kicker: { color: '#FF8FAB', letterSpacing: 3, fontSize: 11, fontWeight: '700' },
  title: { color: '#FFF6FA', fontSize: 34, fontWeight: '700', marginTop: 8 },
  subtitle: { color: 'rgba(255,246,250,0.6)', textAlign: 'center', marginTop: 8, marginBottom: 16 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { color: 'rgba(255,246,250,0.7)', fontSize: 12 },
  tabs: { flexDirection: 'row', width: '100%', gap: 8, marginBottom: 16 },
  tab: { flex: 1, padding: 12, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.06)', alignItems: 'center' },
  tabActive: { backgroundColor: 'rgba(255,92,240,0.28)' },
  tabText: { color: '#FFF6FA', fontWeight: '600' },
  input: {
    width: '100%',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 16,
    padding: 14,
    color: '#FFF6FA',
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  button: {
    width: '100%',
    borderRadius: 18,
    padding: 16,
    alignItems: 'center',
    marginTop: 8,
    backgroundColor: '#FF4D67',
  },
  buttonDisabled: { backgroundColor: 'rgba(255,77,103,0.5)' },
  buttonText: { color: '#fff', fontWeight: '700' },
  error: { color: '#FF8FAB', marginBottom: 8, textAlign: 'center' },
  foot: { color: 'rgba(255,246,250,0.4)', marginTop: 20, textAlign: 'center' },
});
