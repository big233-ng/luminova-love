/** Shared domain types across web, mobile, and realtime services. */

export type ActivityType =
  | 'movie'
  | 'anime'
  | 'games'
  | 'chat'
  | 'world'
  | 'characters'
  | 'music'
  | 'drawing'
  | 'snap'
  | 'waves'
  | 'browse'
  | 'studio'
  | 'dates'
  | 'chats'
  | 'snaps'
  | 'status';

export type Mood =
  | 'happy' | 'sad' | 'stressed' | 'excited'
  | 'tired' | 'romantic' | 'playful' | 'neutral';

export type LoveLanguage =
  | 'words_of_affirmation' | 'quality_time' | 'acts_of_service'
  | 'physical_touch' | 'gifts';

export type StylePackId = 'cute' | 'calm' | 'playful';
export type SeasonId = 'winter' | 'spring' | 'summer' | 'autumn';

export type MediaType =
  | 'movie'
  | 'anime'
  | 'series'
  | 'episode'
  | 'trailer'
  | 'live'
  | 'short';

export type MediaCategory =
  | 'action'
  | 'adventure'
  | 'animation'
  | 'comedy'
  | 'crime'
  | 'documentary'
  | 'drama'
  | 'family'
  | 'fantasy'
  | 'historical'
  | 'horror'
  | 'isekai'
  | 'kids'
  | 'mecha'
  | 'mystery'
  | 'romance'
  | 'sci-fi'
  | 'seinen'
  | 'shonen'
  | 'shojo'
  | 'slice-of-life'
  | 'sports'
  | 'supernatural'
  | 'thriller'
  | 'other';

export const MEDIA_TYPES: readonly MediaType[] = [
  'movie', 'anime', 'series', 'episode', 'trailer', 'live', 'short',
] as const;

export const MEDIA_CATEGORIES: readonly MediaCategory[] = [
  'action', 'adventure', 'animation', 'comedy', 'crime', 'documentary',
  'drama', 'family', 'fantasy', 'historical', 'horror', 'isekai', 'kids',
  'mecha', 'mystery', 'romance', 'sci-fi', 'seinen', 'shonen', 'shojo',
  'slice-of-life', 'sports', 'supernatural', 'thriller', 'other',
] as const;

/** Explicit actions — never inferred emotions. */
export type InteractionAction =
  | 'CUDDLE' | 'TAP' | 'FAST_TAP' | 'LONG_PRESS' | 'HOLD'
  | 'SWIPE' | 'SCROLL' | 'DRAG' | 'PINCH' | 'ZOOM'
  | 'TEXTING' | 'FAST_TYPING' | 'PAUSE' | 'DELETE'
  | 'HEART_EMOJI' | 'LAUGH_EMOJI' | 'SHY_EMOJI'
  | 'STICKER' | 'MUSIC_PLAY' | 'SLEEP_MODE'
  | 'TRAVEL_UPDATE' | 'WORLD_DECORATE' | 'GAME_ACTION'
  | 'INVESTING' | 'SHY_STICKER' | 'IDLE';

export type AnimationType =
  | 'idle' | 'idle_breathe' | 'idle_sway'
  | 'jump' | 'spin' | 'glow' | 'hold_glow' | 'hold_pulse'
  | 'heartbeat_pulse' | 'breath_bloom'
  | 'dance' | 'sleep_curl' | 'wave_goodbye' | 'stretch'
  | 'paint' | 'peek' | 'shrink_bounce' | 'grow_pop'
  | 'drag_wiggle' | 'scroll_float' | 'tap_pop' | 'tap_spark'
  | 'tap_shiver' | 'tap_soft' | 'typing_wiggle' | 'typing_hyper'
  | 'typing_pause_dotdotdot' | 'erase_scribble' | 'rewrite_loop'
  | 'shy_blush' | 'shy_peek' | 'heart_pop' | 'heart_bloom'
  | 'giggle_bounce' | 'laugh_shake' | 'focus_glow' | 'focus_zoom_in'
  | 'thinking_dotdotdot' | 'thinking_cloud'
  | 'hesitate_wiggle' | 'hesitate_peek' | 'beat_bounce'
  | 'cuddle_snug' | 'cuddle_nuzzle';

export type EmoteType =
  | 'laugh' | 'cry' | 'kiss' | 'blush' | 'sleep' | 'wave' | 'dance' | 'surprise'
  | 'hug' | 'wink' | 'love' | 'angry' | 'think' | 'celebrate' | 'flirt' | 'smug' | 'excited'
  | 'dab' | 'shy' | 'pout' | 'cheer';

