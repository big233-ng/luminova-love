'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { ChatMessage, EmoteType, InteractionAction, MusicState } from '@luminova/types';
import { InteractionTracker } from '@luminova/engines';
import { fonts } from '@luminova/tokens';
import { classifyMood, moodToAction, moodToEmote } from '@/lib/chat-mood';
import { EmojiPicker } from './chat/EmojiPicker';
import { StickerPicker } from './chat/StickerPicker';
import { GifPicker, isGifUrl } from './chat/GifPicker';
import { resolveSticker } from './chat/stickers';
import { SecureMedia } from './SecureMedia';
import { uploadMedia, type UploadAuth } from '@/lib/upload-client';
import { isEncryptedMediaUrl } from '@/lib/e2ee';
import { getSnapFilter } from '@/lib/snap-filters';
import { openPermissionsPanel } from './PermissionsPanel';

/** Kinds a user can actually send (system messages are server-only). */
export type SendableKind = 'text' | 'sticker' | 'gif' | 'image' | 'video' | 'audio';

export interface ChatPartner {
  id: string;
  name: string;
  accent?: string;
  online?: boolean;
}

interface ChatPanelProps {
  messages: ChatMessage[];
  myId: string;
  typing: boolean;
  onSend: (text: string, kind: SendableKind, replyToId?: string | null) => void;
  /** Play a shared song in the synced music room (both partners hear it). */
  onListenTogether?: (url: string, kind: MusicState['kind'], title: string, artist: string) => void;
  /** Watch a shared video in the synced movie player. */
  onWatchTogether?: (url: string, title: string) => void;
  /** Open the room invite sheet from the chat menu. */
  onInvite?: () => void;
  onTyping: (typing: boolean) => void;
  onAction: (action: InteractionAction) => void;
  onEmote?: (emote: EmoteType) => void;
  onReact: (messageId: string, emoji: string) => void;
  onDelete?: (messageId: string) => void;
  onEdit?: (messageId: string, text: string) => void;
  /** Id of the last message the partner has seen (read receipts). */
  partnerSeenId?: string | null;
  partner?: ChatPartner | null;
  /** Renders a close button and full-height drawer styling (mobile). */
  onClose?: () => void;
  className?: string;
  /** Room E2EE key used to decrypt private media (photos, voice notes, snaps). */
  mediaKey?: CryptoKey | null;
  /** Room membership proof for authenticated uploads. */
  uploadAuth?: UploadAuth | null;
}

type PickerTab = 'emoji' | 'stickers' | 'gifs';
type Row = {
  message: ChatMessage;
  mine: boolean;
  groupStart: boolean;
  groupEnd: boolean;
  dayStart: boolean;
};

const QUICK_REACTIONS = ['❤️', '😂', '🥺', '😍', '🔥'];

