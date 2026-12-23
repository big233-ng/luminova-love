'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { motion } from 'framer-motion';
import type { InteractionAction, MusicQueueItem, MusicState } from '@luminova/types';
import { Events } from '@/lib/events';
import { getSocket } from '@/lib/socket';
import {
  SNAP_FILTER_CATEGORIES,
  filterVideoStyle,
  getAllSnapFilters,
  getSnapFilter,
  type SnapFilterCategory,
} from '@/lib/snap-filters';
import { SnapFilterOverlay } from './SnapFilterOverlay';
import type { SavedPlaylist } from './MusicPanel';
import { openPermissionsPanel } from './PermissionsPanel';

const MusicPanel = dynamic(() => import('./MusicPanel').then((mod) => mod.MusicPanel), {
  ssr: false,
  loading: () => <div className="p-3 text-center text-xs text-white/45">Loading shared music…</div>,
});

type MusicLoadOptions = {
  queue?: MusicQueueItem[];
  queueIndex?: number;
  playing?: boolean;
  autoplay?: boolean;
  repeat?: MusicState['repeat'];
  fromIndex?: number;
  fromUrl?: string;
  time?: number;
};

type CallSignal =
  | { type: 'offer'; sdp: RTCSessionDescriptionInit }
  | { type: 'answer'; sdp: RTCSessionDescriptionInit }
  | { type: 'ice'; candidate: RTCIceCandidateInit }
  | { type: 'share'; sharing: boolean }
  | { type: 'filter'; filterId: string }
  | { type: 'setFilter'; filterId: string };

type CallStatus = 'idle' | 'calling' | 'incoming' | 'connected';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

// Optional TURN relay (set NEXT_PUBLIC_TURN_URL / _USERNAME / _CREDENTIAL) for strict NATs.
// Without one, fall back to the public Open Relay so calls still connect on
// mobile carriers. TURN only carries traffic when a direct path fails, and the
// media itself stays DTLS-encrypted end to end.
const TURN_URL = process.env.NEXT_PUBLIC_TURN_URL;
if (TURN_URL) {
  ICE_SERVERS.push({
    urls: TURN_URL,
    username: process.env.NEXT_PUBLIC_TURN_USERNAME,
    credential: process.env.NEXT_PUBLIC_TURN_CREDENTIAL,
  });
} else {
  ICE_SERVERS.push({
    urls: [
      'turn:openrelay.metered.ca:80',
      'turn:openrelay.metered.ca:443',
      'turn:openrelay.metered.ca:443?transport=tcp',
    ],
    username: 'openrelayproject',
    credential: 'openrelayproject',
  });
}

/** Friendly, actionable copy for the browser's permission/device errors. */
function mediaErrorMessage(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Camera and microphone need your approval. Tap the lock / camera icon in the address bar, allow both, then press Call again. Nothing is rejected automatically.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No camera or microphone was found on this device. You can still join with screen share.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Another app is using your camera or microphone. Close it (or the other call) and try again.';
  }
  if (name === 'OverconstrainedError') {
    return 'This camera does not support the requested mode. Try again — we will use a simpler setting.';
  }
  return 'Could not start the call. Allow camera/microphone access when your browser asks, then try again.';
}

