'use client';

import { useCallback } from 'react';
import type { InteractionAction, WaveState } from '@luminova/types';

interface RoomSettings {
  sfxEnabled: boolean;
  hapticsEnabled: boolean;
  reducedMotion: boolean;
  autoMirror: boolean;
}

interface SettingsWavePanelProps {
  wave: WaveState | null;
  onUpdate: (patch: Record<string, unknown>) => void;
  onAction: (action: InteractionAction) => void;
}

const defaultSettings: RoomSettings = {
  sfxEnabled: true,
  hapticsEnabled: true,
  reducedMotion: false,
  autoMirror: true,
};

const labels: Array<{ key: keyof RoomSettings; title: string; hint: string }> = [
  { key: 'sfxEnabled', title: 'Non-verbal SFX', hint: 'Play gentle Web Audio tones for partner actions' },
  { key: 'hapticsEnabled', title: 'Device haptics', hint: 'Trigger supported browser vibration patterns' },
  { key: 'autoMirror', title: 'Action mirroring', hint: 'Mirror taps and scroll gestures into character reactions' },
  { key: 'reducedMotion', title: 'Calm motion', hint: 'Prefer softer character transitions' },
];

/** Wave 48: Persisted room and Couple OS preferences. */
export function SettingsWavePanel({ wave, onUpdate, onAction }: SettingsWavePanelProps) {
  const settings: RoomSettings = {
    ...defaultSettings,
    ...((wave?.state?.settings as Partial<RoomSettings> | undefined) ?? {}),
  };

  const toggle = useCallback(
    (key: keyof RoomSettings) => {
      onUpdate({
        settings: {
          ...settings,
          [key]: !settings[key],
        },
      });
      onAction('TAP');
    },
    [onAction, onUpdate, settings],
  );

  return (
    <div className="mt-3 space-y-2 rounded-2xl border border-white/10 bg-black/20 p-3">
      {labels.map((item) => {
        const enabled = settings[item.key];
        return (
          <div key={item.key} className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.04] px-3 py-2">
            <div>
              <p className="text-xs font-medium text-white/85">{item.title}</p>
              <p className="text-[11px] text-white/45">{item.hint}</p>
            </div>
            <button
              onClick={() => toggle(item.key)}
              aria-pressed={enabled}
              className={`rounded-full px-3 py-1 text-xs ${
                enabled ? 'bg-mint/20 text-mint' : 'bg-white/10 text-white/55'
              }`}
            >
              {enabled ? 'On' : 'Off'}
            </button>
          </div>
        );
      })}
    </div>
  );
}