export type BodyShape = 'chibi' | 'classic' | 'tall';

export type ParticleType =
  | 'blush_dust' | 'heart_sparkles' | 'giggle_bubbles'
  | 'focus_rays' | 'typing_spark' | 'erase_dust' | 'tap_spark'
  | 'soft_glow' | 'snow' | 'petal' | 'sun' | 'leaf' | 'sparkles';

export type SfxId =
  | 'tap-pop' | 'heart-bloom' | 'giggle-bubble'
  | 'shy-peek' | 'scroll-whoosh' | 'sparkle-ting' | 'idle-breathe';

export type Presentation = 'feminine' | 'masculine' | 'neutral';
export type FaceShape = 'round' | 'oval' | 'heart' | 'square';
export type AccessoryId = 'none' | 'glasses' | 'bow' | 'flower' | 'headphones' | 'cap' | 'tie' | 'pacifier'
  | 'earrings' | 'sunglasses' | 'beanie' | 'crown' | 'scarf'
  | 'beret' | 'bandana' | 'halo' | 'star-clip' | 'monocle' | 'horns';
export type BrowStyle = 'soft' | 'bold' | 'arched' | 'straight';
export type LashStyle = 'natural' | 'glam' | 'none' | 'cat';
export type EyeStyle = 'round' | 'almond' | 'cat' | 'sleepy' | 'wide';
export type EyeSize = 'small' | 'medium' | 'large';
export type LipStyle = 'natural' | 'soft' | 'full' | 'gloss' | 'heart' | 'smirk';
export type BlushStyle = 'soft' | 'none' | 'sunburn' | 'stripes' | 'hearts';
export type NoseStyle = 'button' | 'soft' | 'straight' | 'tiny';
export type FacialHair = 'none' | 'stubble' | 'mustache' | 'goatee' | 'beard';
export type OutfitPattern = 'plain' | 'stripes' | 'hearts' | 'stars' | 'plaid' | 'dots' | 'gradient';
export type PersonalityId = 'sunny' | 'shy' | 'sassy' | 'dreamy' | 'calm';

export interface Character {
  id: string;
  userId: string;
  name: string;
  skinTone: string;
  /** Legacy slug ('wave' | 'bun' | 'curly') or one of the hair presets. */
  hairStyle: string;
  outfit: string;
  stylePack: StylePackId;
  accent: string;
  /** Optional presentation preset; defaults to 'neutral'. */
  presentation?: Presentation;
  hairColor?: string;
  eyeColor?: string;
  faceShape?: FaceShape;
  accessory?: AccessoryId;
  outfitColor?: string;
  personality?: PersonalityId;
  bodyShape?: BodyShape;
  shoeColor?: string;
  /** Extra face details for both masc and fem looks. */
  freckles?: boolean;
  beautyMark?: boolean;
  browStyle?: BrowStyle;
  lashStyle?: LashStyle;
  eyeStyle?: EyeStyle;
  eyeSize?: EyeSize;
  lipStyle?: LipStyle;
  lipColor?: string;
  blushStyle?: BlushStyle;
  blushColor?: string;
  noseStyle?: NoseStyle;
  facialHair?: FacialHair;
  outfitPattern?: OutfitPattern;
}

export interface AnimatedCharacter extends Character {
  animation: AnimationType;
  intensity: number;
  particles: ParticleType | null;
  sfx: SfxId | null;
}

export interface User {
  id: string;
  name: string;
  character: Character;
  mood?: Mood;
  loveLanguage?: LoveLanguage;
}

/** A title waiting in the couple's shared watch queue. */
export interface MovieQueueItem {
  id: string;
  url: string;
  title: string;
  mediaType: MediaType;
  category: MediaCategory;
  addedBy: string;
  addedAt: number;
}

export interface Room {
  id: string;
  code: string;
  inviteToken: string;
  name: string;
  createdAt: number;
  members: string[];
  activity: ActivityType;
  mediaUrl?: string;
  season: SeasonId;
  /** Shared "watch next" list, newest last. */
  queue?: MovieQueueItem[];
}

export type ChatKind = 'text' | 'sticker' | 'gif' | 'image' | 'video' | 'audio' | 'system';

export interface ChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  text: string;
  kind: ChatKind;
  createdAt: number;
  reactions: Record<string, number>;
  /** Id of the message this one quotes, if any. */
  replyToId?: string | null;
  /** Set when the sender deleted the message; text is blanked and clients show a tombstone. */
  deletedAt?: number | null;
  /** Set when the sender edited the text after sending. */
  editedAt?: number | null;
}

