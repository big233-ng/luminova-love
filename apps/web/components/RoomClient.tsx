'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useRouter, useSearchParams } from 'next/navigation';
import type {
  ActivityType,
  Character,
  ChatMessage,
  EmoteType,
  InteractionAction,
  MovieSyncState,
  MusicState,
  DrawingStroke,
  TimelineEntry,
  WorldState,
  MediaCategory,
  MediaType,
  GameState,
  MediaShelfEntry,
  MovieQueueItem,
  MusicQueueItem,
  User,
  WaveId,
  WaveState,
} from '@luminova/types';
import {
  detectServerUrl,
  getServerUrl,
  getSocket,
  listRooms,
  loadSession,
  rememberRoom,
  request,
  saveSession,
  type SessionUser,
} from '@/lib/socket';
import { Events } from '@/lib/events';
import {
  cryptoAvailable,
  decryptText,
  encryptText,
  importRoomKey,
  isEncryptedText,
  keyFingerprint,
  keyFromHash,
  recallKey,
  rememberKey,
  stripHash,
  withKey,
} from '@/lib/e2ee';
import type { CharacterUpdate, RoomState } from '@/lib/types';
import { syncServerTime } from '@/lib/server-time';
import { GlassPanel, CharacterView } from '@luminova/ui';
import { parseMediaUrl, parseMusicUrl, playSfx } from '@luminova/engines';
import dynamic from 'next/dynamic';
import { ActivityBar } from './ActivityBar';
import { PartnerMood } from './PartnerMood';
import { MediaShelf } from './MediaShelf';
import { CharacterStage } from './CharacterStage';
import { CharacterStudio } from './CharacterStudio';
import { keywordEmote } from '@/lib/chat-mood';
import { ChatPanel, type SendableKind } from './ChatPanel';
import type { SavedPlaylist } from './MusicPanel';
import { PushSetup } from './PushSetup';
import { PermissionsPanel } from './PermissionsPanel';
import { PerfToggle } from './DeviceProfile';
import { DailySpark } from './DailySpark';
import { TimelinePanel } from './TimelinePanel';
import { RoomDashboard, RoomMenu, RoomSidebar, type RoomTabMeta } from './RoomDashboard';
import { RoomInvite } from './RoomInvite';
import { ChatsPanel } from './ChatsPanel';
import { SnapsReel } from './SnapsReel';
import { StatusHub } from './StatusHub';
import { MoreTabs } from './MoreTabs';
import { PICTIONARY_PROMPTS } from '@/lib/game-prompts';
import { scrollToElement } from '@/lib/scroll';
import { uploadAuthFor, uploadMedia } from '@/lib/upload-client';

// The activity panels are split into their own chunks: a phone only downloads
// the tab it is actually looking at instead of the whole room bundle.
// Skeleton instead of plain "Loading…" text: perceived speed matters as
// much as real speed, and shimmering blocks keep the layout stable.
const panelLoading = () => (
  <div className="min-h-[240px] space-y-3 py-2" aria-label="Loading">
    <div className="skeleton-bar h-10 w-2/3" />
    <div className="skeleton-bar aspect-video w-full" />
    <div className="grid grid-cols-3 gap-3">
      <div className="skeleton-bar h-20" />
      <div className="skeleton-bar h-20" />
      <div className="skeleton-bar h-20" />
    </div>
    <div className="skeleton-bar h-24 w-full" />
  </div>
);
const CallPanel = dynamic(() => import('./CallPanel').then((mod) => mod.CallPanel), {
  ssr: false,
  loading: panelLoading,
});
const DrawingPanel = dynamic(() => import('./DrawingPanel').then((mod) => mod.DrawingPanel), {
  ssr: false,
  loading: panelLoading,
});
const GamesPanel = dynamic(() => import('./GamesPanel').then((mod) => mod.GamesPanel), {
  ssr: false,
  loading: panelLoading,
});
const MovieStage = dynamic(() => import('./MovieStage').then((mod) => mod.MovieStage), {
  ssr: false,
  loading: panelLoading,
});
const MusicPanel = dynamic(() => import('./MusicPanel').then((mod) => mod.MusicPanel), {
  ssr: false,
  loading: panelLoading,
});
const WorldPanel = dynamic(() => import('./WorldPanel').then((mod) => mod.WorldPanel), {
  ssr: false,
  loading: panelLoading,
});
const WavesPanel = dynamic(() => import('./WavesPanel').then((mod) => mod.WavesPanel), {
  ssr: false,
  loading: panelLoading,
});
const SnapPanel = dynamic(() => import('./SnapPanel').then((mod) => mod.SnapPanel), {
  ssr: false,
  loading: panelLoading,
});
const BrowsePanel = dynamic(() => import('./BrowsePanel').then((mod) => mod.BrowsePanel), {
  ssr: false,
  loading: panelLoading,
});
const StudioPanel = dynamic(() => import('./StudioPanel').then((mod) => mod.StudioPanel), {
  ssr: false,
  loading: panelLoading,
});
const DatesPanel = dynamic(() => import('./DatesPanel').then((mod) => mod.DatesPanel), {
  ssr: false,
  loading: panelLoading,
});

const TONIGHT_PROMPTS = [
  'What is one tiny thing I did today that made you smile?',
  'Tell me a memory of us you never want to forget.',
  'If we could teleport for dinner tonight, where are we going?',
  'What would you do first if I walked through the door right now?',
  'What is something about me you noticed before I did?',
  'Describe our next perfect day together, hour by hour.',
  'What song should we fall asleep to tonight, and why that one?',
  'What is one thing you want us to do more of when we meet?',
];

const emptyRoom: RoomState = {
  room: null,
  messages: [],
  timeline: [],
  movie: null,
  music: null,
  queue: [],
  drawing: [],
  world: null,
  game: null,
  waves: [],
  members: [],
};

const ACTIVITY_META: Record<ActivityType, { emoji: string; label: string; sub: string; tint: string }> = {
  movie: { emoji: '🎬', label: 'Movie night', sub: 'Pick a film and press play in sync', tint: '#ff2d55' },
  anime: { emoji: '🌸', label: 'Anime night', sub: 'Open anime, fillers, films and more', tint: '#ff9db0' },
  games: { emoji: '🎮', label: 'Our games', sub: 'Dares, trivia, boards and custom games', tint: '#1e40af' },
  music: { emoji: '🎵', label: 'Music room', sub: 'Shared queue, playlists and reactions', tint: '#38bdf8' },
  drawing: { emoji: '🎨', label: 'Draw together', sub: 'One canvas, two brushes', tint: '#3b82f6' },
  world: { emoji: '🌍', label: 'Our world', sub: 'Decorate the little place you share', tint: '#ffb020' },
  characters: { emoji: '🧸', label: 'Avatars', sub: 'Restyle the two of you, live', tint: '#1d7aff' },
  chat: { emoji: '💬', label: 'Just talk', sub: 'Chat, voice notes, stickers and GIFs', tint: '#ff2d55' },
  snap: { emoji: '📸', label: 'Couple snaps', sub: 'Filtered photos & videos, live co-host snaps', tint: '#1d7aff' },
  waves: { emoji: '🌊', label: 'Waves', sub: '70 little rituals for two', tint: '#38bdf8' },
  browse: { emoji: '🧭', label: 'Browse together', sub: 'Videos, songs, movies, news & the web — all playable in sync', tint: '#ffb020' },
  studio: { emoji: '🎚️', label: 'Music studio', sub: 'Record over a beat, mix it, keep your song', tint: '#38bdf8' },
  dates: { emoji: '💘', label: 'Dates & surprises', sub: 'Plan virtual & real dates, secrets and everything in between', tint: '#ff2d55' },
  chats: { emoji: '👥', label: 'Couples', sub: 'Chats with your couple partners', tint: '#1d7aff' },
  snaps: { emoji: '📸', label: 'Snaps', sub: 'Shared snaps reel', tint: '#ff2d55' },
  status: { emoji: '📊', label: 'Status', sub: 'My status and couple statuses', tint: '#38bdf8' },
};

interface SocketResponse<T = unknown> {
  ok: boolean;
  error?: string;
  [key: string]: unknown;
}

