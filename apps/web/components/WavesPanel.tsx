'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import type {
  BiometricSample,
  WaveCategory,
  WaveId,
  WaveState,
} from '@luminova/types';
import { WAVE_CATALOG } from '@luminova/types';
import { RigPanel } from './RigPanel';

const categories: Array<{ id: WaveCategory; label: string }> = [
  { id: 'foundation', label: 'Foundation' },
  { id: 'character', label: 'Characters' },
  { id: 'platform', label: 'Platform' },
  { id: 'creative', label: 'Creative' },
];

const cameraWaveIds = new Set<WaveId>([14, 30, 40, 47, 53, 58, 65]);
const sensorWaveIds = new Set<WaveId>([3, 4, 5, 18, 19, 59]);
const aiWaveIds = new Set<WaveId>([15, 70]);

function waveStateOf(waves: WaveState[], waveId: WaveId): WaveState | null {
  return waves.find((wave) => wave.waveId === waveId) ?? null;
}

function CameraExperience({
  active,
  onState,
}: {
  active: boolean;
  onState: (payload: Record<string, unknown>) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const onStateRef = useRef(onState);
  const [error, setError] = useState('');

  useEffect(() => {
    onStateRef.current = onState;
  }, [onState]);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  useEffect(() => {
    if (!active) {
      stop();
      return;
    }
    let disposed = false;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('This browser does not expose camera access.');
      onStateRef.current({ camera: 'unsupported' });
      return;
    }
    void navigator.mediaDevices.getUserMedia({ video: true, audio: false })
      .then((stream) => {
        if (disposed) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
        onStateRef.current({ camera: 'active', source: 'getUserMedia' });
      })
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : 'Camera permission was denied.');
        onStateRef.current({ camera: 'denied' });
      });
    return () => {
      disposed = true;
      stop();
    };
  }, [active, stop]);

  return (
    <div className="relative mt-3 aspect-video overflow-hidden rounded-2xl border border-white/15 bg-black/60">
      <video ref={videoRef} autoPlay muted playsInline className="h-full w-full object-cover" />
      {active && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-24 w-24 rounded-full border-2 border-white/70 bg-gradient-to-br from-love/80 to-purple/80 shadow-[0_0_40px_rgba(255,92,240,.55)]" />
        </div>
      )}
      {error && <p className="absolute inset-x-3 bottom-3 rounded-xl bg-black/70 p-2 text-xs text-[#FF8FAB]">{error}</p>}
    </div>
  );
}

