'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import type { ChatMessage, InteractionAction } from '@luminova/types';
import { Events } from '@/lib/events';
import { getSocket } from '@/lib/socket';
import { uploadMedia } from '@/lib/upload-client';
import {
  SNAP_FILTERS,
  SNAP_FILTER_CATEGORIES,
  drawSnapVideoFrame,
  filterVideoStyle,
  getSnapFilter,
  type SnapFilterCategory,
} from '@/lib/snap-filters';
import { SnapFilterOverlay } from './SnapFilterOverlay';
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

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];
if (process.env.NEXT_PUBLIC_TURN_URL) {
  ICE_SERVERS.push({
    urls: process.env.NEXT_PUBLIC_TURN_URL,
    username: process.env.NEXT_PUBLIC_TURN_USERNAME,
    credential: process.env.NEXT_PUBLIC_TURN_CREDENTIAL,
  });
} else {
  ICE_SERVERS.push({
    urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'],
    username: 'openrelayproject',
    credential: 'openrelayproject',
  });
}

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

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const previewVideoRef = useRef<HTMLVideoElement>(null);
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

  const filters = useMemo(
    () => SNAP_FILTERS.filter((f) => category === 'all' || f.category === category),
    [category],
  );
  const activeFilter = getSnapFilter(filterId);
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
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: nextFacing,
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: withAudio ? { echoCancellation: true, noiseSuppression: true } : false,
      });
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
      setError(mediaError(err));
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
      // which look was used, even after the media is encrypted.
      const mediaUrl =
        preview.filterId !== 'none' ? `${url}&f=${encodeURIComponent(preview.filterId)}` : url;
      onSendMessage(mediaUrl, isPhoto ? 'image' : 'video', null);
      setNotice(
        `${partnerName ?? 'Your partner'} got your ${isPhoto ? 'snap' : 'video snap'}${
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
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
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
            <span className="h-px w-6 bg-gradient-to-r from-[#FF4D67] to-transparent" aria-hidden="true" />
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

      {cohost === 'incoming' && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#FF5CF0]/40 bg-gradient-to-r from-[#FF4D67]/20 to-[#FF5CF0]/15 p-3"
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
        <div className="relative overflow-hidden rounded-3xl border border-white/12 bg-gradient-to-br from-[#2a1238] via-[#1a0f2b] to-[#120a20] p-6 text-center sm:p-10">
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
              onClick={() => void startCamera()}
              disabled={cameraBusy}
            >
              {cameraBusy ? 'Opening camera…' : '📷 Open camera'}
            </button>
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
              <div className="relative overflow-hidden rounded-3xl border border-[#FF5CF0]/35 bg-black shadow-[0_0_40px_-12px_rgba(255,92,240,0.5)]">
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
            <div className="relative mx-auto w-full max-w-[440px]">
              <div className="relative aspect-[3/4] overflow-hidden rounded-[28px] border border-white/15 bg-black shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9)]">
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
                        <span className="flex items-center gap-1.5 rounded-full bg-[#FF4D67] px-2.5 py-1 text-[11px] font-bold text-white">
                          <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
                          REC {String(Math.floor(recordSeconds / 60)).padStart(2, '0')}:{String(recordSeconds % 60).padStart(2, '0')}
                        </span>
                      ) : (
                        <span className="rounded-full bg-black/50 px-2.5 py-1 text-[11px] text-white/80 backdrop-blur">
                          {mode === 'photo' ? 'Photo' : 'Video · up to 30s'}
                        </span>
                      )}
                    </div>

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
                            ? 'border-white bg-[#FF4D67]'
                            : 'border-white/85 bg-gradient-to-br from-[#FF4D67] to-[#FF5CF0] hover:brightness-110'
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
                        ? 'bg-gradient-to-r from-[#FF4D67] to-[#FF5CF0] text-white shadow-lg shadow-[#FF4D67]/25'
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
                          ? 'bg-gradient-to-r from-[#FF4D67] to-[#FF5CF0] text-white'
                          : 'text-white/60 hover:text-white'
                      }`}
                    >
                      {target === 'me' ? 'Me' : partnerName ?? 'Partner'}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="scroll-thin flex gap-2 overflow-x-auto pb-2">
              {filters.map((filter) => {
                const selected = liveTargetFilter === filter.id;
                return (
                  <button
                    key={filter.id}
                    type="button"
                    onClick={() => chooseFilter(filter.id)}
                    aria-pressed={selected}
                    className={`relative flex w-[84px] shrink-0 flex-col items-center gap-1 rounded-2xl border px-2 py-2.5 text-center transition ${
                      selected
                        ? 'border-[#FF5CF0] bg-[#FF5CF0]/15 shadow-[0_10px_30px_-12px_rgba(255,92,240,0.8)]'
                        : 'border-white/10 bg-white/[0.04] hover:border-white/25 hover:bg-white/[0.08]'
                    }`}
                  >
                    <span className="text-2xl" aria-hidden="true">{filter.emoji}</span>
                    <span className="text-[11px] font-semibold leading-tight text-white/85">{filter.label}</span>
                  </button>
                );
              })}
            </div>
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
    </div>
  );
}