export default function RoomClient({ roomCode }: { roomCode: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const sneakRequested = searchParams.get('sneak') === '1';
  const [stealthSeconds, setStealthSeconds] = useState<number | null>(null);

  const [session, setSession] = useState<SessionUser | null>(null);
  const [state, setState] = useState<RoomState>(emptyRoom);
  const [ready, setReady] = useState(false);
  const [serverReady, setServerReady] = useState(false);
  const [serverLabel, setServerLabel] = useState('');
  const [chatOpen, setChatOpen] = useState(false);
  const [chatUnread, setChatUnread] = useState(0);
  const [partnerSeenId, setPartnerSeenId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [activity, setActivity] = useState<ActivityType>('movie');
  const activityRef = useRef<ActivityType>('movie');
  const [snapAlert, setSnapAlert] = useState<{
    id: string;
    senderName: string;
    kind: 'image' | 'video';
    key: number;
  } | null>(null);
  // Live snap invites captured at room level (the Snap panel may be unmounted
  // while the partner is on another tab — the invite must still arrive).
  const [snapInviteFrom, setSnapInviteFrom] = useState<string | null>(null);
  const [pendingSnapOffer, setPendingSnapOffer] = useState<RTCSessionDescriptionInit | null>(null);
  const [snapJoinKey, setSnapJoinKey] = useState(0);
  const wantedSnapRef = useRef(searchParams.get('tab') === 'snap');
  // Phone layout switches between the "Together" stage view and the selected
  // panel view; choosing any tab opens its panel automatically.
  const [panelView, setPanelView] = useState(false);
  const [narrow, setNarrow] = useState(false);
  // Tracks where the partner currently is so we can jump straight to their panel.
  const [partnerActivity, setPartnerActivity] = useState<ActivityType | null>(null);
  const [selectedGame, setSelectedGame] = useState('glow-sync');
  // Every game keeps its own state; the server stores one row per game.
  const [gameStates, setGameStates] = useState<Record<string, GameState>>({});
  const [promptOffset, setPromptOffset] = useState(0);
  const [emotePop, setEmotePop] = useState<{ emote: EmoteType; name: string; isMe: boolean; key: number } | null>(null);
  const [loveBursts, setLoveBursts] = useState<
    Array<{ id: number; hearts: Array<{ spread: number; delay: number; size: number; glyph: string }> }>
  >([]);
  const [partnerLive, setPartnerLive] = useState<import('@luminova/ui').LiveWeights | null>(null);
  const [secure, setSecure] = useState<{ fingerprint: string; b64: string } | null>(null);
  const secureRef = useRef<{ key: CryptoKey; b64: string } | null>(null);
  const lastLiveSentRef = useRef(0);

  useEffect(() => {
    if (!emotePop) return;
    const timer = window.setTimeout(() => setEmotePop(null), 2400);
    return () => window.clearTimeout(timer);
  }, [emotePop]);

  useEffect(() => {
    if (!snapAlert) return;
    const timer = window.setTimeout(() => setSnapAlert(null), 9000);
    return () => window.clearTimeout(timer);
  }, [snapAlert]);

  // Room-level snap invite listener: works from any tab. The offer is stored
  // here and handed to SnapPanel when the partner joins the snap.
  useEffect(() => {
    if (!session) return;
    const socket = getSocket();
    type SnapSignalLike = { type?: string; sdp?: RTCSessionDescriptionInit };
    const onSignal = (payload: { fromUserId?: string; toUserId?: string; signal?: SnapSignalLike }) => {
      if (!payload?.fromUserId || payload.toUserId !== session.id || !payload.signal) return;
      if (payload.signal.type === 'invite') {
        setSnapInviteFrom(payload.fromUserId);
      } else if (payload.signal.type === 'offer' && payload.signal.sdp) {
        setPendingSnapOffer(payload.signal.sdp);
        setSnapInviteFrom(payload.fromUserId);
      } else if (payload.signal.type === 'decline' || payload.signal.type === 'bye') {
        setSnapInviteFrom(null);
        setPendingSnapOffer(null);
      }
    };
    socket.on(Events.SNAP_SIGNAL, onSignal);
    return () => {
      socket.off(Events.SNAP_SIGNAL, onSignal);
    };
  }, [session]);

  // Stale invites expire on their own so the banner never lingers forever.
  useEffect(() => {
    if (!snapInviteFrom) return;
    const timer = window.setTimeout(() => {
      setSnapInviteFrom(null);
      setPendingSnapOffer(null);
    }, 90_000);
    return () => window.clearTimeout(timer);
  }, [snapInviteFrom]);

  useEffect(() => {
    activityRef.current = activity;
  }, [activity]);

  useEffect(() => {
    movieUrlRef.current = state.movie?.url ?? '';
  }, [state.movie?.url]);

  // Opening the drawer (or a new message while it is open) clears the badge.
  useEffect(() => {
    if (chatOpen) setChatUnread(0);
  }, [chatOpen, state.messages.length]);
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [online, setOnline] = useState<Record<string, boolean>>({});
  const [animations, setAnimations] = useState<Record<string, CharacterUpdate>>({});
  const [reactions, setReactions] = useState<{ id: number; emoji: string }[]>([]);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState('');
  const [showInvite, setShowInvite] = useState(false);
  // Round 14 shell: the room opens on the sketch "Home dashboard" with the
  // hamburger sheet, bottom nav on phones and a sidebar on wide screens.
  const [homeOpen, setHomeOpen] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [moreTabsOpen, setMoreTabsOpen] = useState(false);
  const [lastActivity, setLastActivity] = useState<ActivityType | null>(null);
  const offlineTimersRef = useRef<Record<string, number>>({});
  const roomIdRef = useRef<string>('');
  const movieUrlRef = useRef<string>('');
  const lastInteractionRef = useRef(0);
  const sfxEnabledRef = useRef(false);
  const autoMirrorRef = useRef(true);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => {
      setNarrow(mq.matches);
      if (!mq.matches) setPanelView(false);
    };
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  // Switch the visible view to whatever was chosen: a full panel takeover on
  // phones (no manual scrolling) and a smooth scroll + focus on larger screens.
  const focusActivity = useCallback((next: ActivityType) => {
    if (typeof window === 'undefined') return;
    const isPhone = window.matchMedia('(max-width: 767px)').matches;
    setMenuOpen(false);
    if (next === 'chat') {
      if (isPhone) {
        setChatOpen(true);
      } else {
        window.setTimeout(() => {
          const dock = document.getElementById('chat-dock');
          if (dock) scrollToElement(dock, { block: 'start', offset: 76 });
        }, 60);
      }
      return;
    }
    if (isPhone) {
      setHomeOpen(false);
      setPanelView(true);
      window.scrollTo({ top: 0 });
      return;
    }
    setHomeOpen(false);
    window.setTimeout(() => {
      const panel = document.getElementById('activity-panel');
      if (panel) scrollToElement(panel, { block: 'start', offset: 76 });
      else window.scrollTo({ top: 0, behavior: 'smooth' });
    }, 90);
  }, []);



  useEffect(() => {
    const wave48 = state.waves.find((w) => w.waveId === 48);
    const settings = wave48?.state?.settings as { sfxEnabled?: boolean; autoMirror?: boolean } | undefined;
    sfxEnabledRef.current = settings?.sfxEnabled ?? false;
    autoMirrorRef.current = settings?.autoMirror ?? true;
  }, [state.waves]);

  useEffect(() => {
    let cancelled = false;
    // Resolve the realtime host (same-origin /health first) before joining.
    void detectServerUrl().then((url) => {
      if (cancelled) return;
      setServerLabel(url);
      setServerReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!serverReady) return;
    let disposed = false;
    const stored = loadSession();
    if (!stored) {
      router.replace('/');
      return;
    }
    setSession(stored);

    const socket = getSocket();
    let joinedOnce = false;

    // Socket.IO reconnects with a brand-new socket id, which drops the room
    // membership on the server. Without this, a one-second transport blip
    // leaves the tab "present" in the UI while the server sees it offline.
    const rejoin = async () => {
      if (!joinedOnce || disposed || !roomIdRef.current) return;
      // A reconnect can land while the database is busy: retry with backoff
      // instead of silently staying out of the room until a manual reload.
      for (let attempt = 0; attempt < 5 && !disposed; attempt += 1) {
        try {
          await request(Events.RESUME, { userId: stored.id });
          const again = await request<SocketResponse & RoomState>(Events.ROOM_JOIN, {
            code: roomCode,
            token,
          });
          if (again.ok && again.room) {
            roomIdRef.current = again.room.id;
            socket.emit(Events.PRESENCE_HEARTBEAT, { roomId: again.room.id });
            void syncServerTime(2);
            return;
          }
        } catch {
          // Retry below with backoff.
        }
        await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt));
      }
    };
    socket.on('connect', rejoin);
    
    const connectAndJoin = async () => {
      try {
        if (disposed) return;

        // The room key arrives in the invite link's fragment or from storage.
        // Import it before history loads so every bubble decrypts on arrival.
        const fragmentKey = keyFromHash();
        if (fragmentKey) {
          rememberKey(roomCode, fragmentKey);
          stripHash();
        }
        const keyB64 = fragmentKey ?? recallKey(roomCode);
        if (keyB64 && cryptoAvailable()) {
          try {
            const key = await importRoomKey(keyB64);
            secureRef.current = { key, b64: keyB64 };
            const fingerprint = await keyFingerprint(keyB64);
            if (!disposed) setSecure({ fingerprint, b64: keyB64 });
          } catch {
            // A corrupted key just degrades to plaintext; never blocks joining.
            secureRef.current = null;
          }
        }

        // request() waits for the socket to connect (cold starts, mobile
        // network handoffs) and rejects with the server URL if unreachable.
        const resumed = await request<{ ok: boolean; user?: SessionUser; error?: string }>(Events.RESUME, {
          userId: stored.id,
        }, 25000);
        
        if (!resumed.ok) {
          const identified = await request<{ ok: boolean; user?: SessionUser; error?: string }>(
            Events.IDENTIFY, 
            { name: stored.name, character: stored.character }
          );
          if (!identified.ok || !identified.user) {
            setError('Could not establish session. Please refresh.');
            return;
          }
        }
        
        let joined = await request<SocketResponse & RoomState>(Events.ROOM_JOIN, {
          code: roomCode,
          token,
          ...(sneakRequested ? { sneak: true } : {}),
        });
        if (!joined.ok) {
          // The URL token may be stale or was stripped from the link. This
          // device already joined the room once, so retry with the saved token
          // instead of declaring the room expired.
          const saved = listRooms().find((item) => item.code === roomCode.toUpperCase());
          if (saved?.token && saved.token !== token) {
            joined = await request<SocketResponse & RoomState>(Events.ROOM_JOIN, {
              code: roomCode,
              token: saved.token,
              ...(sneakRequested ? { sneak: true } : {}),
            });
          }
        }

        if (disposed) return;
        if (!joined.ok) {
          setError(joined.error ?? 'This invite did not work.');
          return;
        }
        
        if (!joined.room) {
          setError('Room data not received.');
          return;
        }
        
        roomIdRef.current = joined.room.id;
        joinedOnce = true;
        rememberRoom({
          code: joined.room.code,
          token: joined.room.inviteToken,
          name: joined.room.name,
          key: secureRef.current?.b64,
        });
        const history = await Promise.all(
          (joined.messages ?? []).map(async (message) => {
            const roomKey = secureRef.current?.key;
            if (!roomKey || !isEncryptedText(message.text)) return message;
            const plain = await decryptText(roomKey, message.text);
            return {
              ...message,
              text: plain ?? 'Locked message — open the original invite link on this device to read it.',
            };
          }),
        );
        setState({
          room: joined.room,
          messages: history,
          timeline: joined.timeline ?? [],
          movie: joined.movie ?? null,
          music: joined.music ?? null,
          queue: joined.queue ?? [],
          drawing: joined.drawing ?? [],
          world: joined.world ?? null,
          game: joined.game ?? null,
          waves: joined.waves ?? [],
          members: joined.members ?? [],
        });
        setGameStates(joined.game ? { [joined.game.game]: joined.game } : {});
        setActivity((joined.room.activity as ActivityType) ?? 'movie');
        if (wantedSnapRef.current) {
          wantedSnapRef.current = false;
          setActivity('snap');
          window.setTimeout(() => {
            if (!disposed) focusActivity('snap');
          }, 220);
        }
        // A member only counts as present if the server still marks them online
        // and their presence isn't stale (heartbeats run every 20s).
        const now = Date.now();
        setOnline(
          Object.fromEntries(
            (joined.members ?? []).map((member) => {
              const presence = member as typeof member & { online?: boolean; lastSeen?: number };
              const fresh = (presence.lastSeen ?? now) > now - 120_000;
              return [member.id, presence.online === true && fresh];
            }),
          ),
        );
        // Align timer games with the server clock before revealing the room.
        void syncServerTime(3);
        setReady(true);
      } catch (err) {
        if (!disposed) {
          setError(err instanceof Error ? err.message : 'Connection failed');
        }
      }
    };
    
    void connectAndJoin();

    const onChat = (message: ChatMessage) => {
      void (async () => {
        const roomKey = secureRef.current?.key;
        let decoded = message;
        if (roomKey && isEncryptedText(message.text)) {
          const plain = await decryptText(roomKey, message.text);
          decoded = {
            ...message,
            text: plain ?? 'Locked message — open the original invite link on this device to read it.',
          };
        }
        setState((prev) => ({ ...prev, messages: [...prev.messages, decoded] }));
        setChatUnread((count) => count + 1);
        if (
          (decoded.kind === 'image' || decoded.kind === 'video') &&
          decoded.senderId !== stored.id
        ) {
          setSnapAlert({
            id: decoded.id,
            senderName: decoded.senderName || 'Your love',
            kind: decoded.kind,
            key: Date.now(),
          });
        }
        const popEmote = keywordEmote(decoded.text);
        if (popEmote) {
          setEmotePop({ emote: popEmote, name: message.senderName, isMe: message.senderId === stored.id, key: Date.now() });
        }
      })();
    };

    const onChatDeleted = (payload: { messageId: string; deletedAt?: number }) =>
      setState((prev) => ({
        ...prev,
        messages: prev.messages.map((message) =>
          message.id === payload.messageId
            ? { ...message, text: '', deletedAt: payload.deletedAt ?? Date.now(), reactions: {} }
            : message,
        ),
      }));

    const onChatEdited = (payload: { messageId: string; text: string; editedAt?: number }) => {
      void (async () => {
        const roomKey = secureRef.current?.key;
        let text = payload.text;
        if (roomKey && isEncryptedText(payload.text)) {
          text = (await decryptText(roomKey, payload.text)) ?? 'Locked message — open the original invite link on this device to read it.';
        }
        setState((prev) => ({
          ...prev,
          messages: prev.messages.map((message) =>
            message.id === payload.messageId
              ? { ...message, text, editedAt: payload.editedAt ?? Date.now() }
              : message,
          ),
        }));
      })();
    };

    const onChatSeen = (payload: { userId: string; messageId: string }) => {
      if (payload.userId === stored.id) return;
      setPartnerSeenId(payload.messageId);
    };

    const onChatReaction = (payload: { messageId: string; reactions: Record<string, number> }) =>
      setState((prev) => ({
        ...prev,
        messages: prev.messages.map((message) =>
          message.id === payload.messageId ? { ...message, reactions: payload.reactions } : message,
        ),
      }));
      
    const onTyping = (payload: { userId: string; typing: boolean }) => {
      if (payload.userId !== stored.id) setPartnerTyping(payload.typing);
    };
    
    const onCharacter = (update: CharacterUpdate) => {
      if (sfxEnabledRef.current) void playSfx(update.event.expression.sfx);
      setAnimations((prev) => ({ ...prev, [update.userId]: update }));
      const tint = update.world?.tint;
      if (tint) {
        setState((prev) => ({
          ...prev,
          world: prev.world ? { ...prev.world, tint } : prev.world,
        }));
      }
    };
    
    const onPresence = (payload: { userId: string; online: boolean }) => {
      const timers = offlineTimersRef.current;
      if (payload.online) {
        if (timers[payload.userId]) {
          window.clearTimeout(timers[payload.userId]);
          delete timers[payload.userId];
        }
        setOnline((prev) => ({ ...prev, [payload.userId]: true }));
        return;
      }
      // A transport blip emits "offline" just before the reconnect: hold the
      // badge for a few seconds so a stable partner never flickers offline.
      if (timers[payload.userId]) return;
      timers[payload.userId] = window.setTimeout(() => {
        delete timers[payload.userId];
        setOnline((prev) => ({ ...prev, [payload.userId]: false }));
      }, 8000);
    };
      
    const onMovie = (movie: MovieSyncState) => setState((prev) => ({ ...prev, movie }));

    const onQueue = (payload: { queue?: MovieQueueItem[] }) =>
      setState((prev) => ({ ...prev, queue: payload.queue ?? [] }));

    const onMusic = (music: MusicState) => setState((prev) => ({ ...prev, music }));
    
    const onMediaLoaded = (payload: { state: MovieSyncState }) => {
      setState((prev) => ({ ...prev, movie: payload.state }));
    };
    
    const onReaction = (payload: { emoji: string }) => {
      setReactions((prev) => [...prev, { id: Date.now() + Math.random(), emoji: payload.emoji }]);
    };
    
    const onTimeline = (entry: TimelineEntry) =>
      setState((prev) => ({ ...prev, timeline: [...prev.timeline, entry] }));
      
    const onWorld = (world: WorldState) => setState((prev) => ({ ...prev, world }));
    
    const onGame = (game: GameState) => {
      setState((prev) => ({ ...prev, game }));
      if (game?.game) setGameStates((prev) => ({ ...prev, [game.game]: game }));
    };

    const onDrawingStroke = (stroke: DrawingStroke) =>
      setState((prev) => ({
        ...prev,
        drawing: prev.drawing.some((item) => item.id === stroke.id)
          ? prev.drawing
          : [...prev.drawing, stroke],
      }));

    const onDrawingClear = () => setState((prev) => ({ ...prev, drawing: [] }));

    const onActivity = (payload: { activity: ActivityType }) => {
      setPartnerActivity(payload.activity);
      activityRef.current = payload.activity;
      setActivity(payload.activity);
      focusActivity(payload.activity);
    };

    const onWaveState = (wave: WaveState) =>
      setState((prev) => ({
        ...prev,
        waves: prev.waves.some((item) => item.waveId === wave.waveId)
          ? prev.waves.map((item) => item.waveId === wave.waveId ? wave : item)
          : [...prev.waves, wave],
      }));
      
    const onMemberJoined = (payload: { user?: User }) => {
      const user = payload?.user;
      if (!user?.id) return;
      setState((prev) => ({
        ...prev,
        members: prev.members.some((m) => m.id === user.id)
          ? prev.members
          : [...prev.members, user],
      }));
      setOnline((prev) => ({ ...prev, [user.id]: true }));
    };

    const onMemberLeft = (payload: { userId: string }) => {
      setState((prev) => ({ ...prev, members: prev.members.filter((m) => m.id !== payload.userId) }));
      setOnline((prev) => ({ ...prev, [payload.userId]: false }));
    };

    const onLiveFace = (payload: { fromUserId?: string; weights?: import('@luminova/ui').LiveWeights }) => {
      if (!payload?.fromUserId || payload.fromUserId === stored.id || !payload.weights) return;
      setPartnerLive({ ...payload.weights, active: true });
    };

    const onCharacterChanged = (payload: { userId?: string; character?: Character }) => {
      if (!payload?.userId || !payload.character) return;
      setState((prev) => ({
        ...prev,
        members: prev.members.map((member) =>
          member.id === payload.userId ? { ...member, character: payload.character as Character } : member,
        ),
      }));
    };

    socket.on(Events.ROOM_MEMBER_JOINED, onMemberJoined);
    socket.on(Events.ROOM_MEMBER_LEFT, onMemberLeft);
    socket.on(Events.CHARACTER_CHANGED, onCharacterChanged);
    socket.on(Events.LIVE_FACE, onLiveFace);
    socket.on(Events.CHAT_NEW, onChat);
    socket.on(Events.CHAT_DELETED, onChatDeleted);
    socket.on(Events.CHAT_EDITED, onChatEdited);
    socket.on(Events.CHAT_SEEN, onChatSeen);
    socket.on(Events.CHAT_REACTION_UPDATE, onChatReaction);
    socket.on(Events.CHAT_TYPING, onTyping);
    socket.on(Events.CHARACTER_UPDATE, onCharacter);
    socket.on(Events.PRESENCE_UPDATE, onPresence);
    socket.on(Events.MOVIE_STATE, onMovie);
    socket.on(Events.QUEUE_STATE, onQueue);
    socket.on(Events.MUSIC_STATE, onMusic);
    socket.on(Events.MEDIA_LOADED, onMediaLoaded);
    socket.on(Events.REACTION_NEW, onReaction);
    socket.on(Events.TIMELINE_NEW, onTimeline);
    socket.on(Events.WORLD_STATE, onWorld);
    socket.on(Events.GAME_STATE, onGame);
    socket.on(Events.DRAWING_STROKE, onDrawingStroke);
    socket.on(Events.DRAWING_CLEAR, onDrawingClear);
    socket.on(Events.ROOM_ACTIVITY_UPDATE, onActivity);
    socket.on(Events.WAVE_STATE, onWaveState);

    const heartbeat = setInterval(() => {
      if (roomIdRef.current) socket.emit(Events.PRESENCE_HEARTBEAT, { roomId: roomIdRef.current });
    }, 5000);
    // Keep the shared clock offset fresh across long calls (laptop sleep, clock drift).
    const clockSync = setInterval(() => {
      if (roomIdRef.current) void syncServerTime(2);
    }, 60000);

    return () => {
      disposed = true;
      clearInterval(heartbeat);
      clearInterval(clockSync);
      socket.off('connect', rejoin);
      socket.off(Events.ROOM_MEMBER_JOINED, onMemberJoined);
      socket.off(Events.ROOM_MEMBER_LEFT, onMemberLeft);
      socket.off(Events.CHARACTER_CHANGED, onCharacterChanged);
      socket.off(Events.LIVE_FACE, onLiveFace);
      socket.off(Events.CHAT_NEW, onChat);
      socket.off(Events.CHAT_DELETED, onChatDeleted);
      socket.off(Events.CHAT_EDITED, onChatEdited);
      socket.off(Events.CHAT_SEEN, onChatSeen);
      socket.off(Events.CHAT_REACTION_UPDATE, onChatReaction);
      socket.off(Events.CHAT_TYPING, onTyping);
      socket.off(Events.CHARACTER_UPDATE, onCharacter);
      socket.off(Events.PRESENCE_UPDATE, onPresence);
      socket.off(Events.MOVIE_STATE, onMovie);
      socket.off(Events.QUEUE_STATE, onQueue);
      socket.off(Events.MUSIC_STATE, onMusic);
      socket.off(Events.MEDIA_LOADED, onMediaLoaded);
      socket.off(Events.REACTION_NEW, onReaction);
      socket.off(Events.TIMELINE_NEW, onTimeline);
      socket.off(Events.WORLD_STATE, onWorld);
      socket.off(Events.GAME_STATE, onGame);
      socket.off(Events.DRAWING_STROKE, onDrawingStroke);
      socket.off(Events.DRAWING_CLEAR, onDrawingClear);
      socket.off(Events.ROOM_ACTIVITY_UPDATE, onActivity);
      socket.off(Events.WAVE_STATE, onWaveState);
    };
  }, [focusActivity, roomCode, token, router, serverReady]);

  const emitAction = useCallback((action: InteractionAction, emote?: EmoteType) => {
    if (!roomIdRef.current || !session) return;
    getSocket().emit(Events.INTERACTION, {
      roomId: roomIdRef.current,
      action,
      emote,
      stylePack: session.character.stylePack,
    });
  }, [session]);

  const updateCharacter = useCallback((patch: Partial<Character>) => {
    if (!session) return;
    const next = { ...session.character, ...patch };
    const updatedUser: SessionUser = { ...session, character: next };
    setSession(updatedUser);
    saveSession(updatedUser);
    if (roomIdRef.current) {
      getSocket().emit(Events.CHARACTER_SET, { roomId: roomIdRef.current, character: next });
    }
  }, [session]);

  const emitEmote = useCallback((emote: EmoteType) => {
    const actionMap: Record<EmoteType, InteractionAction> = {
      laugh: 'LAUGH_EMOJI',
      cry: 'SHY_EMOJI',
      kiss: 'HEART_EMOJI',
      blush: 'SHY_EMOJI',
      sleep: 'SLEEP_MODE',
      wave: 'TRAVEL_UPDATE',
      dance: 'MUSIC_PLAY',
      surprise: 'FAST_TAP',
      hug: 'CUDDLE',
      wink: 'SHY_EMOJI',
      love: 'HEART_EMOJI',
      angry: 'FAST_TAP',
      think: 'PAUSE',
      celebrate: 'MUSIC_PLAY',
      flirt: 'HEART_EMOJI',
      smug: 'FAST_TAP',
      excited: 'MUSIC_PLAY',
      dab: 'MUSIC_PLAY',
      shy: 'SHY_EMOJI',
      pout: 'SHY_EMOJI',
      cheer: 'MUSIC_PLAY',
    };
    emitAction(actionMap[emote], emote);
  }, [emitAction]);

  // Global taps/scrolls mirror the couple's real interactions into cute animations.
  useEffect(() => {
    const onPointer = () => {
      if (!autoMirrorRef.current) return;
      const now = Date.now();
      if (now - lastInteractionRef.current < 500) return;
      lastInteractionRef.current = now;
      emitAction('TAP');
    };
    const onScroll = () => {
      if (!autoMirrorRef.current) return;
      const now = Date.now();
      if (now - lastInteractionRef.current < 900) return;
      lastInteractionRef.current = now;
      emitAction('SCROLL');
    };
    window.addEventListener('pointerdown', onPointer);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('scroll', onScroll);
    };
  }, [emitAction]);

  useEffect(() => {
    const timer = setInterval(() => {
      setReactions((prev) => prev.filter((r) => Date.now() - r.id < 1600));
    }, 600);
    return () => clearInterval(timer);
  }, []);

  const partner = useMemo(() => {
    if (!session) return null;
    return state.members.find((member) => member.id !== session.id) ?? null;
  }, [state.members, session]);

  const uploadAuth = useMemo(
    () => uploadAuthFor(state.room, session?.id),
    [state.room, session?.id],
  );
  // The key is stored in a ref before `secure` state updates, so any render
  // after the room unlocks has it available for decrypting media.
  const mediaKey = secureRef.current?.key ?? null;

  const partnerCharacter: Character = partner?.character ?? {
    id: 'waiting',
    userId: 'waiting',
    name: 'Waiting for you…',
    skinTone: '#E8B58F',
    hairStyle: 'curly',
    outfit: 'cozy-hoodie',
    stylePack: 'cute',
    accent: '#1e40af',
  };

  const sendMessage = useCallback(
    (text: string, kind: SendableKind, replyToId?: string | null) => {
      const roomId = roomIdRef.current;
      if (!roomId) return;
      const key = secureRef.current?.key;
      const send = (payload: string) =>
        getSocket().emit(Events.CHAT_SEND, { roomId, text: payload, kind, replyToId: replyToId ?? null });
      if (key && !isEncryptedText(text)) {
        void encryptText(key, text).then(send).catch(() => send(text));
      } else {
        send(text);
      }
      emitAction(text.includes('❤️') ? 'HEART_EMOJI' : 'TAP');
    },
    [emitAction],
  );

  const deleteMessage = useCallback((messageId: string) => {
    if (!roomIdRef.current) return;
    getSocket().emit(Events.CHAT_DELETE, { roomId: roomIdRef.current, messageId });
  }, []);

  // In-call recordings (and studio exports) land in chat as audio messages.
  const sendAudioBlob = useCallback(
    async (blob: Blob, filename: string) => {
      if (!uploadAuth) return;
      try {
        const { url } = await uploadMedia({
          auth: uploadAuth,
          kind: 'audio',
          blob,
          filename,
          encryptKey: secureRef.current?.key ?? null,
        });
        sendMessage(url, 'audio');
      } catch {
        // Keep the recording reachable even if the chat upload hiccups.
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      }
    },
    [sendMessage, uploadAuth],
  );

  // Floating love dock: a burst of hearts for your partner (and a little
  // joy on your own screen) — the cheapest engagement there is.
  const sendLove = useCallback(() => {
    emitAction('HEART_EMOJI');
    const id = Date.now() + Math.random();
    const hearts = Array.from({ length: 9 }, (_, index) => ({
      spread: Math.random() * 90 - 45,
      delay: index * 0.07,
      size: 18 + Math.random() * 16,
      glyph: ['💗', '💖', '💕', '❤️'][index % 4],
    }));
    setLoveBursts((prev) => [...prev.slice(-2), { id, hearts }]);
    window.setTimeout(() => setLoveBursts((prev) => prev.filter((burst) => burst.id !== id)), 2400);
  }, [emitAction]);

  // 🥷 Sneak peek: invisible for 20s after a sneak-link join, then reveal
  // yourself with a heart. The server suppresses our presence meanwhile.
  const stealthRevealedRef = useRef(false);
  const revealStealth = useCallback(() => {
    if (stealthRevealedRef.current) return;
    stealthRevealedRef.current = true;
    setStealthSeconds(null);
    if (roomIdRef.current) {
      getSocket().emit(Events.SNEAK_END, { roomId: roomIdRef.current });
    }
    emitAction('HEART_EMOJI');
  }, [emitAction]);

  const sneakStartedRef = useRef(false);
  useEffect(() => {
    if (!sneakRequested || !state.room || sneakStartedRef.current) return;
    sneakStartedRef.current = true;
    setStealthSeconds(20);
  }, [sneakRequested, state.room]);

  useEffect(() => {
    if (stealthSeconds === null) return;
    if (stealthSeconds <= 0) {
      revealStealth();
      return;
    }
    const timer = window.setTimeout(() => {
      setStealthSeconds((seconds) => (seconds === null ? null : seconds - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [revealStealth, stealthSeconds]);

  // The movie player can hand a title to the chat ("Send this title").
  useEffect(() => {
    const onShare = (event: Event) => {
      const detail = (event as CustomEvent<{ text?: string; title?: string }>).detail;
      if (!detail?.text) return;
      sendMessage(detail.title ? `${detail.title} ${detail.text}` : detail.text, 'text');
    };
    window.addEventListener('luminova:share-to-chat', onShare);
    return () => window.removeEventListener('luminova:share-to-chat', onShare);
  }, [sendMessage]);

  const editChatMessage = useCallback((messageId: string, text: string) => {
    const roomId = roomIdRef.current;
    if (!roomId) return;
    const key = secureRef.current?.key;
    const send = (payload: string) =>
      getSocket().emit(Events.CHAT_EDIT, { roomId, messageId, text: payload });
    if (key && !isEncryptedText(text)) {
      void encryptText(key, text).then(send).catch(() => send(text));
    } else {
      send(text);
    }
  }, []);

  // Tell the partner what has actually been seen (read receipts). Only when
  // the chat is on screen: docked on tablets/desktop, or the drawer is open.
  const lastChatMessage = state.messages[state.messages.length - 1];
  useEffect(() => {
    if (!lastChatMessage || !roomIdRef.current || !session) return;
    if (lastChatMessage.senderId === session.id) return;
    const visible =
      chatOpen || (typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches);
    if (!visible) return;
    getSocket().emit(Events.CHAT_SEEN, { roomId: roomIdRef.current, messageId: lastChatMessage.id });
  }, [lastChatMessage, session, chatOpen]);

  const syncMovie = useCallback((playing: boolean, time: number) => {
    if (!roomIdRef.current) return;
    // Tag every frame with the title it belongs to so the server can drop
    // late seeks from a previous movie (same guard as music).
    getSocket().emit(Events.MOVIE_SYNC, {
      roomId: roomIdRef.current,
      playing,
      time,
      url: movieUrlRef.current || undefined,
    });
  }, []);

  const loadMedia = useCallback((
    url: string,
    mediaType: MediaType,
    category: MediaCategory,
    title?: string,
  ) => {
    if (!roomIdRef.current) return;
    const rid = roomIdRef.current;
    getSocket().emit(Events.MEDIA_LOAD, {
      roomId: rid,
      url,
      mode: activity === 'anime' ? 'anime' : 'movie',
      mediaType,
      category,
      title: title ?? url,
    }, (ack: { ok?: boolean } | undefined) => {
      // Start playback for both of you as soon as the title is loaded.
      if (ack?.ok) getSocket().emit(Events.MOVIE_SYNC, { roomId: rid, playing: true, time: 0, url });
    });
    emitAction('TAP');
  }, [activity, emitAction]);

  const loadMusic = useCallback((
    url: string,
    kind: MusicState['kind'],
    options: {
      queue?: MusicQueueItem[];
      queueIndex?: number;
      playing?: boolean;
      autoplay?: boolean;
      repeat?: MusicState['repeat'];
      fromIndex?: number;
      fromUrl?: string;
      time?: number;
    } = {},
  ) => {
    if (!roomIdRef.current) return;
    getSocket().emit(Events.MUSIC_LOAD, {
      roomId: roomIdRef.current,
      url,
      kind,
      ...options,
    });
    emitAction('MUSIC_PLAY');
  }, [emitAction]);

  const syncMusic = useCallback((playing: boolean, time: number, autoplay?: boolean, url?: string, repeat?: MusicState['repeat']) => {
    if (!roomIdRef.current) return;
    getSocket().emit(Events.MUSIC_SYNC, {
      roomId: roomIdRef.current,
      playing,
      time,
      ...(url ? { url } : {}),
      ...(autoplay === undefined ? {} : { autoplay }),
      ...(repeat === undefined ? {} : { repeat }),
    });
  }, []);

  const saveLyrics = useCallback((lyrics: string) => {
    if (!roomIdRef.current) return;
    getSocket().emit(Events.MUSIC_LYRICS, { roomId: roomIdRef.current, lyrics });
  }, []);

  const updateQueue = useCallback((queue: MovieQueueItem[]) => {
    if (!roomIdRef.current) return;
    setState((prev) => ({ ...prev, queue }));
    getSocket().emit(Events.QUEUE_UPDATE, { roomId: roomIdRef.current, queue });
  }, []);

  const gotoActivity = useCallback((next: ActivityType) => {
    setActivity(next);
    activityRef.current = next;
    if (next !== 'chat') setLastActivity(next);
    if (roomIdRef.current) {
      getSocket().emit(Events.ROOM_ACTIVITY, { roomId: roomIdRef.current, activity: next });
    }
    focusActivity(next);
    emitAction('TAP');
  }, [emitAction, focusActivity]);

  const goHome = useCallback(() => {
    setHomeOpen(true);
    setPanelView(false);
    setMenuOpen(false);
    setChatOpen(false);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
    emitAction('TAP');
  }, [emitAction]);

  const openChatFromShell = useCallback(() => {
    gotoActivity('chat');
  }, [gotoActivity]);

  // 🎲 Surprise me: jump to a random corner of your world together.
  const surpriseMe = useCallback(() => {
    const ids = (Object.keys(ACTIVITY_META) as ActivityType[]).filter(
      (id) => id !== activityRef.current && id !== 'chat',
    );
    const next = ids[Math.floor(Math.random() * ids.length)];
    if (next) gotoActivity(next);
  }, [gotoActivity]);

  // Chat song/video shares: either partner taps and you both play in sync.
  const listenTogether = useCallback(
    (url: string, kind: MusicState['kind'], title: string, artist: string) => {
      const youtubeId = /[?&]v=([\w-]{6,})/.exec(url)?.[1];
      setChatOpen(false);
      loadMusic(url, kind, {
        queue: [
          {
            id: youtubeId ?? url,
            title,
            artist,
            preview: url,
            kind,
            ...(youtubeId ? { youtubeId } : {}),
          },
        ],
        queueIndex: 0,
        autoplay: true,
      });
      gotoActivity('music');
    },
    [gotoActivity, loadMusic],
  );

  const watchTogether = useCallback(
    (url: string, title: string) => {
      setChatOpen(false);
      loadMedia(url, 'movie', 'other', title);
      gotoActivity('movie');
    },
    [gotoActivity, loadMedia],
  );

  // Ask YouTube for the full version of a track when a source only offers a
  // preview or an embed. Returns null when nothing matches.
  const resolveFullSong = useCallback(async (title: string, artist = '') => {
    if (!title.trim()) return null;
    try {
      const params = new URLSearchParams({ q: `${title} ${artist}`.trim(), resolve: '1', title, artist });
      const response = await fetch(`/api/music?${params.toString()}`);
      const data = (await response.json().catch(() => null)) as { ok?: boolean; youtubeId?: string } | null;
      return data?.ok && data.youtubeId ? data.youtubeId : null;
    } catch {
      return null;
    }
  }, []);

  // Continue-together shelf: open an imported title/song in the right shared
  // player, switching the whole room (both partners) to that activity.
  const openShelfEntry = useCallback(async (entry: MediaShelfEntry) => {
    const wantsMusic =
      entry.kind === 'music' ||
      entry.source === 'spotify' ||
      entry.source === 'soundcloud' ||
      entry.source === 'youtube-music' ||
      entry.url.includes('music.youtube.com');
    if (wantsMusic) {
      let playUrl = entry.url;
      // A URL-only import has a placeholder title ("Spotify track · 4cOdK…");
      // searching YouTube with that would pick a random video, so only resolve
      // when the shelf entry carries a real title.
      const genericTitle =
        /^https?:/i.test(entry.title) ||
        /^(spotify|youtube|soundcloud|moviebox|netflix)\s+(track|video|song)\b/i.test(entry.title);
      if (entry.source === 'spotify' && !genericTitle) {
        // Spotify embeds can be preview-only: prefer the full song on YouTube.
        const youtubeId = await resolveFullSong(entry.title);
        if (youtubeId) playUrl = `https://music.youtube.com/watch?v=${youtubeId}`;
      }
      const music = parseMusicUrl(playUrl);
      if (music) {
        gotoActivity('music');
        loadMusic(music.url, music.kind);
        return;
      }
    }
    const source = parseMediaUrl(entry.url);
    if (source && source.mode === 'embed') {
      const next: ActivityType = /anime/i.test(entry.title) ? 'anime' : 'movie';
      gotoActivity(next);
      loadMedia(source.embedUrl ?? entry.url, 'movie', 'other', entry.title);
      return;
    }
    // Services that do not allow embedded playback: open their own site/app.
    window.open(entry.url, '_blank', 'noopener,noreferrer');
    emitAction('TAP');
  }, [emitAction, gotoActivity, loadMedia, loadMusic, resolveFullSong]);

  const copyInvite = useCallback(async () => {
    if (!state.room) return;
    const key = secureRef.current?.b64 ?? recallKey(state.room.code);
    const link = withKey(
      `${window.location.origin}/room/${state.room.code}?token=${state.room.inviteToken}`,
      key,
    );
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
      } else {
        const input = document.createElement('textarea');
        input.value = link;
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        const copiedSuccessfully = document.execCommand('copy');
        input.remove();
        if (!copiedSuccessfully) throw new Error('Clipboard unavailable');
      }
      setCopyError('');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopyError('Could not copy automatically. Copy the room code and invite token below.');
    }
  }, [state.room]);

  const updateWave = useCallback((waveId: WaveId, patch: Record<string, unknown>) => {
    getSocket().emit(Events.WAVE_UPDATE, {
      roomId: roomIdRef.current,
      waveId,
      patch,
    });
  }, []);

  // Saved music playlists live in wave 71 state (shared, like date plans).
  const savedPlaylists = useMemo<SavedPlaylist[]>(() => {
    const raw = state.waves.find((wave) => wave.waveId === 71)?.state?.playlists;
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (entry): entry is SavedPlaylist =>
        Boolean(entry) &&
        typeof entry === 'object' &&
        typeof (entry as SavedPlaylist).id === 'string' &&
        Array.isArray((entry as SavedPlaylist).items),
    );
  }, [state.waves]);
  const savePlaylists = useCallback(
    (list: SavedPlaylist[]) => updateWave(71, { playlists: list }),
    [updateWave],
  );

  const checkout = useCallback(async (priceId: string) => {
    if (!session || !state.room) {
      return { ok: false, error: 'Room session is not ready.' };
    }
    const serverUrl = getServerUrl();
    try {
      const response = await fetch(`${serverUrl}/api/billing/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          priceId,
          roomId: state.room.id,
          userId: session.id,
        }),
      });
      return await response.json() as {
        ok: boolean;
        url?: string;
        error?: string;
      };
    } catch {
      return { ok: false, error: 'Checkout service is unavailable.' };
    }
  }, [session, state.room]);

  if (error) {
    return (
      <main className="flex min-h-screen items-center justify-center p-6">
        <GlassPanel className="w-full max-w-md text-center">
          <p className="text-4xl">💔</p>
          <h1 className="mt-3 text-xl font-semibold">We couldn't open that room</h1>
          <p className="mt-2 text-sm text-white/60">{error}</p>
          <p className="mt-3 break-all rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-xs text-white/45">
            Realtime server: {serverLabel || getServerUrl()}
          </p>
          <p className="mt-2 text-xs text-white/40">
            Your invite is fine — this device just couldn&apos;t reach the shared server. Check your
            connection, or go home to change the server address.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button className="btn-primary" onClick={() => window.location.reload()}>
              Try again
            </button>
            <button className="btn-ghost" onClick={() => router.push('/')}>
              Home / change server
            </button>
          </div>
        </GlassPanel>
      </main>
    );
  }

  if (!ready || !session) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <motion.div animate={{ scale: [1, 1.12, 1] }} transition={{ repeat: Infinity, duration: 1.4 }} className="text-6xl">
          💗
        </motion.div>
      </main>
    );
  }

  const renderChat = (variant: 'dock' | 'drawer') => (
    <ChatPanel
      messages={state.messages}
      myId={session.id}
      typing={partnerTyping}
      partner={partner ? { id: partner.id, name: partner.name, accent: partner.character?.accent, online: online[partner.id] === true } : null}
      onSend={sendMessage}
      onTyping={(typing) => {
        getSocket().emit(Events.CHAT_TYPING, { roomId: roomIdRef.current, typing });
      }}
      onAction={emitAction}
      onEmote={emitEmote}
      onReact={(messageId, emoji) => {
        getSocket().emit(Events.REACTION_SEND, {
          roomId: roomIdRef.current,
          messageId,
          emoji,
        });
        emitAction(emoji === '❤️' ? 'HEART_EMOJI' : 'TAP');
      }}
      onDelete={deleteMessage}
      onEdit={editChatMessage}
      onListenTogether={listenTogether}
      onWatchTogether={watchTogether}
      onInvite={() => {
        setChatOpen(false);
        setShowInvite(true);
      }}
      partnerSeenId={partnerSeenId}
      mediaKey={mediaKey}
      uploadAuth={uploadAuth}
      onClose={variant === 'drawer' ? () => setChatOpen(false) : undefined}
      className={variant === 'drawer' ? '!rounded-none !border-0' : undefined}
    />
  );

  const activeRoomId = state.room?.id ?? (roomIdRef.current || null);
  const currentMeta = ACTIVITY_META[activity] ?? ACTIVITY_META.movie;
  const partnerOnlineNow = Boolean(partner && online[partner.id]);
  const partnerHere = Boolean(partner && partnerActivity === activity);
  const roomTabs: RoomTabMeta[] = (Object.keys(ACTIVITY_META) as ActivityType[])
    .filter((id) => id !== 'chat')
    .map((id) => ({ id, ...ACTIVITY_META[id] }));
  const roomName = state.room?.name ?? 'Our little world';
  const partnerName = partner?.name ?? 'your love';
  const partnerActivitySafe =
    partnerActivity && partnerActivity !== 'chat' ? partnerActivity : null;
  // The shared Music room's current song, handed to the Studio so either of
  // you can load it as a backing track and sing/record over it together.
  const studioSharedTrack = (() => {
    const music = state.music;
    if (!music) return null;
    const queue = music.queue ?? [];
    const index = typeof music.queueIndex === 'number' ? music.queueIndex : -1;
    const item = index >= 0 ? queue[index] : undefined;
    const url = item?.preview || music.url;
    if (!url) return null;
    return {
      title: item?.title ?? 'Room song',
      artist: item?.artist,
      url,
      kind: item?.kind ?? music.kind,
      lyrics: music.lyrics ?? '',
    };
  })();
  const panelContent = (
    <>
              {activity === 'movie' || activity === 'anime' ? (
                <div className="space-y-4">
                  <MovieStage
                  mode={activity}
                  state={state.movie}
                  queue={state.queue}
                  onQueue={updateQueue}
                  onSync={syncMovie}
                  onLoad={loadMedia}
                  uploadAuth={uploadAuth}
                  onReaction={(emoji) => {
                    getSocket().emit(Events.REACTION_SEND, { roomId: roomIdRef.current, emoji });
                  }}
                  onAction={emitAction}
                  />
                </div>
              ) : activity === 'music' ? (
                <div className="space-y-4">
                  <MusicPanel
                  state={state.music}
                  userId={session.id}
                  onLoad={loadMusic}
                  onSync={syncMusic}
                  onAction={emitAction}
                  onLyrics={saveLyrics}
                  savedPlaylists={savedPlaylists}
                  onSavedPlaylistsChange={savePlaylists}
                  />
                </div>
              ) : activity === 'drawing' ? (
                <DrawingPanel
                  strokes={state.drawing}
                  prompt={state.game?.game === 'pictionary' ? PICTIONARY_PROMPTS[Math.abs(Number(state.game.state.idx ?? 0) || 0) % PICTIONARY_PROMPTS.length] : undefined}
                  onStroke={(stroke) => {
                    getSocket().emit(Events.DRAWING_STROKE, { roomId: roomIdRef.current, stroke });
                  }}
                  onClear={() => {
                    getSocket().emit(Events.DRAWING_CLEAR, { roomId: roomIdRef.current });
                  }}
                  onAction={emitAction}
                />
              ) : activity === 'games' ? (
                <GamesPanel
                  game={gameStates[selectedGame] ?? null}
                  myId={session.id}
                  partnerId={partner?.id ?? null}
                  selected={selectedGame}
                  onSelect={(id) => { setSelectedGame(id); emitAction('TAP'); }}
                  onAction={emitAction}
                  onGameAction={(game, action, patch) => {
                    getSocket().emit(Events.GAME_ACTION, { roomId: roomIdRef.current, game, action, patch });
                  }}
                />
              ) : activity === 'snap' ? (
                <SnapPanel
                  roomId={state.room?.id ?? activeRoomId}
                  roomCode={state.room?.code ?? roomCode}
                  roomToken={state.room?.inviteToken ?? token}
                  messages={state.messages}
                  mediaKey={mediaKey}
                  partnerSeenId={partnerSeenId}
                  myId={session.id}
                  myName={session.name}
                  partnerId={partner?.id ?? null}
                  partnerName={partner?.name ?? null}
                  partnerOnline={partnerOnlineNow}
                  onSendMessage={sendMessage}
                  onAction={emitAction}
                  incomingOffer={pendingSnapOffer}
                  joinRequestKey={snapJoinKey}
                  onInviteConsumed={() => {
                    setPendingSnapOffer(null);
                    setSnapInviteFrom(null);
                  }}
                />
              ) : activity === 'world' ? (
                <WorldPanel
                  world={state.world}
                  onUpdate={(patch) => {
                    getSocket().emit(Events.WORLD_UPDATE, { roomId: roomIdRef.current, patch });
                  }}
                  onAction={emitAction}
                />
              ) : activity === 'waves' ? (
                <WavesPanel
                  waves={state.waves}
                  world={state.world}
                  stylePack={session.character.stylePack}
                  onUpdate={(waveId, patch) => {
                    updateWave(waveId, patch);
                  }}
                  onWorldUpdate={(patch) => {
                    getSocket().emit(Events.WORLD_UPDATE, { roomId: roomIdRef.current, patch });
                  }}
                  onAction={emitAction}
                  onAI={(prompt) =>
                    request<{ ok: boolean; response?: { text?: string }; error?: string }>(
                      Events.AI_REQUEST,
                      { roomId: roomIdRef.current, prompt },
                    )
                  }
                  onBiometric={(sample) => {
                    getSocket().emit(Events.BIOMETRIC_SAMPLE, {
                      roomId: roomIdRef.current,
                      sample,
                    });
                  }}
                  onCheckout={checkout}
                  userId={session.id}
                  userName={session.name}
                  partnerId={partner?.id ?? null}
                  characterId={session.character.id}
                  onSendSticker={(sticker) => {
                    sendMessage(sticker, 'sticker');
                  }}
                />
              ) : activity === 'characters' ? (
                <div className="space-y-4">
                  <div className="text-center">
                    <p className="font-hand text-4xl">two little versions of us ♡</p>
                    <p className="mx-auto max-w-md text-sm text-white/60">
                      Restyle yourself right here — every change appears for your partner instantly, wherever they are.
                    </p>
                  </div>
                  <CharacterStudio
                    value={session.character}
                    onChange={updateCharacter}
                    onRecommendPair={partner ? () => updateCharacter({ accent: partnerCharacter.accent, outfitColor: partnerCharacter.outfitColor }) : undefined}
                  />
                  <div className="flex flex-wrap justify-center gap-2">
                    {(['HEART_EMOJI', 'SHY_STICKER', 'LAUGH_EMOJI', 'MUSIC_PLAY', 'CUDDLE'] as InteractionAction[]).map((action) => (
                      <button key={action} className="btn-ghost text-sm capitalize" onClick={() => emitAction(action)}>
                        {action.toLowerCase().replaceAll('_', ' ')}
                      </button>
                    ))}
                  </div>
                </div>
              ) : activity === 'browse' ? (
                <BrowsePanel
                  roomId={activeRoomId}
                  userId={session.id}
                  onAction={emitAction}
                  onWatchTogether={(url, title) => {
                    loadMedia(url, 'movie', 'other', title);
                    gotoActivity('movie');
                  }}
                  onListenTogether={(url, kind, title, artist) => {
                    const youtubeId = /[?&]v=([\w-]{6,})/.exec(url)?.[1];
                    loadMusic(url, kind, {
                      queue: [
                        {
                          id: youtubeId ?? url,
                          title,
                          artist,
                          preview: url,
                          kind,
                          ...(youtubeId ? { youtubeId } : {}),
                        },
                      ],
                      queueIndex: 0,
                      autoplay: true,
                    });
                    gotoActivity('music');
                  }}
                />
              ) : activity === 'studio' ? (
                <StudioPanel
                  onSendAudio={sendAudioBlob}
                  sharedTrack={studioSharedTrack}
                  onSaveLyrics={saveLyrics}
                />
              ) : activity === 'dates' ? (
                <DatesPanel
                  wave={state.waves.find((wave) => wave.waveId === 71) ?? null}
                  userId={session.id}
                  partnerId={partner?.id ?? null}
                  partnerName={partner?.name ?? null}
                  onUpdate={(patch) => updateWave(71, patch)}
                  onAction={emitAction}
                />
              ) : activity === 'chats' ? (
                <ChatsPanel onNavigate={(id) => gotoActivity(id as ActivityType)} />
              ) : activity === 'snaps' ? (
                <SnapsReel messages={state.messages} myId={session.id} onMakeSnap={() => gotoActivity('snap')} />
              ) : activity === 'status' ? (
                <StatusHub />
              ) : (
                <div className="flex min-h-[400px] flex-col items-center justify-center gap-4 text-center">
                  <div>
                    <p className="font-hand text-3xl">just us</p>
                    <p className="mt-1 text-xs text-white/50">
                      {partnerOnlineNow && partner ? `${partner.name} is here with you right now 💞` : 'Your chat is always waiting on the right — start with tonight’s spark.'}
                    </p>
                  </div>
                  <button type="button" className="btn-primary px-5 py-2.5 text-sm md:hidden" onClick={() => setChatOpen(true)}>Open our chat</button>
                  <div className="grid w-full gap-3 text-left sm:grid-cols-2">
                    <div className="flex w-full flex-col rounded-3xl border border-[#1d7aff]/25 bg-gradient-to-br from-[#1d7aff]/10 to-white/[0.03] p-5">
                      <p className="text-[10px] uppercase tracking-[0.25em] text-white/40">Tonight&apos;s prompt</p>
                      <p className="mt-2 flex-1 text-lg font-medium leading-snug text-pink-50">
                        {TONIGHT_PROMPTS[Math.abs(Math.floor(Date.now() / 86400000) + promptOffset) % TONIGHT_PROMPTS.length]}
                      </p>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="btn-primary px-4 py-2 text-sm"
                          onClick={() => {
                            const prompt = TONIGHT_PROMPTS[Math.abs(Math.floor(Date.now() / 86400000) + promptOffset) % TONIGHT_PROMPTS.length];
                            sendMessage(`Tonight's prompt: ${prompt}`, 'text');
                            emitEmote('love');
                          }}
                        >
                          Send to my love 💌
                        </button>
                        <button type="button" className="btn-ghost px-4 py-2 text-sm" onClick={() => setPromptOffset((v) => v + 1)}>
                          Another prompt
                        </button>
                      </div>
                    </div>
                    <DailySpark
                      roomId={activeRoomId}
                      partnerName={partner?.name ?? null}
                      onAction={emitAction}
                      onSendMessage={(text, kind) => sendMessage(text, kind)}
                      onGo={gotoActivity}
                    />
                  </div>
                  <p className="max-w-md text-xs text-white/45">
                    Your characters act out every message — cute, caring, flirty, all of it. Pick a spark above or wander into another room.
                  </p>
                </div>
              )}
  
    </>
  );

  return (
    <main className={`relative mx-auto max-w-[1500px] ${narrow && panelView ? 'px-3 pb-28 pt-3' : 'px-3 pb-24 pt-4 sm:px-7 sm:pt-5 md:pb-6'}`}>
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <motion.div
          className="absolute -left-24 -top-32 h-[420px] w-[420px] rounded-full bg-[#1d7aff]/20 blur-3xl"
          animate={{ y: [0, -24, 0], x: [0, 16, 0] }}
          transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
          aria-hidden="true"
        />
        <motion.div
          className="absolute -bottom-40 -right-24 h-[460px] w-[460px] rounded-full bg-[#1d4ed8]/20 blur-3xl"
          animate={{ y: [0, 20, 0], x: [0, -14, 0] }}
          transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
          aria-hidden="true"
        />
        <AnimatePresence>
          {reactions.map((reaction) => (
            <motion.span
              key={reaction.id}
              className="absolute bottom-20 left-1/2 text-5xl"
              initial={{ y: 0, opacity: 1, scale: 0.6 }}
              animate={{ y: -420, opacity: 0, scale: 1.5, x: (Math.random() - 0.5) * 180 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.6, ease: 'easeOut' }}
            >
              {reaction.emoji}
            </motion.span>
          ))}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {emotePop && (
          <motion.div
            key={emotePop.key}
            className="pointer-events-none fixed inset-0 z-[70] grid place-items-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.div
              initial={{ scale: 0.3, y: 60, rotate: -4 }}
              animate={{ scale: [0.3, 1.18, 1], y: [60, -12, 0], rotate: [-4, 2, 0] }}
              exit={{ scale: 0.6, opacity: 0, y: 30 }}
              transition={{ duration: 0.55, times: [0, 0.65, 1] }}
              className="relative flex flex-col items-center rounded-[2rem] border border-white/20 bg-black/45 px-10 pb-5 pt-6 shadow-2xl backdrop-blur-md"
            >
              {['❤️', '💗', '💖'].map((heart, i) => (
                <motion.span
                  key={heart}
                  className="absolute text-2xl"
                  style={{ left: `${18 + i * 32}%`, top: -6 }}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: [0, 1, 0], y: -52 }}
                  transition={{ duration: 1.6, delay: 0.15 + i * 0.18, repeat: Infinity, repeatDelay: 0.4 }}
                >
                  {heart}
                </motion.span>
              ))}
              <CharacterView
                character={emotePop.isMe ? session.character : partnerCharacter}
                animation="idle"
                emote={emotePop.emote}
                emoteDuration={2200}
                size={210}
                label={`${emotePop.name} ${emotePop.isMe ? '(you)' : ''}`}
                glow
              />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <header className="room-topbar mb-3 flex flex-wrap items-center justify-between gap-2.5 px-2.5 py-2.5 sm:mb-4 sm:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-white/20 bg-white/10 text-lg font-bold text-white shadow-lg transition active:scale-90 md:hidden"
            aria-label="Open room menu"
            aria-expanded={menuOpen}
          >
            ☰
          </button>
          <button
            type="button"
            onClick={goHome}
            className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-lg font-black text-white shadow-lg shadow-[#ff2d55]/30 transition active:scale-95"
            style={{ background: 'linear-gradient(135deg,#ff2d55,#1d7aff 58%,#1e40af)' }}
            aria-label="Go to home dashboard"
            title="Home dashboard"
          >
            ♥
          </button>
          <div className="min-w-0">
            <p className="font-hand text-base leading-none text-[#ffd6de] sm:text-xl">our space</p>
            <h1 className="truncate font-heading text-sm font-bold sm:text-base">{roomName}</h1>
          </div>
          <span
            className={`ml-1 hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium lg:inline-flex ${
              partnerOnlineNow
                ? 'border-emerald-300/30 bg-emerald-300/10 text-emerald-100'
                : 'border-white/10 bg-white/5 text-white/50'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${partnerOnlineNow ? 'animate-pulse bg-emerald-300' : 'bg-white/30'}`} />
            {partnerOnlineNow ? `${partner?.name ?? 'Partner'} is here` : 'waiting for them'}
          </span>
          <span className="hidden sm:inline-flex">
            <PartnerMood partnerOnline={partnerOnlineNow} partnerName={partner?.name} />
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
          <PerfToggle />
          <CallPanel
            roomId={state.room?.id ?? null}
            myId={session.id}
            partnerId={partner?.id ?? null}
            partnerName={partner?.name ?? null}
            partnerOnline={partnerOnlineNow}
            music={state.music}
            musicTabOpen={activity === 'music'}
            onMusicLoad={loadMusic}
            onMusicSync={syncMusic}
            onMusicAction={emitAction}
            onMusicLyrics={saveLyrics}
            onSendRecording={(blob) => void sendAudioBlob(blob, `call-recording-${Date.now()}.webm`)}
            savedPlaylists={savedPlaylists}
            onSavedPlaylistsChange={savePlaylists}
            onInvite={() => { setChatOpen(true); setShowInvite(true); }}
          />
          <PermissionsPanel />
          <button className="btn-ghost hidden !rounded-full px-3 py-1.5 text-xs sm:inline-flex" onClick={copyInvite}>
            {copied ? '✓ copied' : 'Copy invite'}
          </button>
          <button
            className="btn-ghost hidden !rounded-full px-3 py-1.5 text-xs sm:inline-flex"
            onClick={() => setShowInvite((value) => !value)}
            aria-expanded={showInvite}
            title="Invite with a QR code, tap to connect or an NFC tag"
          >
            {showInvite ? 'Hide invite' : '📷 QR invite'}
          </button>
          <span className="hidden rounded-full border border-white/15 bg-white/10 px-2.5 py-1.5 font-mono text-[11px] tracking-[0.22em] md:inline-flex">
            {state.room?.code}
          </span>
          {secure && (
            <span
              className="hidden rounded-full border border-emerald-300/30 bg-emerald-300/10 px-2.5 py-1.5 text-[11px] text-emerald-100 md:inline-flex"
              title={`End-to-end encrypted · key fingerprint ${secure.fingerprint}`}
            >
              🔒 e2ee
            </span>
          )}
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            className="grid h-9 w-9 place-items-center rounded-full border border-white/20 bg-white/10 text-base text-white transition active:scale-90 md:hidden"
            aria-label="Open room menu"
          >
            ⋯
          </button>
        </div>
        {copyError && <p className="basis-full text-left text-xs text-[#ff9db0] sm:text-right" role="alert">{copyError}</p>}
        {showInvite && state.room && (
          <RoomInvite
            code={state.room.code}
            token={state.room.inviteToken}
            roomName={state.room.name ?? undefined}
            onClose={() => setShowInvite(false)}
          />
        )}
      </header>

      <AnimatePresence>
        {snapAlert && (
          <motion.button
            key={snapAlert.key}
            type="button"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            onClick={() => {
              setSnapAlert(null);
              gotoActivity('snap');
            }}
            className="mb-3 flex w-full items-center justify-between gap-3 rounded-2xl border border-[#1d7aff]/40 bg-gradient-to-r from-[#ff2d55]/25 to-[#1d7aff]/20 px-4 py-2.5 text-left text-sm shadow-lg backdrop-blur"
          >
            <span>
              📸 <strong>{snapAlert.senderName}</strong> sent you{' '}
              {snapAlert.kind === 'video' ? 'a video snap' : 'a snap'}!
            </span>
            <span className="shrink-0 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white">
              Open snap ↗
            </span>
          </motion.button>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {snapInviteFrom && activity !== 'snap' && (
          <motion.div
            key={`snap-invite-${snapInviteFrom}`}
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8 }}
            className="mb-3 flex w-full flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#1d7aff]/50 bg-gradient-to-r from-[#ff2d55]/30 to-[#1d7aff]/20 px-4 py-3 shadow-[0_16px_40px_-16px_rgba(255, 45, 85,0.7)] backdrop-blur"
            role="alert"
          >
            <p className="text-sm font-medium text-white">
              <motion.span
                className="mr-1.5 inline-block"
                animate={{ rotate: [0, -10, 10, 0] }}
                transition={{ duration: 1.6, repeat: Infinity }}
                aria-hidden="true"
              >
                📸
              </motion.span>
              <strong>{partner?.name ?? 'Your partner'}</strong> wants to <strong>Snap together</strong> live!
            </p>
            <span className="flex gap-2">
              <button
                type="button"
                className="btn-primary px-4 py-1.5 text-xs"
                onClick={() => {
                  gotoActivity('snap');
                  setSnapJoinKey((key) => key + 1);
                }}
              >
                Join live snap 💖
              </button>
              <button
                type="button"
                className="btn-ghost px-3 py-1.5 text-xs"
                onClick={() => {
                  setSnapInviteFrom(null);
                  setPendingSnapOffer(null);
                  getSocket().emit(Events.SNAP_SIGNAL, {
                    roomId: roomIdRef.current,
                    toUserId: snapInviteFrom,
                    signal: { type: 'decline' },
                  });
                }}
              >
                Later
              </button>
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {stealthSeconds !== null && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="mb-3 flex w-full flex-wrap items-center justify-between gap-2 rounded-2xl border border-dashed border-violet-300/50 bg-[#1a1033]/90 px-4 py-3 shadow-lg backdrop-blur"
            role="status"
          >
            <p className="text-sm text-violet-100">
              🥷 <strong>Sneaking…</strong> invisible to {partner?.name ?? 'your partner'} for{' '}
              <strong>{stealthSeconds}s</strong> — peek at their stage and tabs, look don&apos;t touch 💘
            </p>
            <button type="button" className="btn-primary px-3.5 py-1.5 text-xs" onClick={revealStealth}>
              Reveal now 💘
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Quick love dock — always one tap away (hidden over the chat drawer) */}
      {!chatOpen && !menuOpen && narrow && (
        <div className="quick-love-dock fixed bottom-[max(0.9rem,env(safe-area-inset-bottom))] right-4 z-40 flex flex-col items-center gap-2">
          <AnimatePresence>
            {loveBursts.map((burst) => (
              <span key={burst.id} className="pointer-events-none absolute bottom-28 right-2" aria-hidden="true">
                {burst.hearts.map((heart, index) => (
                  <motion.span
                    key={index}
                    initial={{ opacity: 0, y: 0, x: 0, scale: 0.6 }}
                    animate={{ opacity: [0, 1, 0], y: -150, x: heart.spread, scale: 1.15 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 1.7, delay: heart.delay, ease: 'easeOut' }}
                    style={{ position: 'absolute', fontSize: heart.size }}
                  >
                    {heart.glyph}
                  </motion.span>
                ))}
              </span>
            ))}
          </AnimatePresence>
          <motion.button
            type="button"
            whileTap={{ scale: 0.88 }}
            onClick={sendLove}
            aria-label="Send love to your partner"
            title="Send love — hearts fly to your partner"
            className="glass grid h-13 w-13 place-items-center rounded-full text-[22px] shadow-[0_14px_36px_-10px_rgba(255, 45, 85,0.7)]"
            style={{ width: 52, height: 52 }}
          >
            💌
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.88, rotate: 12 }}
            onClick={surpriseMe}
            aria-label="Surprise me — jump somewhere new together"
            title="Surprise me — a random corner of your world"
            className="glass grid h-13 w-13 place-items-center rounded-full text-[22px] shadow-[0_14px_36px_-12px_rgba(0,0,0,0.8)]"
            style={{ width: 52, height: 52 }}
          >
            🎲
          </motion.button>
        </div>
      )}

      {narrow && panelView ? (
        <div className="mx-auto w-full max-w-4xl">
          <div className="mb-2.5 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setPanelView(false);
                setHomeOpen(true);
                window.scrollTo({ top: 0 });
              }}
              className="flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur transition active:scale-95"
            >
              <span aria-hidden="true">‹</span> Home
            </button>
            <div className="flex min-w-0 items-center gap-2 text-right">
              <span
                className="grid h-9 w-9 shrink-0 place-items-center rounded-2xl text-lg"
                style={{ background: `linear-gradient(135deg, ${currentMeta.tint}, #1d7aff)` }}
                aria-hidden="true"
              >
                {currentMeta.emoji}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-white">{currentMeta.label}</p>
                <p className="truncate text-[11px] text-white/50">
                  {partnerHere ? 'you are both in here ♥' : currentMeta.sub}
                </p>
              </div>
            </div>
          </div>
          <GlassPanel padded className="min-h-[calc(100dvh-270px)] !rounded-[26px]" id="activity-panel">
            <motion.div key={activity} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }}>
              {panelContent}
            </motion.div>
          </GlassPanel>
        </div>
      ) : narrow ? (
        <div className="mx-auto w-full max-w-4xl">
          <RoomDashboard
            roomName={roomName}
            roomCode={state.room?.code ?? roomCode}
            partnerName={partnerName}
            partnerOnline={partnerOnlineNow}
            partnerTyping={partnerTyping}
            partnerActivity={partnerActivitySafe}
            tabs={roomTabs}
            lastActivity={lastActivity}
            onOpen={gotoActivity}
            onOpenChat={openChatFromShell}
            chatUnread={chatUnread}
            onInvite={() => setShowInvite(true)}
            onCopyInvite={copyInvite}
            copied={copied}
            onSurprise={surpriseMe}
            secureFingerprint={secure?.fingerprint ?? null}
            messageCount={state.messages.length}
          />
        </div>
      ) : (
        <div className="room-layout has-dock">
          <RoomSidebar
            roomName={roomName}
            roomCode={state.room?.code ?? roomCode}
            partnerName={partnerName}
            partnerOnline={partnerOnlineNow}
            tabs={roomTabs}
            active={activity}
            homeOpen={homeOpen}
            onHome={goHome}
            onOpen={gotoActivity}
            onOpenChat={openChatFromShell}
            chatUnread={chatUnread}
            onMenu={() => setMenuOpen(true)}
          />
          <div className="min-w-0 space-y-4">
            {homeOpen ? (
              <RoomDashboard
                roomName={roomName}
                roomCode={state.room?.code ?? roomCode}
                partnerName={partnerName}
                partnerOnline={partnerOnlineNow}
                partnerTyping={partnerTyping}
                partnerActivity={partnerActivitySafe}
                tabs={roomTabs}
                lastActivity={lastActivity}
                onOpen={gotoActivity}
                onOpenChat={openChatFromShell}
                chatUnread={chatUnread}
                onInvite={() => setShowInvite(true)}
                onCopyInvite={copyInvite}
                copied={copied}
                onSurprise={surpriseMe}
                secureFingerprint={secure?.fingerprint ?? null}
                messageCount={state.messages.length}
              />
            ) : (
              <>
                <CharacterStage
                  me={session.character}
                  partner={partnerCharacter}
                  partnerOnline={partnerOnlineNow}
                  partnerTyping={partnerTyping}
                  myUpdate={animations[session.id] ?? null}
                  partnerUpdate={partner ? animations[partner.id] ?? null : null}
                  onCuddle={() => emitAction('CUDDLE')}
                  onEmote={emitEmote}
                  partnerLiveWeights={partnerLive}
                  onLiveFaceWeights={(weights) => {
                    const now = Date.now();
                    if (now - lastLiveSentRef.current < 120 || !roomIdRef.current) return;
                    lastLiveSentRef.current = now;
                    getSocket().emit(Events.LIVE_FACE, {
                      roomId: roomIdRef.current,
                      weights: { jaw: weights.jaw, smile: weights.smile, blink: weights.blink, brow: weights.brow, rotX: weights.rotX, rotY: weights.rotY },
                    });
                  }}
                />

                <div className="scroll-thin min-w-0 overflow-x-auto pb-1 md:hidden">
                  <ActivityBar active={activity} partnerActivity={partnerActivity} onChange={gotoActivity} />
                </div>

                <GlassPanel padded className="min-h-[440px] scroll-mt-24 !rounded-[26px]" id="activity-panel">
                  <motion.div key={activity} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }}>
                    {panelContent}
                  </motion.div>
                </GlassPanel>
              </>
            )}
          </div>

          <aside id="chat-dock" className="hidden min-w-0 md:block">
            <div className="space-y-3 md:sticky md:top-4">
              <div className="h-[min(640px,calc(100dvh-16rem))] min-h-[440px] overflow-hidden rounded-3xl">
                {renderChat('dock')}
              </div>
              <div className="min-h-[220px] overflow-hidden">
                <TimelinePanel entries={state.timeline} />
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Phone bottom navigation - Movie | Anime | CUDDLE | Games | Music | More */}
      <nav className="bottom-nav" aria-label="Primary navigation">
        <button
          type="button"
          onClick={() => gotoActivity('movie')}
          className={`bottom-nav-item ${narrow && panelView && activity === 'movie' && !chatOpen ? 'active' : ''}`}
          aria-current={narrow && panelView && activity === 'movie' && !chatOpen ? 'page' : undefined}
        >
          <span className="bn-icon" aria-hidden="true">🎬</span> Movie
        </button>
        <button
          type="button"
          onClick={() => gotoActivity('anime')}
          className={`bottom-nav-item ${narrow && panelView && activity === 'anime' && !chatOpen ? 'active' : ''}`}
          aria-current={narrow && panelView && activity === 'anime' && !chatOpen ? 'page' : undefined}
        >
          <span className="bn-icon" aria-hidden="true">🌸</span> Anime
        </button>
        <button
          type="button"
          onClick={openChatFromShell}
          className="bottom-nav-item primary"
          aria-label="Couple"
        >
          <span className="bn-icon" aria-hidden="true">💞</span> CUDDLE
        </button>
        <button
          type="button"
          onClick={() => gotoActivity('games')}
          className={`bottom-nav-item ${narrow && panelView && activity === 'games' && !chatOpen ? 'active' : ''}`}
          aria-current={narrow && panelView && activity === 'games' && !chatOpen ? 'page' : undefined}
        >
          <span className="bn-icon" aria-hidden="true">🎮</span> Games
        </button>
        <button
          type="button"
          onClick={() => gotoActivity('music')}
          className={`bottom-nav-item ${narrow && panelView && activity === 'music' && !chatOpen ? 'active' : ''}`}
          aria-current={narrow && panelView && activity === 'music' && !chatOpen ? 'page' : undefined}
        >
          <span className="bn-icon" aria-hidden="true">🎵</span> Music
        </button>
        <button
          type="button"
          onClick={() => setMoreTabsOpen(true)}
          className="bottom-nav-item"
          aria-label="More room options"
        >
          <span className="bn-icon" aria-hidden="true">?</span> More
        </button>
      </nav>
      {/* More Tabs Menu */}
      <MoreTabs open={moreTabsOpen} onClose={() => setMoreTabsOpen(false)} onSelect={(id) => gotoActivity(id as ActivityType)} />

      {/* Mobile chat: full-screen drawer */}
      {chatOpen && (
        <div
          className="chat-drawer fixed inset-x-0 z-50 flex flex-col bg-[#051a3b]/95 backdrop-blur-md md:hidden"
          style={{
            top: 'var(--luminova-viewport-top, 0px)',
            height: 'var(--luminova-viewport-height, 100dvh)',
          }}
        >
          <div className="chat-viewport min-h-0 flex-1">{renderChat('drawer')}</div>
        </div>
      )}

      {/* Hamburger sheet: room, invite, key, notifications and every tab */}
      <RoomMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        roomName={roomName}
        roomCode={state.room?.code ?? roomCode}
        partnerName={partnerName}
        partnerOnline={partnerOnlineNow}
        tabs={roomTabs}
        active={activity}
        homeOpen={homeOpen}
        onHome={goHome}
        onOpen={gotoActivity}
        onOpenChat={openChatFromShell}
        chatUnread={chatUnread}
        onInvite={() => {
          setMenuOpen(false);
          setShowInvite(true);
        }}
        onCopyInvite={copyInvite}
        copied={copied}
        secureFingerprint={secure?.fingerprint ?? null}
        notifySlot={<PushSetup userId={session.id} />}
      />
    </main>
  );
}