export function CallPanel({
  roomId,
  myId,
  partnerId,
  partnerName,
  partnerOnline,
  music = null,
  musicTabOpen = false,
  onMusicLoad,
  onMusicSync,
  onMusicAction,
  onMusicLyrics,
  onSendRecording,
  savedPlaylists,
  onSavedPlaylistsChange,
}: {
  roomId: string | null;
  myId: string;
  partnerId: string | null;
  partnerName?: string | null;
  partnerOnline?: boolean;
  music?: MusicState | null;
  /** True while the main Music tab is mounted, so we don't create a second player. */
  musicTabOpen?: boolean;
  onMusicLoad?: (url: string, kind: MusicState['kind'], options?: MusicLoadOptions) => void;
  onMusicSync?: (playing: boolean, time: number, autoplay?: boolean, url?: string, repeat?: MusicState['repeat']) => void;
  onMusicAction?: (action: InteractionAction) => void;
  onMusicLyrics?: (lyrics: string) => void;
  /** Send an in-call recording (mixed local + partner audio) into the room chat. */
  onSendRecording?: (blob: Blob) => void;
  savedPlaylists?: SavedPlaylist[];
  onSavedPlaylistsChange?: (list: SavedPlaylist[]) => void;
}) {
  const [status, setStatus] = useState<CallStatus>('idle');
  const [error, setError] = useState('');
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [partnerSharing, setPartnerSharing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [myFilter, setMyFilter] = useState('none');
  const [partnerFilter, setPartnerFilter] = useState('none');
  const [filterTarget, setFilterTarget] = useState<'me' | 'partner'>('me');
  const [showFilters, setShowFilters] = useState(false);
  const [filterCategory, setFilterCategory] = useState<SnapFilterCategory | 'all'>('all');
  const [filterWindow, setFilterWindow] = useState(60);
  const [musicDockOpen, setMusicDockOpen] = useState(false);
  const [musicDockMounted, setMusicDockMounted] = useState(false);
  const [recordingCall, setRecordingCall] = useState(false);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const pendingScreenRef = useRef<MediaStream | null>(null);
  const pendingOfferRef = useRef<RTCSessionDescriptionInit | null>(null);
  const iceQueueRef = useRef<RTCIceCandidateInit[]>([]);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const callRecorderRef = useRef<MediaRecorder | null>(null);
  const callChunksRef = useRef<Blob[]>([]);
  const callAudioCtxRef = useRef<AudioContext | null>(null);
  const callNodesRef = useRef<AudioNode[]>([]);
  const propsRef = useRef({ roomId, myId, partnerId });
  propsRef.current = { roomId, myId, partnerId };
  const callStateRef = useRef({ status, sharing });
  callStateRef.current = { status, sharing };

  const sendSignal = useCallback((toUserId: string, signal: CallSignal) => {
    const { roomId: rid } = propsRef.current;
    if (!rid) return;
    getSocket().emit(Events.CALL_SIGNAL, { roomId: rid, toUserId, signal });
  }, []);

  const sendHangup = useCallback((toUserId: string | null) => {
    const { roomId: rid } = propsRef.current;
    if (!rid || !toUserId) return;
    getSocket().emit(Events.CALL_HANGUP, { roomId: rid, toUserId });
  }, []);

  const cleanup = useCallback(() => {
    const recorder = callRecorderRef.current;
    callRecorderRef.current = null;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        /* already stopped */
      }
    }
    setRecordingCall(false);
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    screenStreamRef.current?.getTracks().forEach((track) => track.stop());
    pendingScreenRef.current?.getTracks().forEach((track) => track.stop());
    remoteStreamRef.current?.getTracks().forEach((track) => track.stop());
    pcRef.current?.close();
    pcRef.current = null;
    localStreamRef.current = null;
    remoteStreamRef.current = null;
    screenStreamRef.current = null;
    pendingScreenRef.current = null;
    pendingOfferRef.current = null;
    iceQueueRef.current = [];
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    setMuted(false);
    setCamOff(false);
    setSharing(false);
    setPartnerSharing(false);
    setExpanded(false);
    setMyFilter('none');
    setPartnerFilter('none');
    setFilterTarget('me');
    setShowFilters(false);
    setMusicDockOpen(false);
    setMusicDockMounted(false);
    setStatus('idle');
  }, []);

  const ensurePeerConnection = useCallback((remoteUserId: string) => {
    if (pcRef.current) return pcRef.current;
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    pcRef.current = pc;
    pc.onicecandidate = (event) => {
      if (event.candidate) sendSignal(remoteUserId, { type: 'ice', candidate: event.candidate.toJSON() });
    };
    pc.ontrack = (event) => {
      if (!remoteStreamRef.current) remoteStreamRef.current = new MediaStream();
      remoteStreamRef.current.addTrack(event.track);
      if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStreamRef.current;
    };
    return pc;
  }, [sendSignal]);

  const startLocalMedia = useCallback(async (pc: RTCPeerConnection, mode: 'audio' | 'video' = 'video') => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new DOMException('Media devices are unavailable in this browser.', 'NotFoundError');
    }
    let stream: MediaStream;
    if (mode === 'audio') {
      // Voice-only: the browser shows a microphone prompt only. This is the
      // reliable path on phones where the camera is blocked/busy, and the
      // native OS prompt appears because getUserMedia runs in this tap.
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      setCamOff(true);
      setError('');
      return stream;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      // Only downgrade when the camera itself is missing/busy — permission
      // prompts always reach the user first and are never auto-rejected.
      if (name === 'NotFoundError' || name === 'NotReadableError' || name === 'OverconstrainedError') {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        setError('Camera unavailable — you are joining with microphone only. You can still share your screen.');
      } else {
        throw error;
      }
    }
    localStreamRef.current = stream;
    if (localVideoRef.current) localVideoRef.current.srcObject = stream;
    stream.getTracks().forEach((track) => pc.addTrack(track, stream));
    return stream;
  }, []);

  /** Swap the outgoing camera track for the screen the couple is watching. */
  const applyScreen = useCallback(async (pc: RTCPeerConnection, screen: MediaStream) => {
    const screenTrack = screen.getVideoTracks()[0];
    if (!screenTrack) return;
    screenStreamRef.current = screen;
    pendingScreenRef.current = null;
    const sender = pc.getSenders().find((candidate) => candidate.track?.kind === 'video');
    await sender?.replaceTrack(screenTrack).catch(() => undefined);
    if (localVideoRef.current) localVideoRef.current.srcObject = screen;
    if (propsRef.current.partnerId) sendSignal(propsRef.current.partnerId, { type: 'share', sharing: true });
    setSharing(true);
    screenTrack.onended = () => {
      screenStreamRef.current = null;
      if (propsRef.current.partnerId) sendSignal(propsRef.current.partnerId, { type: 'share', sharing: false });
      setSharing(false);
      if (localVideoRef.current && localStreamRef.current) localVideoRef.current.srcObject = localStreamRef.current;
      const cameraTrack = localStreamRef.current?.getVideoTracks()[0];
      void sender?.replaceTrack(cameraTrack ?? null).catch(() => undefined);
    };
  }, [sendSignal]);

  /** Capture the screen while the click is still a user gesture (watch party). */
  const captureScreen = useCallback(async (): Promise<MediaStream | null> => {
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        setError(
          "Screen sharing isn't available on this device (Android apps can't capture the screen). No problem for Luminova titles: both of you watch the same player in sync. For outside sites, open the page on both phones and keep the call + chat going.",
        );
        return null;
      }
      const screen = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30 } },
        audio: true,
      });
      pendingScreenRef.current = screen;
      return screen;
    } catch {
      setError('Screen sharing was skipped. Allow screen share when asked, or use “Share screen” in the call to host the watch party.');
      return null;
    }
  }, []);

  const flushIce = useCallback(async (pc: RTCPeerConnection) => {
    const queued = iceQueueRef.current.splice(0);
    for (const candidate of queued) {
      await pc.addIceCandidate(candidate).catch(() => undefined);
    }
  }, []);

  const callPartner = useCallback(async (mode: 'audio' | 'video' = 'video') => {
    const target = propsRef.current.partnerId;
    if (!target || !propsRef.current.roomId) return;
    setError('');
    try {
      const pc = ensurePeerConnection(target);
      // getUserMedia runs synchronously inside this tap, so Android shows its
      // native permission prompt and granting it validates automatically.
      await startLocalMedia(pc, mode);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      sendSignal(target, { type: 'offer', sdp: offer });
      setStatus('calling');
    } catch (error) {
      const message = mediaErrorMessage(error);
      cleanup();
      setError(message);
      openPermissionsPanel(`Approve camera and microphone to start the call. ${message}`);
    }
  }, [cleanup, ensurePeerConnection, sendSignal, startLocalMedia]);

  const answerCall = useCallback(async () => {
    const target = propsRef.current.partnerId;
    const offer = pendingOfferRef.current;
    if (!target || !offer) return;
    setError('');
    try {
      const pc = ensurePeerConnection(target);
      await startLocalMedia(pc);
      await pc.setRemoteDescription(offer);
      await flushIce(pc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      sendSignal(target, { type: 'answer', sdp: answer });
      pendingOfferRef.current = null;
      setStatus('connected');
      const pending = pendingScreenRef.current;
      if (pending) await applyScreen(pc, pending);
    } catch (error) {
      const message = mediaErrorMessage(error);
      cleanup();
      setError(message);
      openPermissionsPanel(`Approve camera and microphone to answer the call. ${message}`);
    }
  }, [applyScreen, cleanup, ensurePeerConnection, flushIce, sendSignal, startLocalMedia]);

  const hangUp = useCallback(() => {
    sendHangup(propsRef.current.partnerId);
    cleanup();
  }, [cleanup, sendHangup]);

  /** Stop an in-call recording and hand the mixed audio to the room chat. */
  const stopCallRecording = useCallback(() => {
    const recorder = callRecorderRef.current;
    callRecorderRef.current = null;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        /* already stopped */
      }
    }
    setRecordingCall(false);
  }, []);

  /**
   * Record the call (your mic + your partner's voice mixed together).
   * The file lands in chat as a voice note so you both keep it.
   */
  const toggleCallRecord = useCallback(() => {
    if (recordingCall) {
      stopCallRecording();
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      setError('Recording is not supported in this browser.');
      return;
    }
    const local = localStreamRef.current;
    const remote = remoteStreamRef.current;
    if (!local?.getAudioTracks().length && !remote?.getAudioTracks().length) {
      setError('No microphone audio to record yet — unmute first, then record.');
      return;
    }
    try {
      const ctx = callAudioCtxRef.current ?? new AudioContext();
      callAudioCtxRef.current = ctx;
      void ctx.resume().catch(() => undefined);
      const dest = ctx.createMediaStreamDestination();
      const nodes: AudioNode[] = [];
      const addStream = (stream: MediaStream | null) => {
        if (!stream || stream.getAudioTracks().length === 0) return;
        const source = ctx.createMediaStreamSource(stream);
        source.connect(dest);
        nodes.push(source);
      };
      addStream(local);
      addStream(remote);
      callNodesRef.current = nodes;
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((type) =>
        MediaRecorder.isTypeSupported(type),
      );
      const recorder = new MediaRecorder(dest.stream, mime ? { mimeType: mime } : undefined);
      callRecorderRef.current = recorder;
      callChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) callChunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        callNodesRef.current.forEach((node) => {
          try {
            node.disconnect();
          } catch {
            /* already gone */
          }
        });
        callNodesRef.current = [];
        const blob = new Blob(callChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        callChunksRef.current = [];
        if (blob.size === 0) return;
        if (onSendRecording) {
          onSendRecording(blob);
          setError('🎙️ Call recording saved to your chat 💌');
        } else {
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = `luminova-call-${Date.now()}.webm`;
          link.click();
          window.setTimeout(() => URL.revokeObjectURL(url), 4000);
        }
      };
      recorder.start(500);
      setRecordingCall(true);
    } catch {
      setError('Could not start call recording. Check microphone access and try again.');
    }
  }, [onSendRecording, recordingCall, stopCallRecording]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !muted;
    stream.getAudioTracks().forEach((track) => { track.enabled = !next; });
    setMuted(next);
  }, [muted]);

  const toggleCamera = useCallback(() => {
    const stream = screenStreamRef.current ?? localStreamRef.current;
    if (!stream) return;
    const next = !camOff;
    stream.getVideoTracks().forEach((track) => { track.enabled = !next; });
    setCamOff(next);
  }, [camOff]);

  const toggleShare = useCallback(async (prefetched?: MediaStream | null) => {
    const pc = pcRef.current;
    if (!pc) return;
    if (sharing) {
      const cameraTrack = localStreamRef.current?.getVideoTracks()[0];
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      await sender?.replaceTrack(cameraTrack ?? null).catch(() => undefined);
      screenStreamRef.current?.getTracks().forEach((track) => track.stop());
      screenStreamRef.current = null;
      if (localVideoRef.current && localStreamRef.current) localVideoRef.current.srcObject = localStreamRef.current;
      if (propsRef.current.partnerId) sendSignal(propsRef.current.partnerId, { type: 'share', sharing: false });
      setSharing(false);
      return;
    }
    let screen = prefetched ?? pendingScreenRef.current;
    if (!screen) {
      try {
        if (!navigator.mediaDevices?.getDisplayMedia) {
          throw new Error('Screen share unavailable');
        }
        screen = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      } catch {
        setError('Screen sharing was cancelled or is unavailable. Choose a tab/window to share, or keep the call on camera.');
        return;
      }
    }
    await applyScreen(pc, screen);
  }, [applyScreen, sharing, sendSignal]);

  useEffect(() => {
    const socket = getSocket();
    const onSignal = (payload: { fromUserId?: string; toUserId?: string; signal?: CallSignal }) => {
      if (!payload?.fromUserId || payload.toUserId !== propsRef.current.myId || !payload.signal) return;
      const signal = payload.signal;
      if (signal.type === 'offer') {
        pendingOfferRef.current = signal.sdp;
        setStatus((current) => (current === 'idle' ? 'incoming' : current));
      } else if (signal.type === 'answer') {
        const pc = pcRef.current;
        if (pc) {
          void (async () => {
            try {
              await pc.setRemoteDescription(signal.sdp);
              await flushIce(pc);
              setStatus('connected');
              const pending = pendingScreenRef.current;
              if (pending) await applyScreen(pc, pending);
            } catch {
              /* peer may have hung up */
            }
          })();
        }
      } else if (signal.type === 'share') {
        setPartnerSharing(signal.sharing);
      } else if (signal.type === 'filter') {
        setPartnerFilter(signal.filterId);
      } else if (signal.type === 'setFilter') {
        setMyFilter(signal.filterId);
      } else if (signal.type === 'ice') {
        const pc = pcRef.current;
        if (pc && pc.remoteDescription) void pc.addIceCandidate(signal.candidate).catch(() => undefined);
        else iceQueueRef.current.push(signal.candidate);
      }
    };
    const onHangup = (payload: { fromUserId?: string; toUserId?: string }) => {
      if (payload?.toUserId === propsRef.current.myId) cleanup();
    };
    socket.on(Events.CALL_SIGNAL, onSignal);
    socket.on(Events.CALL_HANGUP, onHangup);
    return () => {
      socket.off(Events.CALL_SIGNAL, onSignal);
      socket.off(Events.CALL_HANGUP, onHangup);
    };
  }, [applyScreen, cleanup, flushIce]);

  useEffect(() => () => cleanup(), [cleanup]);

  // Keep the partner's view of my filters in sync for the whole call.
  useEffect(() => {
    if (status !== 'connected' || !partnerId) return;
    sendSignal(partnerId, { type: 'filter', filterId: myFilter });
  }, [myFilter, partnerId, sendSignal, status]);

  const chooseCallFilter = useCallback((nextId: string) => {
    if (filterTarget === 'partner') {
      setPartnerFilter(nextId);
      if (propsRef.current.partnerId) {
        sendSignal(propsRef.current.partnerId, { type: 'setFilter', filterId: nextId });
      }
    } else {
      setMyFilter(nextId);
    }
  }, [filterTarget, sendSignal]);

  // Attach streams whenever the video elements mount/unmount (e.g. when the
  // filter tray opens or the layout expands).
  useEffect(() => {
    const local = localVideoRef.current;
    if (local && localStreamRef.current && local.srcObject !== localStreamRef.current) {
      local.srcObject = localStreamRef.current;
      void local.play().catch(() => undefined);
    }
    const remote = remoteVideoRef.current;
    if (remote && remoteStreamRef.current && remote.srcObject !== remoteStreamRef.current) {
      remote.srcObject = remoteStreamRef.current;
      void remote.play().catch(() => undefined);
    }
  }, [status, expanded, showFilters, sharing, partnerSharing]);

  // Custom filters first, then the catalogue; window the tray so 1,100+
  // looks stay a smooth horizontal scroll instead of thousands of buttons.
  const allCallFilters = getAllSnapFilters().filter(
    (filter) => filterCategory === 'all' || filter.category === filterCategory,
  );
  const visibleFilters = allCallFilters.slice(0, filterWindow);
  const overlaysVisible = !sharing && !partnerSharing;

  // "Watch together" shortcuts from the movie player: start/join the call and
  // host the screen so both partners stay in the Luminova room together.
  useEffect(() => {
    const onShareRequest = async () => {
      const { status: currentStatus, sharing: isSharing } = callStateRef.current;
      if (currentStatus === 'connected') {
        // toggleShare() asks for the screen before its first await, so the
        // click still counts as a user gesture.
        if (!isSharing) await toggleShare();
        return;
      }
      if (currentStatus === 'calling') {
        // Already ringing: pre-capture the screen; it is attached as soon as
        // the partner answers (see the 'answer' signal handler).
        setError('');
        await captureScreen();
        return;
      }
      if (currentStatus === 'incoming' && pendingOfferRef.current) {
        setError('');
        await captureScreen();
        await answerCall();
        return;
      }
      if (currentStatus === 'idle') {
        setError('');
        const screen = await captureScreen();
        if (!screen) return;
        await callPartner();
        return;
      }
      setError('Connecting the call — press “Share screen” once you are both connected.');
    };
    const onWatchParty = async (event: Event) => {
      setError('');
      const detail = (event as CustomEvent<{ url?: string; mode?: 'player' | 'external' }>).detail;
      const playerMode = detail?.mode === 'player';
      const { status: currentStatus } = callStateRef.current;
      // In-app titles already sync in the shared player - skip screen capture
      // (it is unsupported on Android and would show a misleading error).
      // External pages still try to share the screen while the click counts
      // as a user gesture.
      const screen = playerMode ? null : await captureScreen();
      if (currentStatus === 'connected') {
        if (screen) await toggleShare(screen);
        return;
      }
      if (currentStatus === 'incoming' && pendingOfferRef.current) {
        await answerCall();
        return;
      }
      if (currentStatus === 'idle') {
        await callPartner();
      }
    };
    window.addEventListener('luminova:share-screen', onShareRequest);
    window.addEventListener('luminova:start-watch-party', onWatchParty);
    return () => {
      window.removeEventListener('luminova:share-screen', onShareRequest);
      window.removeEventListener('luminova:start-watch-party', onWatchParty);
    };
  }, [answerCall, callPartner, captureScreen, toggleShare]);

  const inCall = status !== 'idle';
  const callMusicAvailable = Boolean(onMusicLoad && onMusicSync && onMusicAction) && !musicTabOpen;
  const callMusicOpen = callMusicAvailable && musicDockMounted && musicDockOpen;

  return (
    <>
      {status === 'incoming' ? (
        <motion.button
          type="button"
          animate={{ scale: [1, 1.06, 1] }}
          transition={{ duration: 1, repeat: Infinity }}
          onClick={() => void answerCall()}
          className="btn-primary px-3 py-1.5 text-sm"
        >
          📞 Answer {partnerName ?? 'partner'}
        </motion.button>
      ) : (
        <span className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void callPartner('audio')}
            disabled={!partnerId || !roomId || inCall}
            className="btn-ghost text-sm disabled:cursor-not-allowed disabled:opacity-40"
            title={partnerId ? 'Voice call — your phone will ask for microphone access' : 'Your partner needs to join first'}
          >
            📞 Voice
          </button>
          <button
            type="button"
            onClick={() => void callPartner('video')}
            disabled={!partnerId || !roomId || inCall}
            className="btn-ghost text-sm disabled:cursor-not-allowed disabled:opacity-40"
            title={partnerId ? 'Video call — your phone will ask for camera and microphone' : 'Your partner needs to join first'}
          >
            🎥 Video
          </button>
        </span>
      )}

      {inCall && (
        <div className={expanded
          ? 'fixed bottom-24 left-4 top-4 z-50 flex w-[min(920px,68vw)] flex-col overflow-hidden rounded-3xl border border-white/20 bg-black/90 shadow-2xl backdrop-blur-xl transition-all duration-300'
          : `fixed bottom-4 right-4 z-50 ${sharing || partnerSharing ? 'w-[560px]' : 'w-[340px]'} max-w-[calc(100vw-2rem)] overflow-hidden rounded-3xl border border-white/20 bg-black/90 shadow-2xl backdrop-blur-xl transition-all duration-300`}>
          {(sharing || partnerSharing) && (
            <p className="bg-[#FF5CF0]/25 px-3 py-1.5 text-center text-[11px] font-semibold text-pink-100">
              {sharing ? '📺 You are hosting — your partner is watching your screen' : `📺 Watching ${partnerName ?? 'your partner'}'s screen — guest view`}
            </p>
          )}
          <div className={`relative bg-[#180f26] ${expanded ? 'min-h-0 flex-1' : 'aspect-video'}`}>
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className={`h-full w-full ${sharing || partnerSharing ? 'object-contain' : 'object-cover'}`}
              style={{ filter: overlaysVisible ? filterVideoStyle(partnerFilter) : 'none' }}
              aria-label="Partner video"
            />
            {overlaysVisible && <SnapFilterOverlay filterId={partnerFilter} />}
            {status !== 'connected' && (
              <div className="absolute inset-0 z-20 grid place-items-center text-center">
                <div>
                  <p className="text-4xl">{status === 'incoming' ? '📞' : '💗'}</p>
                  <p className="mt-2 text-sm text-white/75">
                    {status === 'incoming' ? `${partnerName ?? 'Your partner'} is calling…` : `Calling ${partnerName ?? 'your partner'}…`}
                  </p>
                </div>
              </div>
            )}
            {(status === 'calling' || status === 'connected') && (camOff ? (
              <div className="absolute bottom-2 right-2 z-10 grid h-20 w-28 place-items-center rounded-xl border border-white/30 bg-black/70 text-xl" aria-label="Camera off">
                📷
              </div>
            ) : (
              <div className="absolute bottom-2 right-2 z-10 h-20 w-28 overflow-hidden rounded-xl border border-white/30 bg-black">
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="h-full w-full scale-x-[-1] object-cover"
                  style={{ filter: overlaysVisible ? filterVideoStyle(myFilter) : 'none' }}
                  aria-label="Your video"
                />
                {overlaysVisible && <SnapFilterOverlay filterId={myFilter} compact />}
              </div>
            ))}
            {overlaysVisible && (myFilter !== 'none' || partnerFilter !== 'none') && status === 'connected' && (
              <div className="pointer-events-none absolute left-2 top-2 z-10 flex flex-wrap gap-1">
                {partnerFilter !== 'none' && (
                  <span className="rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-pink-100 backdrop-blur">
                    {getSnapFilter(partnerFilter).emoji} {getSnapFilter(partnerFilter).label}
                  </span>
                )}
              </div>
            )}
          </div>

          {callMusicAvailable && musicDockMounted && (
            <div
              className={
                callMusicOpen
                  ? 'relative max-h-[min(60vh,520px)] overflow-y-auto border-t border-white/10 bg-[#120b1e] px-2.5 pb-2.5 pt-2'
                  : 'pointer-events-none fixed left-[-9999px] top-0 h-0 w-0 overflow-hidden opacity-0'
              }
              aria-hidden={!callMusicOpen}
            >
              {callMusicOpen && (
                <div className="mb-2 flex items-start justify-between gap-2">
                  <p className="min-w-0 text-xs font-semibold text-white">
                    🎵 In-call music
                    <span className="block text-[10px] font-normal text-white/45">
                      You both hear the same song in sync — call filters stay on.
                    </span>
                  </p>
                  <button
                    type="button"
                    onClick={() => setMusicDockOpen(false)}
                    className="btn-ghost flex-none px-2 py-0.5 text-[10px]"
                    title="Hide the music controls — playback keeps going"
                  >
                    Hide
                  </button>
                </div>
              )}
              <MusicPanel
                state={music}
                userId={myId}
                compact
                onLoad={onMusicLoad!}
                onSync={onMusicSync!}
                onAction={onMusicAction!}
                onLyrics={onMusicLyrics}
                savedPlaylists={savedPlaylists}
                onSavedPlaylistsChange={onSavedPlaylistsChange}
              />
            </div>
          )}

          {showFilters && status === 'connected' && (
            <div className="border-t border-white/10 bg-[#120b1e] px-2.5 pb-2 pt-2">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex items-center gap-1 rounded-full border border-white/10 bg-black/25 p-0.5">
                  <span className="pl-1.5 text-[10px] font-medium text-white/45">Filter for</span>
                  {(['me', 'partner'] as const).map((target) => (
                    <button
                      key={target}
                      type="button"
                      onClick={() => setFilterTarget(target)}
                      aria-pressed={filterTarget === target}
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold transition ${
                        filterTarget === target
                          ? 'bg-gradient-to-r from-[#FF4D67] to-[#FF5CF0] text-white'
                          : 'text-white/55 hover:text-white'
                      }`}
                    >
                      {target === 'me' ? 'Me' : partnerName ?? 'Partner'}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1">
                  {SNAP_FILTER_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => { setFilterCategory(cat.id); setFilterWindow(60); }}
                      aria-pressed={filterCategory === cat.id}
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                        filterCategory === cat.id
                          ? 'bg-white/20 text-white'
                          : 'text-white/45 hover:text-white/80'
                      }`}
                    >
                      {cat.emoji} {cat.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="scroll-thin flex gap-1.5 overflow-x-auto pb-1">
                {visibleFilters.map((filter) => {
                  const activeId = filterTarget === 'partner' ? partnerFilter : myFilter;
                  const selected = activeId === filter.id && overlaysVisible;
                  return (
                    <button
                      key={filter.id}
                      type="button"
                      onClick={() => chooseCallFilter(filter.id)}
                      aria-pressed={selected}
                      className={`flex w-[64px] shrink-0 flex-col items-center gap-0.5 rounded-xl border px-1 py-1.5 text-center transition ${
                        selected
                          ? 'border-[#FF5CF0] bg-[#FF5CF0]/15 shadow-[0_8px_20px_-10px_rgba(255,92,240,0.8)]'
                          : 'border-white/10 bg-white/[0.04] hover:border-white/25 hover:bg-white/[0.08]'
                      }`}
                    >
                      <span className="text-lg" aria-hidden="true">{filter.emoji}</span>
                      <span className="text-[9.5px] font-semibold leading-tight text-white/80">{filter.label}</span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-1 text-center text-[10px] text-white/40">
                {filterTarget === 'partner'
                  ? `Pick a look for ${partnerName ?? 'your partner'} — it appears on their camera too.`
                  : 'Your filter appears on your camera and on your partner’s view of you.'}
              </p>
              {allCallFilters.length > filterWindow && (
                <button
                  type="button"
                  className="btn-ghost mt-1.5 w-full px-3 py-1.5 text-[11px]"
                  onClick={() => setFilterWindow((size) => size + 120)}
                >
                  Load more looks · {visibleFilters.length} of {allCallFilters.length.toLocaleString()}
                </button>
              )}
            </div>
          )}

          {error && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-2 text-xs text-[#FF8FAB]" role="alert">
              <span className="min-w-0 flex-1">{error}</span>
              <button
                type="button"
                onClick={() => openPermissionsPanel(error)}
                className="btn-ghost flex-none px-2.5 py-1 text-[11px]"
              >
                Fix permissions
              </button>
            </div>
          )}

          <div className="flex items-center justify-center gap-2 px-3 py-3">
            {status === 'incoming' ? (
              <>
                <button type="button" onClick={() => void answerCall()} className="btn-primary px-4 py-2 text-sm">Answer</button>
                <button type="button" onClick={hangUp} className="rounded-full bg-[#FF4D67] px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110">Decline</button>
              </>
            ) : (
              <>
                <button type="button" onClick={toggleMute} aria-pressed={muted} className="grid h-10 w-10 place-items-center rounded-full bg-white/10 text-lg transition hover:bg-white/20" title={muted ? 'Unmute microphone' : 'Mute microphone'}>
                  {muted ? '🔇' : '🎙️'}
                </button>
                <button type="button" onClick={toggleCamera} aria-pressed={camOff} className="grid h-10 w-10 place-items-center rounded-full bg-white/10 text-lg transition hover:bg-white/20" title={camOff ? 'Turn camera on' : 'Turn camera off'}>
                  {camOff ? '📷' : '🎥'}
                </button>
                <button type="button" onClick={() => setShowFilters((v) => !v)} aria-pressed={showFilters} className={`flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium transition ${showFilters ? 'bg-gradient-to-r from-[#FF4D67] to-[#FF5CF0] text-white' : 'bg-white/10 hover:bg-white/20'}`} title="Cute couple filters for the call — pick one for yourself or your partner">
                  ✨ {showFilters ? 'Hide filters' : 'Filters'}
                </button>
                <button
                  type="button"
                  onClick={toggleCallRecord}
                  aria-pressed={recordingCall}
                  className={`flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium transition ${recordingCall ? 'bg-[#FF4D67] text-white' : 'bg-white/10 hover:bg-white/20'}`}
                  title={recordingCall ? 'Stop recording — the audio is saved to your chat' : 'Record this call (both voices) and save it to chat'}
                >
                  <motion.span animate={recordingCall ? { scale: [1, 1.35, 1] } : undefined} transition={{ duration: 1.1, repeat: Infinity }} aria-hidden="true">
                    {recordingCall ? '⏹' : '⏺'}
                  </motion.span>
                  {recordingCall ? 'Stop' : 'Record'}
                </button>
                {callMusicAvailable && (
                  <button
                    type="button"
                    onClick={() => {
                      setMusicDockMounted(true);
                      setMusicDockOpen((v) => !v);
                    }}
                    aria-pressed={callMusicOpen}
                    className={`flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium transition ${
                      callMusicOpen
                        ? 'bg-gradient-to-r from-[#FF4D67] to-[#FF5CF0] text-white'
                        : 'bg-white/10 hover:bg-white/20'
                    }`}
                    title="Play music together in the call — both of you hear the same song while filters stay usable"
                  >
                    {music?.playing ? '♫' : '🎵'} {callMusicOpen ? 'Hide music' : 'Music'}
                  </button>
                )}
                <button type="button" onClick={() => void toggleShare()} aria-pressed={sharing} className={`flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium transition ${sharing ? 'bg-[#FF5CF0]/40 text-pink-50' : 'bg-white/10 hover:bg-white/20'}`} title={sharing ? 'Stop sharing screen' : 'Share your screen so your partner can watch along (share just the movie window/tab for privacy)'}>
                  {sharing ? '🖥️ Stop sharing' : '📺 Share screen'}
                </button>
                {(sharing || partnerSharing) && (
                  <>
                    <button type="button" onClick={() => setExpanded((v) => !v)} aria-pressed={expanded} className="grid h-10 w-10 place-items-center rounded-full bg-white/10 text-lg transition hover:bg-white/20" title={expanded ? 'Shrink back — keep using chat and games beside it' : 'Expand screen-share view — chat stays visible beside it'}>
                      {expanded ? '🗗' : '⛶'}
                    </button>
                    <button
                      type="button"
                      onClick={() => { void remoteVideoRef.current?.requestPictureInPicture?.().catch(() => undefined); }}
                      className="grid h-10 w-10 place-items-center rounded-full bg-white/10 text-lg transition hover:bg-white/20"
                      title="Pop the shared screen into a floating window while you use the rest of Luminova"
                    >
                      ⧉
                    </button>
                  </>
                )}
                <button type="button" onClick={hangUp} className="grid h-10 w-10 place-items-center rounded-full bg-[#FF4D67] text-lg text-white transition hover:brightness-110" title="End call">
                  📞
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {error && !inCall && (
        <span className="inline-flex max-w-[360px] flex-wrap items-center gap-2 text-xs text-[#FF8FAB]" role="alert">
          <span className="min-w-0 flex-1">{error}</span>
          <button
            type="button"
            onClick={() => openPermissionsPanel(error)}
            className="btn-ghost flex-none px-2.5 py-1 text-[11px]"
          >
            Fix permissions
          </button>
        </span>
      )}
    </>
  );
}
