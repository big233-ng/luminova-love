'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import type { InteractionAction, WaveState, BiometricSample } from '@luminova/types';

interface HealthPanelProps {
  wave: WaveState | null;
  userId: string;
  partnerId: string | null;
  onUpdate: (patch: Record<string, unknown>) => void;
  onBiometric: (sample: BiometricSample) => void;
  onAction: (action: InteractionAction) => void;
}

export function HealthPanel({ wave, userId, partnerId, onUpdate, onBiometric, onAction }: HealthPanelProps) {
  const [manualHeartRate, setManualHeartRate] = useState('');
  const [manualBreathingRate, setManualBreathingRate] = useState('');
  const [shareHeart, setShareHeart] = useState(true);
  const [shareBreathing, setShareBreathing] = useState(true);

  const healthData = (wave?.state?.health as {
    heartRate?: BiometricSample[];
    breathingRate?: BiometricSample[];
    lastSync?: number;
  } | undefined) ?? {};
  const latestServerSample = wave?.state?.sample as BiometricSample | undefined;

  const submitHeartRate = useCallback(() => {
    const value = parseFloat(manualHeartRate);
    if (isNaN(value) || value < 40 || value > 200) return;

    const sample: BiometricSample = {
      userId,
      kind: 'heartbeat',
      value,
      unit: 'bpm',
      source: 'healthkit',
      sampledAt: Date.now(),
    };
    onBiometric(sample);
    if (shareHeart) {
      const nextHeart = [...(healthData.heartRate ?? []), sample].slice(-20);
      onUpdate({
        health: {
          ...healthData,
          heartRate: nextHeart,
          lastSync: Date.now(),
        },
      });
    }
    setManualHeartRate('');
    onAction('TAP');
  }, [manualHeartRate, userId, onBiometric, shareHeart, healthData, onUpdate, onAction]);

  const submitBreathingRate = useCallback(() => {
    const value = parseFloat(manualBreathingRate);
    if (isNaN(value) || value < 4 || value > 40) return;

    const sample: BiometricSample = {
      userId,
      kind: 'breathing',
      value,
      unit: 'brpm',
      source: 'microphone',
      sampledAt: Date.now(),
    };
    onBiometric(sample);
    if (shareBreathing) {
      const nextBreathing = [...(healthData.breathingRate ?? []), sample].slice(-20);
      onUpdate({
        health: {
          ...healthData,
          breathingRate: nextBreathing,
          lastSync: Date.now(),
        },
      });
    }
    setManualBreathingRate('');
    onAction('TAP');
  }, [manualBreathingRate, userId, onBiometric, shareBreathing, healthData, onUpdate, onAction]);

  const myHeartRate = useMemo(() => {
    const base = healthData.heartRate?.filter((s) => s.userId === userId) ?? [];
    if (latestServerSample?.kind === 'heartbeat' && latestServerSample.userId === userId) {
      return [...base.filter((s) => s.sampledAt !== latestServerSample.sampledAt), latestServerSample].slice(-5);
    }
    return base.slice(-5);
  }, [healthData.heartRate, latestServerSample, userId]);

  const partnerHeartRate = useMemo(() => {
    if (!partnerId) return [];
    const base = healthData.heartRate?.filter((s) => s.userId === partnerId) ?? [];
    if (latestServerSample?.kind === 'heartbeat' && latestServerSample.userId === partnerId) {
      return [...base.filter((s) => s.sampledAt !== latestServerSample.sampledAt), latestServerSample].slice(-5);
    }
    return base.slice(-5);
  }, [healthData.heartRate, latestServerSample, partnerId]);

  const avgHeartRate = useMemo(() => {
    const rates = [...myHeartRate, ...partnerHeartRate];
    if (rates.length === 0) return null;
    return Math.round(rates.reduce((sum, r) => sum + r.value, 0) / rates.length);
  }, [myHeartRate, partnerHeartRate]);

  return (
    <div className="mt-3 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-hand text-xl">Health & Wellness</h3>
          <p className="text-xs text-white/50">Share wellness data with your partner</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-white/10 bg-black/20 p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <motion.span animate={{ scale: [1, 1.2, 1] }} transition={{ duration: 0.8, repeat: Infinity }}
                className="text-2xl">❤️</motion.span>
              <span className="text-sm">Heart Rate</span>
            </div>
            <button onClick={() => setShareHeart(!shareHeart)}
              className={`rounded-full px-2 py-1 text-xs ${shareHeart ? 'bg-pink-500/20 text-pink-300' : 'bg-white/10 text-white/50'}`}>
              {shareHeart ? 'Sharing' : 'Private'}
            </button>
          </div>

          {myHeartRate.length > 0 && (
            <div className="mb-3 text-center">
              <span className="text-3xl font-bold text-pink-400">{myHeartRate[myHeartRate.length - 1].value}</span>
              <span className="text-sm text-white/50 ml-1">bpm</span>
            </div>
          )}

          <div className="flex gap-2">
            <input type="number" value={manualHeartRate} onChange={(e) => setManualHeartRate(e.target.value)}
              placeholder="Enter BPM" min={40} max={200} className="input flex-1 text-sm" />
            <button onClick={submitHeartRate} className="btn-ghost text-xs">Submit</button>
          </div>

          <p className="mt-2 text-xs text-white/40">
            Connect HealthKit or Google Fit for automatic sync
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-black/20 p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="text-2xl">🌬️</span>
              <span className="text-sm">Breathing Rate</span>
            </div>
            <button onClick={() => setShareBreathing(!shareBreathing)}
              className={`rounded-full px-2 py-1 text-xs ${shareBreathing ? 'bg-blue-500/20 text-blue-300' : 'bg-white/10 text-white/50'}`}>
              {shareBreathing ? 'Sharing' : 'Private'}
            </button>
          </div>

          <div className="flex gap-2">
            <input type="number" value={manualBreathingRate} onChange={(e) => setManualBreathingRate(e.target.value)}
              placeholder="Enter brpm" min={4} max={40} className="input flex-1 text-sm" />
            <button onClick={submitBreathingRate} className="btn-ghost text-xs">Submit</button>
          </div>

          <p className="mt-2 text-xs text-white/40">
            Real breathing sync requires sensor access
          </p>
        </div>
      </div>

      {avgHeartRate && (
        <div className="rounded-xl border border-pink-500/20 bg-pink-500/10 p-4 text-center">
          <p className="text-xs text-white/50">Combined average heart rate</p>
          <p className="text-2xl font-bold text-pink-400 mt-1">{avgHeartRate} bpm</p>
          <p className="text-xs text-white/40 mt-1">Together 💕</p>
        </div>
      )}

      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
        <p className="text-xs text-white/50 mb-2">Health data sources</p>
        <div className="grid grid-cols-2 gap-2 text-xs text-white/40">
          <div className="rounded-lg bg-white/5 p-2">🍎 HealthKit</div>
          <div className="rounded-lg bg-white/5 p-2">🤖 Google Fit</div>
          <div className="rounded-lg bg-white/5 p-2">📷 Camera PPG</div>
          <div className="rounded-lg bg-white/5 p-2">🎤 Microphone</div>
        </div>
        <p className="text-xs text-white/30 mt-2">
          Configure your health provider in settings for automatic sync
        </p>
      </div>
    </div>
  );
}
