'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { openPermissionsPanel } from './PermissionsPanel';

// ---------------------------------------------------------------------------
// Small WAV encoder (16-bit PCM) for the offline mix export.
// ---------------------------------------------------------------------------
function encodeWav(buffer: AudioBuffer): Blob {
  const channels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const frames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = channels * bytesPerSample;
  const dataSize = frames * blockAlign;
  const out = new ArrayBuffer(44 + dataSize);
  const view = new DataView(out);
  const writeString = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);
  const channelData: Float32Array[] = [];
  for (let ch = 0; ch < channels; ch += 1) channelData.push(buffer.getChannelData(ch));
  let offset = 44;
  for (let i = 0; i < frames; i += 1) {
    for (let ch = 0; ch < channels; ch += 1) {
      const sample = Math.max(-1, Math.min(1, channelData[ch][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([out], { type: 'audio/wav' });
}

const SEQ_NOTES = [
  { name: 'C5', freq: 523.25 },
  { name: 'B4', freq: 493.88 },
  { name: 'A4', freq: 440.0 },
  { name: 'G4', freq: 392.0 },
  { name: 'F4', freq: 349.23 },
  { name: 'E4', freq: 329.63 },
  { name: 'D4', freq: 293.66 },
  { name: 'C4', freq: 261.63 },
];

const PRESET_PATTERN: boolean[][] = SEQ_NOTES.map((_, row) =>
  Array.from({ length: 16 }, (_, step) => {
    if (row === 7) return step % 4 === 0; // C4 pulse
    if (row === 3) return step === 4 || step === 12; // G4 lifts
    if (row === 0) return step === 0 || step === 8; // C5 sparkle
    if (row === 5) return step === 6 || step === 14; // E4 answers
    return false;
  }),
);

type GraphNodes = { gain: GainNode; pan: StereoPannerNode };

export function StudioPanel({
  onSendAudio,
}: {
  /** Sends the exported mix into the room chat as an audio message. */
  onSendAudio?: (blob: Blob, filename: string) => void;
}) {
  const [backingName, setBackingName] = useState('');
  const [backingUrl, setBackingUrl] = useState<string | null>(null);
  const [vocalUrl, setVocalUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [loopBacking, setLoopBacking] = useState(true);
  const [backingVol, setBackingVol] = useState(0.85);
  const [vocalVol, setVocalVol] = useState(1);
  const [backingPan, setBackingPan] = useState(0);
  const [vocalPan, setVocalPan] = useState(0);
  const [vocalOffset, setVocalOffset] = useState(0);

  // Sequencer
  const [bpm, setBpm] = useState(96);
  const [pattern, setPattern] = useState<boolean[][]>(PRESET_PATTERN);
  const [seqPlaying, setSeqPlaying] = useState(false);
  const [currentStep, setCurrentStep] = useState(-1);
  const [recordingBeats, setRecordingBeats] = useState(false);

  const backingAudioRef = useRef<HTMLAudioElement>(null);
  const vocalAudioRef = useRef<HTMLAudioElement>(null);
  const backingFileRef = useRef<HTMLInputElement>(null);
  const backingBlobRef = useRef<Blob | null>(null);
  const vocalBlobRef = useRef<Blob | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const backingGraphRef = useRef<GraphNodes | null>(null);
  const vocalGraphRef = useRef<GraphNodes | null>(null);
  const vocalTimerRef = useRef<number | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const meterCanvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef(0);
  const recordTimerRef = useRef<number | null>(null);
  // Sequencer internals
  const seqGainRef = useRef<GainNode | null>(null);
  const seqTimerRef = useRef<number | null>(null);
  const seqStepRef = useRef(0);
  const seqNextTimeRef = useRef(0);
  const patternRef = useRef(pattern);
  patternRef.current = pattern;
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;
  const beatsRecorderRef = useRef<MediaRecorder | null>(null);
  const beatsChunksRef = useRef<Blob[]>([]);
  const beatsDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);

  const ensureCtx = useCallback((): AudioContext => {
    if (!ctxRef.current) ctxRef.current = new AudioContext();
    return ctxRef.current;
  }, []);

  const connectElement = useCallback(
    (element: HTMLAudioElement | null, store: React.MutableRefObject<GraphNodes | null>): GraphNodes | null => {
      if (!element) return null;
      if (store.current) return store.current;
      try {
        const ctx = ensureCtx();
        const source = ctx.createMediaElementSource(element);
        const gain = ctx.createGain();
        const pan = ctx.createStereoPanner();
        source.connect(gain);
        gain.connect(pan);
        pan.connect(ctx.destination);
        const nodes = { gain, pan };
        store.current = nodes;
        element.volume = 1;
        return nodes;
      } catch {
        return null;
      }
    },
    [ensureCtx],
  );

  // Slider changes drive the live graph (or the element volume pre-graph).
  useEffect(() => {
    const graph = backingGraphRef.current;
    if (graph) graph.gain.gain.value = backingVol;
    else if (backingAudioRef.current) backingAudioRef.current.volume = backingVol;
  }, [backingVol]);
  useEffect(() => {
    const graph = vocalGraphRef.current;
    if (graph) graph.gain.gain.value = vocalVol;
    else if (vocalAudioRef.current) vocalAudioRef.current.volume = vocalVol;
  }, [vocalVol]);
  useEffect(() => {
    if (backingGraphRef.current) backingGraphRef.current.pan.pan.value = backingPan;
  }, [backingPan]);
  useEffect(() => {
    if (vocalGraphRef.current) vocalGraphRef.current.pan.pan.value = vocalPan;
  }, [vocalPan]);

  const onBackingChosen = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('audio/')) {
      setError('Pick an audio file (MP3, WAV, M4A…) as your instrumental.');
      return;
    }
    setError('');
    backingBlobRef.current = file;
    setBackingName(file.name);
    if (backingUrl) URL.revokeObjectURL(backingUrl);
    setBackingUrl(URL.createObjectURL(file));
    setNotice('Instrumental loaded 🎧 — record your vocal over it below.');
  };

  // ------------------------------------------------------------- recording --
  const drawMeter = useCallback((analyser: AnalyserNode) => {
    const canvas = meterCanvasRef.current;
    const cancel = () => cancelAnimationFrame(rafRef.current);
    if (!canvas) return cancel();
    const ctx = canvas.getContext('2d');
    if (!ctx) return cancel();
    const data = new Uint8Array(analyser.frequencyBinCount);
    const draw = () => {
      analyser.getByteFrequencyData(data);
      const { width, height } = canvas;
      ctx.clearRect(0, 0, width, height);
      const bars = 40;
      const step = Math.max(1, Math.floor(data.length / bars));
      for (let i = 0; i < bars; i += 1) {
        const value = data[i * step] / 255;
        const barHeight = Math.max(2, value * height);
        ctx.fillStyle = value > 0.8 ? '#fb7185' : value > 0.5 ? '#fbbf24' : '#34d399';
        ctx.fillRect((i * width) / bars + 1, height - barHeight, width / bars - 2, barHeight);
      }
      rafRef.current = requestAnimationFrame(draw);
    };
    draw();
  }, []);

  const stopRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        /* already stopped */
      }
    }
  }, []);

  const startRecording = useCallback(async () => {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('This browser cannot record audio. Open Luminova over HTTPS in Chrome, Edge or Safari.');
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      setError('Recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      micStreamRef.current = stream;
      const ctx = ensureCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      drawMeter(analyser);
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((type) =>
        MediaRecorder.isTypeSupported(type),
      );
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        cancelAnimationFrame(rafRef.current);
        if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
        stream.getTracks().forEach((track) => track.stop());
        micStreamRef.current = null;
        recorderRef.current = null;
        setRecording(false);
        setRecordSeconds(0);
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        chunksRef.current = [];
        if (blob.size === 0) return;
        vocalBlobRef.current = blob;
        setVocalUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return URL.createObjectURL(blob);
        });
        setNotice('Vocal recorded 🎙️ — press Play together to hear it over the beat.');
      };
      recorder.start(400);
      setRecording(true);
      setRecordSeconds(0);
      const startedAt = Date.now();
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds(Math.floor((Date.now() - startedAt) / 1000));
      }, 250);
    } catch (cause) {
      const name = cause instanceof DOMException ? cause.name : '';
      setError('Microphone access was blocked. Allow the mic when your phone/browser asks (or via 🔐 Permissions), then try again.');
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        openPermissionsPanel('Allow microphone access to record your vocal in the studio.');
      }
    }
  }, [drawMeter, ensureCtx]);

  // -------------------------------------------------------------- playback --
  const stopAll = useCallback(() => {
    if (vocalTimerRef.current) window.clearTimeout(vocalTimerRef.current);
    vocalTimerRef.current = null;
    try {
      backingAudioRef.current?.pause();
      if (backingAudioRef.current) backingAudioRef.current.currentTime = 0;
    } catch {
      /* element mid-load */
    }
    try {
      vocalAudioRef.current?.pause();
      if (vocalAudioRef.current) vocalAudioRef.current.currentTime = 0;
    } catch {
      /* element mid-load */
    }
    setPlaying(false);
  }, []);

  const playAll = useCallback(async () => {
    setError('');
    const ctx = ensureCtx();
    await ctx.resume().catch(() => undefined);
    const backing = connectElement(backingAudioRef.current, backingGraphRef);
    const vocal = connectElement(vocalAudioRef.current, vocalGraphRef);
    if (backing) backing.gain.gain.value = backingVol;
    if (vocal) vocal.gain.gain.value = vocalVol;
    if (backing) backing.pan.pan.value = backingPan;
    if (vocal) vocal.pan.pan.value = vocalPan;
    stopAll();
    try {
      if (backingAudioRef.current && backingUrl) {
        backingAudioRef.current.currentTime = 0;
        await backingAudioRef.current.play().catch(() => undefined);
      }
      if (vocalAudioRef.current && vocalUrl) {
        vocalAudioRef.current.currentTime = 0;
        const startVocal = () => {
          void vocalAudioRef.current?.play().catch(() => undefined);
        };
        if (vocalOffset > 0) {
          vocalTimerRef.current = window.setTimeout(startVocal, Math.round(vocalOffset * 1000));
        } else {
          startVocal();
        }
      }
      setPlaying(true);
    } catch {
      setError('Playback could not start — tap Play again.');
    }
  }, [backingPan, backingUrl, backingVol, connectElement, ensureCtx, stopAll, vocalOffset, vocalPan, vocalUrl, vocalVol]);

  // ---------------------------------------------------------------- export --
  const exportMix = useCallback(async () => {
    const backingBlob = backingBlobRef.current;
    const vocalBlob = vocalBlobRef.current;
    if (!backingBlob && !vocalBlob) {
      setError('Add an instrumental and/or record a vocal first, then export your mix.');
      return;
    }
    setExporting(true);
    setError('');
    try {
      const decodeCtx = ensureCtx();
      const decode = async (blob: Blob) => decodeCtx.decodeAudioData(await blob.arrayBuffer());
      const backingBuf = backingBlob ? await decode(backingBlob).catch(() => null) : null;
      const vocalBuf = vocalBlob ? await decode(vocalBlob).catch(() => null) : null;
      if (!backingBuf && !vocalBuf) throw new Error('undecodable');
      const total =
        Math.max(backingBuf?.duration ?? 0, vocalOffset + (vocalBuf?.duration ?? 0)) + 0.5;
      const offline = new OfflineAudioContext(2, Math.ceil(44100 * total), 44100);
      const schedule = (buffer: AudioBuffer, at: number, volume: number, panValue: number) => {
        const source = offline.createBufferSource();
        source.buffer = buffer;
        const gain = offline.createGain();
        gain.gain.value = volume;
        const pan = offline.createStereoPanner();
        pan.pan.value = panValue;
        source.connect(gain);
        gain.connect(pan);
        pan.connect(offline.destination);
        source.start(at);
      };
      if (backingBuf) schedule(backingBuf, 0, backingVol, backingPan);
      if (vocalBuf) schedule(vocalBuf, vocalOffset, vocalVol, vocalPan);
      const rendered = await offline.startRendering();
      const wav = encodeWav(rendered);
      const filename = `our-song-${Date.now()}.wav`;
      if (onSendAudio) onSendAudio(wav, filename);
      const url = URL.createObjectURL(wav);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 8000);
      setNotice('Mix exported 🎉 — saved to your device and sent to your chat.');
    } catch {
      setError('Export failed — the audio file may be in a format this browser cannot decode. Try MP3/WAV.');
    } finally {
      setExporting(false);
    }
  }, [backingPan, backingVol, ensureCtx, onSendAudio, vocalOffset, vocalPan, vocalVol]);

  // ------------------------------------------------------------- sequencer --
  const ensureSeqGain = useCallback((): GainNode => {
    const ctx = ensureCtx();
    if (!seqGainRef.current) {
      seqGainRef.current = ctx.createGain();
      seqGainRef.current.gain.value = 0.9;
      seqGainRef.current.connect(ctx.destination);
    }
    return seqGainRef.current;
  }, [ensureCtx]);

  const scheduleStep = useCallback(
    (step: number, time: number) => {
      const ctx = ensureCtx();
      const master = ensureSeqGain();
      const rows = patternRef.current;
      rows.forEach((row, noteIndex) => {
        if (!row[step]) return;
        const osc = ctx.createOscillator();
        osc.type = noteIndex >= 6 ? 'sine' : 'triangle';
        osc.frequency.value = SEQ_NOTES[noteIndex].freq;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(0.22, time + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.22);
        osc.connect(gain);
        gain.connect(master);
        osc.start(time);
        osc.stop(time + 0.25);
      });
    },
    [ensureCtx, ensureSeqGain],
  );

  const stopSequencer = useCallback(() => {
    if (seqTimerRef.current) window.clearInterval(seqTimerRef.current);
    seqTimerRef.current = null;
    setSeqPlaying(false);
    setCurrentStep(-1);
    const recorder = beatsRecorderRef.current;
    if (recorder) {
      beatsRecorderRef.current = null;
      try {
        recorder.stop();
      } catch {
        /* already stopped */
      }
      setRecordingBeats(false);
    }
  }, []);

  const startSequencer = useCallback(async () => {
    const ctx = ensureCtx();
    await ctx.resume().catch(() => undefined);
    ensureSeqGain();
    seqStepRef.current = 0;
    seqNextTimeRef.current = ctx.currentTime + 0.06;
    setSeqPlaying(true);
    if (seqTimerRef.current) window.clearInterval(seqTimerRef.current);
    seqTimerRef.current = window.setInterval(() => {
      const stepDur = 60 / bpmRef.current / 4;
      while (seqNextTimeRef.current < ctx.currentTime + 0.12) {
        const step = seqStepRef.current;
        scheduleStep(step, seqNextTimeRef.current);
        const ahead = seqNextTimeRef.current - ctx.currentTime;
        window.setTimeout(() => setCurrentStep(step), Math.max(0, ahead * 1000));
        seqNextTimeRef.current += stepDur;
        seqStepRef.current = (seqStepRef.current + 1) % 16;
      }
    }, 25);
  }, [ensureCtx, ensureSeqGain, scheduleStep]);

  const toggleBeatsRecord = useCallback(() => {
    if (beatsRecorderRef.current) {
      const recorder = beatsRecorderRef.current;
      beatsRecorderRef.current = null;
      try {
        recorder.stop();
      } catch {
        /* already stopped */
      }
      setRecordingBeats(false);
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      setError('Beat recording is not supported in this browser.');
      return;
    }
    try {
      const ctx = ensureCtx();
      const master = ensureSeqGain();
      const dest = ctx.createMediaStreamDestination();
      master.connect(dest);
      beatsDestRef.current = dest;
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((type) =>
        MediaRecorder.isTypeSupported(type),
      );
      const recorder = new MediaRecorder(dest.stream, mime ? { mimeType: mime } : undefined);
      beatsRecorderRef.current = recorder;
      beatsChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) beatsChunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        try {
          master.disconnect(dest);
        } catch {
          /* already disconnected */
        }
        beatsDestRef.current = null;
        const blob = new Blob(beatsChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        beatsChunksRef.current = [];
        if (blob.size === 0) return;
        vocalBlobRef.current = blob;
        setVocalUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return URL.createObjectURL(blob);
        });
        setNotice('Beats recorded 🥁 — they are now your vocal track. Layer a voice over them or export as-is.');
      };
      recorder.start(400);
      setRecordingBeats(true);
    } catch {
      setError('Could not record the beats. Press Play on the sequencer first, then record.');
    }
  }, [ensureCtx, ensureSeqGain]);

  const toggleCell = (row: number, step: number) => {
    setPattern((prev) =>
      prev.map((cells, rowIndex) =>
        rowIndex === row ? cells.map((on, stepIndex) => (stepIndex === step ? !on : on)) : cells,
      ),
    );
  };

  useEffect(
    () => () => {
      stopAll();
      stopSequencer();
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          /* ignore */
        }
      }
      micStreamRef.current?.getTracks().forEach((track) => track.stop());
      cancelAnimationFrame(rafRef.current);
      if (backingUrl) URL.revokeObjectURL(backingUrl);
      if (vocalUrl) URL.revokeObjectURL(vocalUrl);
    },
    // URLs intentionally read at unmount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return (
    <div className="space-y-4">
      <div>
        <p className="eyebrow flex items-center gap-2">
          <span className="h-px w-6 bg-gradient-to-r from-emerald-300 to-transparent" aria-hidden="true" />
          music studio
        </p>
        <h2 className="mt-2 font-heading text-2xl font-bold sm:text-3xl">
          Record <span className="gradient-text">your song</span> together.
        </h2>
        <p className="mt-1 max-w-xl text-sm text-white/55">
          Upload an instrumental, record your voice over it, mix the levels, tap out beats on the sequencer — then
          export one song file for both of you. Everything is made on your device; only the finished mix can be sent
          to your chat.
        </p>
      </div>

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

      <audio ref={backingAudioRef} src={backingUrl ?? undefined} loop={loopBacking} preload="auto" className="hidden" />
      <audio ref={vocalAudioRef} src={vocalUrl ?? undefined} preload="auto" className="hidden" />

      {/* Track 1 — instrumental */}
      <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-4" aria-label="Instrumental track">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">
            🎧 Track 1 · Instrumental{' '}
            <span className="font-normal text-white/45">{backingName || '— upload an MP3/WAV beat —'}</span>
          </h3>
          <button type="button" className="btn-ghost px-3 py-1.5 text-xs" onClick={() => backingFileRef.current?.click()}>
            ⬆️ Upload instrumental
          </button>
          <input
            ref={backingFileRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={onBackingChosen}
            aria-label="Upload instrumental audio"
          />
        </div>
        <div className="grid grid-cols-2 gap-3 text-[11px] text-white/60">
          <label>
            Volume · {Math.round(backingVol * 100)}%
            <input type="range" min={0} max={1.5} step={0.01} value={backingVol} onChange={(event) => setBackingVol(Number(event.target.value))} className="mt-1 w-full accent-emerald-300" aria-label="Instrumental volume" />
          </label>
          <label>
            Pan · {backingPan === 0 ? 'centre' : backingPan < 0 ? `L${Math.round(-backingPan * 100)}` : `R${Math.round(backingPan * 100)}`}
            <input type="range" min={-1} max={1} step={0.01} value={backingPan} onChange={(event) => setBackingPan(Number(event.target.value))} className="mt-1 w-full accent-emerald-300" aria-label="Instrumental pan" />
          </label>
        </div>
        {backingUrl && (
          <audio src={backingUrl} controls className="mt-2 w-full" aria-label="Preview instrumental" />
        )}
      </section>

      {/* Track 2 — vocals */}
      <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-4" aria-label="Vocal track">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">
            🎙️ Track 2 · Your voice{' '}
            <span className="font-normal text-white/45">{vocalUrl ? '— take recorded ✓' : '— record a take —'}</span>
          </h3>
          {recording ? (
            <button type="button" className="rounded-full bg-[#FF4D67] px-4 py-1.5 text-xs font-semibold text-white transition hover:brightness-110" onClick={stopRecording}>
              ⏹ Stop · {recordSeconds}s
            </button>
          ) : (
            <button type="button" className="btn-primary px-4 py-1.5 text-xs" onClick={() => void startRecording()}>
              ⏺ Record vocal
            </button>
          )}
        </div>
        <canvas ref={meterCanvasRef} width={480} height={56} className="mb-2 h-14 w-full rounded-xl bg-black/40" aria-label="Microphone level meter" />
        <div className="grid grid-cols-2 gap-3 text-[11px] text-white/60 sm:grid-cols-3">
          <label>
            Volume · {Math.round(vocalVol * 100)}%
            <input type="range" min={0} max={1.5} step={0.01} value={vocalVol} onChange={(event) => setVocalVol(Number(event.target.value))} className="mt-1 w-full accent-pink-400" aria-label="Vocal volume" />
          </label>
          <label>
            Pan · {vocalPan === 0 ? 'centre' : vocalPan < 0 ? `L${Math.round(-vocalPan * 100)}` : `R${Math.round(vocalPan * 100)}`}
            <input type="range" min={-1} max={1} step={0.01} value={vocalPan} onChange={(event) => setVocalPan(Number(event.target.value))} className="mt-1 w-full accent-pink-400" aria-label="Vocal pan" />
          </label>
          <label>
            Start after · {vocalOffset.toFixed(1)}s
            <input type="range" min={0} max={15} step={0.1} value={vocalOffset} onChange={(event) => setVocalOffset(Number(event.target.value))} className="mt-1 w-full accent-pink-400" aria-label="Vocal start offset in seconds" />
          </label>
        </div>
        {vocalUrl && <audio src={vocalUrl} controls className="mt-2 w-full" aria-label="Preview recorded vocal" />}
        <p className="mt-1.5 text-[11px] text-white/40">
          Tip: press Play together with the instrumental playing and sing along — or record first, then nudge the vocal
          start until it sits on the beat.
        </p>
      </section>

      {/* Transport + export */}
      <section className="flex flex-wrap items-center gap-2 rounded-3xl border border-white/10 bg-gradient-to-r from-emerald-400/10 to-pink-400/10 p-4" aria-label="Playback and export">
        {playing ? (
          <button type="button" className="btn-primary px-5 py-2.5 text-sm" onClick={stopAll}>
            ⏹ Stop
          </button>
        ) : (
          <button type="button" className="btn-primary px-5 py-2.5 text-sm" onClick={() => void playAll()} disabled={!backingUrl && !vocalUrl}>
            ▶ Play together
          </button>
        )}
        <button
          type="button"
          aria-pressed={loopBacking}
          onClick={() => setLoopBacking((value) => !value)}
          className={`rounded-full px-3.5 py-2 text-xs font-semibold transition ${loopBacking ? 'bg-white/20 text-white' : 'border border-white/10 bg-white/5 text-white/60 hover:bg-white/10'}`}
        >
          🔁 Loop beat
        </button>
        <button
          type="button"
          className="btn-primary flex-1 px-5 py-2.5 text-sm sm:flex-none"
          onClick={() => void exportMix()}
          disabled={exporting || (!backingUrl && !vocalUrl)}
          title="Render instrumental + vocal into one WAV song file"
        >
          {exporting ? 'Mixing…' : '⬇️ Export our song (WAV)'}
        </button>
        <span className="text-[11px] text-white/45">The mix downloads to your device and appears in your chat as a playable song.</span>
      </section>

      {/* Step sequencer */}
      <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-4" aria-label="Beat sequencer">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">🥁 Beat sequencer</h3>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-[11px] text-white/60">
              Tempo {bpm} BPM
              <input type="range" min={60} max={160} value={bpm} onChange={(event) => setBpm(Number(event.target.value))} className="w-24 accent-amber-300" aria-label="Sequencer tempo" />
            </label>
            {seqPlaying ? (
              <button type="button" className="btn-primary px-3.5 py-1.5 text-xs" onClick={stopSequencer}>
                ⏹ Stop beats
              </button>
            ) : (
              <button type="button" className="btn-primary px-3.5 py-1.5 text-xs" onClick={() => void startSequencer()}>
                ▶ Play beats
              </button>
            )}
            <button
              type="button"
              aria-pressed={recordingBeats}
              onClick={toggleBeatsRecord}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${recordingBeats ? 'bg-[#FF4D67] text-white' : 'border border-white/10 bg-white/5 text-white/60 hover:bg-white/10 hover:text-white'}`}
              title="Record the sequencer pattern as your vocal-track audio"
            >
              {recordingBeats ? '⏹ Stop recording' : '⏺ Record beats'}
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <div className="min-w-[520px] space-y-1">
            {pattern.map((row, rowIndex) => (
              <div key={SEQ_NOTES[rowIndex].name} className="flex items-center gap-1">
                <span className="w-8 flex-none text-right text-[10px] font-bold text-white/50">{SEQ_NOTES[rowIndex].name}</span>
                <div className="grid flex-1 gap-1" style={{ gridTemplateColumns: 'repeat(16, minmax(0,1fr))' }}>
                  {row.map((on, step) => (
                    <button
                      key={step}
                      type="button"
                      aria-pressed={on}
                      aria-label={`${SEQ_NOTES[rowIndex].name} step ${step + 1}`}
                      onClick={() => toggleCell(rowIndex, step)}
                      className={`h-7 rounded-md transition ${
                        on
                          ? 'bg-gradient-to-br from-amber-300 to-pink-400 shadow-[0_0_10px_-2px_rgba(251,191,36,0.8)]'
                          : 'bg-white/[0.06] hover:bg-white/[0.12]'
                      } ${currentStep === step ? 'ring-2 ring-white/70' : ''} ${step % 4 === 0 && !on ? 'bg-white/[0.1]' : ''}`}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
        <p className="mt-2 text-[11px] text-white/40">
          Tap cells to place notes (C major). Play it, sing over it, record it as a track — or use it to warm up before
          a karaoke night in the Music room.
        </p>
      </section>
    </div>
  );
}
