'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

/** The song currently playing in the shared Music room, handed to the studio. */
export interface StudioSharedTrack {
  title: string;
  artist?: string;
  url: string;
  kind: string;
  lyrics?: string;
}

type StudioSongHit = {
  id: string;
  title: string;
  artist: string;
  url: string;
  kind: 'archive' | 'preview';
  duration?: number;
};

function formatSeconds(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds)) return '';
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Try full songs on the Internet Archive first, then 30-second previews. */
async function searchStudioSongs(query: string): Promise<StudioSongHit[]> {
  const hits: StudioSongHit[] = [];
  for (const source of ['archive', 'preview'] as const) {
    try {
      const response = await fetch(`/api/music?q=${encodeURIComponent(query)}&source=${source}&limit=10`);
      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        tracks?: Array<{
          id?: number | string;
          title?: string;
          artist?: { name?: string } | string;
          preview?: string;
          kind?: string;
          duration?: number;
        }>;
      } | null;
      if (!data?.ok || !Array.isArray(data.tracks)) continue;
      for (const track of data.tracks) {
        if (!track || typeof track.preview !== 'string' || !track.preview || !track.title) continue;
        // YouTube tracks are streaming pages, not audio the studio can mix.
        if (track.kind === 'youtube') continue;
        hits.push({
          id: `${source}-${track.id ?? track.preview}`,
          title: track.title,
          artist: typeof track.artist === 'string' ? track.artist : track.artist?.name ?? '',
          url: track.preview,
          kind: source === 'archive' && track.kind === 'archive' ? 'archive' : 'preview',
          duration: track.duration,
        });
        if (hits.length >= 8) break;
      }
      // Full archive tracks beat 30-second previews — only fall through when
      // nothing playable came back.
      if (hits.length) break;
    } catch {
      /* try the next source */
    }
  }
  return hits;
}

