'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import type { ChatMessage, InteractionAction } from '@luminova/types';
import { Events } from '@/lib/events';
import { getSocket } from '@/lib/socket';
import { uploadMedia } from '@/lib/upload-client';
import {
  SNAP_FILTER_CATEGORIES,
  deleteCustomSnapFilter,
  drawSnapVideoFrame,
  filterVideoStyle,
  getAllSnapFilters,
  getSnapFilter,
  saveCustomSnapFilter,
  type SnapFaceFeature,
  type SnapFilter,
  type SnapFilterCategory,
} from '@/lib/snap-filters';
import { SnapFilterOverlay } from './SnapFilterOverlay';
import { openPermissionsPanel } from './PermissionsPanel';
import { SecureMedia } from './SecureMedia';

type SnapSignal =
  | { type: 'invite' }
  | { type: 'accept' }
  | { type: 'decline' }
  | { type: 'bye' }
  | { type: 'offer'; sdp: RTCSessionDescriptionInit }
  | { type: 'answer'; sdp: RTCSessionDescriptionInit }
  | { type: 'ice'; candidate: RTCIceCandidateInit }
  | { type: 'filter'; filterId: string }
  | { type: 'setFilter'; filterId: string };

import { iceServersNow } from '@/lib/ice';

function mediaError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Camera & microphone need your approval. Tap the lock / camera icon in the address bar, allow them, then try again.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No camera was found on this device. You can still receive snaps from your partner.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Another app is using your camera. Close it and try again.';
  }
  return 'Could not start the camera. Allow camera access when your browser asks, then retry.';
}

type CapturePreview =
  | { kind: 'photo'; url: string; blob: Blob; filterId: string }
  | { kind: 'video'; url: string; blob: Blob; filterId: string };

