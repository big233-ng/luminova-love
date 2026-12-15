import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  Vibration,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import type {
  AnimationType,
  ChatMessage,
  Character,
  InteractionAction,
  MusicState,
  WaveId,
  WaveState,
} from '@luminova/types';
import { getSocket, loadSession, request, Events, type MobileSession } from '../../src/socket';
import { CharacterViewRN } from '../../src/components/CharacterViewRN';
import { MusicPanelRN } from '../../src/components/MusicPanelRN';
import { WavesPanelRN } from '../../src/components/WavesPanelRN';

const DEFAULT_PARTNER_CHARACTER: Character = {
  id: 'waiting',
  userId: 'waiting',
  name: 'Waiting for you…',
  skinTone: '#E8B58F',
  hairStyle: 'curly',
  outfit: 'cozy-hoodie',
  stylePack: 'cute',
  accent: '#7B2CBF',
};

interface CharacterUpdatePayload {
  userId: string;
  userName: string;
  event: {
    animation: AnimationType;
    expression: {
      intensity: number;
    };
  };
}

interface RoomJoinResponse {
  ok: boolean;
  error?: string;
  room?: { id: string };
  messages?: ChatMessage[];
  waves?: WaveState[];
  music?: MusicState | null;
  members?: Array<{ id: string; name: string; character?: Character }>;
}

const ACTION_EMOJIS: Record<InteractionAction, string> = {
  CUDDLE: '🤗',
  HEART_EMOJI: '❤️',
  SHY_STICKER: '🥺',
  LAUGH_EMOJI: '😂',
  MUSIC_PLAY: '🎵',
  HOLD: '🤝',
  TAP: '👆',
  FAST_TAP: '👆',
  LONG_PRESS: '🤚',
  SWIPE: '👉',
  SCROLL: '📜',
  DRAG: '✋',
  PINCH: '🤏',
  ZOOM: '🔍',
  TEXTING: '⌨️',
  FAST_TYPING: '⌨️',
  PAUSE: '⏸️',
  DELETE: '⌫',
  STICKER: '🎀',
  SLEEP_MODE: '😴',
  TRAVEL_UPDATE: '✈️',
  WORLD_DECORATE: '🎨',
  GAME_ACTION: '🎮',
  INVESTING: '💰',
  SHY_EMOJI: '🥺',
  IDLE: '😌',
};

