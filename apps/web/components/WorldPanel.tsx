'use client';

import { useCallback, useMemo, useState } from 'react';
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

  const particleEmoji = currentWeather === 'rain' ? '💧' : currentWeather === 'snow' ? '❄️' : currentWeather === 'sunny' ? '✨' : (seasonEmojis[season.particle] || '✦');

  const garden = Math.min(10, Math.max(0, Number(world?.decoration?.garden ?? 0) || 0));
  const gardenStage = garden >= 9 ? 'blooming 🌸' : garden >= 6 ? 'growing 🌿' : garden >= 3 ? 'sprouting 🌱' : garden > 0 ? 'seeds planted' : 'not started';
  const decoItems = ['🌳 tree', '🏮 lantern', '🪑 bench', '⛲ fountain', '🧺 picnic', '🎐 windchime'] as const;
  const decoKey = (item: string) => item.split(' ')[0];
  const placed = new Set((world?.decoration?.placed ?? '').split(',').filter(Boolean));
  const decoPositions = ['left-[12%] top-[55%]', 'left-[30%] top-[68%]', 'left-[52%] top-[60%]', 'left-[70%] top-[70%]', 'left-[84%] top-[58%]', 'left-[62%] top-[48%]'];

  const patchDecoration = useCallback((patch: Record<string, string>) => {
    onUpdate({ decoration: { ...(world?.decoration ?? {}), ...patch } });
  }, [onUpdate, world?.decoration]);

  const [meetupDraft, setMeetupDraft] = useState('');
  const meetupDate = world?.decoration?.meetup ?? '';
  const meetupDays = useMemo(() => {
    if (!meetupDate) return null;
    const target = new Date(`${meetupDate}T00:00:00`).getTime();
    if (Number.isNaN(target)) return null;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return Math.round((target - today.getTime()) / 86400000);
  }, [meetupDate]);

  const tendGarden = useCallback((delta: number) => {
    patchDecoration({ garden: String(Math.min(10, Math.max(0, garden + delta))) });
    onAction('WORLD_DECORATE');
  }, [garden, onAction, patchDecoration]);

  const toggleDeco = useCallback((item: string) => {
    const key = decoKey(item);
    const next = new Set(placed);
    if (next.has(key)) next.delete(key); else next.add(key);
    patchDecoration({ placed: [...next].join(',') });
    onAction('WORLD_DECORATE');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placed, onAction, patchDecoration]);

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
        
        {decoItems.map((item, i) => placed.has(decoKey(item)) && (
          <motion.span
            key={item}
            initial={{ opacity: 0, scale: 0.6, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className={`absolute z-10 text-3xl ${decoPositions[i]}`}
            aria-hidden="true"
          >
            {decoKey(item)}
          </motion.span>
        ))}

        <div className="relative z-10">
          <p className="font-hand text-3xl">our little world</p>
          <p className="text-sm text-white/70">
            {currentWeather} · {season.label}
          </p>
        </div>
      </motion.div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
          <p className="mb-2 text-xs uppercase tracking-wider text-white/50">Tend your world together</p>
          <div className="mb-1 flex items-center justify-between text-xs text-white/60">
            <span>Garden · {gardenStage}</span><span>{garden}/10</span>
          </div>
          <div className="mb-2 h-2 overflow-hidden rounded-full bg-white/10">
            <motion.div className="h-full bg-gradient-to-r from-emerald-300 to-pink-300" animate={{ width: `${garden * 10}%` }} />
          </div>
          <div className="mb-3 flex gap-1.5">
            <button type="button" className="btn-ghost px-2.5 py-1.5 text-xs" onClick={() => tendGarden(1)}>💧 Water +1</button>
            <button type="button" className="btn-ghost px-2.5 py-1.5 text-xs" onClick={() => tendGarden(3)}>☀️ Sunny boost +3</button>
          </div>
          <p className="mb-1.5 text-xs text-white/50">Place decorations in your shared scene:</p>
          <div className="flex flex-wrap gap-1.5">
            {decoItems.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={placed.has(decoKey(item))}
                onClick={() => toggleDeco(item)}
                className={`rounded-full px-2.5 py-1.5 text-xs transition ${placed.has(decoKey(item)) ? 'bg-white/20 text-white' : 'bg-white/5 text-white/60 hover:bg-white/10'}`}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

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

        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
          <p className="mb-2 text-xs uppercase tracking-wider text-white/50">Next time we meet</p>
          {meetupDays !== null ? (
            <p className="mb-2 text-sm text-white/80">
              {meetupDays > 1 ? <>💗 <span className="text-pink-100 font-semibold">{meetupDays} days</span> until we&apos;re
                together again</> : meetupDays === 1 ? '💗 Tomorrow — almost there!' : meetupDays === 0 ? '💗 Today! Together at last.' : 'That date has passed — set the next one 💌'}
            </p>
          ) : (
            <p className="mb-2 text-xs text-white/50">No date yet. Pick your next meetup and watch the countdown together.</p>
          )}
          <div className="flex gap-1.5">
            <input
              type="date"
              className="input h-9 min-w-0 flex-1 py-1 text-xs"
              value={meetupDraft || meetupDate}
              onChange={(event) => setMeetupDraft(event.target.value)}
              aria-label="Next meetup date"
            />
            <button
              type="button"
              className="btn-primary px-3 py-1.5 text-xs"
              onClick={() => {
                const value = meetupDraft || meetupDate;
                if (value) { patchDecoration({ meetup: value }); onAction('HEART_EMOJI'); }
              }}
            >
              Save date
            </button>
            {meetupDate && (
              <button type="button" className="btn-ghost px-2 py-1.5 text-xs" onClick={() => { patchDecoration({ meetup: '' }); setMeetupDraft(''); }}>
                Clear
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