export function StudioPanel({
  onSendAudio,
  sharedTrack,
  onSaveLyrics,
}: {
  /** Sends the exported mix into the room chat as an audio message. */
  onSendAudio?: (blob: Blob, filename: string) => void;
  /** The track currently loaded in the shared Music room. */
  sharedTrack?: StudioSharedTrack | null;
  /** Saves lyrics into the shared Music room (wave/state) for both partners. */
  onSaveLyrics?: (lyrics: string) => void;
}) {
  const [backingName, setBackingName] = useState('');
  const [backingUrl, setBackingUrl] = useState<string | null>(null);
  const [backingDirect, setBackingDirect] = useState(false);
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

  // Song deck + sing-together stage
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<StudioSongHit[]>([]);
  const [singLyrics, setSingLyrics] = useState('');
  const [autoPrompter, setAutoPrompter] = useState(true);
  const [prompterIndex, setPrompterIndex] = useState(0);

  // Sequencer
  const [bpm, setBpm] = useState(96);
  const [pattern, setPattern] = useState<boolean[][]>(PRESET_PATTERN);
  const [seqPlaying, setSeqPlaying] = useState(false);
  const [currentStep, setCurrentStep] = useState(-1);
  const [recordingBeats, setRecordingBeats] = useState(false);

  const backingAudioRef = useRef<HTMLAudioElement>(null);
  const backingDirectAudioRef = useRef<HTMLAudioElement>(null);
  const vocalAudioRef = useRef<HTMLAudioElement>(null);
  const backingFileRef = useRef<HTMLInputElement>(null);
  const backingBlobRef = useRef<Blob | null>(null);
  const backingDirectRef = useRef(false);
  const backingUrlRef = useRef<string | null>(null);
  const vocalBlobRef = useRef<Blob | null>(null);
  const vocalUrlRef = useRef<string | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const backingGraphRef = useRef<GraphNodes | null>(null);
  const vocalGraphRef = useRef<GraphNodes | null>(null);
  const vocalTimerRef = useRef<number | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const meterCanvasRef = useRef<HTMLCanvasElement>(null);
  const prompterBoxRef = useRef<HTMLDivElement>(null);
  const prompterLineRefs = useRef<Array<HTMLParagraphElement | null>>([]);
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
  const lastSharedLyricsRef = useRef('');

  backingDirectRef.current = backingDirect;
  backingUrlRef.current = backingUrl;
  vocalUrlRef.current = vocalUrl;

  // Bring in lyrics already saved in the Music room.
  const sharedLyrics = sharedTrack?.lyrics ?? '';
  useEffect(() => {
    if (sharedLyrics && sharedLyrics !== lastSharedLyricsRef.current) {
      lastSharedLyricsRef.current = sharedLyrics;
      setSingLyrics(sharedLyrics);
    }
  }, [sharedLyrics]);

  const prompterLines = useMemo(
    () => singLyrics.split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
    [singLyrics],
  );

  useEffect(() => {
    setPrompterIndex(0);
  }, [singLyrics]);

  // Advance the teleprompter while the backing plays.
  useEffect(() => {
    if (!playing || !autoPrompter || prompterLines.length <= 1) return;
    const timer = window.setInterval(() => {
      setPrompterIndex((index) => (index + 1) % prompterLines.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [autoPrompter, playing, prompterLines.length]);

  // Keep the highlighted line centred in the prompter box.
  useEffect(() => {
    if (!autoPrompter) return;
    const box = prompterBoxRef.current;
    const line = prompterLineRefs.current[prompterIndex];
    if (!box || !line) return;
    const top = line.offsetTop - box.clientHeight / 2 + line.clientHeight / 2;
    box.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }, [autoPrompter, prompterIndex]);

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
    if (backingDirectRef.current) {
      // Streamed cross-origin media plays through a plain element (no Web Audio).
      if (backingDirectAudioRef.current) backingDirectAudioRef.current.volume = Math.min(1, backingVol);
    } else if (graph) {
      graph.gain.gain.value = backingVol;
    } else if (backingAudioRef.current) {
      backingAudioRef.current.volume = Math.min(1, backingVol);
    }
  }, [backingVol]);
  useEffect(() => {
    const graph = vocalGraphRef.current;
    if (graph) graph.gain.gain.value = vocalVol;
    else if (vocalAudioRef.current) vocalAudioRef.current.volume = Math.min(1, vocalVol);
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
    backingDirectRef.current = false;
    setBackingDirect(false);
    setBackingName(file.name);
    setBackingUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
    setSearchResults([]);
    setNotice(`🎧 Instrumental loaded — “${file.name}”. Record your vocal or sing together below.`);
  };

  /** Stream fallback: CORS blocks reading bytes, but an audio element can play them. */
  const loadBackingFromUrl = useCallback(async (url: string, title: string) => {
    setError('');
    setNotice('Loading backing track…');
    stopAll();
    setSearchResults([]);
    setBackingName(title);
    try {
      const response = await fetch(url, { mode: 'cors' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      if (!blob.size) throw new Error('Empty audio file');
      backingBlobRef.current = blob;
      backingDirectRef.current = false;
      setBackingDirect(false);
      setBackingUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(blob);
      });
      setNotice(`🎧 “${title}” loaded — record your voice or sing along below.`);
    } catch {
      // The CDN may allow streaming playback but not reading the bytes.
      backingBlobRef.current = null;
      backingDirectRef.current = true;
      setBackingDirect(true);
      setBackingUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
      setNotice(
        `🎧 “${title}” loaded for singing along (streamed). To export a mixed WAV, upload the audio file from your device instead — streamed tracks can’t be read into the mixer.`,
      );
    }
    // stopAll is stable (useCallback with no deps)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const searchSongs = useCallback(async () => {
    const query = searchQuery.trim();
    if (!query) return;
    setError('');
    setSearching(true);
    try {
      const hits = await searchStudioSongs(query);
      setSearchResults(hits);
      if (!hits.length) {
        setNotice('No audio backing tracks matched that search — try another song/artist or upload an audio file.');
      }
    } catch {
      setError('Search failed — check your connection and try again.');
    } finally {
      setSearching(false);
    }
  }, [searchQuery]);

  const sharedPlayable = Boolean(
    sharedTrack &&
      sharedTrack.kind === 'audio' &&
      !/youtube\.com|youtu\.be|soundcloud\.com|spotify\.com|music\.apple\.com/i.test(sharedTrack.url),
  );

  const useSharedTrack = useCallback(() => {
    if (!sharedTrack) return;
    if (!sharedPlayable) {
      setError(
        'The room song is playing from a streaming page (YouTube / Spotify / SoundCloud), which can’t be used as a studio backing track. Search the same title above or upload an audio file.',
      );
      return;
    }
    void loadBackingFromUrl(
      sharedTrack.url,
      `${sharedTrack.title}${sharedTrack.artist ? ` — ${sharedTrack.artist}` : ''}`,
    );
  }, [loadBackingFromUrl, sharedPlayable, sharedTrack]);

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
        ctx.fillStyle = value > 0.8 ? '#fb7185' : value > 0.5 ? '#ffb020' : '#38bdf8';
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
        setNotice('Vocal recorded 🎙️ — press Play together to hear it over the backing track, then export the mix.');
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
      backingDirectAudioRef.current?.pause();
      if (backingDirectAudioRef.current) backingDirectAudioRef.current.currentTime = 0;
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
    const direct = backingDirectRef.current;
    const backing = direct ? null : connectElement(backingAudioRef.current, backingGraphRef);
    const vocal = connectElement(vocalAudioRef.current, vocalGraphRef);
    if (backing) {
      backing.gain.gain.value = backingVol;
      backing.pan.pan.value = backingPan;
    }
    if (vocal) {
      vocal.gain.gain.value = vocalVol;
      vocal.pan.pan.value = vocalPan;
    }
    stopAll();
    setPrompterIndex(0);
    try {
      if (direct && backingDirectAudioRef.current && backingUrl) {
        const element = backingDirectAudioRef.current;
        element.volume = Math.min(1, backingVol);
        element.currentTime = 0;
        await element.play().catch(() => undefined);
      } else if (backingAudioRef.current && backingUrl && !direct) {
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
    const vocalBlob = vocalBlobRef.current;
    let backingBlob = backingBlobRef.current;
    // A streamed backing track has no read bytes; try once more via fetch
    // (CORS may block it — then say so plainly instead of exporting a vocal-only file).
    if (!backingBlob && backingUrl && !backingDirectRef.current) {
      try {
        const response = await fetch(backingUrl);
        if (response.ok) backingBlob = await response.blob();
      } catch {
        /* ignore */
      }
    }
    if (backingDirectRef.current && !backingBlob) {
      setError(
        'The streamed backing track can’t be pulled into the mixer (that server blocks browser reads). Upload the song file from your device to export a full mix — or record beats / a vocal and export that on its own.',
      );
      return;
    }
    if (!backingBlob && !vocalBlob) {
      setError('Add a backing track and/or record a vocal first, then export your mix.');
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
  }, [backingPan, backingUrl, backingVol, ensureCtx, onSendAudio, vocalOffset, vocalPan, vocalVol]);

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
      if (backingUrlRef.current && !backingDirectRef.current) URL.revokeObjectURL(backingUrlRef.current);
      if (vocalUrlRef.current) URL.revokeObjectURL(vocalUrlRef.current);
    },
    // Stop everything on unmount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Derived meter/level labels
  const panLabel = (value: number) =>
    value === 0 ? 'C' : value < 0 ? `L${Math.round(-value * 100)}` : `R${Math.round(value * 100)}`;
  const hasSource = Boolean(backingUrl || vocalUrl);

  return (
    <div className="space-y-4">
      {/* Heading */}
      <div>
        <p className="eyebrow flex items-center gap-2">
          <span className="h-px w-6 bg-gradient-to-r from-emerald-300 to-transparent" aria-hidden="true" />
          music studio
        </p>
        <h2 className="mt-2 font-heading text-2xl font-bold sm:text-3xl">
          Record <span className="gradient-text">your song</span> together.
        </h2>
        <p className="mt-1 max-w-xl text-sm text-white/55">
          Load a backing track (search, the room song, or your own file), sing over it with the big lyrics prompter,
          record your vocals, mix, tap beats on the sequencer, and export one WAV for both of you — straight to your chat.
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

      {/* Hidden audio engines: graph path for blob audio, plain element for CORS streams */}
      <audio
        ref={backingAudioRef}
        src={!backingDirect ? backingUrl ?? undefined : undefined}
        loop={loopBacking}
        preload="auto"
        className="hidden"
      />
      <audio
        ref={backingDirectAudioRef}
        src={backingDirect ? backingUrl ?? undefined : undefined}
        loop={loopBacking}
        preload="auto"
        className="hidden"
      />
      <audio ref={vocalAudioRef} src={vocalUrl ?? undefined} preload="auto" className="hidden" />

      {/* DAW console */}
      <div className="overflow-hidden rounded-[28px] border border-white/10 bg-[#061a38]/85 shadow-[0_30px_90px_-45px_rgba(0,0,0,0.95)]">
        {/* Window chrome */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-gradient-to-r from-white/[0.07] via-white/[0.02] to-transparent px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <span className="flex gap-1.5" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-[#ff2d55]" />
              <span className="h-2.5 w-2.5 rounded-full bg-amber-300" />
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
            </span>
            <span className="font-mono text-[10px] uppercase tracking-[0.28em] text-white/45">
              luminova studio · our song
            </span>
          </div>
          <span
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] tracking-wide ${
              recording
                ? 'border-rose-400/50 bg-rose-500/15 text-rose-200'
                : playing
                  ? 'border-emerald-300/40 bg-emerald-400/10 text-emerald-200'
                  : 'border-white/10 bg-white/5 text-white/45'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                recording ? 'animate-pulse bg-rose-400' : playing ? 'animate-pulse bg-emerald-400' : 'bg-white/30'
              }`}
            />
            {recording ? `REC ${recordSeconds}s` : playing ? 'PLAYING' : 'IDLE'} · 44.1kHz
          </span>
        </div>

        <div className="space-y-4 p-3 sm:p-5">
          {/* Song deck + sing-together stage */}
          <div className="grid gap-3 lg:grid-cols-2">
            {/* 1. Backing track source */}
            <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5" aria-label="Backing track search">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="font-mono text-[11px] uppercase tracking-[0.2em] text-emerald-200/70">
                  ① Backing track
                </h3>
                <span className="min-w-0 truncate text-[11px] text-white/45">
                  {backingName ? `loaded · ${backingName}` : 'nothing loaded yet'}
                </span>
              </div>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void searchSongs();
                }}
                className="flex gap-1.5"
              >
                <input
                  className="input h-9 min-w-0 flex-1 py-1 text-xs"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search a song or artist…"
                  aria-label="Search backing tracks"
                />
                <button
                  type="submit"
                  className="btn-primary flex-none px-3 py-1.5 text-xs"
                  disabled={searching || !searchQuery.trim()}
                >
                  {searching ? '…' : '🔍 Search'}
                </button>
              </form>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {sharedTrack && (
                  <button
                    type="button"
                    onClick={useSharedTrack}
                    title={
                      sharedPlayable
                        ? `Load “${sharedTrack.title}” as your backing track`
                        : 'Room song is a streaming page, not a direct audio file'
                    }
                    className={`max-w-full truncate rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                      sharedPlayable
                        ? 'border-pink-300/40 bg-pink-400/15 text-pink-100 hover:bg-pink-400/25'
                        : 'border-white/10 bg-white/5 text-white/40'
                    }`}
                  >
                    🎵 Use room song · {sharedTrack.title}
                  </button>
                )}
                <button type="button" className="btn-ghost px-3 py-1.5 text-xs" onClick={() => backingFileRef.current?.click()}>
                  ⬆️ Upload audio file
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
              {sharedTrack && !sharedPlayable && (
                <p className="mt-1.5 text-[10px] leading-relaxed text-white/35">
                  Room song “{sharedTrack.title}” is playing from a streaming page (YouTube / Spotify / SoundCloud) — search
                  the same title above for an audio backing track, or upload a file.
                </p>
              )}
              {searchResults.length > 0 && (
                <ul className="mt-2.5 space-y-1.5">
                  {searchResults.map((hit) => (
                    <li
                      key={hit.id}
                      className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/25 px-2.5 py-2"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold text-white/90">{hit.title}</span>
                        <span className="block truncate text-[10px] text-white/45">
                          {hit.artist || 'Unknown artist'} ·{' '}
                          {hit.kind === 'archive'
                            ? `full track${hit.duration ? ` · ${formatSeconds(hit.duration)}` : ''}`
                            : `30s preview${hit.duration ? ` · ${formatSeconds(hit.duration)}` : ''}`}
                        </span>
                      </span>
                      <button
                        type="button"
                        className="flex-none rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-bold text-[#081f45] transition hover:bg-white active:scale-95"
                        onClick={() =>
                          void loadBackingFromUrl(hit.url, `${hit.title}${hit.artist ? ` — ${hit.artist}` : ''}`)
                        }
                      >
                        🎧 Use
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* 2. Sing-together stage */}
            <section
              className="rounded-2xl border border-pink-300/20 bg-gradient-to-br from-[#ff2d55]/10 via-[#1d7aff]/[0.06] to-transparent p-3.5"
              aria-label="Sing together stage"
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-mono text-[11px] uppercase tracking-[0.2em] text-pink-100/70">② Sing together</h3>
                <div className="flex items-center gap-1.5">
                  <label className="flex items-center gap-1 text-[10px] text-white/55">
                    <input
                      type="checkbox"
                      checked={autoPrompter}
                      onChange={(event) => setAutoPrompter(event.target.checked)}
                      className="accent-pink-400"
                    />
                    Auto-scroll
                  </label>
                  {onSaveLyrics && (
                    <button
                      type="button"
                      className="btn-ghost px-2.5 py-1 text-[10px]"
                      onClick={() => {
                        onSaveLyrics(singLyrics);
                        setNotice('Lyrics synced to the Music room for both of you 💞');
                      }}
                      disabled={!singLyrics.trim()}
                    >
                      Sync lyrics
                    </button>
                  )}
                </div>
              </div>
              <textarea
                className="input min-h-[56px] w-full resize-y py-1.5 text-xs"
                value={singLyrics}
                onChange={(event) => setSingLyrics(event.target.value)}
                placeholder="Paste or type the lyrics — one line per bar…"
                aria-label="Lyrics for the sing-along prompter"
              />
              <div
                ref={prompterBoxRef}
                className="relative mt-2 h-40 overflow-y-auto rounded-xl border border-white/10 bg-black/50 p-3 text-center"
                aria-live="polite"
              >
                {prompterLines.length > 0 ? (
                  prompterLines.map((line, index) => (
                    <p
                      key={`${index}-${line}`}
                      ref={(node) => {
                        prompterLineRefs.current[index] = node;
                      }}
                      className={`py-1 text-sm font-semibold leading-snug transition sm:text-base ${
                        playing && index === prompterIndex
                          ? 'scale-[1.04] text-white drop-shadow-[0_0_14px_rgba(29, 122, 255,0.85)]'
                          : 'text-white/40'
                      }`}
                    >
                      {line}
                    </p>
                  ))
                ) : (
                  <p className="pt-12 text-xs text-white/35">Lyrics appear here big and bright while you sing.</p>
                )}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  className="btn-primary px-3.5 py-1.5 text-xs"
                  onClick={() => {
                    if (!backingUrl) {
                      setError('Load a backing track first — search above, use the room song, or upload an audio file.');
                      return;
                    }
                    if (playing) stopAll();
                    else void playAll();
                  }}
                >
                  {playing ? '⏹ Stop' : '▶ Play backing + sing'}
                </button>
                {recording ? (
                  <button
                    type="button"
                    className="rounded-full bg-[#ff2d55] px-3.5 py-1.5 text-xs font-semibold text-white"
                    onClick={stopRecording}
                  >
                    ⏹ Stop vocal · {recordSeconds}s
                  </button>
                ) : (
                  <button type="button" className="btn-ghost px-3.5 py-1.5 text-xs" onClick={() => void startRecording()}>
                    ⏺ Record my vocal
                  </button>
                )}
                <span className="text-[10px] leading-relaxed text-white/40">
                  🎧 Headphones while recording keep the backing out of your mic. Record a take each → export your mixes to
                  chat.
                </span>
              </div>
            </section>
          </div>

          {/* Mixer channel strips */}
          <div className="grid gap-3 md:grid-cols-2">
            {/* Channel 1 — backing */}
            <section
              className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-emerald-400/[0.07] to-white/[0.02] p-3.5"
              aria-label="Instrumental channel"
            >
              <span className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-300 via-teal-300 to-transparent" aria-hidden="true" />
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-mono text-[11px] uppercase tracking-[0.2em] text-emerald-200/80">
                  CH 1 · Instrumental
                </h3>
                <span className="truncate text-[10px] text-white/40">{backingName || 'empty slot'}</span>
              </div>
              <label className="block text-[10px] uppercase tracking-wider text-white/45">
                <span className="flex justify-between">
                  <span>Volume</span>
                  <span className="font-mono text-emerald-200/80">{Math.round(backingVol * 100)}%</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.01}
                  value={backingVol}
                  onChange={(event) => setBackingVol(Number(event.target.value))}
                  className="mt-1 w-full accent-emerald-300"
                  aria-label="Instrumental volume"
                />
              </label>
              <label className="mt-2 block text-[10px] uppercase tracking-wider text-white/45">
                <span className="flex justify-between">
                  <span>Pan</span>
                  <span className="font-mono text-emerald-200/80">{panLabel(backingPan)}</span>
                </span>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.01}
                  value={backingPan}
                  onChange={(event) => setBackingPan(Number(event.target.value))}
                  className="mt-1 w-full accent-emerald-300"
                  aria-label="Instrumental pan"
                />
              </label>
              {backingUrl && (
                <audio src={backingUrl} controls className="mt-2.5 h-9 w-full" aria-label="Preview instrumental" />
              )}
              {backingDirect && (
                <p className="mt-1.5 text-[10px] text-amber-200/70">
                  Streamed source — volume works, pan &amp; mix export need an uploaded file.
                </p>
              )}
            </section>

            {/* Channel 2 — vocal */}
            <section
              className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-pink-400/[0.08] to-white/[0.02] p-3.5"
              aria-label="Vocal channel"
            >
              <span className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#ff2d55] via-[#1d7aff] to-transparent" aria-hidden="true" />
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-mono text-[11px] uppercase tracking-[0.2em] text-pink-100/80">CH 2 · Your voice</h3>
                <div className="flex items-center gap-1.5">
                  {recording ? (
                    <button
                      type="button"
                      className="rounded-full bg-[#ff2d55] px-3 py-1 text-[11px] font-semibold text-white transition hover:brightness-110"
                      onClick={stopRecording}
                    >
                      ⏹ Stop · {recordSeconds}s
                    </button>
                  ) : (
                    <button type="button" className="btn-primary px-3 py-1 text-[11px]" onClick={() => void startRecording()}>
                      ⏺ Record vocal
                    </button>
                  )}
                </div>
              </div>
              <canvas
                ref={meterCanvasRef}
                width={480}
                height={48}
                className="mb-2.5 h-12 w-full rounded-lg border border-white/5 bg-black/50"
                aria-label="Microphone level meter"
              />
              <div className="grid grid-cols-3 gap-3">
                <label className="block text-[10px] uppercase tracking-wider text-white/45">
                  <span className="flex justify-between">
                    <span>Vol</span>
                    <span className="font-mono text-pink-200/80">{Math.round(vocalVol * 100)}%</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.01}
                    value={vocalVol}
                    onChange={(event) => setVocalVol(Number(event.target.value))}
                    className="mt-1 w-full accent-pink-400"
                    aria-label="Vocal volume"
                  />
                </label>
                <label className="block text-[10px] uppercase tracking-wider text-white/45">
                  <span className="flex justify-between">
                    <span>Pan</span>
                    <span className="font-mono text-pink-200/80">{panLabel(vocalPan)}</span>
                  </span>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.01}
                    value={vocalPan}
                    onChange={(event) => setVocalPan(Number(event.target.value))}
                    className="mt-1 w-full accent-pink-400"
                    aria-label="Vocal pan"
                  />
                </label>
                <label className="block text-[10px] uppercase tracking-wider text-white/45">
                  <span className="flex justify-between">
                    <span>Offset</span>
                    <span className="font-mono text-pink-200/80">{vocalOffset.toFixed(1)}s</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={15}
                    step={0.1}
                    value={vocalOffset}
                    onChange={(event) => setVocalOffset(Number(event.target.value))}
                    className="mt-1 w-full accent-pink-400"
                    aria-label="Vocal start offset in seconds"
                  />
                </label>
              </div>
              {vocalUrl && (
                <audio src={vocalUrl} controls className="mt-2.5 h-9 w-full" aria-label="Preview recorded vocal" />
              )}
              <p className="mt-2 text-[10px] leading-relaxed text-white/40">
                {vocalUrl
                  ? 'Take ready ✓ — nudge the start offset until your voice sits on the beat.'
                  : 'Record with the backing playing, or record first and align the offset after.'}
              </p>
            </section>
          </div>

          {/* Master transport */}
          <section
            className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-gradient-to-r from-emerald-400/10 via-[#061a38]/40 to-pink-400/10 p-3.5"
            aria-label="Playback and export"
          >
            {playing ? (
              <button type="button" className="btn-primary px-5 py-2.5 text-sm" onClick={stopAll}>
                ⏹ Stop
              </button>
            ) : (
              <button
                type="button"
                className="btn-primary px-5 py-2.5 text-sm"
                onClick={() => void playAll()}
                disabled={!hasSource}
              >
                ▶ Play together
              </button>
            )}
            <button
              type="button"
              aria-pressed={loopBacking}
              onClick={() => setLoopBacking((value) => !value)}
              className={`rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                loopBacking
                  ? 'border border-emerald-300/40 bg-emerald-400/15 text-emerald-100'
                  : 'border border-white/10 bg-white/5 text-white/55 hover:bg-white/10'
              }`}
            >
              🔁 Loop beat
            </button>
            <button
              type="button"
              className="btn-primary flex-1 px-5 py-2.5 text-sm sm:flex-none"
              onClick={() => void exportMix()}
              disabled={exporting || !hasSource}
              title="Render instrumental + vocal into one WAV song file"
            >
              {exporting ? 'Mixing…' : '⬇️ Export our song (WAV)'}
            </button>
            <span className="text-[10px] leading-relaxed text-white/40">
              Mix downloads to your device and lands in your chat as a playable song.
            </span>
          </section>

          {/* Beat sequencer */}
          <section className="rounded-2xl border border-white/10 bg-black/30 p-3.5" aria-label="Beat sequencer">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-mono text-[11px] uppercase tracking-[0.2em] text-amber-200/75">
                ③ Beat sequencer · C major
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 font-mono text-[10px] text-white/55">
                  {bpm} BPM
                  <input
                    type="range"
                    min={60}
                    max={160}
                    value={bpm}
                    onChange={(event) => setBpm(Number(event.target.value))}
                    className="w-24 accent-amber-300"
                    aria-label="Sequencer tempo"
                  />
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
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    recordingBeats
                      ? 'bg-[#ff2d55] text-white'
                      : 'border border-white/10 bg-white/5 text-white/60 hover:bg-white/10 hover:text-white'
                  }`}
                  title="Record the sequencer pattern as your vocal-track audio"
                >
                  {recordingBeats ? '⏹ Stop recording' : '⏺ Record beats'}
                </button>
              </div>
            </div>
            <div className="overflow-x-auto rounded-xl border border-white/5 bg-black/35 p-2.5">
              <div className="min-w-[520px] space-y-1">
                {pattern.map((row, rowIndex) => (
                  <div key={SEQ_NOTES[rowIndex].name} className="flex items-center gap-1.5">
                    <span className="w-8 flex-none text-right font-mono text-[10px] font-bold text-white/45">
                      {SEQ_NOTES[rowIndex].name}
                    </span>
                    <div className="grid flex-1 gap-1" style={{ gridTemplateColumns: 'repeat(16, minmax(0,1fr))' }}>
                      {row.map((on, step) => (
                        <button
                          key={step}
                          type="button"
                          aria-pressed={on}
                          aria-label={`${SEQ_NOTES[rowIndex].name} step ${step + 1}`}
                          onClick={() => toggleCell(rowIndex, step)}
                          className={`h-7 rounded-[5px] transition ${
                            on
                              ? 'bg-gradient-to-br from-amber-300 to-pink-400 shadow-[0_0_12px_-2px_rgba(251,191,36,0.85)]'
                              : step % 4 === 0
                                ? 'bg-white/[0.1] hover:bg-white/[0.18]'
                                : 'bg-white/[0.05] hover:bg-white/[0.12]'
                          } ${currentStep === step ? 'ring-2 ring-white/80' : ''}`}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-white/40">
              Tap cells to place notes. Play it, sing over it, record it as a track — or use it as a warm-up before karaoke
              night in the Music room.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