function SensorExperience({
  onSample,
}: {
  onSample: (sample: BiometricSample) => void;
}) {
  const [active, setActive] = useState(false);
  const [error, setError] = useState('');
  const onSampleRef = useRef(onSample);

  useEffect(() => {
    onSampleRef.current = onSample;
  }, [onSample]);

  const start = useCallback(async () => {
    setError('');
    try {
      if (typeof DeviceMotionEvent === 'undefined') {
        throw new Error('Motion sensors are unavailable in this browser.');
      }
      const motion = DeviceMotionEvent as typeof DeviceMotionEvent & {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (motion.requestPermission) {
        const permission = await motion.requestPermission();
        if (permission !== 'granted') throw new Error('Motion permission was denied.');
      }
      setActive(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Motion sensor is unavailable.');
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    const handleMotion = (event: DeviceMotionEvent) => {
      const acceleration = event.accelerationIncludingGravity;
      if (!acceleration) return;
      const magnitude = Math.sqrt(
        (acceleration.x ?? 0) ** 2
        + (acceleration.y ?? 0) ** 2
        + (acceleration.z ?? 0) ** 2,
      );
      onSampleRef.current({
        userId: '',
        kind: 'breathing',
        value: Math.max(0.1, Math.min(300, magnitude)),
        unit: 'brpm',
        source: 'accelerometer',
        sampledAt: Date.now(),
      });
    };
    window.addEventListener('devicemotion', handleMotion);
    return () => window.removeEventListener('devicemotion', handleMotion);
  }, [active]);

  return (
    <div className="mt-3 rounded-2xl border border-white/10 bg-black/20 p-3">
      <button className="btn-ghost text-sm" onClick={start}>
        {active ? 'Sensor active' : 'Use real motion sensor'}
      </button>
      {error && <p className="mt-2 text-xs text-[#FF8FAB]">{error}</p>}
      <p className="mt-2 text-[10px] text-white/45">
        Heartbeat samples require HealthKit or Google Fit; this sensor only sends real motion data.
      </p>
    </div>
  );
}

export function WavesPanel({
  waves,
  onUpdate,
  onAI,
  onBiometric,
  onCheckout,
}: {
  waves: WaveState[];
  onUpdate: (waveId: WaveId, patch: Record<string, unknown>) => void;
  onAI: (prompt: string) => Promise<{ ok: boolean; response?: { text?: string }; error?: string }>;
  onBiometric: (sample: BiometricSample) => void;
  onCheckout: (priceId: string) => Promise<{ ok: boolean; url?: string; error?: string }>;
}) {
  const [category, setCategory] = useState<WaveCategory>('foundation');
  const [query, setQuery] = useState('');
  const [noteDrafts, setNoteDrafts] = useState<Record<number, string>>({});
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiResult, setAiResult] = useState('');
  const [aiError, setAiError] = useState('');
  const [busy, setBusy] = useState(false);
  const [checkoutPrice, setCheckoutPrice] = useState('');
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return WAVE_CATALOG.filter((wave) =>
      wave.category === category
      && (!term || `${wave.title} ${wave.description}`.toLowerCase().includes(term)),
    );
  }, [category, query]);

  const update = useCallback((waveId: WaveId, patch: Record<string, unknown>) => {
    onUpdate(waveId, patch);
  }, [onUpdate]);

  const ask = useCallback(async () => {
    const prompt = aiPrompt.trim();
    if (!prompt) return;
    setBusy(true);
    setAiError('');
    const result = await onAI(prompt);
    if (result.ok && result.response?.text) setAiResult(result.response.text);
    else setAiError(result.error ?? 'Companion request failed.');
    setBusy(false);
  }, [aiPrompt, onAI]);

  const checkout = useCallback(async () => {
    const priceId = checkoutPrice.trim();
    if (!priceId) {
      setCheckoutError('Enter a Stripe Price ID.');
      return;
    }
    setCheckoutBusy(true);
    setCheckoutError('');
    const result = await onCheckout(priceId);
    if (result.ok && result.url) {
      window.location.assign(result.url);
      return;
    }
    setCheckoutError(result.error ?? 'Checkout failed.');
    setCheckoutBusy(false);
  }, [checkoutPrice, onCheckout]);

  return (
    <div className="flex h-full flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-hand text-3xl">Couple OS · 70-wave catalog</p>
          <p className="text-sm text-white/55">
            Shared status and notes sync live. Device and provider features require their listed permissions or setup.
          </p>
        </div>
        <input
          className="input max-w-sm"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search all waves"
        />
      </div>

      <div className="scroll-thin flex gap-2 overflow-x-auto pb-1" role="tablist">
        {categories.map((item) => (
          <button
            key={item.id}
            onClick={() => setCategory(item.id)}
            className={`rounded-xl px-4 py-2 text-sm ${
              category === item.id ? 'bg-white/20 text-white' : 'bg-white/[0.05] text-white/55'
            }`}
            role="tab"
            aria-selected={category === item.id}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="scroll-thin grid gap-3 overflow-y-auto md:grid-cols-2 xl:grid-cols-3">
        {visible.map((wave) => {
          const state = waveStateOf(waves, wave.id);
          const active = Boolean(state?.state.active);
          const note = noteDrafts[wave.id] ?? String(state?.state.note ?? '');
          const value = Number(state?.state.value ?? 0);
          const camera = cameraWaveIds.has(wave.id);
          const sensor = sensorWaveIds.has(wave.id);
          const ai = aiWaveIds.has(wave.id);

          return (
            <motion.article
              key={wave.id}
              layout
              className="rounded-3xl border border-white/12 bg-white/[0.055] p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[10px] uppercase tracking-widest text-white/35">Wave {wave.id}</span>
                  <h3 className="mt-1 font-heading text-base font-semibold">{wave.title}</h3>
                </div>
                <button
                  onClick={() => update(wave.id, { active: !active })}
                  className={`rounded-full px-3 py-1 text-xs ${
                    active ? 'bg-mint/20 text-mint' : 'bg-white/10 text-white/55'
                  }`}
                  aria-pressed={active}
                >
                  {active ? 'Active' : 'Enable'}
                </button>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-white/55">{wave.description}</p>
              <div className="mt-3 flex items-center justify-between text-[10px] uppercase tracking-wider text-white/35">
                <span>{wave.requirement === 'none' ? 'Built in' : wave.requirement}</span>
                {state && <span>Updated live</span>}
              </div>
              <p className="mt-1 text-[10px] text-white/35">
                Status toggle tracks this wave; it does not grant permissions or connect a provider.
              </p>

              {camera && (
                <CameraExperience
                  active={active}
                  onState={(payload) => update(wave.id, { payload })}
                />
              )}
              {sensor && <SensorExperience onSample={onBiometric} />}

              {wave.id === 25 && (
                <RigPanel onPose={(pose) => update(wave.id, { pose })} />
              )}

              {ai && (
                <div className="mt-3">
                  <textarea
                    className="input min-h-[72px] resize-y"
                    value={aiPrompt}
                    onChange={(event) => setAiPrompt(event.target.value)}
                    placeholder="Ask the configured companion..."
                  />
                  <button className="btn-primary mt-2 text-sm" onClick={() => void ask()} disabled={busy}>
                    {busy ? 'Asking…' : 'Ask companion'}
                  </button>
                  {aiResult && <p className="mt-2 text-xs leading-relaxed text-white/70">{aiResult}</p>}
                  {aiError && <p className="mt-2 text-xs text-[#FF8FAB]">{aiError}</p>}
                </div>
              )}

              {wave.id === 69 && (
                <div className="mt-3 rounded-2xl border border-white/10 bg-black/20 p-3">
                  <input
                    className="input text-sm"
                    value={checkoutPrice}
                    onChange={(event) => setCheckoutPrice(event.target.value)}
                    placeholder="Stripe Price ID (price_...)"
                  />
                  <button
                    className="btn-primary mt-2 text-sm"
                    onClick={() => void checkout()}
                    disabled={checkoutBusy}
                  >
                    {checkoutBusy ? 'Opening checkout…' : 'Open Stripe Checkout'}
                  </button>
                  {checkoutError && (
                    <p className="mt-2 text-xs text-[#FF8FAB]" role="alert">{checkoutError}</p>
                  )}
                </div>
              )}

              <div className="mt-3 flex gap-2">
                <input
                  className="input min-w-0 flex-1 text-sm"
                  value={note}
                  onChange={(event) =>
                    setNoteDrafts((prev) => ({ ...prev, [wave.id]: event.target.value }))
                  }
                  placeholder="Shared note"
                />
                <button
                  className="btn-ghost text-xs"
                  onClick={() => update(wave.id, { note })}
                >
                  Save
                </button>
              </div>
              <button
                className="mt-2 text-xs text-white/45 hover:text-white"
                onClick={() => update(wave.id, { value: value + 1 })}
              >
                Shared progress · {value}
              </button>
            </motion.article>
          );
        })}
      </div>
    </div>
  );
}
