'use client';

import { useCallback } from 'react';
import type { InteractionAction, SeasonId, StylePackId, WaveId, WaveState, WorldState } from '@luminova/types';
import { seasons, stylePacks } from '@luminova/tokens';

interface WorldBridgeWavePanelProps {
  waveId: WaveId;
  wave: WaveState | null;
  world: WorldState | null;
  stylePack: StylePackId;
  onUpdate: (patch: Record<string, unknown>) => void;
  onWorldUpdate: (patch: Partial<WorldState>) => void;
  onAction: (action: InteractionAction) => void;
}

const weatherOptions: Array<WorldState['weather']> = ['clear', 'sunny', 'rain', 'snow'];

/** Waves 27, 29, 34, 38: Live world season, weather, tint, and style pack controls. */
export function WorldBridgeWavePanel({
  waveId,
  wave,
  world,
  stylePack,
  onUpdate,
  onWorldUpdate,
  onAction,
}: WorldBridgeWavePanelProps) {
  const currentSeason = (world?.season ?? 'spring') as SeasonId;
  const currentWeather = world?.weather ?? 'clear';

  const pickSeason = useCallback(
    (season: SeasonId) => {
      onWorldUpdate({ season, tint: seasons[season].tint });
      onUpdate({ season, tint: seasons[season].tint });
      onAction('WORLD_DECORATE');
    },
    [onAction, onUpdate, onWorldUpdate],
  );

  const pickWeather = useCallback(
    (weather: WorldState['weather']) => {
      onWorldUpdate({ weather });
      onUpdate({ weather });
      onAction('WORLD_DECORATE');
    },
    [onAction, onUpdate, onWorldUpdate],
  );

  const pickStylePack = useCallback(
    (pack: StylePackId) => {
      onUpdate({ stylePack: pack });
      onAction('TAP');
    },
    [onAction, onUpdate],
  );

  const activePack = (wave?.state?.stylePack as StylePackId | undefined) ?? stylePack;

  return (
    <div className="mt-3 space-y-3 rounded-2xl border border-white/10 bg-black/20 p-3">
      {(waveId === 29 || waveId === 27) && (
        <div>
          <p className="mb-1.5 text-[11px] uppercase tracking-wider text-white/45">Style pack</p>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(stylePacks) as StylePackId[]).map((pack) => (
              <button
                key={pack}
                onClick={() => pickStylePack(pack)}
                className={`rounded-lg px-2.5 py-1 text-xs capitalize ${
                  activePack === pack ? 'bg-white/20 text-white' : 'bg-white/5 text-white/60 hover:bg-white/10'
                }`}
              >
                {pack}
              </button>
            ))}
          </div>
        </div>
      )}

      {(waveId === 34 || waveId === 27) && (
        <div>
          <p className="mb-1.5 text-[11px] uppercase tracking-wider text-white/45">Season theme</p>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(seasons) as SeasonId[]).map((season) => (
              <button
                key={season}
                onClick={() => pickSeason(season)}
                className={`rounded-lg px-2.5 py-1 text-xs ${
                  currentSeason === season ? 'bg-white/20 text-white' : 'bg-white/5 text-white/60 hover:bg-white/10'
                }`}
              >
                {seasons[season].label}
              </button>
            ))}
          </div>
        </div>
      )}

      {(waveId === 38 || waveId === 27) && (
        <div>
          <p className="mb-1.5 text-[11px] uppercase tracking-wider text-white/45">World weather</p>
          <div className="flex flex-wrap gap-1.5">
            {weatherOptions.map((weather) => (
              <button
                key={weather}
                onClick={() => pickWeather(weather)}
                className={`rounded-lg px-2.5 py-1 text-xs capitalize ${
                  currentWeather === weather ? 'bg-white/20 text-white' : 'bg-white/5 text-white/60 hover:bg-white/10'
                }`}
              >
                {weather}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
