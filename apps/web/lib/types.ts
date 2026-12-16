import type {
  ChatMessage,
  TimelineEntry,
  MovieSyncState,
  MusicState,
  DrawingStroke,
  WorldState,
  GameState,
  User,
  Character,
  Presence,
  MovieQueueItem,
  WaveState,
  AnimationType,
  EmoteType,
  ParticleType,
  SfxId,
} from '@luminova/types';

export interface RoomState {
  room: {
    id: string;
    code: string;
    inviteToken: string;
    name: string;
    createdAt: number;
    members: string[];
    activity: string;
    season: string;
    queue?: MovieQueueItem[];
  } | null;
  messages: ChatMessage[];
  queue: MovieQueueItem[];
  timeline: TimelineEntry[];
  movie: MovieSyncState | null;
  music: MusicState | null;
  drawing: DrawingStroke[];
  world: WorldState | null;
  game: GameState | null;
  waves: WaveState[];
  members: User[];
}

export interface CharacterUpdate {
  userId: string;
  userName: string;
  event: {
    animation: AnimationType;
    expression: {
      animation: AnimationType;
      particles: ParticleType | null;
      sfx: SfxId | null;
      durationMs: number;
      intensity: number;
    };
    priority: number;
    startedAt: number;
    durationMs: number;
  };
  particles: {
    type: ParticleType;
    count: number;
    durationMs: number;
    palette: string[];
    shape: string;
  } | null;
  world: {
    tint: string | null;
    effect: string | null;
    durationMs: number;
  };
  timelineType: string;
  emote?: EmoteType | null;
  entry: TimelineEntry;
}

export interface Member {
  id: string;
  name: string;
  character: Character;
  mood?: string;
  loveLanguage?: string;
}

export interface PresenceUpdate extends Presence {
  userId: string;
}

export interface SocketError {
  ok: false;
  error: string;
}

export interface SocketSuccess<T = unknown> {
  ok: true;
  data?: T;
}
