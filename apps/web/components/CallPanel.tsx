'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Events } from '@/lib/events';
import { getSocket } from '@/lib/socket';

type CallSignal =
  | { type: 'offer'; sdp: RTCSessionDescriptionInit }
  | { type: 'answer'; sdp: RTCSessionDescriptionInit }
  | { type: 'ice'; candidate: RTCIceCandidateInit }
  | { type: 'share'; sharing: boolean };

type CallStatus = 'idle' | 'calling' | 'incoming' | 'connected';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

// Optional TURN relay (set NEXT_PUBLIC_TURN_URL / _USERNAME / _CREDENTIAL) for strict NATs.
const TURN_URL = process.env.NEXT_PUBLIC_TURN_URL;
if (TURN_URL) {
  ICE_SERVERS.push({
    urls: TURN_URL,
    username: process.env.NEXT_PUBLIC_TURN_USERNAME,
    credential: process.env.NEXT_PUBLIC_TURN_CREDENTIAL,
  });
}

export function CallPanel({
  roomId,
  myId,
  partnerId,
  partnerName,
  partnerOnline,
}: {
  roomId: string | null;
  myId: string;
  partnerId: string | null;
  partnerName?: string | null;
  partnerOnline?: boolean;
}) {
  const [status, setStatus] = useState<CallStatus>('idle');
  const [error, setError] = useState('');
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [partnerSharing, setPartnerSharing] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const pendingOfferRef = useRef<RTCSessionDescriptionInit | null>(null);
  const iceQueueRef = useRef<RTCIceCandidateInit[]>([]);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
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
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    screenStreamRef.current?.getTracks().forEach((track) => track.stop());
    remoteStreamRef.current?.getTracks().forEach((track) => track.stop());
    pcRef.current?.close();
    pcRef.current = null;
    localStreamRef.current = null;
    remoteStreamRef.current = null;
    screenStreamRef.current = null;
    pendingOfferRef.current = null;
    iceQueueRef.current = [];
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    setMuted(false);
    setCamOff(false);
    setSharing(false);
    setPartnerSharing(false);
    setExpanded(false);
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

  const startLocalMedia = useCallback(async (pc: RTCPeerConnection) => {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    localStreamRef.current = stream;
    if (localVideoRef.current) localVideoRef.current.srcObject = stream;
    stream.getTracks().forEach((track) => pc.addTrack(track, stream));
    return stream;
  }, []);

  const flushIce = useCallback(async (pc: RTCPeerConnection) => {
    const queued = iceQueueRef.current.splice(0);
    for (const candidate of queued) {
      await pc.addIceCandidate(candidate).catch(() => undefined);
    }
  }, []);

  const callPartner = useCallback(async () => {
    const target = propsRef.current.partnerId;
    if (!target || !propsRef.current.roomId) return;
    setError('');
    try {
      const pc = ensurePeerConnection(target);
      await startLocalMedia(pc);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      sendSignal(target, { type: 'offer', sdp: offer });
      setStatus('calling');
    } catch {
      setError('Camera/mic permission was denied, or no device is available.');
      cleanup();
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
    } catch {
      setError('Could not start the call. Check camera/mic permissions.');
      cleanup();
    }
  }, [cleanup, ensurePeerConnection, flushIce, sendSignal, startLocalMedia]);

  const hangUp = useCallback(() => {
    sendHangup(propsRef.current.partnerId);
    cleanup();
  }, [cleanup, sendHangup]);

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

  const toggleShare = useCallback(async () => {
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
    try {
      const screen = await navigator.mediaDevices.getDisplayMedia({ video: true });
      screenStreamRef.current = screen;
      const screenTrack = screen.getVideoTracks()[0];
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      await sender?.replaceTrack(screenTrack);
      if (localVideoRef.current) localVideoRef.current.srcObject = screen;
      if (propsRef.current.partnerId) sendSignal(propsRef.current.partnerId, { type: 'share', sharing: true });
      screenTrack.onended = () => {
        screenStreamRef.current = null;
        if (propsRef.current.partnerId) sendSignal(propsRef.current.partnerId, { type: 'share', sharing: false });
        setSharing(false);
        if (localVideoRef.current && localStreamRef.current) localVideoRef.current.srcObject = localStreamRef.current;
        const cameraTrack = localStreamRef.current?.getVideoTracks()[0];
        void sender?.replaceTrack(cameraTrack ?? null).catch(() => undefined);
      };
      setSharing(true);
    } catch {
      setError('Screen sharing was cancelled or is unavailable.');
    }
  }, [sharing]);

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
          void pc.setRemoteDescription(signal.sdp).then(() => flushIce(pc)).catch(() => undefined);
          setStatus('connected');
        }
      } else if (signal.type === 'share') {
        setPartnerSharing(signal.sharing);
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
  }, [cleanup, flushIce]);

  useEffect(() => () => cleanup(), [cleanup]);

  // "Watch together" shortcut from the movie player: share this screen in the call.
  useEffect(() => {
    const onShareRequest = () => {
      const { status: currentStatus, sharing: isSharing } = callStateRef.current;
      if (currentStatus !== 'connected') {
        setError('Start a call first (📞 above), then share your screen — your partner watches along here while you keep chat and games around it.');
        return;
      }
      if (!isSharing) void toggleShare();
    };
    window.addEventListener('luminova:share-screen', onShareRequest);
    return () => window.removeEventListener('luminova:share-screen', onShareRequest);
  }, [toggleShare]);

  const inCall = status !== 'idle';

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
        <button
          type="button"
          onClick={() => void callPartner()}
          disabled={!partnerId || !roomId || inCall}
          className="btn-ghost text-sm disabled:cursor-not-allowed disabled:opacity-40"
          title={partnerId ? (partnerOnline ? 'Call your partner' : 'Partner is offline — they will see it when they join') : 'Your partner needs to join first'}
        >
          📞 Call{partnerName ? ` ${partnerName}` : ''}
        </button>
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
            <video ref={remoteVideoRef} autoPlay playsInline className={`h-full w-full ${sharing || partnerSharing ? 'object-contain' : 'object-cover'}`} aria-label="Partner video" />
            {status !== 'connected' && (
              <div className="absolute inset-0 grid place-items-center text-center">
                <div>
                  <p className="text-4xl">{status === 'incoming' ? '📞' : '💗'}</p>
                  <p className="mt-2 text-sm text-white/75">
                    {status === 'incoming' ? `${partnerName ?? 'Your partner'} is calling…` : `Calling ${partnerName ?? 'your partner'}…`}
                  </p>
                </div>
              </div>
            )}
            <video ref={localVideoRef} autoPlay playsInline muted className="absolute bottom-2 right-2 h-20 w-28 rounded-xl border border-white/30 object-cover" aria-label="Your video" />
          </div>

          {error && <p className="px-3 pt-2 text-xs text-[#FF8FAB]" role="alert">{error}</p>}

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
      {error && !inCall && <p className="text-xs text-[#FF8FAB]" role="alert">{error}</p>}
    </>
  );
}
