'use client';

import { useCallback, useMemo } from 'react';
import { motion } from 'framer-motion';
import type { SeasonId, WorldState, InteractionAction } from '@luminova/types';
import { seasons } from '@luminova/tokens';

const weatherOptions = ['clear', 'sunny', 'rain', 'snow'] as const;
type WeatherOption = typeof weatherOptions[number];

const seasonEmojis: Record<string, string> = {
  petal: '🌸',
  snow: '❄️',
  leaf: '🍃',
  sparkle: '✦',
};

export function WorldPanel({
  world,
  onUpdate,
  onAction,
}: {
  world: WorldState | null;
  onUpdate: (patch: Partial<WorldState>) => void;
  onAction: (action: InteractionAction) => void;
}) {
  const seasonId = (world?.season ?? 'spring') as SeasonId;
  const season = seasons[seasonId] ?? seasons.spring;
  const currentWeather = (world?.weather ?? 'clear') as WeatherOption;

  const backgroundGradient = useMemo(() => 
    `radial-gradient(circle at 50% 30%, ${season.tint}, ${world?.tint ?? '#2A1246'} 70%)`,
    [season.tint, world?.tint]
  );

  const handleSeasonChange = useCallback((id: SeasonId) => {
    onUpdate({ season: id, tint: seasons[id].tint });
    onAction('WORLD_DECORATE');
  }, [onUpdate, onAction]);

  const handleWeatherChange = useCallback((weather: WeatherOption) => {
    onUpdate({ weather });
  }, [onUpdate]);

  const particleEmoji = seasonEmojis[season.particle] || '✦';

  return (
    <div className="flex h-full flex-col gap-4">
      <motion.div
        className="relative flex min-h-[360px] flex-1 items-end overflow-hidden rounded-3xl border border-white/15 p-6"
        animate={{ background: backgroundGradient }}
        transition={{ duration: 1.2 }}
        role="img"
        aria-label={`${season.label} season with ${currentWeather} weather`}
      >
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          {Array.from({ length: 22 }).map((_, i) => (
            <motion.span
              key={i}
              className="absolute text-xl opacity-70"
              style={{ left: `${(i * 41) % 96}%` }}
              animate={{ y: [-10, 320], opacity: [0, 0.8, 0], rotate: [0, 180] }}
              transition={{ duration: 8 + (i % 5) * 2, repeat: Infinity, delay: i * 0.4 }}
            >
              {particleEmoji}
            </motion.span>
          ))}
        </div>
        
        <div className="relative z-10">
          <p className="font-hand text-3xl">our little world</p>
          <p className="text-sm text-white/70">
            {currentWeather} · {season.label}
          </p>
        </div>
      </motion.div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
          <p className="mb-2 text-xs uppercase tracking-wider text-white/50">Season</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Select season">
            {(Object.keys(seasons) as SeasonId[]).map((id) => {
              const isSelected = seasonId === id;
              return (
                <button
                  key={id}
                  onClick={() => handleSeasonChange(id)}
                  className={`rounded-xl px-3 py-1.5 text-sm transition ${
                    isSelected ? 'bg-white/20 text-white' : 'bg-white/5 text-white/60 hover:bg-white/10'
                  }`}
                  role="radio"
                  aria-checked={isSelected}
                >
                  {seasons[id].label}
                </button>
              );
            })}
          </div>
        </div>
        
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
          <p className="mb-2 text-xs uppercase tracking-wider text-white/50">Weather</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Select weather">
            {weatherOptions.map((option) => {
              const isSelected = currentWeather === option;
              return (
                <button
                  key={option}
                  onClick={() => handleWeatherChange(option)}
                  className={`rounded-xl px-3 py-1.5 text-sm capitalize transition ${
                    isSelected ? 'bg-white/20 text-white' : 'bg-white/5 text-white/60 hover:bg-white/10'
                  }`}
                  role="radio"
                  aria-checked={isSelected}
                >
                  {option}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