export default function RoomScreen() {
  const { id, token } = useLocalSearchParams<{ id: string; token?: string }>();
  const router = useRouter();
  const [session, setSession] = useState<MobileSession | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [myAnimation, setMyAnimation] = useState<AnimationType>('idle_breathe');
  const [partnerAnimation, setPartnerAnimation] = useState<AnimationType>('idle_breathe');
  const [partnerName, setPartnerName] = useState('Waiting for you…');
  const [partnerCharacter, setPartnerCharacter] = useState<Character>(DEFAULT_PARTNER_CHARACTER);
  const [partnerOnline, setPartnerOnline] = useState(false);
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [waves, setWaves] = useState<WaveState[]>([]);
  const [showWaves, setShowWaves] = useState(false);
  const [showMusic, setShowMusic] = useState(false);
  const [music, setMusic] = useState<MusicState | null>(null);
  
  const roomIdRef = useRef('');
  const sessionRef = useRef<MobileSession | null>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const quickActions = useMemo(() => 
    (['HEART_EMOJI', 'SHY_STICKER', 'LAUGH_EMOJI', 'MUSIC_PLAY', 'HOLD'] as InteractionAction[]),
  []);

  useEffect(() => {
    let disposed = false;
    
    const initRoom = async () => {
      try {
        const stored = await loadSession();
        if (!stored) {
          router.replace('/');
          return;
        }
        
        setSession(stored);
        sessionRef.current = stored;
        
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
        
        if (disposed) return;
        
        const resumed = await request<{ ok: boolean }>(Events.RESUME, { userId: stored.id }).catch(() => ({ ok: false }));
        if (!resumed.ok) {
          await request(Events.IDENTIFY, { name: stored.name, character: stored.character });
        }
        
        const joined = await request<RoomJoinResponse>(Events.ROOM_JOIN, {
          code: id,
          token: token ?? '',
        });
        
        if (disposed) return;
        
        if (!joined.ok) {
          setError(joined.error ?? 'Invite not valid');
          return;
        }
        
        roomIdRef.current = joined.room?.id ?? '';
        setMessages(joined.messages ?? []);
        setWaves(joined.waves ?? []);
        setMusic(joined.music ?? null);
        
        const partner = joined.members?.find((m) => m.id !== stored.id);
        if (partner) {
          setPartnerName(partner.name);
          if (partner.character) setPartnerCharacter(partner.character);
          setPartnerOnline(true);
        }
        
        setReady(true);
      } catch (err) {
        if (!disposed) {
          setError(err instanceof Error ? err.message : 'Connection failed');
        }
      }
    };
    
    void initRoom();
    
    const socket = getSocket();
    
    const onChat = (message: ChatMessage) => {
      setMessages((prev) => [...prev, message]);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    };
    
    const onCharacter = (update: CharacterUpdatePayload) => {
      const current = sessionRef.current;
      if (!current) return;
      
      if (update.userId === current.id) {
        setMyAnimation(update.event.animation);
      } else {
        setPartnerAnimation(update.event.animation);
        setPartnerOnline(true);
        
        if (update.event.animation.includes('heart')) {
          Vibration.vibrate([0, 40, 60, 40]);
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        }
      }
    };
    
    const onTyping = (payload: { userId: string; typing: boolean }) => {
      if (payload.userId !== sessionRef.current?.id) {
        setPartnerTyping(payload.typing);
        
        if (typingTimeoutRef.current) {
          clearTimeout(typingTimeoutRef.current);
        }
        
        if (payload.typing) {
          typingTimeoutRef.current = setTimeout(() => setPartnerTyping(false), 5000);
        }
      }
    };
    
    const onPresence = (payload: { userId: string; online: boolean }) => {
      if (payload.userId !== sessionRef.current?.id) {
        setPartnerOnline(payload.online);
      }
    };
    
    const onMemberLeft = (payload: { userId: string }) => {
      if (payload.userId !== sessionRef.current?.id) {
        setPartnerOnline(false);
      }
    };

    const onMemberJoined = (payload: { user?: { id: string; name: string; character?: Character } }) => {
      const member = payload.user;
      if (!member || member.id === sessionRef.current?.id) return;
      setPartnerName(member.name);
      if (member.character) setPartnerCharacter(member.character);
      setPartnerOnline(true);
    };

    const onWaveState = (wave: WaveState) =>
      setWaves((prev) =>
        prev.some((item) => item.waveId === wave.waveId)
          ? prev.map((item) => item.waveId === wave.waveId ? wave : item)
          : [...prev, wave],
      );
    const onMusicState = (next: MusicState) => setMusic(next);
    
    socket.on(Events.CHAT_NEW, onChat);
    socket.on(Events.CHARACTER_UPDATE, onCharacter);
    socket.on(Events.CHAT_TYPING, onTyping);
    socket.on(Events.PRESENCE_UPDATE, onPresence);
    socket.on(Events.ROOM_MEMBER_LEFT, onMemberLeft);
    socket.on(Events.ROOM_MEMBER_JOINED, onMemberJoined);
    socket.on(Events.WAVE_STATE, onWaveState);
    socket.on(Events.MUSIC_STATE, onMusicState);
    
    const heartbeat = setInterval(() => {
      if (roomIdRef.current) {
        socket.emit(Events.PRESENCE_HEARTBEAT, { roomId: roomIdRef.current });
      }
    }, 5000);
    
    return () => {
      disposed = true;
      clearInterval(heartbeat);
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
      socket.off(Events.CHAT_NEW, onChat);
      socket.off(Events.CHARACTER_UPDATE, onCharacter);
      socket.off(Events.CHAT_TYPING, onTyping);
      socket.off(Events.PRESENCE_UPDATE, onPresence);
      socket.off(Events.ROOM_MEMBER_LEFT, onMemberLeft);
      socket.off(Events.ROOM_MEMBER_JOINED, onMemberJoined);
      socket.off(Events.WAVE_STATE, onWaveState);
      socket.off(Events.MUSIC_STATE, onMusicState);
    };
  }, [id, token, router]);

  const emitAction = useCallback((action: InteractionAction) => {
    if (!roomIdRef.current || !session) return;
    
    getSocket().emit(Events.INTERACTION, {
      roomId: roomIdRef.current,
      action,
      stylePack: session.character.stylePack,
    });
    
    void Haptics.selectionAsync();
  }, [session]);

  const updateWave = useCallback((waveId: WaveId, patch: Record<string, unknown>) => {
    if (!roomIdRef.current) return;
    getSocket().emit(Events.WAVE_UPDATE, {
      roomId: roomIdRef.current,
      waveId,
      patch,
    });
  }, []);

  const loadMusic = useCallback(async (url: string) => {
    const result = await request<{ ok: boolean; error?: string }>(Events.MUSIC_LOAD, {
      roomId: roomIdRef.current,
      url,
    });
    if (!result.ok) throw new Error(result.error ?? 'Could not load this track.');
  }, []);

  const syncMusic = useCallback((playing: boolean, time: number) => {
    if (!roomIdRef.current) return;
    getSocket().emit(Events.MUSIC_SYNC, {
      roomId: roomIdRef.current,
      playing,
      time,
    });
  }, []);

  const handleTyping = useCallback((typing: boolean) => {
    if (!roomIdRef.current) return;
    
    getSocket().emit(Events.CHAT_TYPING, {
      roomId: roomIdRef.current,
      typing,
    });
  }, []);

  const send = useCallback(() => {
    const text = draft.trim();
    if (!text || !roomIdRef.current) return;
    
    getSocket().emit(Events.CHAT_SEND, {
      roomId: roomIdRef.current,
      text,
      kind: 'text',
    });
    
    emitAction(text.includes('❤️') ? 'HEART_EMOJI' : 'TAP');
    setDraft('');
    handleTyping(false);
  }, [draft, emitAction, handleTyping]);

  const handleInputChange = useCallback((value: string) => {
    setDraft(value);
    handleTyping(true);
    
    if (value.includes('❤️')) {
      emitAction('HEART_EMOJI');
    }
  }, [handleTyping, emitAction]);

  const renderMessage = useCallback(({ item }: { item: ChatMessage }) => {
    const mine = item.senderId === session?.id;
    return (
      <View
        style={[styles.bubble, mine ? styles.mine : styles.theirs]}
        accessibilityRole="text"
      >
        {!mine && (
          <Text style={styles.sender}>{item.senderName}</Text>
        )}
        <Text style={styles.message}>{item.text}</Text>
        <Text style={styles.timestamp}>
          {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </Text>
      </View>
    );
  }, [session?.id]);

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorIcon}>💔</Text>
        <Text style={styles.errorTitle}>Couldn't open room</Text>
        <Text style={styles.error} accessibilityRole="alert">{error}</Text>
        <TouchableOpacity style={styles.button} onPress={() => router.replace('/')}>
          <Text style={styles.buttonText}>Back home</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!ready || !session) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#FF4D67" size="large" />
        <Text style={styles.loadingText}>Connecting...</Text>
      </View>
    );
  }

  return (
    <View style={styles.flex}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>our space</Text>
        <View style={styles.statusRow}>
          <View style={[styles.statusDot, { backgroundColor: partnerOnline ? '#7FFFD4' : '#FFD93D' }]} />
          <Text style={styles.headerStatus}>
            {partnerOnline ? 'together' : 'waiting'}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.wavesButton}
          onPress={() => {
            setShowWaves((current) => !current);
            setShowMusic(false);
          }}
          accessibilityRole="button"
        >
          <Text style={styles.wavesButtonText}>{showWaves ? 'Back to chat' : 'Couple OS · 70 waves'}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.wavesButton}
          onPress={() => {
            setShowMusic((current) => !current);
            setShowWaves(false);
          }}
          accessibilityRole="button"
        >
          <Text style={styles.wavesButtonText}>{showMusic ? 'Back to chat' : 'Listen together'}</Text>
        </TouchableOpacity>
      </View>

      {showMusic ? (
        <MusicPanelRN
          state={music}
          userId={session.id}
          onLoad={loadMusic}
          onSync={syncMusic}
          onAction={emitAction}
        />
      ) : showWaves ? (
        <WavesPanelRN waves={waves} onUpdate={updateWave} />
      ) : (
        <>
      <View style={styles.characters}>
        <CharacterViewRN
          name="You"
          animation={myAnimation}
          color={session.character.accent}
          online
        />
        <CharacterViewRN
          name={partnerName}
          animation={partnerAnimation}
          color={partnerCharacter.accent}
          online={partnerOnline}
        />
      </View>

      {partnerTyping && (
        <Text style={styles.typingIndicator}>they're typing...</Text>
      )}

      <FlatList
        data={messages}
        keyExtractor={(item: ChatMessage) => item.id}
        renderItem={renderMessage}
        inverted
      />

      <View style={styles.actions}>
        {quickActions.map((action) => (
          <TouchableOpacity
            key={action}
            style={styles.action}
            onPress={() => emitAction(action)}
            accessibilityRole="button"
            accessibilityLabel={`Send ${ACTION_EMOJIS[action]} ${action.toLowerCase().replace('_', ' ')}`}
          >
            <Text style={styles.actionText}>{ACTION_EMOJIS[action]}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.composer}>
        <TextInput
          style={styles.input}
          value={draft}
          onChangeText={handleInputChange}
          placeholder="Say something sweet..."
          placeholderTextColor="rgba(255,255,255,0.4)"
          multiline
          maxLength={2000}
        />
        <TouchableOpacity
          style={[styles.send, !draft.trim() && styles.sendDisabled]}
          onPress={send}
          disabled={!draft.trim()}
          accessibilityRole="button"
          accessibilityLabel="Send message"
        >
          <Text style={styles.sendText}>↑</Text>
        </TouchableOpacity>
      </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#120B22' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#120B22', padding: 24 },
  header: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, borderBottomWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  headerTitle: { color: '#FFF6FA', fontSize: 20, fontWeight: '700', textAlign: 'center' },
  headerStatus: { color: 'rgba(255,246,250,0.7)', fontSize: 12 },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 4 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  wavesButton: {
    alignSelf: 'center',
    borderRadius: 16,
    backgroundColor: 'rgba(255,92,240,0.18)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginTop: 10,
  },
  wavesButtonText: { color: '#FFF6FA', fontSize: 12, fontWeight: '700' },
  characters: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 14, borderBottomWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  typingIndicator: { color: 'rgba(255,246,250,0.6)', fontSize: 12, textAlign: 'center', paddingVertical: 8 },
  list: { flex: 1 },
  listContent: { padding: 16, gap: 10 },
  bubble: { maxWidth: '82%', padding: 12, borderRadius: 18, marginVertical: 4 },
  mine: { alignSelf: 'flex-end', backgroundColor: '#FF4D67' },
  theirs: { alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.1)' },
  sender: { color: 'rgba(255,255,255,0.7)', fontSize: 11, marginBottom: 4 },
  message: { color: '#FFF6FA', fontSize: 15 },
  timestamp: { color: 'rgba(255,255,255,0.5)', fontSize: 10, marginTop: 4 },
  actions: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 8 },
  action: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.1)' },
  actionText: { fontSize: 24 },
  composer: { flexDirection: 'row', gap: 8, padding: 12, borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  input: { flex: 1, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 16, padding: 12, color: '#FFF6FA', minHeight: 48, maxHeight: 120 },
  send: { width: 48, borderRadius: 16, backgroundColor: '#FF4D67', alignItems: 'center', justifyContent: 'center' },
  sendDisabled: { backgroundColor: 'rgba(255,77,103,0.5)' },
  sendText: { color: '#fff', fontSize: 22, fontWeight: '700' },
  button: { backgroundColor: '#FF4D67', padding: 14, borderRadius: 16, marginTop: 16 },
  buttonText: { color: '#fff', fontWeight: '700' },
  errorIcon: { fontSize: 48, marginBottom: 16 },
  errorTitle: { color: '#FFF6FA', fontSize: 20, fontWeight: '700', marginBottom: 8 },
  error: { color: '#FF8FAB', textAlign: 'center', marginBottom: 16 },
  loadingText: { color: 'rgba(255,246,250,0.6)', marginTop: 12 },
});