export function SnapPanel({
  roomId,
  roomCode,
  roomToken,
  messages = [],
  mediaKey = null,
  partnerSeenId = null,
  myId,
  myName,
  partnerId,
  partnerName,
  partnerOnline,
  onSendMessage,
  onAction,
  incomingOffer = null,
  joinRequestKey = 0,
  onInviteConsumed,
}: {
  roomId: string | null;
  /** Room code / invite token for authenticating uploads. */
  roomCode: string;
  roomToken: string;
  /** Room chat history, used for the snap inbox strip. */
  messages?: ChatMessage[];
  /** Room E2EE key used to encrypt snaps on-device before upload. */
  mediaKey?: CryptoKey | null;
  partnerSeenId?: string | null;
  myId: string;
  myName: string;
  partnerId: string | null;
  partnerName?: string | null;
  partnerOnline?: boolean;
  onSendMessage: (text: string, kind: 'image' | 'video', replyToId?: string | null) => void;
  onAction: (action: InteractionAction) => void;
  /**
   * Live snap offer stored by the room shell while this panel was unmounted
   * (partner invited from another tab). Consumed on mount.
   */
  incomingOffer?: RTCSessionDescriptionInit | null;
  /** Bumped when the partner taps "Join live snap" on the room banner. */
  joinRequestKey?: number;
  /** Lets the room shell clear its stored offer/invite banner. */
  onInviteConsumed?: () => void;
}) {
  const [category, setCategory] = useState<SnapFilterCategory | 'all'>('all');
  const [filterId, setFilterId] = useState('none');
  const [partnerFilterId, setPartnerFilterId] = useState('none');
  const [filterTarget, setFilterTarget] = useState<'me' | 'partner'>('me');
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [mode, setMode] = useState<'photo' | 'video'>('photo');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [preview, setPreview] = useState<CapturePreview | null>(null);
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  // Co-host live session
  const [cohost, setCohost] = useState<'idle' | 'calling' | 'incoming' | 'connecting' | 'live'>('idle');
  const [cohostError, setCohostError] = useState('');
  const [offerReady, setOfferReady] = useState(false);
  // Filter tray search + custom filter creator
  const [filterQuery, setFilterQuery] = useState('');
  const [trayWindow, setTrayWindow] = useState(24);
  const [favOnly, setFavOnly] = useState(false);
  const [favs, setFavs] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem('luminova.snapFavorites.v1');
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
    } catch {
      return [];
    }
  });
  const toggleFav = useCallback((id: string) => {
    setFavs((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      try {
        window.localStorage.setItem('luminova.snapFavorites.v1', JSON.stringify(next));
      } catch {
        /* storage blocked: favorites last for this session */
      }
      return next;
    });
  }, []);
  const [customVersion, setCustomVersion] = useState(0);
  const [showCreator, setShowCreator] = useState(false);
  const [creatorName, setCreatorName] = useState('');
  const [creatorCaption, setCreatorCaption] = useState('');
  const [creatorGrade, setCreatorGrade] = useState('saturate(1.18) contrast(1.05) brightness(1.06)');
  const [creatorBeauty, setCreatorBeauty] = useState(0.6);
  const [creatorFeatures, setCreatorFeatures] = useState<SnapFaceFeature[]>(['blush']);
  const [creatorSticker, setCreatorSticker] = useState('💖');
  // Status stories (24h) viewer
  const [viewingStatus, setViewingStatus] = useState<number | null>(null);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const previewVideoRef = useRef<HTMLVideoElement>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const statusRef = useRef<HTMLInputElement>(null);
  const pendingStatusRef = useRef(false);
  const streamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const pendingOfferRef = useRef<RTCSessionDescriptionInit | null>(null);
  const iceQueueRef = useRef<RTCIceCandidateInit[]>([]);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const recordLoopRef = useRef(0);
  const recordTimerRef = useRef<number | null>(null);
  const propsRef = useRef({ roomId, myId, partnerId });
  propsRef.current = { roomId, myId, partnerId };
  const filtersRef = useRef({ mine: filterId, theirs: partnerFilterId });
  filtersRef.current = { mine: filterId, theirs: partnerFilterId };
  const cohostRef = useRef(cohost);
  cohostRef.current = cohost;
  const roleRef = useRef<'caller' | 'callee' | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptsRef = useRef(0);
  const restartIceRef = useRef<(pc: RTCPeerConnection) => Promise<void>>(async () => {});
  const uploadAuth = useMemo(
    () =>
      roomId && roomCode && roomToken
        ? { roomCode, roomId, inviteToken: roomToken, userId: myId }
        : null,
    [myId, roomCode, roomId, roomToken],
  );

  const filters = useMemo(() => {
    const all = getAllSnapFilters();
    const query = filterQuery.trim().toLowerCase();
    return all.filter(
      (f) =>
        (category === 'all' || f.category === category) &&
        (!favOnly || favs.includes(f.id)) &&
        (!query ||
          f.label.toLowerCase().includes(query) ||
          f.id.includes(query) ||
          f.category.includes(query)),
    );
    // customVersion re-runs this after the creator saves a new filter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, filterQuery, customVersion, favOnly, favs]);
  // The catalogue has 1,100+ looks: render a window, search/load-more the rest.
  const visibleTrayFilters = useMemo(() => filters.slice(0, trayWindow), [filters, trayWindow]);

  useEffect(() => {
    setTrayWindow(24);
  }, [category, customVersion, filterQuery, favOnly]);
  const activeFilter = getSnapFilter(filterId);
  // Status stories: snaps flagged &status=1, visible for 24 hours.
  const statusStories = useMemo(() => {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    return messages
      .filter(
        (message) =>
          !message.deletedAt &&
          (message.kind === 'image' || message.kind === 'video') &&
          /[?&]status=1/.test(message.text) &&
          message.createdAt > cutoff,
      )
      .slice()
      .reverse();
  }, [messages]);
  // Shared snaps (photos & videos) from room chat, newest first.
  const snapMessages = useMemo(
    () =>
      messages
        .filter((message) => !message.deletedAt && (message.kind === 'image' || message.kind === 'video'))
        .slice(-8)
        .reverse(),
    [messages],
  );
  const seenSource = useMemo(
    () => (partnerSeenId ? messages.find((message) => message.id === partnerSeenId) ?? null : null),
    [messages, partnerSeenId],
  );

  const sendSignal = useCallback((toUserId: string | null | undefined, signal: SnapSignal) => {
    const rid = propsRef.current.roomId;
    if (!rid || !toUserId) return;
    getSocket().emit(Events.SNAP_SIGNAL, { roomId: rid, toUserId, signal });
  }, []);

  const attachLocal = useCallback((stream: MediaStream | null) => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = stream;
      if (stream) void localVideoRef.current.play().catch(() => undefined);
    }
  }, []);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    attachLocal(null);
    setCameraOn(false);
  }, [attachLocal]);

  const cleanupPeer = useCallback(() => {
    if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
    recordTimerRef.current = null;
    if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
    reconnectTimerRef.current = null;
    reconnectAttemptsRef.current = 0;
    roleRef.current = null;
    const pc = pcRef.current;
    pcRef.current = null;
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.oniceconnectionstatechange = null;
      pc.close();
    }
    remoteStreamRef.current?.getTracks().forEach((track) => track.stop());
    remoteStreamRef.current = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    pendingOfferRef.current = null;
    iceQueueRef.current = [];
  }, []);

  const startCamera = useCallback(async (nextFacing: 'user' | 'environment' = facing, withAudio = false) => {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('This browser cannot open the camera. Try Chrome, Edge, or the Luminova app.');
      return null;
    }
    setCameraBusy(true);
    try {
      // Constraint ladder: ideal HD first, then facing-only, then any camera.
      // Many Androids reject the HD ideal with OverconstrainedError and then
      // show an empty interface — a simpler request still opens the real feed.
      const audioConstraint = withAudio
        ? { echoCancellation: true, noiseSuppression: true }
        : false;
      const attempt = (video: MediaTrackConstraints | boolean, audio: boolean | MediaTrackConstraints = withAudio ? audioConstraint : false) =>
        navigator.mediaDevices.getUserMedia({ video, audio });
      let stream: MediaStream;
      try {
        stream = await attempt({
          facingMode: nextFacing,
          width: { ideal: 1280 },
          height: { ideal: 720 },
        });
      } catch (firstError) {
        const firstName = firstError instanceof DOMException ? firstError.name : '';
        // If the mic was blocked but the camera is allowed, still open the
        // camera (snaps don't need audio until "Snap together").
        if (withAudio && (firstName === 'NotAllowedError' || firstName === 'SecurityError')) {
          try {
            stream = await attempt(true, false);
          } catch {
            throw firstError;
          }
        } else if (
          firstName === 'OverconstrainedError' ||
          firstName === 'NotFoundError' ||
          firstName === 'DevicesNotFoundError' ||
          firstName === 'TypeError'
        ) {
          // Constraint ladder: facing-only → any camera → explicit deviceId
          // (some Android WebViews only honour an exact deviceId).
          try {
            stream = await attempt({ facingMode: nextFacing });
          } catch {
            try {
              stream = await attempt(true);
            } catch (thirdError) {
              const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
              const cameras = devices.filter((device) => device.kind === 'videoinput' && device.deviceId);
              const pick =
                cameras.find((camera) =>
                  nextFacing === 'environment'
                    ? /back|rear|environment|world/i.test(camera.label)
                    : /front|user|face|selfie/i.test(camera.label),
                ) ?? cameras[0];
              if (!pick) throw thirdError;
              stream = await attempt({ deviceId: { exact: pick.deviceId } });
            }
          }
        } else {
          throw firstError;
        }
      }
      // Stop the previous camera tracks only once the new ones are live.
      const previous = streamRef.current;
      streamRef.current = stream;
      previous?.getTracks().forEach((track) => track.stop());
      attachLocal(stream);
      setCameraOn(true);
      // If a co-host call is running, swap the outgoing camera track.
      const pc = pcRef.current;
      if (pc) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        const track = stream.getVideoTracks()[0];
        if (sender && track) await sender.replaceTrack(track).catch(() => undefined);
      }
      return stream;
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      setError(mediaError(err));
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        openPermissionsPanel('Allow camera access to see your real camera feed in snaps. ' + mediaError(err));
      }
      return null;
    } finally {
      setCameraBusy(false);
    }
  }, [attachLocal, facing]);

  const ensureAudio = useCallback(async () => {
    const current = streamRef.current;
    if (!current) return null;
    if (current.getAudioTracks().length > 0) return current;
    try {
      const voice = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      voice.getAudioTracks().forEach((track) => current.addTrack(track));
      const pc = pcRef.current;
      const audioTrack = voice.getAudioTracks()[0];
      if (pc && audioTrack) pc.addTrack(audioTrack, current);
      return current;
    } catch {
      // Video without sound still works.
      return current;
    }
  }, []);

  const flipCamera = useCallback(async () => {
    const next = facing === 'user' ? 'environment' : 'user';
    setFacing(next);
    if (cameraOn) await startCamera(next, false);
  }, [cameraOn, facing, startCamera]);

  // ------------------------------------------------------------------ filters
  const chooseFilter = useCallback((nextId: string) => {
    if (filterTarget === 'partner' && cohostRef.current === 'live' && propsRef.current.partnerId) {
      setPartnerFilterId(nextId);
      sendSignal(propsRef.current.partnerId, { type: 'setFilter', filterId: nextId });
    } else {
      setFilterId(nextId);
      sendSignal(propsRef.current.partnerId, { type: 'filter', filterId: nextId });
    }
    onAction('TAP');
  }, [filterTarget, onAction, sendSignal]);

  // ---------------------------------------------------------- upload snap --
  /** Bake the chosen look into an uploaded photo (same canvas path as camera). */
  const bakeUploadedPhoto = useCallback(async (file: File, bakeFilterId: string): Promise<Blob> => {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('Could not read that photo.'));
        image.src = url;
      });
      const scale = Math.min(1, 1280 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round((img.naturalWidth || 720) * scale);
      canvas.height = Math.round((img.naturalHeight || 1280) * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return file;
      drawSnapVideoFrame(ctx, img, bakeFilterId, canvas.width, canvas.height, false);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
      return blob ?? file;
    } finally {
      URL.revokeObjectURL(url);
    }
  }, []);

  const onUploadChosen = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>, asStatus: boolean) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;
      setError('');
      pendingStatusRef.current = asStatus;
      try {
        if (file.type.startsWith('image/')) {
          const blob = await bakeUploadedPhoto(file, filterId).catch(() => file);
          setPreview({ kind: 'photo', url: URL.createObjectURL(blob), blob, filterId });
        } else if (file.type.startsWith('video/')) {
          setPreview({ kind: 'video', url: URL.createObjectURL(file), blob: file, filterId });
        } else {
          setError('Pick a photo or a video to upload as a snap.');
          pendingStatusRef.current = false;
          return;
        }
        onAction('TAP');
      } catch {
        setError('Could not open that file. Try a JPG, PNG or MP4.');
        pendingStatusRef.current = false;
      }
    },
    [bakeUploadedPhoto, filterId, onAction],
  );

  const saveCreatorFilter = useCallback(() => {
    const name = creatorName.trim() || 'My filter';
    const glyph = (creatorSticker.trim() || '💖').split(/\s+/)[0];
    const filter: SnapFilter = {
      id: `custom-${Date.now().toString(36)}`,
      label: name,
      emoji: glyph,
      category: 'cute',
      css: creatorGrade,
      tint: 'rgba(255,150,180,0.08)',
      features: creatorFeatures,
      stickers: [
        { glyph, x: 16, y: 20, size: 0.13, rotate: -10, opacity: 0.9 },
        { glyph, x: 84, y: 22, size: 0.12, rotate: 12, opacity: 0.9 },
        { glyph, x: 82, y: 78, size: 0.11, rotate: 8, opacity: 0.85 },
      ],
      caption: creatorCaption.trim() || name,
      captionColor: '#e3f0ff',
      vignette: true,
      beauty: creatorBeauty,
    };
    saveCustomSnapFilter(filter);
    setCustomVersion((value) => value + 1);
    setCategory('all');
    setFilterQuery('');
    setFilterId(filter.id);
    setShowCreator(false);
    setNotice(`Filter "${name}" created 💖 — it's now at the front of your tray.`);
  }, [creatorBeauty, creatorCaption, creatorFeatures, creatorGrade, creatorName, creatorSticker]);

  const removeCustomFilter = useCallback(
    (id: string) => {
      deleteCustomSnapFilter(id);
      setCustomVersion((value) => value + 1);
      if (filterId === id) setFilterId('none');
    },
    [filterId],
  );

  // Auto-advance the status viewer for photos.
  useEffect(() => {
    if (viewingStatus === null) return;
    const story = statusStories[viewingStatus];
    if (!story || story.kind !== 'image') return;
    const timer = window.setTimeout(() => {
      setViewingStatus((current) =>
        current !== null && current + 1 < statusStories.length ? current + 1 : null,
      );
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [statusStories, viewingStatus]);

  // ------------------------------------------------------------- capture -----
  const capturePhoto = useCallback(async () => {
    const video = localVideoRef.current;
    if (!video || video.readyState < 2) return;
    const w = video.videoWidth || 720;
    const h = video.videoHeight || 1280;
    const scale = Math.min(1, 1280 / Math.max(w, h));
    const cw = Math.round(w * scale);
    const ch = Math.round(h * scale);
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawSnapVideoFrame(ctx, video, filterId, cw, ch, facing === 'user');
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    if (!blob) {
      setError('Could not capture that photo. Try again.');
      return;
    }
    setPreview({ kind: 'photo', url: URL.createObjectURL(blob), blob, filterId });
    onAction('TAP');
  }, [facing, filterId, onAction]);

  const stopRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  }, []);

  const startRecording = useCallback(async () => {
    const video = localVideoRef.current;
    if (!video || video.readyState < 2) return;
    if (typeof MediaRecorder === 'undefined') {
      setError('Video snaps are not supported in this browser. Try Chrome/Edge, or take a photo snap.');
      return;
    }
    setError('');
    const stream = await ensureAudio();
    if (!stream) return;
    const w = video.videoWidth || 720;
    const h = video.videoHeight || 1280;
    const scale = Math.min(1, 960 / Math.max(w, h));
    const cw = Math.round(w * scale);
    const ch = Math.round(h * scale);
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    recordCanvasRef.current = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    const draw = () => {
      drawSnapVideoFrame(ctx, video, filtersRef.current.mine, cw, ch, facing === 'user');
      raf = requestAnimationFrame(draw);
    };
    draw();
    recordLoopRef.current = raf;
    const streamOut = canvas.captureStream(30);
    stream.getAudioTracks().forEach((track) => streamOut.addTrack(track));
    recordStreamRef.current = streamOut;
    const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find((type) =>
      MediaRecorder.isTypeSupported(type),
    );
    const recorder = new MediaRecorder(streamOut, mime ? { mimeType: mime } : undefined);
    recorderRef.current = recorder;
    chunksRef.current = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunksRef.current.push(event.data);
    };
    recorder.onstop = () => {
      cancelAnimationFrame(recordLoopRef.current);
      setRecording(false);
      setRecordSeconds(0);
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      streamOut.getVideoTracks().forEach((track) => track.stop());
      const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'video/webm' });
      chunksRef.current = [];
      recordStreamRef.current = null;
      recordCanvasRef.current = null;
      if (blob.size > 0) {
        setPreview({ kind: 'video', url: URL.createObjectURL(blob), blob, filterId: filtersRef.current.mine });
      }
    };
    recorder.start(250);
    setRecording(true);
    setRecordSeconds(0);
    const startedAt = Date.now();
    recordTimerRef.current = window.setInterval(() => {
      const seconds = Math.floor((Date.now() - startedAt) / 1000);
      setRecordSeconds(seconds);
      if (seconds >= 30) stopRecording();
    }, 250);
    onAction('TAP');
  }, [ensureAudio, facing, onAction, stopRecording]);

  const discardPreview = useCallback(() => {
    setPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  // ------------------------------------------------------------------ send ---
  const sendSnap = useCallback(async () => {
    if (!preview || !roomId) return;
    if (!uploadAuth) {
      setError('Still connecting to your room — try sending that snap again in a second.');
      return;
    }
    const caption = preview.filterId !== 'none' ? getSnapFilter(preview.filterId).label : '';
    setSending(true);
    setError('');
    setNotice('');
    try {
      const isPhoto = preview.kind === 'photo';
      const videoExt = preview.blob.type.includes('mp4')
        ? 'mp4'
        : preview.blob.type.includes('quicktime')
          ? 'mov'
          : 'webm';
      const filename = isPhoto ? `snap-${Date.now()}.jpg` : `snap-${Date.now()}.${videoExt}`;
      const { url } = await uploadMedia({
        auth: uploadAuth,
        kind: 'snap',
        blob: preview.blob,
        filename,
        encryptKey: mediaKey,
      });
      // Keep the filter id on the URL so chat bubbles / the inbox can show
      // which look was used, even after the media is encrypted. Status snaps
      // carry &status=1 so they appear in the 24-hour status rail.
      const asStatus = pendingStatusRef.current;
      pendingStatusRef.current = false;
      let mediaUrl =
        preview.filterId !== 'none' ? `${url}&f=${encodeURIComponent(preview.filterId)}` : url;
      if (asStatus) mediaUrl += `${mediaUrl.includes('?') ? '&' : '?'}status=1`;
      onSendMessage(mediaUrl, isPhoto ? 'image' : 'video', null);
      setNotice(
        asStatus
          ? `Status posted 💫 — ${partnerName ?? 'Your partner'} can watch it for 24 hours.`
          : `${partnerName ?? 'Your partner'} got your ${isPhoto ? 'snap' : 'video snap'}${
              caption ? ` · ${caption}` : ''
            } 💌`,
      );
      discardPreview();
      onAction('HEART_EMOJI');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send that snap. Try again.');
    } finally {
      setSending(false);
    }
  }, [discardPreview, mediaKey, onAction, onSendMessage, partnerName, preview, roomId, uploadAuth]);

  // ------------------------------------------------------- co-host (WebRTC) --
  const ensurePeer = useCallback((targetId: string) => {
    if (pcRef.current) return pcRef.current;
    const pc = new RTCPeerConnection({ iceServers: iceServersNow() });
    pcRef.current = pc;
    pc.onicecandidate = (event) => {
      if (event.candidate) sendSignal(targetId, { type: 'ice', candidate: event.candidate.toJSON() });
    };
    pc.ontrack = (event) => {
      if (!remoteStreamRef.current) remoteStreamRef.current = new MediaStream();
      remoteStreamRef.current.addTrack(event.track);
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = remoteStreamRef.current;
        void remoteVideoRef.current.play().catch(() => undefined);
      }
    };
    const handleState = () => {
      if (pcRef.current !== pc) return;
      if (pc.connectionState === 'connected') {
        reconnectAttemptsRef.current = 0;
        if (reconnectTimerRef.current) {
          window.clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = null;
        }
        setCohost('live');
        return;
      }
      if (pc.connectionState === 'failed') {
        void restartIceRef.current(pc);
        return;
      }
      if (pc.connectionState === 'disconnected' && !reconnectTimerRef.current) {
        // Transient blips often recover by themselves; wait before restarting ICE.
        reconnectTimerRef.current = window.setTimeout(() => {
          reconnectTimerRef.current = null;
          if (pcRef.current === pc && pc.connectionState === 'disconnected') {
            void restartIceRef.current(pc);
          }
        }, 2500);
      }
    };
    pc.onconnectionstatechange = handleState;
    pc.oniceconnectionstatechange = handleState;
    return pc;
  }, [sendSignal]);

  // Caller-driven ICE restart + offer/answer renegotiation when the live feed drops.
  restartIceRef.current = async (pc) => {
    if (pcRef.current !== pc || cohostRef.current === 'idle') return;
    if (roleRef.current !== 'caller') {
      // Wait for the caller's fresh offer; only surface an error if it never lands.
      if (reconnectTimerRef.current) return;
      reconnectTimerRef.current = window.setTimeout(() => {
        reconnectTimerRef.current = null;
        if (pcRef.current === pc && pc.connectionState !== 'connected' && cohostRef.current !== 'idle') {
          setCohostError('The live feed dropped. Press “Snap together” to reconnect.');
        }
      }, 10000);
      return;
    }
    if (reconnectAttemptsRef.current >= 4) {
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
      setCohostError('The live feed dropped. Press “Snap together” to reconnect.');
      return;
    }
    reconnectAttemptsRef.current += 1;
    const target = propsRef.current.partnerId;
    if (!target) return;
    try {
      const offer = await pc.createOffer({
        iceRestart: true,
        offerToReceiveAudio: true,
        offerToReceiveVideo: true,
      });
      await pc.setLocalDescription(offer);
      sendSignal(target, { type: 'offer', sdp: offer });
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = window.setTimeout(() => {
        reconnectTimerRef.current = null;
        if (pcRef.current === pc && pc.connectionState !== 'connected' && cohostRef.current !== 'idle') {
          void restartIceRef.current(pc);
        }
      }, 5000);
    } catch {
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
      setCohostError('The live feed dropped. Press “Snap together” to reconnect.');
    }
  };

  const flushIce = useCallback(async (pc: RTCPeerConnection) => {
    const queued = iceQueueRef.current.splice(0);
    for (const candidate of queued) {
      await pc.addIceCandidate(candidate).catch(() => undefined);
    }
  }, []);

  const inviteCohost = useCallback(async () => {
    const target = propsRef.current.partnerId;
    if (!target || !propsRef.current.roomId) return;
    roleRef.current = 'caller';
    reconnectAttemptsRef.current = 0;
    setCohostError('');
    setCohost('calling');
    try {
      let stream = streamRef.current;
      if (!stream) stream = await startCamera(facing, true);
      if (!stream) {
        setCohost('idle');
        return;
      }
      await ensureAudio();
      const pc = ensurePeer(target);
      stream.getTracks().forEach((track) => {
        if (!pc.getSenders().some((sender) => sender.track === track)) pc.addTrack(track, stream);
      });
      const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
      await pc.setLocalDescription(offer);
      sendSignal(target, { type: 'invite' });
      sendSignal(target, { type: 'offer', sdp: offer });
      // If your partner is on another tab, the room shell stores this offer
      // and shows a banner; re-send once after a pause in case they join late.
      window.setTimeout(() => {
        if (cohostRef.current === 'calling' && pcRef.current === pc) {
          sendSignal(target, { type: 'invite' });
          sendSignal(target, { type: 'offer', sdp: offer });
        }
      }, 4000);
    } catch (err) {
      setCohostError(mediaError(err));
      setCohost('idle');
    }
  }, [ensureAudio, ensurePeer, facing, sendSignal, startCamera]);

  const acceptCohost = useCallback(async () => {
    const target = propsRef.current.partnerId;
    const offer = pendingOfferRef.current;
    if (!target || !offer) {
      setCohostError('The live invite is still arriving — try again in a second.');
      return;
    }
    roleRef.current = 'callee';
    setCohostError('');
    setCohost('connecting');
    try {
      let stream = streamRef.current;
      if (!stream) stream = await startCamera(facing, true);
      if (!stream) {
        setCohost('idle');
        return;
      }
      await ensureAudio();
      const pc = ensurePeer(target);
      stream.getTracks().forEach((track) => {
        if (!pc.getSenders().some((sender) => sender.track === track)) pc.addTrack(track, stream);
      });
      await pc.setRemoteDescription(offer);
      await flushIce(pc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      sendSignal(target, { type: 'accept' });
      sendSignal(target, { type: 'answer', sdp: answer });
      pendingOfferRef.current = null;
      setOfferReady(false);
      sendSignal(target, { type: 'filter', filterId: filtersRef.current.mine });
    } catch (err) {
      setCohostError(mediaError(err));
      setCohost('idle');
    }
  }, [ensureAudio, ensurePeer, facing, flushIce, sendSignal, startCamera]);

  const declineCohost = useCallback(() => {
    setCohost('idle');
    pendingOfferRef.current = null;
    setOfferReady(false);
    sendSignal(propsRef.current.partnerId, { type: 'decline' });
  }, [sendSignal]);

  const endCohost = useCallback(() => {
    sendSignal(propsRef.current.partnerId, { type: 'bye' });
    cleanupPeer();
    setCohost('idle');
    setFilterTarget('me');
  }, [cleanupPeer, sendSignal]);

  // The camera / live videos are conditionally mounted, so (re)attach their
  // streams whenever the layout switches between single view and split view.
  useEffect(() => {
    if (localVideoRef.current && streamRef.current && localVideoRef.current.srcObject !== streamRef.current) {
      localVideoRef.current.srcObject = streamRef.current;
      void localVideoRef.current.play().catch(() => undefined);
    }
    if (
      cohost === 'live' &&
      remoteVideoRef.current &&
      remoteStreamRef.current &&
      remoteVideoRef.current.srcObject !== remoteStreamRef.current
    ) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
      void remoteVideoRef.current.play().catch(() => undefined);
    }
  }, [cohost, cameraOn, preview]);

  // Filter for a partner who joins late / when cohost goes live.
  useEffect(() => {
    if (cohost !== 'live' || !partnerId) return;
    sendSignal(partnerId, { type: 'filter', filterId: filterId });
  }, [cohost, filterId, partnerId, sendSignal]);

  // Signal listener
  useEffect(() => {
    const socket = getSocket();
    const onSignal = (payload: { fromUserId?: string; toUserId?: string; signal?: SnapSignal }) => {
      if (!payload?.fromUserId || payload.toUserId !== propsRef.current.myId || !payload.signal) return;
      const signal = payload.signal;
      if (signal.type === 'invite') {
        if (cohostRef.current === 'idle') setCohost('incoming');
      } else if (signal.type === 'offer') {
        const pc = pcRef.current;
        if (
          pc &&
          pc.remoteDescription &&
          (cohostRef.current === 'live' || cohostRef.current === 'connecting')
        ) {
          // Renegotiation / ICE restart offer from the caller while live.
          void (async () => {
            try {
              await pc.setRemoteDescription(signal.sdp);
              await flushIce(pc);
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              sendSignal(payload.fromUserId, { type: 'answer', sdp: answer });
            } catch {
              if (pcRef.current === pc) {
                setCohostError('Could not reconnect the live feed. Try again.');
              }
            }
          })();
        } else {
          pendingOfferRef.current = signal.sdp;
          setOfferReady(true);
          setCohost((current) => (current === 'idle' || current === 'calling' ? 'incoming' : current));
        }
      } else if (signal.type === 'answer') {
        const pc = pcRef.current;
        if (pc) {
          void (async () => {
            try {
              await pc.setRemoteDescription(signal.sdp);
              await flushIce(pc);
              setCohost('live');
              sendSignal(payload.fromUserId, { type: 'filter', filterId: filtersRef.current.mine });
            } catch {
              setCohostError('Could not connect the live feed. Try again.');
            }
          })();
        }
      } else if (signal.type === 'ice') {
        const pc = pcRef.current;
        if (pc && pc.remoteDescription) void pc.addIceCandidate(signal.candidate).catch(() => undefined);
        else iceQueueRef.current.push(signal.candidate);
      } else if (signal.type === 'filter') {
        setPartnerFilterId(signal.filterId);
      } else if (signal.type === 'setFilter') {
        // Partner chose a filter for me — apply it to my own preview without bouncing it back.
        setFilterId(signal.filterId);
      } else if (signal.type === 'decline' || signal.type === 'bye') {
        cleanupPeer();
        setCohost('idle');
        if (signal.type === 'decline') setCohostError(`${partnerName ?? 'Your partner'} is busy right now — try again in a moment.`);
      }
    };
    socket.on(Events.SNAP_SIGNAL, onSignal);
    return () => {
      socket.off(Events.SNAP_SIGNAL, onSignal);
    };
  }, [cleanupPeer, flushIce, partnerName, sendSignal]);

  // Offers the room shell captured while this panel was on another tab:
  // adopt the offer so the in-panel banner can answer, and auto-accept when
  // the partner tapped "Join live snap" on the room banner.
  useEffect(() => {
    if (!incomingOffer) return;
    pendingOfferRef.current = incomingOffer;
    setOfferReady(true);
    setCohost((current) => (current === 'idle' ? 'incoming' : current));
  }, [incomingOffer]);

  useEffect(() => {
    if (joinRequestKey === 0) return;
    if (pendingOfferRef.current) {
      void acceptCohost();
      onInviteConsumed?.();
    }
    // acceptCohost is stable enough for this one-shot trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joinRequestKey]);

  // End the live co-host session if the partner drops offline.
  useEffect(() => {
    if (cohost !== 'live' || partnerOnline !== false) return;
    sendSignal(propsRef.current.partnerId, { type: 'bye' });
    cleanupPeer();
    setCohost('idle');
    setFilterTarget('me');
    setCohostError(`${partnerName ?? 'Your partner'} went offline — the live snap ended.`);
  }, [cleanupPeer, cohost, partnerName, partnerOnline, sendSignal]);

  useEffect(() => () => {
    stopCamera();
    cleanupPeer();
    if (preview) URL.revokeObjectURL(preview.url);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keyboard shortcut: Space captures, Esc discards preview.
  useEffect(() => {
    if (!cameraOn) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && /input|textarea|select/i.test(target.tagName)) return;
      if (event.key === 'Escape') {
        if (preview) discardPreview();
        else if (recording) stopRecording();
        return;
      }
      if (event.code === 'Space' && !preview && !sending) {
        event.preventDefault();
        if (mode === 'photo') void capturePhoto();
        else if (recording) stopRecording();
        else void startRecording();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cameraOn, capturePhoto, discardPreview, mode, preview, recording, sending, startRecording, stopRecording]);

  // Keep the preview video playing when a recorded clip is shown.
  useEffect(() => {
    if (preview?.kind === 'video' && previewVideoRef.current) {
      previewVideoRef.current.srcObject = null;
      previewVideoRef.current.src = preview.url;
      void previewVideoRef.current.play().catch(() => undefined);
    }
  }, [preview]);

  const liveTargetFilter = filterTarget === 'partner' && cohost === 'live' ? partnerFilterId : filterId;
  const canCohost = Boolean(roomId && partnerId);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow flex items-center gap-2">
            <span className="h-px w-6 bg-gradient-to-r from-[#ff2d55] to-transparent" aria-hidden="true" />
            couple snaps
          </p>
          <h2 className="mt-2 font-heading text-2xl font-bold sm:text-3xl">
            Snap together, <span className="gradient-text">wherever you are.</span>
          </h2>
          <p className="mt-1 max-w-xl text-sm text-white/55">
            Take filtered photos &amp; videos, co-host a live snap with your partner so you both see each other with the same
            cute filters, and send snaps straight to your chat.
          </p>
        </div>
        {cameraOn ? (
          <button type="button" className="btn-ghost text-xs" onClick={() => { stopCamera(); if (cohost !== 'idle') endCohost(); }}>
            Close camera
          </button>
        ) : null}
      </div>

      {/* Status rail — 24-hour stories for the two of you */}
      <div className="flex items-center gap-3 overflow-x-auto rounded-3xl border border-white/10 bg-white/[0.04] px-3 py-2.5" aria-label="Status stories">
        <button
          type="button"
          onClick={() => statusRef.current?.click()}
          className="flex shrink-0 flex-col items-center gap-1 text-[10px] font-semibold text-white/70 transition hover:text-white"
        >
          <span className="grid h-14 w-14 place-items-center rounded-full border-2 border-dashed border-[#1d7aff]/60 bg-[#1d7aff]/10 text-xl">＋</span>
          My status
        </button>
        {statusStories.length === 0 && (
          <p className="text-xs leading-snug text-white/45">
            No statuses yet — post a photo or video snap as your status and it stays here for 24 hours 💫
          </p>
        )}
        {statusStories.map((story, index) => (
          <button
            key={story.id}
            type="button"
            onClick={() => setViewingStatus(index)}
            className="group flex shrink-0 flex-col items-center gap-1 text-[10px] font-semibold text-white/70 transition hover:text-white"
            title={`${story.senderId === myId ? 'Your' : `${partnerName ?? 'Partner'}'s`} status`}
          >
            <span className="h-14 w-14 overflow-hidden rounded-full bg-black/50 ring-2 ring-[#1d7aff] ring-offset-2 ring-offset-[#0a2148] transition group-hover:scale-105">
              <SecureMedia
                src={story.text}
                kind={story.kind === 'video' ? 'video' : 'image'}
                cryptoKey={mediaKey}
                muted
                compact
                alt="Status story"
                className="h-full w-full object-cover"
              />
            </span>
            {story.senderId === myId ? 'You' : (partnerName ?? 'Partner')}
          </button>
        ))}
        <input ref={statusRef} type="file" accept="image/*,video/*" className="hidden" onChange={(event) => void onUploadChosen(event, true)} aria-label="Post a status photo or video" />
        <input ref={uploadRef} type="file" accept="image/*,video/*" className="hidden" onChange={(event) => void onUploadChosen(event, false)} aria-label="Upload a snap photo or video" />
      </div>

      {cohost === 'incoming' && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1d7aff]/40 bg-gradient-to-r from-[#ff2d55]/20 to-[#1d7aff]/15 p-3"
        >
          <p className="text-sm font-medium">
            📸 <strong>{partnerName ?? 'Your partner'}</strong> wants to snap together live!
          </p>
          <div className="flex gap-2">
            <button type="button" className="btn-primary px-4 py-1.5 text-xs" onClick={() => void acceptCohost()} disabled={!offerReady}>
              {offerReady ? 'Join live snap' : 'Connecting…'}
            </button>
            <button type="button" className="btn-ghost px-4 py-1.5 text-xs" onClick={declineCohost}>
              Not now
            </button>
          </div>
        </motion.div>
      )}

      {!cameraOn && !preview ? (
        <div className="relative overflow-hidden rounded-3xl border border-white/12 bg-gradient-to-br from-[#2a1238] via-[#0a2148] to-[#120a20] p-6 text-center sm:p-10">
          <div className="pointer-events-none absolute -left-10 -top-10 text-[9rem] opacity-20" aria-hidden="true">📸</div>
          <div className="pointer-events-none absolute -bottom-8 -right-6 text-[8rem] opacity-20" aria-hidden="true">💖</div>
          <div className="relative mx-auto max-w-md space-y-3">
            <p className="text-5xl">📸💞</p>
            <h3 className="font-heading text-xl font-bold sm:text-2xl">Your camera, their smile.</h3>
            <p className="text-sm text-white/60">
              Open the camera to try the couple filters, snap a photo or a 30-second video, and invite{' '}
              {partnerName ?? 'your partner'} into a live co-hosted snap so you both appear side-by-side with the filters on.
              Your camera only turns on when you tap below.
            </p>
            <button
              type="button"
              className="btn-primary mx-auto flex items-center gap-2 px-6 py-3 text-sm"
              onClick={() => void startCamera(facing, false)}
              disabled={cameraBusy}
            >
              {cameraBusy ? 'Opening camera…' : error ? '🔁 Try camera again' : '📷 Open camera'}
            </button>
            {error && (
              <div className="mx-auto flex max-w-sm flex-col gap-2 rounded-2xl border border-rose-300/30 bg-rose-400/10 px-3 py-2.5 text-left text-xs text-rose-100" role="alert">
                <span>{error}</span>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn-primary px-3 py-1.5 text-[11px]" onClick={() => void startCamera(facing, false)}>
                    Retry camera
                  </button>
                  <button
                    type="button"
                    className="btn-ghost px-3 py-1.5 text-[11px]"
                    onClick={() => openPermissionsPanel('Allow camera access for snaps and live video.')}
                  >
                    🔐 Check permissions
                  </button>
                </div>
              </div>
            )}
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                className="btn-ghost px-4 py-2 text-sm"
                onClick={() => uploadRef.current?.click()}
                title="Upload a photo or video from your device and send it as a filtered snap"
              >
                ⬆️ Upload snap
              </button>
              <button
                type="button"
                className="btn-ghost px-4 py-2 text-sm"
                onClick={() => statusRef.current?.click()}
                title="Post a photo or video as your 24-hour status"
              >
                💫 Post status
              </button>
            </div>
            {!partnerOnline && partnerId && (
              <p className="text-xs text-white/40">{partnerName ?? 'Your partner'} is offline — you can still send snaps and they will see them when they return.</p>
            )}
          </div>
        </div>
      ) : (
        <>
          {error && (
            <p className="rounded-xl border border-rose-300/30 bg-rose-400/10 px-3 py-2 text-xs text-rose-100" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="rounded-xl border border-emerald-300/30 bg-emerald-400/10 px-3 py-2 text-xs text-emerald-100" role="status">
              {notice}
            </p>
          )}
          {cohostError && (
            <p className="rounded-xl border border-amber-300/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-100" role="alert">
              {cohostError}
            </p>
          )}

          {cohost === 'live' ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {/* My live feed */}
              <div className="relative overflow-hidden rounded-3xl border border-white/15 bg-black">
                <div className="relative aspect-[3/4] w-full">
                  <video
                    ref={localVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`h-full w-full object-cover ${facing === 'user' ? 'scale-x-[-1]' : ''}`}
                    style={{ filter: filterVideoStyle(filterId) }}
                    aria-label="Your live snap feed"
                  />
                  <SnapFilterOverlay filterId={filterId} />
                  <span className="absolute left-2 top-2 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur">
                    You · {getSnapFilter(filterId).label}
                  </span>
                </div>
              </div>
              {/* Partner's live feed */}
              <div className="relative overflow-hidden rounded-3xl border border-[#1d7aff]/35 bg-black shadow-[0_0_40px_-12px_rgba(29, 122, 255,0.5)]">
                <div className="relative aspect-[3/4] w-full">
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    className="h-full w-full object-cover"
                    style={{ filter: filterVideoStyle(partnerFilterId) }}
                    aria-label="Partner live snap feed"
                  />
                  <SnapFilterOverlay filterId={partnerFilterId} />
                  <span className="absolute left-2 top-2 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-pink-100 backdrop-blur">
                    {partnerName ?? 'Partner'} · {getSnapFilter(partnerFilterId).label}
                  </span>
                  <span className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-emerald-500/80 px-2 py-0.5 text-[10px] font-bold text-white">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" /> LIVE
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="relative mx-auto w-full max-w-[min(100%,560px)]">
              <div className="relative aspect-[3/4] overflow-hidden rounded-[28px] border border-white/10 bg-black shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9)] sm:aspect-[4/5]">
                {preview ? (
                  preview.kind === 'photo' ? (
                    <img src={preview.url} alt="Captured snap preview" className="h-full w-full object-cover" />
                  ) : (
                    <video
                      ref={previewVideoRef}
                      src={preview.url}
                      playsInline
                      controls
                      loop
                      className="h-full w-full object-cover"
                      aria-label="Captured video snap preview"
                    />
                  )
                ) : (
                  <>
                    <video
                      ref={localVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className={`h-full w-full object-cover ${facing === 'user' ? 'scale-x-[-1]' : ''}`}
                      style={{ filter: filterVideoStyle(filterId) }}
                      aria-label="Camera preview"
                    />
                    <SnapFilterOverlay filterId={filterId} />
                  </>
                )}

                {preview && (
                  <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-between p-3">
                    <span className="rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur">
                      {getSnapFilter(preview.filterId).emoji} {getSnapFilter(preview.filterId).label}
                    </span>
                  </div>
                )}

                {!preview && (
                  <>
                    <div className="absolute inset-x-0 top-0 flex items-center justify-between p-3">
                      <span className="rounded-full bg-black/50 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur">
                        {activeFilter.emoji} {activeFilter.label}
                      </span>
                      {recording ? (
                        <span className="flex items-center gap-1.5 rounded-full bg-[#ff2d55] px-2.5 py-1 text-[11px] font-bold text-white">
                          <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
                          REC {String(Math.floor(recordSeconds / 60)).padStart(2, '0')}:{String(recordSeconds % 60).padStart(2, '0')}
                        </span>
                      ) : (
                        <span className="rounded-full bg-black/50 px-2.5 py-1 text-[11px] text-white/80 backdrop-blur">
                          {mode === 'photo' ? 'Photo' : 'Video · up to 30s'}
                        </span>
                      )}
                    </div>

                    {/* Snapchat-style horizontal filter carousel */}
                    {!recording && (
                      <div className="absolute inset-x-0 bottom-[92px] px-3">
                        <div className="scroll-thin flex snap-x snap-mandatory gap-2 overflow-x-auto pb-1" aria-label="Filter carousel">
                          {visibleTrayFilters.slice(0, 24).map((filter) => {
                            const selected = liveTargetFilter === filter.id;
                            return (
                              <button
                                key={filter.id}
                                type="button"
                                onClick={() => chooseFilter(filter.id)}
                                aria-pressed={selected}
                                aria-label={`Apply ${filter.label} filter`}
                                className={`relative flex w-[58px] shrink-0 snap-center flex-col items-center gap-1 rounded-2xl p-1 transition ${
                                  selected ? 'bg-white/15 ring-2 ring-[#ff2d55]' : 'bg-black/25 hover:bg-black/40'
                                }`}
                              >
                                <span className="relative block h-12 w-12 overflow-hidden rounded-full border-2 border-white/30 bg-[#0a2148]">
                                  <span
                                    className="absolute inset-0 block"
                                    style={{
                                      background:
                                        'radial-gradient(circle at 50% 36%, rgba(255,214,196,0.98) 0 18%, rgba(255,214,196,0) 19%), linear-gradient(160deg, #3d2360 0%, #241335 55%, #0a2148 100%)',
                                      filter: filterVideoStyle(filter.id),
                                    }}
                                  />
                                  <SnapFilterOverlay filterId={filter.id} compact />
                                </span>
                                <span className="max-w-full truncate text-[9px] font-semibold text-white/90">{filter.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-4 bg-gradient-to-t from-black/70 to-transparent px-4 pb-4 pt-10">
                      <button
                        type="button"
                        onClick={() => void flipCamera()}
                        className="grid h-11 w-11 place-items-center rounded-full bg-white/15 text-lg text-white backdrop-blur transition hover:bg-white/25"
                        title="Flip camera"
                        aria-label="Flip camera"
                      >
                        🔄
                      </button>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.9 }}
                        onClick={() => {
                          if (mode === 'photo') void capturePhoto();
                          else if (recording) stopRecording();
                          else void startRecording();
                        }}
                        disabled={cameraBusy}
                        className={`relative grid h-18 w-18 place-items-center rounded-full border-4 text-2xl shadow-2xl transition ${
                          recording
                            ? 'border-white bg-[#ff2d55]'
                            : 'border-white/85 bg-gradient-to-br from-[#ff2d55] to-[#1d7aff] hover:brightness-110'
                        }`}
                        style={{ width: 72, height: 72 }}
                        aria-label={mode === 'photo' ? 'Take photo snap' : recording ? 'Stop recording' : 'Start recording video snap'}
                      >
                        {mode === 'photo' ? '📸' : recording ? '■' : '🎥'}
                      </motion.button>
                      <button
                        type="button"
                        onClick={() => setMode((current) => (current === 'photo' ? 'video' : 'photo'))}
                        disabled={recording}
                        className="grid h-11 min-w-11 place-items-center rounded-full bg-white/15 px-3 text-xs font-bold text-white backdrop-blur transition hover:bg-white/25 disabled:opacity-40"
                        title="Switch photo / video"
                      >
                        {mode === 'photo' ? '🎥' : '📷'}
                      </button>
                    </div>
                  </>
                )}

                {preview && (
                  <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-2.5 bg-gradient-to-t from-black/80 to-transparent px-4 pb-4 pt-12">
                    <button
                      type="button"
                      onClick={discardPreview}
                      disabled={sending}
                      className="rounded-full border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/20 disabled:opacity-50"
                    >
                      Retake
                    </button>
                    <button
                      type="button"
                      onClick={() => void sendSnap()}
                      disabled={sending || !roomId}
                      className="btn-primary flex items-center gap-2 px-5 py-2.5 text-sm"
                    >
                      {sending ? 'Sending…' : `💌 Send to ${partnerName ?? 'my love'}`}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Co-host controls */}
          {cohost !== 'live' && (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                className="btn-primary flex items-center gap-2 px-4 py-2 text-sm"
                onClick={() => void inviteCohost()}
                disabled={!canCohost || cohost === 'calling' || cohost === 'connecting'}
                title={canCohost ? 'Invite your partner to a live co-hosted snap' : 'Your partner needs to join the room first'}
              >
                {cohost === 'calling' ? '📡 Inviting…' : cohost === 'connecting' ? 'Connecting…' : '📡 Snap together (live)'}
              </button>
              {cohost === 'calling' && (
                <button type="button" className="btn-ghost px-4 py-2 text-sm" onClick={endCohost}>
                  Cancel invite
                </button>
              )}
              {!canCohost && <span className="text-xs text-white/40">Your partner needs to join the room to co-host.</span>}
            </div>
          )}

          {/* Filters */}
          <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-3 sm:p-4">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter categories">
                {SNAP_FILTER_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={category === cat.id}
                    onClick={() => setCategory(cat.id)}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      category === cat.id
                        ? 'bg-gradient-to-r from-[#ff2d55] to-[#1d7aff] text-white shadow-lg shadow-[#ff2d55]/25'
                        : 'border border-white/10 bg-white/5 text-white/60 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {cat.emoji} {cat.label}
                  </button>
                ))}
              </div>
              {cohost === 'live' && (
                <div className="flex items-center gap-1.5 rounded-full border border-white/10 bg-black/25 p-1">
                  <span className="pl-2 text-[11px] font-medium text-white/50">Filter for</span>
                  {(['me', 'partner'] as const).map((target) => (
                    <button
                      key={target}
                      type="button"
                      onClick={() => setFilterTarget(target)}
                      aria-pressed={filterTarget === target}
                      className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                        filterTarget === target
                          ? 'bg-gradient-to-r from-[#ff2d55] to-[#1d7aff] text-white'
                          : 'text-white/60 hover:text-white'
                      }`}
                    >
                      {target === 'me' ? 'Me' : partnerName ?? 'Partner'}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="mb-2.5 flex flex-wrap items-center gap-2">
              <input
                className="input h-9 min-w-[150px] flex-1 py-1 text-xs sm:max-w-[240px]"
                value={filterQuery}
                onChange={(event) => setFilterQuery(event.target.value)}
                placeholder="🔍 Search 1,100+ looks…"
                aria-label="Search snap filters"
              />
              <button
                type="button"
                aria-pressed={favOnly}
                onClick={() => setFavOnly((value) => !value)}
                className={`flex-none rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  favOnly
                    ? 'bg-gradient-to-r from-amber-400 to-pink-500 text-white shadow-lg shadow-amber-500/20'
                    : 'border border-white/10 bg-white/5 text-white/60 hover:bg-white/10 hover:text-white'
                }`}
                title="Show only filters you starred"
              >
                ⭐ Favorites {favs.length ? `(${favs.length})` : ''}
              </button>
              <button
                type="button"
                className="btn-ghost flex-none px-3 py-1.5 text-xs"
                onClick={() => setShowCreator(true)}
                title="Design your own filter: grade, face features, stickers, caption and beauty glow"
              >
                ➕ Create filter
              </button>
              <span className="text-[10px] text-white/35">
                {filters.length.toLocaleString()} looks · showing {visibleTrayFilters.length}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {visibleTrayFilters.map((filter) => {
                const selected = liveTargetFilter === filter.id;
                const isCustom = filter.id.startsWith('custom-');
                const isFav = favs.includes(filter.id);
                return (
                  <div key={filter.id} className="group relative">
                    <button
                      type="button"
                      onClick={() => chooseFilter(filter.id)}
                      aria-pressed={selected}
                      aria-label={`Apply ${filter.label} filter`}
                      className={`relative flex w-full flex-col gap-1 rounded-2xl border p-1.5 text-left transition ${
                        selected
                          ? 'border-[#1d7aff] bg-[#1d7aff]/15 shadow-[0_10px_30px_-12px_rgba(29, 122, 255,0.8)]'
                          : 'border-white/10 bg-white/[0.04] hover:border-white/25 hover:bg-white/[0.08]'
                      }`}
                    >
                      {/* Live look preview: a synthetic portrait run through the
                          filter's real grade + overlay so you see the look before applying it. */}
                      <span className="relative block aspect-[3/4] w-full overflow-hidden rounded-xl bg-[#0a2148]">
                        <span
                          className="absolute inset-0 block"
                          style={{
                            background:
                              'radial-gradient(circle at 50% 36%, rgba(255,214,196,0.98) 0 16%, rgba(255,214,196,0) 17%), radial-gradient(ellipse at 50% 100%, rgba(255,110,170,0.9) 0 38%, rgba(255,110,170,0) 39%), linear-gradient(160deg, #3d2360 0%, #241335 55%, #0a2148 100%)',
                            filter: filterVideoStyle(filter.id),
                          }}
                        />
                        <SnapFilterOverlay filterId={filter.id} compact />
                        {selected && (
                          <span className="absolute bottom-1 left-1 rounded-full bg-[#1d7aff] px-1.5 py-0.5 text-[9px] font-bold text-white">
                            ON
                          </span>
                        )}
                      </span>
                      <span className="flex items-center gap-1 px-0.5 pb-0.5">
                        <span className="text-sm leading-none" aria-hidden="true">{filter.emoji}</span>
                        <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-white/85">{filter.label}</span>
                      </span>
                      {isCustom && (
                        <span className="absolute -left-1 -top-1 rounded-full bg-[#ff9db0] px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide text-[#2a1020]">
                          mine
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        toggleFav(filter.id);
                      }}
                      aria-label={isFav ? `Remove ${filter.label} from favorites` : `Add ${filter.label} to favorites`}
                      title={isFav ? 'Remove from favorites' : 'Add to favorites'}
                      className={`absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full text-[11px] backdrop-blur transition ${
                        isFav ? 'bg-amber-400 text-amber-950' : 'bg-black/55 text-white/60 hover:bg-black/80 hover:text-amber-200'
                      }`}
                    >
                      {isFav ? '★' : '☆'}
                    </button>
                    {isCustom && (
                      <button
                        type="button"
                        onClick={() => removeCustomFilter(filter.id)}
                        aria-label={`Delete my filter ${filter.label}`}
                        title="Delete this custom filter"
                        className="absolute left-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-black/70 text-[10px] text-white/70 transition hover:bg-rose-500 hover:text-white"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            {visibleTrayFilters.length === 0 && (
              <p className="px-2 py-3 text-xs text-white/45">
                {favOnly
                  ? 'No favorites yet — tap ☆ on any look to keep it here.'
                  : `No filters match “${filterQuery}” — try “glow”, “kitty” or “rose”.`}
              </p>
            )}
            {filters.length > trayWindow && (
              <button
                type="button"
                className="btn-ghost mt-2 w-full px-3 py-2 text-xs"
                onClick={() => setTrayWindow((windowSize) => windowSize + 24)}
              >
                Load more looks · showing {visibleTrayFilters.length} of {filters.length.toLocaleString()}
              </button>
            )}
            {cohost === 'live' && (
              <p className="mt-1 text-[11px] text-white/45">
                Tap a filter to dress yourself up, or switch <strong>Filter for</strong> to {partnerName ?? 'your partner'} to pick
                their look — it changes live on both screens.
              </p>
            )}
            {cohost === 'live' && (
              <div className="mt-2 flex flex-wrap justify-center gap-2">
                <button type="button" className="btn-ghost px-4 py-1.5 text-xs" onClick={endCohost}>
                  End live snap
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {/* Snap inbox — shared photos & video snaps, decrypted on-device. */}
      <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-3 sm:p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-white/55">📬 Snap inbox</p>
          <span className="text-[10px] text-white/35">Private to your room · unlocked on your device</span>
        </div>
        {snapMessages.length === 0 ? (
          <p className="text-xs text-white/45">
            Snaps you and {partnerName ?? 'your partner'} send each other will land here.
          </p>
        ) : (
          <div className="scroll-thin flex gap-3 overflow-x-auto pb-1">
            {snapMessages.map((message) => {
              const mine = message.senderId === myId;
              const seenByPartner = Boolean(seenSource && message.createdAt <= seenSource.createdAt);
              const statusLabel = seenByPartner ? 'Seen' : partnerOnline ? 'Delivered' : 'Sent';
              return (
                <div key={message.id} className="w-32 shrink-0 space-y-1">
                  <div className="aspect-[3/4] overflow-hidden rounded-xl border border-white/10 bg-black/50">
                    <SecureMedia
                      src={message.text}
                      kind={message.kind === 'video' ? 'video' : 'image'}
                      cryptoKey={mediaKey}
                      controls={message.kind === 'video'}
                      muted
                      compact
                      alt={message.kind === 'video' ? 'Shared video snap' : 'Shared photo snap'}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-1 px-0.5 text-[10px] text-white/50">
                    <span className="truncate">{mine ? 'You' : message.senderName}</span>
                    <span
                      className={seenByPartner ? 'font-semibold text-emerald-300' : ''}
                      title={mine ? statusLabel : 'Received'}
                    >
                      {mine ? statusLabel : '💌'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Status viewer */}
      {viewingStatus !== null && statusStories[viewingStatus] && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Status story">
          <div className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-white/15 bg-black shadow-2xl">
            <div className="flex items-center gap-1 px-3 pt-3" aria-hidden="true">
              {statusStories.map((story, index) => (
                <span key={story.id} className={`h-1 flex-1 rounded-full ${index <= viewingStatus ? 'bg-[#1d7aff]' : 'bg-white/20'}`} />
              ))}
            </div>
            <p className="px-3 pt-2 text-xs text-white/60">
              {statusStories[viewingStatus].senderId === myId ? 'Your status' : `${partnerName ?? 'Partner'}'s status`} ·{' '}
              {new Date(statusStories[viewingStatus].createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
            </p>
            <div className="relative aspect-[3/4] w-full">
              <SecureMedia
                key={statusStories[viewingStatus].id}
                src={statusStories[viewingStatus].text}
                kind={statusStories[viewingStatus].kind === 'video' ? 'video' : 'image'}
                cryptoKey={mediaKey}
                controls={statusStories[viewingStatus].kind === 'video'}
                alt="Status story"
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                aria-label="Previous status"
                onClick={() => setViewingStatus((current) => (current !== null && current > 0 ? current - 1 : current))}
                className="absolute inset-y-0 left-0 w-1/3 text-left text-white/0"
              />
              <button
                type="button"
                aria-label="Next status"
                onClick={() =>
                  setViewingStatus((current) =>
                    current !== null && current + 1 < statusStories.length ? current + 1 : null,
                  )
                }
                className="absolute inset-y-0 right-0 w-1/3 text-right text-white/0"
              />
            </div>
            <div className="flex items-center justify-between px-3 py-2.5">
              <span className="text-[11px] text-white/45">
                {viewingStatus + 1} / {statusStories.length} · expires in 24h
              </span>
              <button type="button" className="btn-ghost px-3 py-1 text-xs" onClick={() => setViewingStatus(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom filter creator */}
      {showCreator && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/75 p-3 backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" aria-label="Create a snap filter">
          <div className="scroll-thin max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-white/15 bg-[#0a2148] p-4 shadow-2xl">
            <div className="mb-3 flex items-start justify-between gap-2">
              <div>
                <h3 className="font-heading text-base font-semibold">✨ Create your filter</h3>
                <p className="text-[11px] text-white/50">It lands on your face in snaps and calls — and bakes into photos you send.</p>
              </div>
              <button type="button" className="btn-ghost px-2.5 py-1 text-xs" onClick={() => setShowCreator(false)} aria-label="Close filter creator">
                ✕
              </button>
            </div>
            <label className="mb-2 block text-xs font-semibold text-white/70">
              Name
              <input className="input mt-1 h-9 w-full py-1 text-sm" value={creatorName} onChange={(event) => setCreatorName(event.target.value)} placeholder="e.g. My glow-up" maxLength={30} />
            </label>
            <label className="mb-2 block text-xs font-semibold text-white/70">
              Colour grade
              <select className="input mt-1 h-9 w-full py-1 text-sm" value={creatorGrade} onChange={(event) => setCreatorGrade(event.target.value)}>
                <option value="saturate(1.18) contrast(1.05) brightness(1.06)">💖 Rosy glow</option>
                <option value="saturate(1.08) brightness(1.1) contrast(0.97)">✨ Soft skin</option>
                <option value="sepia(0.18) saturate(1.15) brightness(1.03) contrast(1.04)">🌅 Golden hour</option>
                <option value="saturate(0.92) brightness(1.12) contrast(0.94) hue-rotate(-6deg)">🎀 Pastel dream</option>
                <option value="saturate(1.28) brightness(1.06) contrast(1.02)">🍑 Peachy pop</option>
                <option value="saturate(0.85) brightness(1.05) contrast(1.08) hue-rotate(8deg)">🌙 Moonlight</option>
                <option value="sepia(0.32) saturate(1.05) contrast(1.08) brightness(0.99)">📷 Vintage us</option>
                <option value="none">🙂 Natural</option>
              </select>
            </label>
            <fieldset className="mb-2">
              <legend className="text-xs font-semibold text-white/70">Face features (anchored to your face)</legend>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {(['cat-ears', 'bunny-ears', 'bear-ears', 'dog-ears', 'whiskers', 'nose', 'blush', 'halo', 'crown', 'veil', 'clown-nose', 'mustache', 'wings', 'hearts-eyes', 'monocle'] as SnapFaceFeature[]).map((feature) => {
                  const active = creatorFeatures.includes(feature);
                  return (
                    <button
                      key={feature}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setCreatorFeatures((current) =>
                          active ? current.filter((item) => item !== feature) : [...current, feature],
                        )
                      }
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                        active ? 'bg-gradient-to-r from-[#ff2d55] to-[#1d7aff] text-white' : 'border border-white/10 bg-white/5 text-white/60 hover:bg-white/10'
                      }`}
                    >
                      {feature}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <div className="mb-2 grid grid-cols-2 gap-2">
              <label className="block text-xs font-semibold text-white/70">
                Sticker emoji
                <input className="input mt-1 h-9 w-full py-1 text-center text-base" value={creatorSticker} onChange={(event) => setCreatorSticker(event.target.value)} maxLength={8} aria-label="Sticker emoji" />
              </label>
              <label className="block text-xs font-semibold text-white/70">
                Beauty glow · {Math.round(creatorBeauty * 100)}%
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={creatorBeauty}
                  onChange={(event) => setCreatorBeauty(Number(event.target.value))}
                  className="mt-2.5 w-full accent-pink-400"
                  aria-label="Beauty glow strength"
                />
              </label>
            </div>
            <label className="mb-3 block text-xs font-semibold text-white/70">
              Caption
              <input className="input mt-1 h-9 w-full py-1 text-sm" value={creatorCaption} onChange={(event) => setCreatorCaption(event.target.value)} placeholder="for you ♡" maxLength={40} />
            </label>
            <button type="button" className="btn-primary w-full px-4 py-2.5 text-sm" onClick={saveCreatorFilter}>
              💖 Save & use my filter
            </button>
            <p className="mt-2 text-center text-[10px] text-white/35">Saved on this device. Snapchat lenses can&apos;t be imported (they&apos;re proprietary) — this creator builds yours in the same spirit.</p>
          </div>
        </div>
      )}
    </div>
  );
}