const IMAGE_URL_RE = /^https?:\/\/\S+\.(png|jpe?g|webp|gif|avif)(\?\S*)?$/i;
const LINK_RE = /(https?:\/\/[^\s<>"']+)/gi;

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function dayLabel(timestamp: number): string {
  const date = new Date(timestamp);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (sameDay(date, today)) return 'Today';
  if (sameDay(date, yesterday)) return 'Yesterday';
  return date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

function isSameDay(a: number, b: number): boolean {
  const x = new Date(a);
  const y = new Date(b);
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
}

/** Splits text into plain segments and clickable links. */
function linkify(text: string): Array<string | { href: string }> {
  const parts: Array<string | { href: string }> = [];
  let last = 0;
  for (const match of text.matchAll(LINK_RE)) {
    const index = match.index ?? 0;
    if (index > last) parts.push(text.slice(last, index));
    parts.push({ href: match[0] });
    last = index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function groupRows(messages: ChatMessage[], myId: string): Row[] {
  const rows: Row[] = [];
  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index];
    const mine = message.senderId === myId;
    const prev = rows[rows.length - 1];
    const next = messages[index + 1];
    const groupedWithPrev =
      prev &&
      prev.message.senderId === message.senderId &&
      !prev.dayStart &&
      isSameDay(prev.message.createdAt, message.createdAt) &&
      message.createdAt - prev.message.createdAt < 5 * 60_000 &&
      prev.message.kind !== 'system' &&
      message.kind !== 'system';
    const groupedWithNext =
      next &&
      next.senderId === message.senderId &&
      isSameDay(next.createdAt, message.createdAt) &&
      next.createdAt - message.createdAt < 5 * 60_000 &&
      next.kind !== 'system' &&
      message.kind !== 'system';
    const dayStart = !prev || !isSameDay(prev.message.createdAt, message.createdAt);
    rows.push({
      message,
      mine,
      groupStart: !groupedWithPrev,
      groupEnd: !groupedWithNext,
      dayStart,
    });
  }
  return rows;
}

function snapFilterBadge(url: string): string | null {
  if (!url.includes('f=')) return null;
  try {
    const id = new URL(url, 'https://local.invalid').searchParams.get('f');
    if (!id || id === 'none') return null;
    const filter = getSnapFilter(id);
    return filter.id === 'none' ? null : `${filter.emoji} ${filter.label}`;
  } catch {
    return null;
  }
}

/**
 * Shared-song messages: a text message carrying this marker renders as a
 * song card with Listen/Watch together buttons, so either partner can start
 * the exact same playback synced in the music/movie rooms. The URL points at
 * the full song on its own service (YouTube etc.) — no audio files are copied.
 */
const SONG_MARKER = '🎵SONGJSON:';

export interface SongShare {
  url: string;
  kind: 'youtube' | 'audio';
  title: string;
  artist: string;
}

function parseSongShare(text: string): SongShare | null {
  if (!text.startsWith(SONG_MARKER)) return null;
  try {
    const parsed = JSON.parse(text.slice(SONG_MARKER.length)) as Partial<SongShare>;
    if (typeof parsed.url !== 'string' || !parsed.url) return null;
    return {
      url: parsed.url,
      kind: parsed.kind === 'audio' ? 'audio' : 'youtube',
      title: typeof parsed.title === 'string' && parsed.title ? parsed.title : 'Shared song',
      artist: typeof parsed.artist === 'string' && parsed.artist ? parsed.artist : 'Unknown artist',
    };
  } catch {
    return null;
  }
}

type SongSearchTrack = {
  id: number;
  title: string;
  artist: { name: string };
  album: { title: string; cover_medium?: string };
  preview: string;
  duration: number;
  kind?: string;
  youtubeId?: string;
};

export function ChatPanel({
  messages,
  myId,
  typing,
  onSend,
  onTyping,
  onAction,
  onEmote,
  onReact,
  onDelete,
  onEdit,
  onListenTogether,
  onWatchTogether,
  onInvite,
  partnerSeenId,
  partner,
  onClose,
  className = '',
  mediaKey = null,
  uploadAuth = null,
}: ChatPanelProps) {
  const [draft, setDraft] = useState('');
  const [tracker] = useState(() => new InteractionTracker());
  const [picker, setPicker] = useState<PickerTab | null>(null);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [burst, setBurst] = useState<{ id: string; key: number } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [chatError, setChatError] = useState('');
  const [atBottom, setAtBottom] = useState(true);
  const [newCount, setNewCount] = useState(0);
  const [isTouch, setIsTouch] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [chatMenuOpen, setChatMenuOpen] = useState(false);
  const [mediaOnly, setMediaOnly] = useState(false);
  const [muted, setMuted] = useState(false);
  const [chatTheme, setChatTheme] = useState<'ocean' | 'ember' | 'royal'>('ocean');
  const [disappearingHint, setDisappearingHint] = useState(false);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [viewOnceId, setViewOnceId] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ src: string; kind: 'image' | 'gif' } | null>(null);
  const [songOpen, setSongOpen] = useState(false);
  const [songQuery, setSongQuery] = useState('');
  const [songResults, setSongResults] = useState<SongSearchTrack[]>([]);
  const [songLoading, setSongLoading] = useState(false);
  const [songError, setSongError] = useState('');
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const typingSent = useRef(false);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const detachRef = useRef<(() => void) | null>(null);
  const lastTap = useRef<{ id: string; at: number }>({ id: '', at: 0 });
  const longPress = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stickRef = useRef(true);
  const lastCountRef = useRef(0);
  const rafRef = useRef(0);
  const settleTimersRef = useRef<number[]>([]);
  const forcePinRef = useRef(false);

  const byId = useMemo(() => new Map(messages.map((message) => [message.id, message])), [messages]);
  const rows = useMemo(() => groupRows(messages, myId), [messages, myId]);
  const roomId = messages[0]?.roomId ?? '';
  const searchTerm = search.trim().toLowerCase();
  const shownRows = useMemo(() => {
    let next = rows;
    if (searchTerm) next = next.filter((row) => row.message.text.toLowerCase().includes(searchTerm));
    if (mediaOnly) {
      next = next.filter((row) => {
        const m = row.message;
        if (m.kind === 'image' || m.kind === 'gif' || m.kind === 'video' || m.kind === 'audio') return true;
        return m.kind === 'text' && (/(https?:\/\/[^\s<>"']+)/i.test(m.text) || parseSongShare(m.text) !== null);
      });
    }
    return next;
  }, [mediaOnly, rows, searchTerm]);

  // ---------------------------------------------------------- auto-scroll --
  // Only ever move the message list itself. Calling scrollIntoView() here used
  // to scroll the page / mobile drawer ancestors and fight the list, which made
  // the chat jump upward and hide the newest message on Android.
  const pinToLatest = useCallback((smooth = false) => {
    const list = listRef.current;
    if (!list) return;
    stickRef.current = true;
    const apply = () => {
      if (!listRef.current) return;
      if (smooth) {
        try {
          list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' });
        } catch {
          list.scrollTop = list.scrollHeight;
        }
      } else {
        list.scrollTop = list.scrollHeight;
      }
    };
    apply();
    window.cancelAnimationFrame(rafRef.current);
    rafRef.current = window.requestAnimationFrame(() => {
      apply();
      rafRef.current = window.requestAnimationFrame(apply);
    });
    // The keyboard, composer growth and image decoding can all change the
    // viewport a few frames after a send — settle once more for each case.
    const timer = window.setTimeout(apply, 140);
    const timer2 = window.setTimeout(apply, 380);
    settleTimersRef.current.push(timer, timer2);
    if (settleTimersRef.current.length > 10) {
      settleTimersRef.current.splice(0, settleTimersRef.current.length - 10).forEach((id) => window.clearTimeout(id));
    }
    setAtBottom(true);
    setNewCount(0);
  }, []);

  const isNearLatest = useCallback((list: HTMLDivElement | null) => {
    if (!list) return true;
    return list.scrollHeight - list.scrollTop - list.clientHeight <= 88;
  }, []);

  // Pinned message: kept per room on this device (no server round-trip).
  useEffect(() => {
    if (!roomId) return;
    try {
      setPinnedId(window.localStorage.getItem(`luminova.pin.${roomId}`));
    } catch {
      setPinnedId(null);
    }
  }, [roomId]);

  const setPinned = useCallback(
    (messageId: string | null) => {
      setPinnedId(messageId);
      if (!roomId) return;
      try {
        if (messageId) window.localStorage.setItem(`luminova.pin.${roomId}`, messageId);
        else window.localStorage.removeItem(`luminova.pin.${roomId}`);
      } catch {
        /* storage blocked */
      }
    },
    [roomId],
  );

  const pinnedMessage = pinnedId ? byId.get(pinnedId) : null;

  const jumpTo = useCallback((messageId: string) => {
    const list = listRef.current;
    const element = document.getElementById(`chat-msg-${messageId}`);
    if (!list || !element || !list.contains(element)) return;
    // Scroll only the message list — never the window or drawer ancestors.
    const targetTop = Math.max(0, element.offsetTop - list.clientHeight / 2 + element.offsetHeight / 2);
    try {
      list.scrollTo({ top: targetTop, behavior: 'smooth' });
    } catch {
      list.scrollTop = targetTop;
    }
    stickRef.current = false;
    setAtBottom(false);
    element.animate?.(
      [
        { boxShadow: '0 0 0 2px rgba(29, 122, 255, 0.95)' },
        { boxShadow: '0 0 0 2px rgba(255, 45, 85, 0)' },
      ],
      { duration: 1600 },
    );
  }, []);

  useEffect(() => {
    setIsTouch(window.matchMedia?.('(pointer: coarse)').matches ?? false);
    try {
      setMuted(window.localStorage.getItem(`luminova.chat.muted.${roomId}`) === '1');
      const savedTheme = window.localStorage.getItem('luminova.chat.theme');
      if (savedTheme === 'ember' || savedTheme === 'royal' || savedTheme === 'ocean') setChatTheme(savedTheme);
    } catch {
      /* storage blocked — defaults are fine */
    }
  }, [roomId]);

  // Follow the live list on first paint, new messages, partner typing, images
  // decoding and keyboard/composer resizes. Only pin when the reader is already
  // at the bottom (or just sent something themselves); otherwise count unread.
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const previous = lastCountRef.current;
    const grew = messages.length > previous;
    lastCountRef.current = messages.length;
    const newest = messages[messages.length - 1];
    const newestIsMine = Boolean(newest && newest.senderId === myId);
    const force = messages.length <= 1 || (grew && (newestIsMine || forcePinRef.current));
    forcePinRef.current = false;
    if (force || (grew && stickRef.current)) {
      pinToLatest(false);
      return;
    }
    if (grew) setNewCount((count) => count + Math.max(1, messages.length - previous));
  }, [messages, myId, pinToLatest]);

  useEffect(() => {
    if (typing && stickRef.current) pinToLatest(false);
  }, [typing, pinToLatest]);

  useEffect(() => {
    if (picker || draft.trim()) {
      if (stickRef.current) pinToLatest(false);
    }
  }, [picker, draft, pinToLatest]);

  useEffect(() => {
    // Initial paint + images / fonts that load after mount.
    pinToLatest(false);
    const list = listRef.current;
    if (!list || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (stickRef.current) pinToLatest(false);
    });
    observer.observe(list);
    if (endRef.current) observer.observe(endRef.current);
    Array.from(list.querySelectorAll('img')).forEach((img) => observer.observe(img));
    return () => observer.disconnect();
  }, [pinToLatest]);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const onResize = () => {
      if (stickRef.current) pinToLatest(false);
    };
    viewport.addEventListener('resize', onResize);
    return () => viewport.removeEventListener('resize', onResize);
  }, [pinToLatest]);

  useEffect(() => () => {
    window.cancelAnimationFrame(rafRef.current);
    settleTimersRef.current.forEach((id) => window.clearTimeout(id));
  }, []);

  useEffect(() => {
    const element = inputRef.current;
    if (!element) return;
    detachRef.current = tracker.attachInput(element, (action) => onAction(action));
    return () => {
      detachRef.current?.();
      tracker.detachAll();
    };
  }, [tracker, onAction]);

  useEffect(() => {
    const element = inputRef.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, 132)}px`;
  }, [draft]);

  useEffect(
    () => () => {
      if (typingTimer.current) clearTimeout(typingTimer.current);
      if (longPress.current) clearTimeout(longPress.current);
      if (recordTimer.current) clearInterval(recordTimer.current);
      recorderRef.current?.stream.getTracks().forEach((track) => track.stop());
    },
    [],
  );

  // Mobile drawer: follow the visual viewport so the composer stays above the
  // Android keyboard (the layout viewport does not shrink on Chrome).
  useEffect(() => {
    if (!onClose || typeof window === 'undefined' || !window.visualViewport) return;
    const viewport = window.visualViewport;
    const root = document.documentElement;
    const apply = () => {
      root.style.setProperty('--luminova-viewport-height', `${Math.round(viewport.height)}px`);
      root.style.setProperty('--luminova-viewport-top', `${Math.round(viewport.offsetTop)}px`);
      if (stickRef.current) pinToLatest(false);
    };
    apply();
    viewport.addEventListener('resize', apply);
    viewport.addEventListener('scroll', apply);
    return () => {
      viewport.removeEventListener('resize', apply);
      viewport.removeEventListener('scroll', apply);
      root.style.removeProperty('--luminova-viewport-height');
      root.style.removeProperty('--luminova-viewport-top');
    };
  }, [onClose, pinToLatest]);

  const signalTyping = useCallback(() => {
    if (!typingSent.current) {
      typingSent.current = true;
      onTyping(true);
    }
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => {
      typingSent.current = false;
      onTyping(false);
    }, 3500);
  }, [onTyping]);

  const stopTyping = useCallback(() => {
    if (typingTimer.current) clearTimeout(typingTimer.current);
    if (typingSent.current) {
      typingSent.current = false;
      onTyping(false);
    }
  }, [onTyping]);

  const insertAtCursor = useCallback(
    (text: string) => {
      const element = inputRef.current;
      if (!element) {
        setDraft((value) => value + text);
        return;
      }
      const start = element.selectionStart ?? draft.length;
      const end = element.selectionEnd ?? start;
      const next = draft.slice(0, start) + text + draft.slice(end);
      setDraft(next);
      requestAnimationFrame(() => {
        element.focus();
        const caret = start + text.length;
        element.setSelectionRange(caret, caret);
      });
    },
    [draft],
  );

  const sendPayload = useCallback(
    (text: string, kind: SendableKind) => {
      const value = text.trim();
      if (!value) return;
      if (editing && onEdit) {
        if (value !== editing.text) onEdit(editing.id, value);
        setEditing(null);
        setDraft('');
        stopTyping();
        return;
      }
      let finalKind = kind;
      if (kind === 'text') {
        if (isGifUrl(value)) finalKind = 'gif';
        else if (IMAGE_URL_RE.test(value) && !value.includes(' ')) finalKind = 'image';
      }
      forcePinRef.current = true;
      onSend(value, finalKind, replyTo?.id ?? null);
      if (finalKind === 'text') {
        const mood = classifyMood(value);
        const emote = moodToEmote(mood);
        if (emote && onEmote) onEmote(emote);
        else onAction(moodToAction(mood));
      } else {
        onAction(finalKind === 'sticker' ? 'HEART_EMOJI' : 'TAP');
      }
      setReplyTo(null);
      setDraft('');
      stopTyping();
      requestAnimationFrame(() => pinToLatest(false));
    },
    [onSend, replyTo, onEmote, onAction, stopTyping, editing, onEdit, pinToLatest],
  );

  function handleChange(value: string) {
    setDraft(value);
    if (value.trim()) signalTyping();
    else stopTyping();
  }

  const searchSongs = useCallback(async (term: string) => {
    const query = term.trim();
    if (!query) return;
    setSongLoading(true);
    setSongError('');
    try {
      const fetchTracks = async (source: 'youtube' | 'preview') => {
        const response = await fetch(`/api/music?q=${encodeURIComponent(query)}&source=${source}&limit=12`);
        return (await response.json().catch(() => null)) as { ok?: boolean; tracks?: SongSearchTrack[]; error?: string } | null;
      };
      let data = await fetchTracks('youtube');
      if (!data?.ok || !data.tracks?.length) {
        const fallback = await fetchTracks('preview');
        if (fallback?.ok && fallback.tracks?.length) {
          data = fallback;
          setSongError('Full songs unavailable just now — showing previews you can listen together.');
        }
      }
      if (!data?.ok || !data.tracks?.length) {
        setSongResults([]);
        setSongError(data?.error ?? 'No songs matched. Try a song title or artist name.');
        return;
      }
      setSongResults(data.tracks);
    } catch {
      setSongResults([]);
      setSongError('Song search is unavailable right now. Check your connection and try again.');
    } finally {
      setSongLoading(false);
    }
  }, []);

  const sendSongShare = useCallback(
    (track: SongSearchTrack) => {
      const share: SongShare = {
        url: track.preview,
        kind: track.kind === 'youtube' || track.youtubeId ? 'youtube' : 'audio',
        title: track.title,
        artist: track.artist.name,
      };
      sendPayload(`${SONG_MARKER}${JSON.stringify(share)}`, 'text');
      setSongOpen(false);
      setSongQuery('');
      setSongResults([]);
    },
    [sendPayload],
  );

  async function uploadPhoto(file: File) {
    if (!uploadAuth) {
      setChatError('Still connecting to your room — try sending that photo again in a second.');
      if (fileRef.current) fileRef.current.value = '';
      return;
    }
    setUploading(true);
    setChatError('');
    try {
      const isVideo = file.type.startsWith('video/');
      const isAudio = file.type.startsWith('audio/');
      const { url } = await uploadMedia({
        auth: uploadAuth,
        kind: isVideo ? 'video' : isAudio ? 'audio' : 'image',
        blob: file,
        filename: file.name || (isVideo ? 'clip.mp4' : isAudio ? 'song.mp3' : 'photo.jpg'),
        encryptKey: mediaKey,
      });
      onSend(url, isVideo ? 'video' : isAudio ? 'audio' : 'image', null);
      onAction('TAP');
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Could not upload that file.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  function formatDuration(seconds: number): string {
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }

  async function startRecording() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setChatError('Voice notes are not supported in this browser.');
      return;
    }
    setChatError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((type) =>
        MediaRecorder.isTypeSupported(type),
      );
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const type = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type });
        chunksRef.current = [];
        void uploadVoice(blob);
      };
      recorder.start();
      recorderRef.current = recorder;
      setRecording(true);
      setRecordSeconds(0);
      recordTimer.current = setInterval(() => setRecordSeconds((seconds) => seconds + 1), 1000);
    } catch {
      setChatError('Microphone permission is needed for voice notes. Approve it below, then tap record again.');
      openPermissionsPanel('Approve the microphone to record and send voice notes.');
    }
  }

  function stopRecording(cancel = false) {
    const recorder = recorderRef.current;
    if (recordTimer.current) clearInterval(recordTimer.current);
    recordTimer.current = null;
    setRecording(false);
    if (!recorder) return;
    recorderRef.current = null;
    if (cancel) {
      recorder.ondataavailable = null;
      recorder.onstop = () => recorder.stream.getTracks().forEach((track) => track.stop());
    }
    try {
      recorder.stop();
    } catch {
      /* already stopped */
    }
  }

  async function uploadVoice(blob: Blob) {
    if (blob.size < 800) return; // an accidental tap, not a note
    if (!uploadAuth) {
      setChatError('Still connecting to your room — try recording that voice note again in a second.');
      return;
    }
    setUploading(true);
    setChatError('');
    try {
      const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'weba';
      const { url } = await uploadMedia({
        auth: uploadAuth,
        kind: 'audio',
        blob,
        filename: `voice-${Date.now()}.${ext}`,
        encryptKey: mediaKey,
      });
      onSend(url, 'audio', null);
      onAction('MUSIC_PLAY');
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Could not send that voice note.');
    } finally {
      setUploading(false);
    }
  }

  function react(messageId: string, emoji: string) {
    onReact(messageId, emoji);
    setMenuFor(null);
    if (emoji === '❤️') {
      setBurst({ id: messageId, key: Date.now() });
      setTimeout(() => setBurst((current) => (current?.id === messageId ? null : current)), 900);
    }
    if (navigator.vibrate) navigator.vibrate(12);
  }

  function onBubbleTap(message: ChatMessage) {
    const now = Date.now();
    if (lastTap.current.id === message.id && now - lastTap.current.at < 320) {
      react(message.id, '❤️');
      lastTap.current = { id: '', at: 0 };
    } else {
      lastTap.current = { id: message.id, at: now };
    }
  }

  function startLongPress(message: ChatMessage) {
    if (!isTouch) return;
    if (longPress.current) clearTimeout(longPress.current);
    longPress.current = setTimeout(() => {
      setMenuFor(message.id);
      if (navigator.vibrate) navigator.vibrate(18);
    }, 420);
  }

  function cancelLongPress() {
    if (longPress.current) clearTimeout(longPress.current);
  }

  const partnerName = partner?.name ?? 'your love';
  const status = typing ? 'typing…' : partner?.online ? 'Active now' : partner ? 'Offline' : 'Waiting for your love';

  return (
    <div
      className={`chat-theme-${chatTheme} relative flex h-full min-h-0 flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#061a3d]/95 backdrop-blur-xl ${className}`}
    >
      {/* ------------------------------------------------------------ header */}
      <header className="relative flex items-center gap-2.5 border-b border-white/10 bg-gradient-to-r from-[#0b2a61]/90 via-[#0a2148]/80 to-[#1d7aff]/20 px-3 py-2.5 sm:px-4">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/15 bg-white/10 text-xl leading-none text-white transition active:scale-90"
            aria-label="Close chat"
          >
            ‹
          </button>
        )}
        <div className="relative shrink-0">
          <div
            className="grid h-10 w-10 place-items-center rounded-full text-base font-bold text-white shadow-lg ring-2 ring-white/25"
            style={{
              background: partner?.accent
                ? `linear-gradient(135deg, ${partner.accent}, #1d7aff)`
                : 'linear-gradient(135deg, #ff2d55, #1d7aff)',
            }}
            aria-hidden
          >
            {partnerName.slice(0, 1).toUpperCase()}
          </div>
          <span
            className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[#0a2148] ${
              partner?.online ? 'bg-emerald-400' : 'bg-white/30'
            }`}
          />
        </div>
        <div className="min-w-0 flex-1">
          <p className="hidden text-[9px] font-bold uppercase tracking-[0.24em] text-white/45 sm:block">OUR MESSAGES</p>
          <div className="flex items-baseline gap-2">
            <h3 className="truncate text-sm font-semibold">{partnerName}</h3>
            <p className={`truncate text-[11px] ${typing ? 'text-[#ff9db0]' : 'text-white/50'}`}>{status}</p>
          </div>
        </div>
        <button
          type="button"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.06] text-white transition hover:bg-white/15 active:scale-90"
          aria-label="Start a video call"
          title="Video call"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m22 8-6 4 6 4V8Z"/><rect width="14" height="12" x="2" y="6" rx="2" ry="2"/></svg>
        </button>
        <button
          type="button"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.06] text-white transition hover:bg-white/15 active:scale-90"
          aria-label="Start a voice call"
          title="Voice call"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.15 12.81 19.79 19.79 0 0 1 1.08 4.16 2 2 0 0 1 3.06 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L7.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
        </button>
        <button
          type="button"
          onClick={() => { setMediaOnly((value) => !value); setSearchOpen(false); setChatMenuOpen(false); }}
          className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border text-lg transition active:scale-90 ${
            mediaOnly ? 'border-white/40 bg-white/20' : 'border-white/10 bg-white/[0.06] hover:bg-white/15'
          }`}
          aria-label="Show only media, links and docs"
          aria-pressed={mediaOnly}
          title="Media, links & docs"
        >
          🗈
        </button>
        <button
          type="button"
          onClick={() => {
            setSearchOpen((value) => !value);
            setSearch('');
            setChatMenuOpen(false);
          }}
          className={`grid h-9 w-9 place-items-center rounded-full border text-base transition active:scale-90 ${
            searchOpen ? 'border-white/40 bg-white/20' : 'border-white/10 bg-white/[0.06] hover:bg-white/15'
          }`}
          aria-label={searchOpen ? 'Close search' : 'Search messages'}
          title="Search messages"
        >
          🔍
        </button>
        <button
          type="button"
          onClick={() => { setPicker((value) => (value === 'emoji' ? null : 'emoji')); setChatMenuOpen(false); }}
          className="grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-white/[0.06] text-lg transition hover:bg-white/15 active:scale-90"
          aria-label="Open emoji and stickers"
          title="Emoji, stickers and GIFs"
        >
          😊
        </button>
        <button
          type="button"
          onClick={() => setChatMenuOpen((value) => !value)}
          className={`grid h-9 w-9 place-items-center rounded-full border text-lg transition active:scale-90 ${
            chatMenuOpen ? 'border-white/40 bg-white/20' : 'border-white/10 bg-white/[0.06] hover:bg-white/15'
          }`}
          aria-label="Chat options"
          aria-expanded={chatMenuOpen}
          title="Chat options"
        >
          ⋯
        </button>

        <AnimatePresence>
          {chatMenuOpen && (
            <>
              <button
                type="button"
                className="fixed inset-0 z-20 cursor-default"
                aria-label="Close chat options"
                onClick={() => setChatMenuOpen(false)}
              />
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.97 }}
                transition={{ duration: 0.14 }}
                className="absolute right-3 top-[calc(100%+6px)] z-30 w-64 overflow-hidden rounded-2xl border border-white/15 bg-[#0a2148]/98 p-1.5 text-left text-xs text-white shadow-2xl backdrop-blur-xl"
                role="menu"
              >
                {onInvite && (
                  <button type="button" role="menuitem" className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 hover:bg-white/10" onClick={() => { onInvite(); setChatMenuOpen(false); }}>
                    <span>👥</span> Invite another person
                  </button>
                )}
                <button type="button" role="menuitem" className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 hover:bg-white/10" onClick={() => { setSearchOpen(true); setSearch(''); setChatMenuOpen(false); }}>
                  <span>🔍</span> Search chat
                </button>
                <button type="button" role="menuitem" className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-2 hover:bg-white/10 ${mediaOnly ? 'bg-white/10' : ''}`} onClick={() => { setMediaOnly((v) => !v); setSearchOpen(false); setChatMenuOpen(false); }}>
                  <span>🖼️</span> Media, links &amp; docs {mediaOnly ? <span className="ml-auto text-[10px] text-[#60a5fa]">ON</span> : null}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 hover:bg-white/10"
                  onClick={() => {
                    const next = !muted;
                    setMuted(next);
                    try { if (roomId) window.localStorage.setItem(`luminova.chat.muted.${roomId}`, next ? '1' : '0'); } catch { /* storage blocked */ }
                    setChatMenuOpen(false);
                  }}
                >
                  <span>{muted ? '🔕' : '🔔'}</span> {muted ? 'Unmute notifications' : 'Mute notifications'}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 hover:bg-white/10"
                  onClick={() => {
                    const order: Array<typeof chatTheme> = ['ocean', 'ember', 'royal'];
                    const next = order[(order.indexOf(chatTheme) + 1) % order.length];
                    setChatTheme(next);
                    try { window.localStorage.setItem('luminova.chat.theme', next); } catch { /* storage blocked */ }
                  }}
                >
                  <span>🎨</span> Chat theme <span className="ml-auto rounded-full bg-white/10 px-2 py-0.5 text-[10px] capitalize">{chatTheme}</span>
                </button>
                <button type="button" role="menuitem" className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 hover:bg-white/10" onClick={() => { setSongOpen(true); setPicker(null); setChatMenuOpen(false); }}>
                  <span>🎵</span> Listen together
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 hover:bg-white/10"
                  onClick={() => {
                    const lines = messages.map((m) => `[${new Date(m.createdAt).toLocaleString()}] ${m.senderName}: ${m.kind === 'text' ? m.text : `[${m.kind}]`}`);
                    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
                    const link = document.createElement('a');
                    link.href = URL.createObjectURL(blob);
                    link.download = `luminova-chat-${roomId || 'room'}.txt`;
                    link.click();
                    window.setTimeout(() => URL.revokeObjectURL(link.href), 1500);
                    setChatMenuOpen(false);
                  }}
                >
                  <span>⬇️</span> Export chat (.txt)
                </button>
                <button type="button" role="menuitem" className="flex w-full items-start gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-white/10" onClick={() => { setDisappearingHint((v) => !v); setChatMenuOpen(false); }}>
                  <span>⏳</span>
                  <span>Disappearing messages <span className="block text-[10px] font-normal text-white/45">Server retention required — not active yet</span></span>
                </button>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </header>

      {disappearingHint && (
        <div className="flex items-start gap-2 border-b border-white/10 bg-[#ff2d55]/10 px-3 py-1.5 text-[11px] text-white/70">
          <span className="min-w-0 flex-1">Disappearing messages need encrypted server-side retention — we have not enabled it rather than pretend it deletes for both of you.</span>
          <button type="button" onClick={() => setDisappearingHint(false)} className="text-white/50" aria-label="Dismiss note">✕</button>
        </div>
      )}

      <AnimatePresence initial={false}>
        {searchOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden border-b border-white/10 bg-black/20"
          >
            <div className="flex items-center gap-2 px-3 py-2">
              <input
                autoFocus
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search this chat…"
                className="min-w-0 flex-1 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs text-white outline-none placeholder:text-white/35 focus:border-[#1d7aff]/60"
              />
              {searchTerm && (
                <span className="whitespace-nowrap text-[10px] text-white/45">
                  {shownRows.length} result{shownRows.length === 1 ? '' : 's'}
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setSearchOpen(false);
                }}
                className="grid h-7 w-7 place-items-center rounded-full text-white/60 hover:bg-white/10"
                aria-label="Close search"
              >
                ✕
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {pinnedMessage && !searchOpen && (
        <button
          type="button"
          onClick={() => jumpTo(pinnedMessage.id)}
          className="flex items-center gap-2 border-b border-white/10 bg-[#1d7aff]/10 px-3 py-1.5 text-left text-[11px] text-white/70 transition hover:bg-[#1d7aff]/15"
          title="Jump to the pinned message"
        >
          <span className="shrink-0">📌</span>
          <span className="min-w-0 flex-1 truncate">
            <span className="font-semibold text-white/85">Pinned · </span>
            {pinnedMessage.deletedAt ? 'message deleted' : pinnedMessage.text || 'media'}
          </span>
          <span
            role="button"
            tabIndex={0}
            onClick={(event) => {
              event.stopPropagation();
              setPinned(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.stopPropagation();
                setPinned(null);
              }
            }}
            className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-white/50 hover:bg-white/10"
            aria-label="Unpin message"
          >
            ✕
          </span>
        </button>
      )}

      {/* ---------------------------------------------------------- messages */}
      <div className="relative min-h-0 flex-1">
      <div
        ref={listRef}
        className="chat-list scroll-thin absolute inset-0 overflow-y-auto overscroll-contain px-3 py-3 sm:px-4"
        onScroll={(event) => {
          const element = event.currentTarget;
          const near = isNearLatest(element);
          stickRef.current = near;
          setAtBottom((previous) => (previous === near ? previous : near));
          if (near) setNewCount(0);
        }}
        onClick={() => { setMenuFor(null); setChatMenuOpen(false); }}
      >
        {rows.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-2 py-10 text-center">
            <span className="text-4xl">💌</span>
            <p className="text-sm font-medium text-white/70">Say hi to {partnerName}</p>
            <p className="max-w-[240px] text-xs text-white/40">
              Everything here is private to the two of you, and your characters act it out.
            </p>
          </div>
        )}
        {rows.length > 0 && shownRows.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-2 py-10 text-center">
            <span className="text-3xl">🔍</span>
            <p className="text-sm font-medium text-white/70">
              {mediaOnly ? 'No photos, videos, links or songs yet' : `No messages match “${search.trim()}”`}
            </p>
            <button
              type="button"
              onClick={() => { setSearch(''); setMediaOnly(false); }}
              className="rounded-full bg-white/10 px-3 py-1 text-xs text-white/70 hover:bg-white/20"
            >
              Clear filters
            </button>
          </div>
        )}
        {(searchTerm || mediaOnly) && shownRows.length > 0 && (
          <div className="mb-2 flex flex-wrap items-center gap-2 px-1 text-[10px] uppercase tracking-wider text-white/45">
            <span>
              {shownRows.length} {mediaOnly ? 'media item' : 'match'}{shownRows.length === 1 ? '' : mediaOnly ? 's' : 'es'}
              {searchTerm ? ` for “${search.trim()}”` : ''}
            </span>
            {mediaOnly && (
              <button type="button" onClick={() => setMediaOnly(false)} className="rounded-full bg-white/10 px-2 py-0.5 normal-case text-white/70">
                Media only · clear
              </button>
            )}
          </div>
        )}

        <AnimatePresence initial={false}>
          {shownRows.map(({ message, mine, groupStart, groupEnd, dayStart }) => {
            const deleted = Boolean(message.deletedAt);
            const quoted = message.replyToId ? byId.get(message.replyToId) : null;
            const sticker =
              message.kind === 'sticker'
                ? resolveSticker(message.text) ?? { emoji: '✨', label: message.text }
                : null;
            const showImage = !deleted && (message.kind === 'gif' || message.kind === 'image');
            const showVideo = !deleted && message.kind === 'video';
            const songShare = !deleted && message.kind === 'text' ? parseSongShare(message.text) : null;
            const snapBadge = message.kind === 'image' || message.kind === 'video' ? snapFilterBadge(message.text) : null;
            const seenSource = partnerSeenId ? byId.get(partnerSeenId) : null;
            const seenByPartner = Boolean(seenSource && message.createdAt <= seenSource.createdAt);
            const menuOpen = menuFor === message.id;
            return (
              <div key={message.id} id={`chat-msg-${message.id}`} className="scroll-mt-16 rounded-2xl">
                {dayStart && (
                  <div className="my-3 flex items-center gap-3">
                    <span className="h-px flex-1 bg-white/10" />
                    <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] uppercase tracking-wider text-white/50">
                      {dayLabel(message.createdAt)}
                    </span>
                    <span className="h-px flex-1 bg-white/10" />
                  </div>
                )}

                <motion.div
                  initial={{ opacity: 0, y: 10, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                  className={`group relative flex items-end gap-2 ${mine ? 'flex-row-reverse' : 'flex-row'} ${
                    groupStart ? 'mt-2.5' : 'mt-0.5'
                  }`}
                >
                  {!mine && (
                    <div className="w-6 shrink-0 self-end">
                      {groupEnd && (
                        <div
                          className="grid h-6 w-6 place-items-center rounded-full text-[10px] font-bold text-white"
                          style={{ background: partner?.accent ?? '#1e40af' }}
                          aria-hidden
                        >
                          {message.senderName.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                    </div>
                  )}

                  <div className={`relative max-w-[82%] sm:max-w-[78%] ${mine ? 'items-end' : 'items-start'}`}>
                    {groupStart && !mine && (
                      <p className="mb-0.5 pl-1 text-[10px] font-semibold uppercase tracking-wider text-white/45">
                        {message.senderName}
                      </p>
                    )}

                    <div
                      role="button"
                      tabIndex={0}
                      onDoubleClick={() => react(message.id, '❤️')}
                      onClick={() => onBubbleTap(message)}
                      onTouchStart={() => startLongPress(message)}
                      onTouchEnd={cancelLongPress}
                      onTouchMove={cancelLongPress}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        setMenuFor(message.id);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') setMenuFor(message.id);
                      }}
                      className={`relative cursor-pointer select-text px-3.5 py-2 text-sm leading-relaxed shadow-lg transition ${
                        mine
                          ? `chat-bubble-mine rounded-[20px] text-white ${deleted ? 'opacity-70' : ''}`
                          : 'chat-bubble-theirs rounded-[20px] border border-white/20 text-[#082253]'
                      } ${groupStart ? (mine ? 'rounded-tr-md' : 'rounded-tl-md') : ''} ${
                        groupEnd ? (mine ? 'rounded-br-md' : 'rounded-bl-md') : ''
                      } ${deleted ? 'italic opacity-70' : ''}`}
                    >
                      {quoted && (
                        <div className="mb-1.5 rounded-xl border-l-2 border-white/50 bg-black/20 px-2 py-1 text-[11px]">
                          <p className="font-semibold text-white/80">{quoted.senderName}</p>
                          <p className="truncate text-white/60">
                            {quoted.deletedAt
                              ? 'message deleted'
                              : quoted.kind === 'sticker'
                                ? '✨ sticker'
                                : quoted.kind === 'gif' || quoted.kind === 'image'
                                  ? '📷 media'
                                  : quoted.kind === 'video'
                                    ? '🎥 video snap'
                                    : quoted.kind === 'audio'
                                      ? '🎤 voice note'
                                      : quoted.text}
                          </p>
                        </div>
                      )}

                      {deleted ? (
                        <span className="text-xs text-white/55">🚫 message deleted</span>
                      ) : showImage ? (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setLightbox({ src: message.text, kind: message.kind === 'gif' ? 'gif' : 'image' });
                          }}
                          className="block text-left"
                          aria-label={message.kind === 'gif' ? 'Open GIF' : 'Open photo'}
                        >
                          {viewOnceId === message.id ? (
                            <span className="block text-xs text-white/50">View once</span>
                          ) : (
                          <SecureMedia
                            src={message.text}
                            kind={message.kind === 'gif' ? 'gif' : 'image'}
                            cryptoKey={mediaKey}
                            alt={message.kind === 'gif' ? 'GIF' : 'Photo'}
                            className="max-h-64 w-auto max-w-full rounded-xl object-contain"
                          />
                          )}
                          {snapBadge && (
                            <span className="mt-1 inline-block rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-medium text-white/85">
                              📸 {snapBadge}
                            </span>
                          )}
                        </button>
                      ) : showVideo ? (
                        <div className="space-y-1" onClick={(event) => event.stopPropagation()}>
                          <SecureMedia
                            src={message.text}
                            kind="video"
                            cryptoKey={mediaKey}
                            controls
                            playsInline
                            alt="Video snap"
                            className="max-h-72 w-full max-w-full rounded-xl bg-black object-contain"
                          />
                          {snapBadge && (
                            <span className="inline-block rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-medium text-white/85">
                              📸 {snapBadge}
                            </span>
                          )}
                        </div>
                      ) : sticker ? (
                        <span className="flex flex-col items-center gap-0.5 py-1" title={sticker.label}>
                          <span className="text-5xl leading-none drop-shadow-[0_6px_16px_rgba(29, 122, 255,0.35)]">
                            {sticker.emoji}
                          </span>
                        </span>
                      ) : message.kind === 'audio' ? (
                        <div onClick={(event) => event.stopPropagation()}>
                          <SecureMedia
                            src={message.text}
                            kind="audio"
                            cryptoKey={mediaKey}
                            controls
                            alt="Voice note"
                            className="w-56 max-w-full"
                          />
                        </div>
                      ) : message.kind === 'system' ? (
                        <span className="text-xs uppercase tracking-wide text-white/55">{message.text}</span>
                      ) : songShare ? (
                        <span className="block w-64 max-w-full space-y-2" onClick={(event) => event.stopPropagation()}>
                          <span className="flex items-center gap-2.5">
                            <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-gradient-to-br from-[#38bdf8] to-[#1d7aff] text-lg shadow-lg" aria-hidden="true">
                              🎵
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-semibold text-white">{songShare.title}</span>
                              <span className="block truncate text-[11px] text-white/55">{songShare.artist}</span>
                            </span>
                          </span>
                          <span className="flex gap-1.5">
                            <button
                              type="button"
                              className="btn-primary flex-1 px-3 py-1.5 text-[11px]"
                              onClick={() => onListenTogether?.(songShare.url, songShare.kind, songShare.title, songShare.artist)}
                              title="Play this song for both of you in the music room"
                            >
                              ▶ Listen together
                            </button>
                            {songShare.kind === 'youtube' && (
                              <button
                                type="button"
                                className="btn-ghost px-3 py-1.5 text-[11px]"
                                onClick={() => onWatchTogether?.(songShare.url, songShare.title)}
                                title="Watch this video together in sync"
                              >
                                🎬 Watch
                              </button>
                            )}
                          </span>
                          <span className="block text-[10px] text-white/40">Tap Listen — it plays for both of you at the same time 💞</span>
                        </span>
                      ) : (
                        <span className="whitespace-pre-wrap break-words">
                          {linkify(message.text).map((part, index) =>
                            typeof part === 'string' ? (
                              <span key={index}>{part}</span>
                            ) : (
                              <a
                                key={index}
                                href={part.href}
                                target="_blank"
                                rel="noreferrer"
                                className="underline decoration-white/40 underline-offset-2 hover:decoration-white"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {part.href}
                              </a>
                            ),
                          )}
                        </span>
                      )}

                      <div className={`mt-1 flex items-center gap-1.5 ${mine ? 'justify-end' : 'justify-start'}`}>
                        <span className="text-[10px] text-white/45">
                          {formatTime(message.createdAt)}
                          {message.editedAt ? ' · edited' : ''}
                        </span>
                        {mine && (
                          <span
                            className="text-[10px] text-white/55"
                            title={seenByPartner ? 'Seen' : partner?.online ? 'Delivered' : 'Sent'}
                          >
                            {seenByPartner || partner?.online ? '✓✓' : '✓'}
                          </span>
                        )}
                      </div>

                      <AnimatePresence>
                        {burst?.id === message.id && (
                          <motion.span
                            key={burst.key}
                            initial={{ opacity: 1, scale: 0.4, y: 0 }}
                            animate={{ opacity: 0, scale: 1.8, y: -46 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.85 }}
                            className="pointer-events-none absolute -top-3 left-1/2 -translate-x-1/2 text-2xl"
                          >
                            ❤️
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </div>

                    {/* reaction chips */}
                    {Object.keys(message.reactions ?? {}).length > 0 && (
                      <div className={`-mt-1 flex flex-wrap gap-1 px-1 ${mine ? 'justify-end' : 'justify-start'}`}>
                        {Object.entries(message.reactions).map(([emoji, count]) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => react(message.id, emoji)}
                            className="rounded-full border border-white/15 bg-[#0e2a58] px-1.5 py-0.5 text-[11px] shadow transition hover:scale-110"
                            title={`React ${emoji}`}
                          >
                            {emoji} {count}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* hover / long-press actions */}
                    <button
                      type="button"
                      aria-label="Message actions"
                      onClick={(event) => {
                        event.stopPropagation();
                        setMenuFor((value) => (value === message.id ? null : message.id));
                      }}
                      className={`absolute top-1/2 -translate-y-1/2 rounded-full bg-black/30 px-1.5 py-0.5 text-xs text-white/70 opacity-0 transition group-hover:opacity-100 focus:opacity-100 ${
                        mine ? '-left-8' : '-right-8'
                      }`}
                    >
                      ⋯
                    </button>
                  </div>
                </motion.div>

                <AnimatePresence>
                  {menuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.97 }}
                      transition={{ duration: 0.14 }}
                      className={`relative z-10 mb-1 flex flex-wrap items-center gap-1 rounded-2xl border border-white/15 bg-[#0d2652] p-1.5 shadow-2xl ${
                        mine ? 'ml-auto mr-8 w-fit' : 'ml-8 w-fit'
                      }`}
                      onClick={(event) => event.stopPropagation()}
                    >
                      {QUICK_REACTIONS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => react(message.id, emoji)}
                          className="grid h-8 w-8 place-items-center rounded-full text-lg transition hover:scale-125 hover:bg-white/10"
                          aria-label={`React ${emoji}`}
                        >
                          {emoji}
                        </button>
                      ))}
                      <span className="mx-0.5 h-5 w-px bg-white/15" />
                      <button
                        type="button"
                        onClick={() => {
                          setReplyTo(message);
                          setMenuFor(null);
                          inputRef.current?.focus();
                        }}
                        className="rounded-full px-2 py-1 text-xs text-white/75 transition hover:bg-white/10"
                      >
                        Reply
                      </button>
                      {mine && !deleted && onEdit && message.kind === 'text' && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(message);
                            setDraft(message.text);
                            setMenuFor(null);
                            inputRef.current?.focus();
                          }}
                          className="rounded-full px-2 py-1 text-xs text-white/75 transition hover:bg-white/10"
                        >
                          Edit
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(message.text).catch(() => undefined);
                          setMenuFor(null);
                        }}
                        className="rounded-full px-2 py-1 text-xs text-white/75 transition hover:bg-white/10"
                      >
                        Copy
                      </button>
                      {!deleted && (message.kind === 'image' || message.kind === 'gif' || message.kind === 'video' || message.kind === 'audio') && (
                        <button
                          type="button"
                          onClick={() => {
                            setViewOnceId((value) => (value === message.id ? null : message.id));
                            setMenuFor(null);
                          }}
                          className="rounded-full px-2 py-1 text-xs text-white/75 transition hover:bg-white/10"
                        >
                          {viewOnceId === message.id ? 'Unview' : 'View once'}
                        </button>
                      )}
                      {!deleted && (message.kind === 'image' || message.kind === 'gif' || message.kind === 'video' || message.kind === 'audio') && (
                        <button
                          type="button"
                          onClick={() => {
                            if (message.text) {
                              const link = document.createElement('a');
                              link.href = message.text;
                              link.download = message.kind === 'audio' ? 'voice-note' : 'snap';
                              link.click();
                            }
                            setMenuFor(null);
                          }}
                          className="rounded-full px-2 py-1 text-xs text-white/75 transition hover:bg-white/10"
                        >
                          Download
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setPinned(pinnedId === message.id ? null : message.id);
                          setMenuFor(null);
                        }}
                        className="rounded-full px-2 py-1 text-xs text-white/75 transition hover:bg-white/10"
                      >
                        {pinnedId === message.id ? 'Unpin' : 'Pin'}
                      </button>
                      {mine && !deleted && onDelete && (
                        <button
                          type="button"
                          onClick={() => {
                            onDelete(message.id);
                            setMenuFor(null);
                          }}
                          className="rounded-full px-2 py-1 text-xs text-[#ff9db0] transition hover:bg-white/10"
                        >
                          Delete
                        </button>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </AnimatePresence>

        <AnimatePresence>
          {typing && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mt-2 flex items-center gap-2 pl-8"
            >
              <div className="flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.08] px-3 py-2">
                {[0, 1, 2].map((dot) => (
                  <motion.span
                    key={dot}
                    className="h-1.5 w-1.5 rounded-full bg-white/60"
                    animate={{ y: [0, -3, 0], opacity: [0.4, 1, 0.4] }}
                    transition={{ duration: 0.9, repeat: Infinity, delay: dot * 0.15 }}
                  />
                ))}
              </div>
              <span className="text-[10px] text-white/40">{partnerName} is typing…</span>
            </motion.div>
          )}
        </AnimatePresence>
        <div ref={endRef} />
      </div>

      {/* jump to latest — stays inside the list wrapper so it never covers the composer */}
      <AnimatePresence>
        {(!atBottom || newCount > 0) && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 8, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.9 }}
            onClick={() => pinToLatest(true)}
            className="chat-latest-btn"
            aria-label={newCount > 0 ? `Jump to ${newCount} new messages` : 'Jump to latest message'}
            title="Jump to the latest message"
          >
            <span aria-hidden="true" className="text-sm leading-none">↓</span>
            {newCount > 0 ? (
              <span className="grid min-w-5 place-items-center rounded-full bg-white px-1 text-[10px] font-extrabold text-[#0a2148]">
                {newCount > 99 ? '99+' : newCount}
              </span>
            ) : (
              <span>Latest</span>
            )}
          </motion.button>
        )}
      </AnimatePresence>
      </div>

      {/* ------------------------------------------------------- picker sheet */}
      <AnimatePresence initial={false}>
        {picker && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 236, opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden border-t border-white/10 bg-[#091d41]"
          >
            <div className="flex items-center gap-1 px-3 pt-2">
              {(
                [
                  ['emoji', '😊', 'Emoji'],
                  ['stickers', '✨', 'Stickers'],
                  ['gifs', '🎞️', 'GIFs'],
                ] as const
              ).map(([tab, icon, label]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setPicker(tab)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                    picker === tab ? 'bg-white/20 text-white' : 'text-white/55 hover:bg-white/10'
                  }`}
                >
                  {icon} {label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPicker(null)}
                className="ml-auto grid h-7 w-7 place-items-center rounded-full text-white/60 transition hover:bg-white/10"
                aria-label="Close picker"
              >
                ✕
              </button>
            </div>
            <div className="flex h-[196px] flex-col">
              {picker === 'emoji' && <EmojiPicker onPick={(emoji) => insertAtCursor(emoji)} />}
              {picker === 'stickers' && (
                <StickerPicker
                  onPick={(sticker) => {
                    sendPayload(sticker, 'sticker');
                    setPicker(null);
                  }}
                />
              )}
              {picker === 'gifs' && (
                <GifPicker
                  onPick={(url) => {
                    sendPayload(url, 'gif');
                    setPicker(null);
                  }}
                />
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------------------------------------------------------- composer */}
      <div
        className="chat-composer-bar border-t border-white/10 p-2.5 sm:p-3"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      >
        <AnimatePresence>
          {replyTo && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mb-2 flex items-center gap-2 overflow-hidden rounded-xl border-l-2 border-[#1d7aff] bg-white/[0.07] px-3 py-1.5 text-xs"
            >
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-white/80">Replying to {replyTo.senderName}</p>
                <p className="truncate text-white/50">{replyTo.text || 'media'}</p>
              </div>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                className="grid h-6 w-6 place-items-center rounded-full text-white/60 hover:bg-white/10"
                aria-label="Cancel reply"
              >
                ✕
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {editing && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mb-2 flex items-center gap-2 overflow-hidden rounded-xl border-l-2 border-amber-300 bg-amber-300/10 px-3 py-1.5 text-xs"
            >
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-white/80">Editing your message</p>
                <p className="truncate text-white/50">{editing.text}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setDraft('');
                }}
                className="grid h-6 w-6 place-items-center rounded-full text-white/60 hover:bg-white/10"
                aria-label="Cancel editing"
              >
                ✕
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {chatError && <p className="mb-2 text-xs text-[#ff9db0]">{chatError}</p>}

        <AnimatePresence>
          {songOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mb-2 overflow-hidden rounded-2xl border border-emerald-300/25 bg-emerald-400/[0.06] p-2.5"
            >
              <form
                className="flex gap-1.5"
                onSubmit={(event) => {
                  event.preventDefault();
                  void searchSongs(songQuery);
                }}
              >
                <input
                  className="input h-9 min-w-0 flex-1 px-2.5 py-1 text-xs"
                  value={songQuery}
                  onChange={(event) => setSongQuery(event.target.value)}
                  placeholder="Search any song or artist…"
                  aria-label="Search songs to share"
                  autoFocus
                />
                <button type="submit" className="btn-primary flex-none px-3 py-1.5 text-xs" disabled={songLoading}>
                  {songLoading ? '…' : 'Search'}
                </button>
                <button
                  type="button"
                  className="btn-ghost flex-none px-2.5 py-1.5 text-xs"
                  onClick={() => setSongOpen(false)}
                  aria-label="Close song search"
                >
                  ✕
                </button>
              </form>
              {songError && (
                <p className="mt-1.5 text-[11px] text-amber-100/85" role="status">
                  {songError}
                </p>
              )}
              {songResults.length > 0 && (
                <ul className="scroll-thin mt-2 max-h-56 space-y-1 overflow-y-auto" aria-label="Song results">
                  {songResults.map((track) => (
                    <li key={track.id} className="flex items-center gap-2 rounded-xl bg-black/25 px-2 py-1.5">
                      {track.album.cover_medium ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={track.album.cover_medium} alt="" className="h-9 w-9 flex-none rounded-md object-cover" loading="lazy" />
                      ) : (
                        <span className="grid h-9 w-9 flex-none place-items-center rounded-md bg-white/5" aria-hidden="true">🎵</span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold text-white/90">{track.title}</span>
                        <span className="block truncate text-[10px] text-white/50">
                          {track.artist.name}
                          {track.duration > 0 ? ` · ${Math.floor(track.duration / 60)}:${String(track.duration % 60).padStart(2, '0')}` : ''}
                          {' · '}
                          {track.kind === 'youtube' || track.youtubeId ? 'full song' : 'preview'}
                        </span>
                      </span>
                      <button type="button" className="btn-primary flex-none px-2.5 py-1 text-[11px]" onClick={() => sendSongShare(track)}>
                        Send 🎵
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {!songLoading && songResults.length === 0 && !songError && (
                <p className="mt-1.5 text-[11px] leading-snug text-white/45">
                  Search a song — send it here, then either of you taps <strong>▶ Listen together</strong> and it plays for both of you in sync.
                  (Songs stream from their own service — no files are copied.)
                </p>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="flex flex-col gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/*,video/*,audio/*"
            hidden
            aria-label="Send a photo, video or audio file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void uploadPhoto(file);
            }}
          />
          {recording ? (
            <div className="flex items-center gap-2">
              <span className="flex h-10 shrink-0 items-center gap-2 rounded-full bg-red-500/20 px-3 text-xs font-semibold text-red-100">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-400" />
                {formatDuration(recordSeconds)}
              </span>
              <span className="min-w-0 flex-1 truncate text-[11px] text-white/45">
                Recording a voice note.
              </span>
              <button
                type="button"
                onClick={() => stopRecording(true)}
                className="h-10 shrink-0 rounded-full px-3 text-xs text-white/70 transition hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => stopRecording()}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-lg text-white shadow-lg transition hover:scale-105"
                style={{ background: 'linear-gradient(135deg, #ff2d55, #1d7aff)' }}
                aria-label="Send voice note"
              >
                ➤
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-end gap-2">
                <textarea
                  ref={inputRef}
                  rows={1}
                  className="input max-h-[132px] min-h-[44px] min-w-0 flex-1 resize-none !rounded-[22px] !py-2.5 text-sm"
                  style={{ fontFamily: fonts.body }}
                  value={draft}
                  onChange={(event) => handleChange(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      setEditing(null);
                      setReplyTo(null);
                      setPicker(null);
                      return;
                    }
                    if (event.key === 'Enter' && !event.shiftKey && !isTouch) {
                      event.preventDefault();
                      sendPayload(draft, 'text');
                    }
                  }}
                  onBlur={stopTyping}
                  onFocus={() => {
                    stickRef.current = true;
                    requestAnimationFrame(() => pinToLatest(false));
                    window.setTimeout(() => pinToLatest(false), 260);
                  }}
                  placeholder={
                    editing
                      ? 'Edit your message.'
                      : replyTo
                        ? `Reply to ${replyTo.senderName}.`
                        : `Message ${partnerName}.`
                  }
                  maxLength={2000}
                />
                <button
                  type="button"
                  onClick={() => sendPayload(draft, 'text')}
                  disabled={!draft.trim() && !editing}
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-lg text-white shadow-lg transition hover:scale-105 active:scale-95 disabled:opacity-40"
                  style={{ background: 'linear-gradient(135deg, #ff2d55, #1d7aff)' }}
                  aria-label={editing ? 'Save edit' : 'Send message'}
                >
                  {editing ? '✓' : '➤'}
                </button>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.06] text-base transition hover:bg-white/15 disabled:opacity-40"
                  aria-label="Send a photo, video or audio file"
                  title="Send a photo, video or song file"
                >
                  {uploading ? '…' : '📎'}
                </button>
                <button
                  type="button"
                  onClick={() => { setSongOpen((value) => !value); setPicker(null); }}
                  aria-pressed={songOpen}
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border text-base transition ${
                    songOpen
                      ? 'border-emerald-300/50 bg-emerald-400/20'
                      : 'border-white/10 bg-white/[0.06] hover:bg-white/15'
                  }`}
                  aria-label="Share a song"
                  title="Share a song"
                >
                  🎵
                </button>
                <button
                  type="button"
                  onClick={() => void startRecording()}
                  disabled={uploading}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.06] text-base transition hover:bg-white/15 disabled:opacity-40"
                  aria-label="Record a voice note"
                  title="Voice note"
                >
                  🎙️
                </button>
                <button
                  type="button"
                  onClick={() => { setPicker('emoji'); setChatMenuOpen(false); }}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.06] text-base transition hover:bg-white/15 active:scale-90"
                  aria-label="Open emoji"
                  title="Emoji"
                >
                  😊
                </button>
                <button
                  type="button"
                  onClick={() => { setPicker('stickers'); setChatMenuOpen(false); }}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.06] text-base transition hover:bg-white/15 active:scale-90"
                  aria-label="Open stickers"
                  title="Stickers"
                >
                  🪄
                </button>
                <button
                  type="button"
                  onClick={() => { setPicker('gifs'); setChatMenuOpen(false); }}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.06] text-[11px] font-bold transition hover:bg-white/15 active:scale-90"
                  aria-label="Open GIFs"
                  title="GIFs"
                >
                  GIF
                </button>
              </div>
            </>
          )}
        </div>
        <p className="mt-1.5 hidden text-center text-[10px] text-white/30 sm:block">
          Enter sends · Shift+Enter adds a line · double-tap a message to love it
        </p>
      </div>

      {/* Full-screen media viewer for photos and GIFs */}
      <AnimatePresence>
        {lightbox && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/92 p-3 backdrop-blur-sm"
            onClick={() => setLightbox(null)}
            role="dialog"
            aria-label="Shared media viewer"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <motion.div
              initial={{ scale: 0.92 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.95 }}
              className="max-h-full max-w-full"
              onClick={(event) => event.stopPropagation()}
            >
              <SecureMedia
                src={lightbox.src}
                kind={lightbox.kind}
                cryptoKey={mediaKey}
                loading="eager"
                alt="Shared media"
                className="max-h-[92vh] max-w-[94vw] rounded-2xl object-contain shadow-2xl"
              />
            </motion.div>
            <div className="absolute right-3 top-3 flex gap-2">
              {!isEncryptedMediaUrl(lightbox.src) && (
                <a
                  href={lightbox.src}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(event) => event.stopPropagation()}
                  className="rounded-full bg-white/15 px-3 py-1.5 text-xs text-white backdrop-blur hover:bg-white/25"
                >
                  Open ↗
                </a>
              )}
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="grid h-8 w-8 place-items-center rounded-full bg-white/15 text-sm text-white backdrop-blur hover:bg-white/25"
                aria-label="Close media viewer"
              >
                ✕
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