export interface Presence {
  userId: string;
  online: boolean;
  typing: boolean;
  lastSeen: number;
}

/** Where a saved title came from when the couple imports their other apps. */
export type ShelfSource =
  | 'youtube'
  | 'youtube-music'
  | 'spotify'
  | 'moviebox'
  | 'netflix'
  | 'archive'
  | 'soundcloud'
  | 'link';

export type ShelfKind = 'video' | 'music' | 'link';
export type ShelfStatus = 'wanted' | 'watching' | 'finished';

/**
 * A title/song imported from another app (YouTube & YT Music history,
 * Spotify, MovieBox, Netflix, pasted links) and kept in the couple's
 * shared DB-backed shelf so both partners can continue it together.
 */
export interface MediaShelfEntry {
  id: string;
  roomId: string;
  addedBy: string;
  addedByName: string;
  source: ShelfSource;
  kind: ShelfKind;
  title: string;
  url: string;
  note: string;
  status: ShelfStatus;
  /** 0..1 watched/listened fraction. */
  progress: number;
  positionSec: number;
  durationSec: number;
  createdAt: number;
  updatedAt: number;
}

export interface MovieSyncState {
  roomId: string;
  url: string;
  playing: boolean;
  time: number;
  updatedAt: number;
  updatedBy: string;
  mediaType: MediaType;
  category: MediaCategory;
  title: string;
}

export interface GameState {
  roomId: string;
  game: string;
  state: Record<string, unknown>;
  updatedAt: number;
}

export interface WorldState {
  roomId: string;
  season: SeasonId;
  tint: string;
  weather: string;
  decoration: Record<string, string>;
  updatedAt: number;
}

export interface TimelineEntry {
  id: string;
  roomId: string;
  type: string;
  label: string;
  animation?: AnimationType;
  particles?: ParticleType;
  createdAt: number;
}

export interface DrawingPoint {
  x: number;
  y: number;
}

export interface DrawingStroke {
  id: string;
  roomId: string;
  userId: string;
  userName: string;
  color: string;
  width: number;
  points: DrawingPoint[];
  createdAt: number;
}

/** One entry in the couple's shared, auto-advancing music queue. */
export interface MusicQueueItem {
  id: string;
  title: string;
  artist: string;
  cover?: string;
  /** Preview URL or resolved playback URL (kept so either partner can replay). */
  preview: string;
  duration?: number;
  full?: boolean;
  youtubeId?: string;
  /** Playback kind resolved for this item (defaults to the active track kind). */
  kind?: MusicState['kind'];
}

/** Whether the shared music queue repeats after the last track. */
export type MusicRepeatMode = 'off' | 'all' | 'one';

export interface MusicState {
  roomId: string;
  url: string;
  kind: 'audio' | 'youtube' | 'soundcloud' | 'spotify';
  playing: boolean;
  time: number;
  updatedAt: number;
  updatedBy: string;
  /** Shared playlist built from the shelf/search list the first song came from. */
  queue?: MusicQueueItem[];
  /** Index into `queue` for the active track (-1 when playing a manual link). */
  queueIndex?: number;
  /** Whether the queue advances when a track ends. */
  autoplay?: boolean;
  /** Repeat behaviour at track/queue end (shared, like autoplay). */
  repeat?: MusicRepeatMode;
  /** Lyrics the couple is writing together (shared, not persisted to the DB). */
  lyrics?: string;
}

export interface WatchInvitePayload {
  roomCode: string;
  url: string;
  deepLink: string;
  message: string;
  mode: 'embed' | 'external';
}

export interface PushSubscriptionRecord {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  kind: 'web' | 'mobile';
  userId?: string;
}

export interface AiResponseRecord {
  id: string;
  roomId: string;
  userId: string;
  prompt: string;
  response: Record<string, unknown>;
  model: string;
  provider: string;
  createdAt: number;
}

export interface BillingCheckoutRecord {
  id: string;
  sessionId: string;
  roomId: string;
  userId: string;
  priceId: string;
  url: string;
  status: 'pending' | 'complete' | 'expired' | 'cancelled';
  createdAt: number;
}

/** Biometrics are optional and must come from a real device sensor. Never fabricated. */
export interface BiometricSample {
  userId: string;
  kind: 'heartbeat' | 'breathing';
  value: number;
  unit: 'bpm' | 'brpm';
  source: 'healthkit' | 'googlefit' | 'camera-ppg' | 'microphone' | 'accelerometer';
  sampledAt: number;
}

export * from './waves';
