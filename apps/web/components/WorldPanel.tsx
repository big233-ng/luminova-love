'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import type { SeasonId, WorldState, InteractionAction } from '@luminova/types';
import { seasons } from '@luminova/tokens';

const weatherOptions = ['clear', 'sunny', 'rain', 'snow'] as const;
type WeatherOption = typeof weatherOptions[number];

const seasonEmojis: Record<string, string> = {
  petal: '🌸',
  snow: '❄️',
  leaf: '🍂',
  sun: '✨',
  sparkle: '✦',
};

const SEASON_META: Record<SeasonId, { emoji: string; blurb: string; sky: string; hillFar: string; hillNear: string; ground: string }> = {
  spring: {
    emoji: '🌸',
    blurb: 'Blossoms & soft rain',
    sky: 'linear-gradient(180deg,#7dd3fc 0%,#fbcfe8 55%,#fef3c7 100%)',
    hillFar: 'linear-gradient(180deg,#86efac,#22c55e)',
    hillNear: 'linear-gradient(180deg,#4ade80,#15803d)',
    ground: 'linear-gradient(180deg,#4ade80,#166534)',
  },
  summer: {
    emoji: '☀️',
    blurb: 'Golden evenings',
    sky: 'linear-gradient(180deg,#38bdf8 0%,#7dd3fc 45%,#fde68a 100%)',
    hillFar: 'linear-gradient(180deg,#a3e635,#65a30d)',
    hillNear: 'linear-gradient(180deg,#84cc16,#3f6212)',
    ground: 'linear-gradient(180deg,#65a30d,#14532d)',
  },
  autumn: {
    emoji: '🍂',
    blurb: 'Cozy amber light',
    sky: 'linear-gradient(180deg,#fb923c 0%,#fcd34d 45%,#fecdd3 100%)',
    hillFar: 'linear-gradient(180deg,#ffb020,#b45309)',
    hillNear: 'linear-gradient(180deg,#f59e0b,#7c2d12)',
    ground: 'linear-gradient(180deg,#d97706,#451a03)',
  },
  winter: {
    emoji: '❄️',
    blurb: 'Snowfall & stars',
    sky: 'linear-gradient(180deg,#1e1b4b 0%,#3b82f6 55%,#bae6fd 100%)',
    hillFar: 'linear-gradient(180deg,#e0f2fe,#93c5fd)',
    hillNear: 'linear-gradient(180deg,#f0f9ff,#60a5fa)',
    ground: 'linear-gradient(180deg,#e0f2fe,#93c5fd)',
  },
};

const WEATHER_META: Record<WeatherOption, { icon: string; label: string; blurb: string }> = {
  clear: { icon: '🌙', label: 'Clear', blurb: 'Calm skies' },
  sunny: { icon: '☀️', label: 'Sunny', blurb: 'Bright & warm' },
  rain: { icon: '🌧️', label: 'Rain', blurb: 'Cozy pitter-patter' },
  snow: { icon: '❄️', label: 'Snow', blurb: 'Soft white hush' },
};

const WEATHER_CODES: Record<number, { icon: string; label: string }> = {
  0: { icon: '☀️', label: 'Clear' }, 1: { icon: '🌤️', label: 'Mostly clear' }, 2: { icon: '⛅', label: 'Partly cloudy' },
  3: { icon: '☁️', label: 'Overcast' }, 45: { icon: '🌫️', label: 'Foggy' }, 48: { icon: '🌫️', label: 'Foggy' },
  51: { icon: '🌦️', label: 'Light drizzle' }, 53: { icon: '🌦️', label: 'Drizzle' }, 55: { icon: '🌦️', label: 'Dense drizzle' },
  61: { icon: '🌧️', label: 'Light rain' }, 63: { icon: '🌧️', label: 'Rain' }, 65: { icon: '🌧️', label: 'Heavy rain' },
  71: { icon: '🌨️', label: 'Light snow' }, 73: { icon: '🌨️', label: 'Snow' }, 75: { icon: '🌨️', label: 'Heavy snow' }, 77: { icon: '🌨️', label: 'Snow grains' },
  80: { icon: '🌧️', label: 'Rain showers' }, 81: { icon: '🌧️', label: 'Rain showers' }, 82: { icon: '🌧️', label: 'Violent showers' },
  95: { icon: '⛈️', label: 'Thunderstorm' }, 96: { icon: '⛈️', label: 'Thunderstorm with hail' }, 99: { icon: '⛈️', label: 'Thunderstorm with hail' },
};

interface SkyCity {
  name: string;
  country: string;
  temp: number;
  code: number;
  sunrise: string | null;
  sunset: string | null;
}

async function fetchSky(city: string): Promise<SkyCity | null> {
  const geoRes = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`);
  if (!geoRes.ok) throw new Error('City search failed');
  const geo = (await geoRes.json()) as { results?: Array<{ name: string; country?: string; latitude: number; longitude: number }> };
  const place = geo.results?.[0];
  if (!place) return null;
  const wxRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current_weather=true&daily=sunrise,sunset&timezone=auto`);
  if (!wxRes.ok) throw new Error('Weather fetch failed');
  const wx = (await wxRes.json()) as { current_weather?: { temperature: number; weathercode: number }; daily?: { sunrise?: string[]; sunset?: string[] } };
  const fmt = (iso?: string) => (iso ? iso.slice(11, 16) : null);
  return {
    name: place.name,
    country: place.country ?? '',
    temp: Math.round(wx.current_weather?.temperature ?? 0),
    code: wx.current_weather?.weathercode ?? 0,
    sunrise: fmt(wx.daily?.sunrise?.[0]),
    sunset: fmt(wx.daily?.sunset?.[0]),
  };
}

function SkyCard({ label, emoji, city, sky, onSave }: { label: string; emoji: string; city: string; sky: SkyCity | null; onSave: (city: string) => void }) {
  const [draft, setDraft] = useState(city);
  useEffect(() => setDraft(city), [city]);
  const weather = sky ? (WEATHER_CODES[sky.code] ?? { icon: '🌤️', label: 'Fair' }) : null;
  return (
    <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-sky-400/[0.08] via-white/[0.03] to-transparent p-3.5">
      <p className="mb-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.2em] text-white/45">
        <span>{emoji} {label}</span>
        {weather && <span className="text-sm" aria-hidden="true">{weather.icon}</span>}
      </p>
      {sky && weather ? (
        <div className="mb-2.5">
          <p className="text-lg font-semibold text-white/95">
            {sky.name}
            {sky.country ? <span className="text-xs font-normal text-white/45"> · {sky.country}</span> : null}
          </p>
          <p className="mt-0.5 text-sm text-white/75">
            {weather.icon} {weather.label} · <span className="font-mono font-semibold text-white/90">{sky.temp}°C</span>
          </p>
          {(sky.sunrise || sky.sunset) && (
            <p className="mt-1 flex gap-3 text-[11px] text-white/45">
              <span>🌅 {sky.sunrise ?? '—'}</span>
              <span>🌇 {sky.sunset ?? '—'}</span>
            </p>
          )}
        </div>
      ) : (
        <p className="mb-2.5 text-xs leading-relaxed text-white/45">Add a city to see the sky you are both under right now.</p>
      )}
      <div className="flex gap-1.5">
        <input
          className="input h-9 min-w-0 flex-1 py-1 text-xs"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="City name…"
          aria-label={`${label} city`}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              const next = draft.trim();
              if (next) onSave(next);
            }
          }}
        />
        <button type="button" className="btn-ghost px-3 py-1.5 text-xs" disabled={!draft.trim()} onClick={() => onSave(draft.trim())}>
          Save
        </button>
      </div>
    </div>
  );
}

function OurSkies() {
  const [cities, setCities] = useState<{ a: string; b: string }>({ a: '', b: '' });
  const [skies, setSkies] = useState<{ a: SkyCity | null; b: SkyCity | null }>({ a: null, b: null });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      const raw = localStorage.getItem('luminova.skies');
      if (raw) setCities(JSON.parse(raw) as { a: string; b: string });
    } catch { /* ignore */ }
  }, []);

  const load = useCallback(async (next: { a: string; b: string }) => {
    setError('');
    setLoading(true);
    try {
      const [a, b] = await Promise.all([
        next.a.trim() ? fetchSky(next.a.trim()).catch(() => null) : Promise.resolve(null),
        next.b.trim() ? fetchSky(next.b.trim()).catch(() => null) : Promise.resolve(null),
      ]);
      setSkies({ a, b });
      if ((next.a.trim() && !a) || (next.b.trim() && !b)) setError('Could not find that city — try another spelling.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (cities.a || cities.b) void load(cities);
  }, [cities, load]);

  const save = (slot: 'a' | 'b', city: string) => {
    setCities((prev) => {
      const next = { ...prev, [slot]: city };
      try { localStorage.setItem('luminova.skies', JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };

  return (
    <section aria-label="Our skies" className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#1b1035]/80 via-white/[0.03] to-[#0b2545]/50 p-4">
      <span className="pointer-events-none absolute -right-4 -top-6 text-8xl opacity-[0.07]" aria-hidden="true">🌙</span>
      <div className="relative mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="eyebrow">under the same sky</p>
          <h3 className="mt-1 font-heading text-lg font-bold">Our skies 🌤️</h3>
        </div>
        <p className="text-[10px] text-white/35">{loading ? 'Checking live weather…' : 'Live weather · Open-Meteo'}</p>
      </div>
      <div className="relative grid gap-3 sm:grid-cols-2">
        <SkyCard label="Your sky" emoji="📍" city={cities.a} sky={skies.a} onSave={(city) => save('a', city)} />
        <SkyCard label="Their sky" emoji="💌" city={cities.b} sky={skies.b} onSave={(city) => save('b', city)} />
      </div>
      {error && <p className="mt-2 text-xs text-[#ff9db0]" role="alert">{error}</p>}
      {skies.a && skies.b && (
        <p className="relative mt-3 flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white/60">
          <span aria-hidden="true">🌙</span> Same moon tonight, wherever you both are — {Math.abs(skies.a.temp - skies.b.temp)}° apart.
        </p>
      )}
    </section>
  );
}

function formatMeetupDate(iso: string): string {
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
}

export function WorldPanel({
  world,
  onUpdate,
  onAction,
}: {
  world: WorldState | null;
  onUpdate: (patch: Partial<WorldState>) => void;
  onAction: (action: InteractionAction) => void;
}) {
  const seasonId = ((world?.season && seasons[world.season as SeasonId] ? world.season : 'spring') as SeasonId);
  const season = seasons[seasonId] ?? seasons.spring;
  const seasonMeta = SEASON_META[seasonId] ?? SEASON_META.spring;
  const currentWeather = ((weatherOptions as readonly string[]).includes(world?.weather ?? '')
    ? (world?.weather as WeatherOption)
    : 'clear');
  const weatherMeta = WEATHER_META[currentWeather];

  const backgroundGradient = useMemo(
    () => `radial-gradient(circle at 50% 24%, ${season.tint}, ${world?.tint ?? '#2A1246'} 72%)`,
    [season.tint, world?.tint],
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
  const placed = useMemo(
    () => new Set((world?.decoration?.placed ?? '').split(',').filter(Boolean)),
    [world?.decoration?.placed],
  );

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

  // --- Home diorama: exterior + enterable rooms (view syncs to partner) ---
  const view = (world?.decoration?.view as string) || 'exterior';
  const setView = useCallback(
    (next: string) => {
      patchDecoration({ view: next });
      onAction('WORLD_DECORATE');
    },
    [onAction, patchDecoration],
  );
  const roomPlaced = useCallback(
    (room: string) => new Set((world?.decoration?.[`placed-${room}`] ?? '').split(',').filter(Boolean)),
    [world?.decoration],
  );
  const toggleRoomDeco = useCallback(
    (room: string, emoji: string) => {
      const next = roomPlaced(room);
      if (next.has(emoji)) next.delete(emoji);
      else next.add(emoji);
      patchDecoration({ [`placed-${room}`]: [...next].join(',') });
      onAction('WORLD_DECORATE');
    },
    [onAction, patchDecoration, roomPlaced],
  );

  const ROOMS: Record<string, { label: string; emoji: string; blurb: string; wall: string; items: { emoji: string; label: string; pos: string }[]; deco: string[] }> = {
    kitchen: {
      label: 'Kitchen', emoji: '🍳', blurb: 'something smells amazing', wall: 'linear-gradient(180deg,#78350f 0%,#b45309 45%,#fed7aa 140%)',
      items: [
        { emoji: '🍳', label: 'stove', pos: 'left-[8%] bottom-[18%]' },
        { emoji: '🧊', label: 'fridge', pos: 'right-[10%] bottom-[20%]' },
        { emoji: '☕', label: 'kettle', pos: 'left-[38%] bottom-[24%]' },
        { emoji: '🧺', label: 'basket', pos: 'left-[62%] bottom-[16%]' },
        { emoji: '🪟', label: 'window', pos: 'left-[42%] top-[16%]' },
        { emoji: '🐱', label: 'kitchen cat', pos: 'right-[26%] bottom-[14%]' },
      ],
      deco: ['🌿 herbs', '🍓 fruit bowl', '🕯️ candle', '🧲 magnets', '🍞 bread'],
    },
    hall: {
      label: 'Hall', emoji: '🛋️', blurb: 'cozy nights on the sofa', wall: 'linear-gradient(180deg,#3b0764 0%,#1d4ed8 55%,#fbcfe8 140%)',
      items: [
        { emoji: '🛋️', label: 'sofa', pos: 'left-[12%] bottom-[18%]' },
        { emoji: '📺', label: 'TV', pos: 'right-[12%] bottom-[26%]' },
        { emoji: '🪴', label: 'plant', pos: 'left-[44%] bottom-[16%]' },
        { emoji: '🕯️', label: 'lamp', pos: 'right-[48%] bottom-[22%]' },
        { emoji: '📚', label: 'books', pos: 'left-[70%] bottom-[18%]' },
        { emoji: '🧸', label: 'rug', pos: 'left-[38%] bottom-[10%]' },
      ],
      deco: ['🖼️ photos', '🎸 guitar', '🛟 cushion', '🪩 disco', '🌙 fairy lights'],
    },
    bedroom: {
      label: 'Bedroom', emoji: '🛏️', blurb: 'soft blankets & starry windows', wall: 'linear-gradient(180deg,#1e1b4b 0%,#4c1d95 55%,#c7d2fe 145%)',
      items: [
        { emoji: '🛏️', label: 'bed', pos: 'left-[14%] bottom-[18%]' },
        { emoji: '💡', label: 'bedside lamp', pos: 'left-[46%] bottom-[22%]' },
        { emoji: '🗄️', label: 'wardrobe', pos: 'right-[10%] bottom-[22%]' },
        { emoji: '🪞', label: 'mirror', pos: 'left-[68%] bottom-[30%]' },
        { emoji: '🌙', label: 'night window', pos: 'left-[38%] top-[15%]' },
        { emoji: '🧸', label: 'teddy', pos: 'right-[30%] bottom-[14%]' },
      ],
      deco: ['📖 bedtime book', '🕯️ scented candle', '🌧️ rain sounds', '💌 love notes', '⭐ glow stars'],
    },
    dining: {
      label: 'Dining', emoji: '🍽️', blurb: 'candlelit dinners for two', wall: 'linear-gradient(180deg,#4c0519 0%,#9f1239 55%,#fda4af 140%)',
      items: [
        { emoji: '🍽️', label: 'table', pos: 'left-[30%] bottom-[18%]' },
        { emoji: '🪑', label: 'chairs', pos: 'right-[18%] bottom-[16%]' },
        { emoji: '🕯️', label: 'candles', pos: 'left-[52%] bottom-[28%]' },
        { emoji: '🍷', label: 'glasses', pos: 'left-[44%] bottom-[22%]' },
        { emoji: '🌹', label: 'roses', pos: 'right-[38%] bottom-[30%]' },
        { emoji: '🐶', label: 'dinner dog', pos: 'right-[8%] bottom-[12%]' },
      ],
      deco: ['🍓 dessert', '🎂 cake', '🥂 toast', '🎶 playlist', '💐 flowers'],
    },
  };
  const roomData = ROOMS[view];
  const flowerEmojis = ['🌸', '🌷', '🌻', '🌺', '🌼', '🍄'];
  const roomTabs = [
    { id: 'exterior', label: 'Outside', emoji: '🏡', tint: '#ffb020' },
    { id: 'kitchen', label: 'Kitchen', emoji: '🍳', tint: '#ffb020' },
    { id: 'hall', label: 'Hall', emoji: '🛋️', tint: '#A78BFA' },
    { id: 'bedroom', label: 'Bedroom', emoji: '🛏️', tint: '#818CF8' },
    { id: 'dining', label: 'Dining', emoji: '🍽️', tint: '#FB7185' },
  ];

  const particleCount = currentWeather === 'rain' ? 18 : currentWeather === 'snow' ? 16 : 10;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow flex items-center gap-2">
            <span className="h-px w-6 bg-gradient-to-r from-[#ffb020] to-transparent" aria-hidden="true" />
            our little world
          </p>
          <h2 className="mt-2 font-heading text-2xl font-bold sm:text-3xl">
            A tiny home that&apos;s <span className="gradient-text">ours alone.</span>
          </h2>
          <p className="mt-1 max-w-xl text-sm text-white/55">
            Step inside together, grow the garden, change the seasons and weather, and count down to the next time
            you&apos;re in each other&apos;s arms — every tap shows up on their screen too.
          </p>
        </div>
        {/* Live status chips */}
        <div className="flex flex-wrap gap-1.5" aria-label="World status">
          <span className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-white/70">
            {seasonMeta.emoji} {season.label}
          </span>
          <span className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-white/70">
            {weatherMeta.icon} {weatherMeta.label}
          </span>
          <span className="rounded-full border border-emerald-300/25 bg-emerald-400/10 px-2.5 py-1 text-[11px] font-medium text-emerald-100/85">
            🌱 {gardenStage}
          </span>
          {meetupDays !== null && (
            <span className="rounded-full border border-pink-300/30 bg-pink-400/10 px-2.5 py-1 text-[11px] font-medium text-pink-100/90">
              {meetupDays > 1 ? `💗 ${meetupDays} days to meet` : meetupDays === 1 ? '💗 Tomorrow!' : meetupDays === 0 ? '💗 Today!' : '💌 Plan the next meetup'}
            </span>
          )}
        </div>
      </div>

      {/* Room tabs — step inside together */}
      <div className="scroll-thin flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Where in our home">
        {roomTabs.map((tabItem) => {
          const selected = view === tabItem.id;
          return (
            <button
              key={tabItem.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setView(tabItem.id)}
              className={`flex flex-none items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition sm:text-[13px] ${
                selected
                  ? 'border-white/25 text-white shadow-[0_16px_36px_-18px_rgba(255,217,61,0.8)]'
                  : 'border-white/10 bg-white/[0.04] text-white/60 hover:border-white/20 hover:bg-white/[0.08] hover:text-white'
              }`}
              style={selected ? { background: `linear-gradient(135deg, ${tabItem.tint}dd, #1d7aff 150%)` } : undefined}
            >
              <span aria-hidden="true">{tabItem.emoji}</span>
              {tabItem.label}
            </button>
          );
        })}
      </div>

      {/* Diorama */}
      <motion.div
        className="relative min-h-[400px] overflow-hidden rounded-[32px] border border-white/15 shadow-[0_40px_90px_-48px_rgba(0,0,0,0.95)] sm:min-h-[440px]"
        animate={{ background: view === 'exterior' ? backgroundGradient : (roomData?.wall ?? backgroundGradient) }}
        transition={{ duration: 1.1 }}
        role="img"
        aria-label={view === 'exterior' ? `${season.label} season with ${currentWeather} weather — our home outside` : `${roomData?.label} inside our home`}
      >
        {view === 'exterior' && (
          <div className="pointer-events-none absolute inset-0" aria-hidden="true" style={{ background: seasonMeta.sky }}>
            {/* stars in winter / snow / clear nights */}
            {(seasonId === 'winter' || currentWeather === 'snow' || currentWeather === 'clear') && (
              <div className="absolute inset-x-0 top-0 h-1/2">
                {Array.from({ length: 18 }).map((_, i) => (
                  <motion.span
                    key={i}
                    className="absolute h-1 w-1 rounded-full bg-white"
                    style={{ left: `${(i * 37 + 9) % 96}%`, top: `${(i * 23) % 70}%` }}
                    animate={{ opacity: [0.2, 0.95, 0.2], scale: [0.8, 1.25, 0.8] }}
                    transition={{ duration: 2.2 + (i % 4), repeat: Infinity, delay: i * 0.18 }}
                  />
                ))}
              </div>
            )}

            {/* sun / moon */}
            <motion.div
              className="absolute right-[10%] top-[8%]"
              animate={{ y: [0, -7, 0] }}
              transition={{ duration: 5, repeat: Infinity }}
            >
              <span
                className="absolute inset-0 -m-6 rounded-full blur-2xl"
                style={{
                  background: currentWeather === 'rain' || seasonId === 'winter'
                    ? 'rgba(226,232,240,0.35)'
                    : 'rgba(253,224,71,0.55)',
                }}
              />
              <span className="relative block text-5xl drop-shadow-[0_0_18px_rgba(253,224,71,0.7)]">
                {currentWeather === 'rain' ? '🌧️' : currentWeather === 'snow' ? '🌨️' : seasonId === 'winter' || currentWeather === 'clear' ? '🌙' : '☀️'}
              </span>
            </motion.div>

            {/* drifting clouds */}
            {[
              { pos: 'left-[6%] top-[11%]', size: 'text-4xl', dur: 11 },
              { pos: 'left-[36%] top-[6%]', size: 'text-3xl', dur: 14 },
              { pos: 'right-[22%] top-[18%]', size: 'text-2xl', dur: 9 },
            ].map((cloud, i) => (
              <motion.span
                key={i}
                className={`absolute opacity-85 ${cloud.pos} ${cloud.size}`}
                animate={{ x: [0, 18, 0] }}
                transition={{ duration: cloud.dur, repeat: Infinity }}
              >
                ☁️
              </motion.span>
            ))}

            {/* layered hills */}
            <div
              className="absolute bottom-[22%] left-[-8%] h-[26%] w-[70%] rounded-[50%] opacity-70"
              style={{ background: seasonMeta.hillFar }}
            />
            <div
              className="absolute bottom-[20%] right-[-12%] h-[24%] w-[72%] rounded-[50%] opacity-70"
              style={{ background: seasonMeta.hillNear }}
            />

            {/* house */}
            <div className="absolute bottom-[23%] left-1/2 w-[min(320px,68%)] -translate-x-1/2">
              <div className="relative mx-auto h-0 w-0 border-b-[58px] border-l-[46px] border-r-[46px] border-b-[#8b3a1b] border-l-transparent border-r-transparent drop-shadow-[0_8px_12px_rgba(0,0,0,0.35)]" />
              <motion.span
                className="absolute -top-12 right-[14%] text-lg"
                animate={{ y: [-2, -14], opacity: [0.25, 0.9, 0.1] }}
                transition={{ duration: 3.6, repeat: Infinity }}
              >
                💨
              </motion.span>
              <span className="absolute right-[22%] -top-5 h-6 w-3 rounded-t-sm bg-[#7c2d12]" />
              <div className="relative border border-white/25 bg-gradient-to-b from-[#ffffffed]/97 to-[#f5e1c3]/97 px-3 pb-2 pt-2.5 shadow-[0_22px_46px_-14px_rgba(0,0,0,0.65)]">
                <div className="flex items-end justify-between gap-2">
                  <motion.span
                    className="rounded-sm bg-amber-200 px-1.5 py-0.5 text-sm shadow-inner ring-2 ring-amber-400/40"
                    animate={{ opacity: [0.78, 1, 0.78] }}
                    transition={{ duration: 4, repeat: Infinity }}
                  >
                    🪟
                  </motion.span>
                  <span className="grid h-12 w-9 place-items-center rounded-t-lg bg-[#92400e] text-lg shadow-inner">🚪</span>
                  <motion.span
                    className="rounded-sm bg-amber-200 px-1.5 py-0.5 text-sm shadow-inner ring-2 ring-amber-400/40"
                    animate={{ opacity: [0.78, 1, 0.78] }}
                    transition={{ duration: 4, repeat: Infinity, delay: 1.4 }}
                  >
                    🪟
                  </motion.span>
                </div>
                {/* balcony */}
                <div className="relative mx-auto mt-1.5 flex w-[64%] items-center justify-between border-t-4 border-[#92400e] bg-black/5 px-2 pb-0.5 pt-1 text-sm">
                  <span>🪑</span><span>🌹</span><span>🪑</span>
                  <span className="absolute -top-1 left-0 right-0 border-t border-dashed border-[#92400e]/70" />
                </div>
              </div>
            </div>

            {/* garden ground */}
            <div className="absolute bottom-[12%] left-0 right-0 h-[10%]" style={{ background: seasonMeta.ground }} />

            {/* road */}
            <div className="absolute bottom-0 left-0 right-0 h-[13%] bg-[#18181b]">
              <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 border-t-2 border-dashed border-amber-200/70" />
              <motion.span
                className="absolute bottom-[34%] text-2xl"
                animate={{ x: ['-6vw', '106vw'] }}
                transition={{ duration: 12, repeat: Infinity, ease: 'linear' }}
              >
                🚗
              </motion.span>
              <span className="absolute bottom-[28%] left-[7%] text-lg">🚶‍♀️</span>
              <span className="absolute bottom-[28%] right-[9%] text-lg">🚶</span>
            </div>

            {/* garden life: flowers grow with garden level, animals wander */}
            {placed.has('🌳') && <span className="absolute bottom-[18%] left-[6%] text-5xl drop-shadow-[0_8px_10px_rgba(0,0,0,0.35)]">🌳</span>}
            {Array.from({ length: garden }).map((_, i) => (
              <motion.span
                key={i}
                className="absolute text-lg sm:text-xl"
                style={{ left: `${5 + i * 8.5}%`, bottom: `${13.5 + (i % 2) * 2.5}%` }}
                animate={{ rotate: [-5, 5, -5] }}
                transition={{ duration: 3 + (i % 3), repeat: Infinity }}
              >
                {flowerEmojis[i % flowerEmojis.length]}
              </motion.span>
            ))}
            <motion.span className="absolute bottom-[15%] left-[19%] text-2xl" animate={{ x: [0, 28, 0] }} transition={{ duration: 7, repeat: Infinity }}>
              🐶
            </motion.span>
            <motion.span
              className="absolute bottom-[19%] right-[20%] text-xl"
              animate={{ y: [0, -9, 0], x: [0, -20, 0] }}
              transition={{ duration: 5, repeat: Infinity }}
            >
              🦋
            </motion.span>
            <motion.span
              className="absolute bottom-[23%] left-[56%] text-lg"
              animate={{ x: [0, 18, 0], y: [0, -6, 0] }}
              transition={{ duration: 6, repeat: Infinity }}
            >
              🐝
            </motion.span>
            {placed.has('⛲') && (
              <span className="absolute bottom-[15%] right-[6%] text-3xl">
                ⛲
                <motion.span className="block text-xs" animate={{ opacity: [0.4, 1, 0.4] }} transition={{ duration: 2, repeat: Infinity }}>
                  💦
                </motion.span>
              </span>
            )}
            {garden >= 4 && (
              <span className="absolute bottom-[12.5%] right-[17%] flex h-7 w-24 items-center justify-center overflow-hidden rounded-[50%] border border-sky-200/60 bg-gradient-to-b from-sky-300/85 to-sky-500/85 text-[11px] shadow-lg">
                <motion.span animate={{ x: [-4, 4, -4] }} transition={{ duration: 3, repeat: Infinity }}>🌊💧🌊</motion.span>
              </span>
            )}
            {garden >= 3 && <span className="absolute bottom-[15%] left-[25%] text-2xl">🛝</span>}
            {garden >= 6 && <span className="absolute bottom-[16%] left-[60%] text-2xl">🐇</span>}
            {placed.has('🧺') && <span className="absolute bottom-[14.5%] left-[34%] text-2xl">🧺</span>}
            {placed.has('🏮') && <span className="absolute bottom-[21%] right-[31%] text-2xl">🏮</span>}
            {placed.has('🪑') && <span className="absolute bottom-[15%] left-[47%] text-2xl">🪑</span>}
            {placed.has('🎐') && <span className="absolute bottom-[23%] left-[27%] text-xl">🎐</span>}

            {/* weather particles */}
            {Array.from({ length: particleCount }).map((_, i) => (
              <motion.span
                key={`p-${i}`}
                className={`absolute ${currentWeather === 'rain' ? 'h-4 w-0.5 rounded-full bg-sky-200/70' : 'text-lg opacity-75'}`}
                style={{ left: `${(i * 47 + 7) % 96}%`, top: '-6%' }}
                animate={{
                  y: [0, 430],
                  x: currentWeather === 'rain' ? [-8, -36] : [0, (i % 2 ? 18 : -18)],
                  opacity: [0, 0.85, 0],
                  rotate: currentWeather === 'rain' ? 0 : [0, 200],
                }}
                transition={{ duration: currentWeather === 'rain' ? 1.1 + (i % 4) * 0.22 : 7 + (i % 5) * 1.8, repeat: Infinity, delay: (i % 9) * 0.45 }}
              >
                {currentWeather === 'rain' ? null : currentWeather === 'snow' ? '❄️' : particleEmoji}
              </motion.span>
            ))}

            {currentWeather === 'sunny' && (
              <span className="absolute inset-0 bg-gradient-to-b from-amber-200/15 via-transparent to-transparent" />
            )}
            {currentWeather === 'rain' && (
              <span className="absolute inset-0 bg-gradient-to-b from-slate-900/35 via-transparent to-slate-900/20" />
            )}
            {currentWeather === 'snow' && (
              <span className="absolute inset-0 bg-gradient-to-b from-sky-100/10 via-transparent to-white/15" />
            )}
          </div>
        )}

        {view !== 'exterior' && roomData && (
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            {/* window with the outside sky */}
            <div
              className="absolute left-1/2 top-[9%] h-[30%] w-[24%] max-w-[170px] -translate-x-1/2 overflow-hidden rounded-2xl border-4 border-white/25 shadow-[inset_0_0_24px_rgba(0,0,0,0.35)]"
              style={{ background: seasonMeta.sky }}
            >
              <span className="absolute right-2 top-1.5 text-xl">
                {currentWeather === 'rain' ? '🌧️' : currentWeather === 'snow' ? '🌨️' : seasonId === 'winter' || currentWeather === 'clear' ? '🌙' : '☀️'}
              </span>
              <span className="absolute left-1 top-5 text-lg opacity-80">☁️</span>
              <span className="absolute bottom-0 left-0 right-0 h-1/3" style={{ background: seasonMeta.hillNear, opacity: 0.75 }} />
              <span className="absolute left-1/2 top-0 h-full w-0.5 -translate-x-1/2 bg-white/30" />
              <span className="absolute left-0 top-1/2 h-0.5 w-full bg-white/30" />
            </div>
            {/* floor with perspective */}
            <div
              className="absolute bottom-0 left-[-10%] right-[-10%] h-[34%] origin-bottom bg-gradient-to-b from-amber-900/55 to-[#120a04]/90"
              style={{ transform: 'perspective(520px) rotateX(38deg)' }}
            />
            {/* room furniture */}
            {roomData.items.map((item, i) => (
              <motion.span
                key={item.label}
                className={`absolute text-4xl drop-shadow-[0_10px_10px_rgba(0,0,0,0.4)] sm:text-5xl ${item.pos}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.07 }}
              >
                {item.emoji}
              </motion.span>
            ))}
            {/* placed deco */}
            {[...roomPlaced(view)].map((emoji, i) => (
              <motion.span
                key={emoji}
                className="absolute text-2xl drop-shadow-[0_6px_8px_rgba(0,0,0,0.45)]"
                style={{ left: `${8 + i * 14}%`, top: `${10 + (i % 2) * 42}%` }}
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
              >
                {emoji}
              </motion.span>
            ))}
            {/* fairy light string */}
            <div className="absolute inset-x-6 top-3 flex justify-between">
              {Array.from({ length: 14 }).map((_, i) => (
                <motion.span
                  key={i}
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ background: ['#FDE68A', '#F9A8D4', '#A5F3FC', '#C4B5FD'][i % 4] }}
                  animate={{ opacity: [0.35, 1, 0.35] }}
                  transition={{ duration: 2 + (i % 3) * 0.5, repeat: Infinity, delay: i * 0.12 }}
                />
              ))}
            </div>
            <motion.span
              className="absolute right-[7%] top-[9%] text-2xl"
              animate={{ y: [0, -5, 0] }}
              transition={{ duration: 4, repeat: Infinity }}
            >
              ✨
            </motion.span>
          </div>
        )}

        {/* Scene caption */}
        <div className="absolute inset-x-0 bottom-0 z-10 flex flex-wrap items-end justify-between gap-2 bg-gradient-to-t from-black/70 via-black/20 to-transparent p-4 sm:p-5">
          <div>
            <p className="font-hand text-3xl leading-none text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.7)] sm:text-4xl">
              {view === 'exterior' ? 'our little home' : `our ${roomData?.label.toLowerCase()}`}
            </p>
            <p className="mt-1 text-xs text-white/75 sm:text-sm">
              {view === 'exterior'
                ? `${weatherMeta.icon} ${weatherMeta.label} · ${seasonMeta.emoji} ${season.label} · ${gardenStage}`
                : `${roomData?.emoji} ${roomData?.blurb}`}
            </p>
          </div>
          <span className="rounded-full border border-white/20 bg-black/35 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/75 backdrop-blur">
            {view === 'exterior' ? `${garden}/10 garden` : 'live for both of you'}
          </span>
        </div>
      </motion.div>

      {/* Room decoration tray */}
      {view !== 'exterior' && roomData && (
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5">
          <p className="mb-2 flex flex-wrap items-center justify-between gap-1 text-[11px] text-white/50">
            <span>Decorate the {roomData.label.toLowerCase()} — your partner sees it instantly</span>
            <span className="text-white/35">{roomPlaced(view).size}/{roomData.deco.length} placed</span>
          </p>
          <div className="flex flex-wrap gap-1.5">
            {roomData.deco.map((item) => {
              const emoji = item.split(' ')[0];
              const active = roomPlaced(view).has(emoji);
              return (
                <button
                  key={item}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleRoomDeco(view, emoji)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'border-pink-300/50 bg-pink-400/20 text-white shadow-[0_8px_20px_-10px_rgba(29, 122, 255,0.9)]'
                      : 'border-white/10 bg-white/[0.05] text-white/65 hover:border-white/25 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Control deck */}
      <div className="grid gap-3 sm:grid-cols-2">
        {/* Next meetup — hero card */}
        <div className="relative overflow-hidden rounded-3xl border border-pink-300/25 bg-gradient-to-br from-[#ff2d55]/15 via-[#1d7aff]/[0.07] to-transparent p-4 sm:col-span-2">
          <span className="pointer-events-none absolute -right-3 -top-5 text-7xl opacity-15" aria-hidden="true">💘</span>
          <p className="mb-1 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.22em] text-pink-100/65">
            <span aria-hidden="true">🗓️</span> Next time we meet
          </p>
          {meetupDays !== null ? (
            <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
              {meetupDays > 1 ? (
                <p className="flex items-baseline gap-2">
                  <span className="font-heading text-5xl font-bold leading-none text-white">{meetupDays}</span>
                  <span className="text-sm text-white/70">days until we&apos;re together again 💗</span>
                </p>
              ) : meetupDays === 1 ? (
                <p className="font-heading text-3xl font-bold text-white">Tomorrow — almost there! 💗</p>
              ) : meetupDays === 0 ? (
                <p className="font-heading text-3xl font-bold text-white">Today! Together at last 💗</p>
              ) : (
                <p className="text-sm text-white/70">That date has passed — set the next one 💌</p>
              )}
              <p className="text-xs text-white/50">{formatMeetupDate(meetupDate)}</p>
            </div>
          ) : (
            <p className="text-sm text-white/60">No date yet — pick your next meetup and watch the countdown together.</p>
          )}
          <div className="mt-3 flex flex-wrap gap-1.5">
            <input
              type="date"
              className="input h-9 min-w-[150px] flex-1 py-1 text-xs sm:max-w-[220px]"
              value={meetupDraft || meetupDate}
              onChange={(event) => setMeetupDraft(event.target.value)}
              aria-label="Next meetup date"
            />
            <button
              type="button"
              className="btn-primary px-3.5 py-1.5 text-xs"
              disabled={!(meetupDraft || meetupDate)}
              onClick={() => {
                const value = meetupDraft || meetupDate;
                if (value) {
                  patchDecoration({ meetup: value });
                  setMeetupDraft('');
                  onAction('HEART_EMOJI');
                }
              }}
            >
              Save date
            </button>
            {meetupDate && (
              <button
                type="button"
                className="btn-ghost px-3 py-1.5 text-xs"
                onClick={() => { patchDecoration({ meetup: '' }); setMeetupDraft(''); }}
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Garden */}
        <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-xs font-semibold text-white/80">
              <span aria-hidden="true">🌱</span> Tend your garden
            </p>
            <span className="rounded-full border border-emerald-300/25 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-100/85">
              {gardenStage} · {garden}/10
            </span>
          </div>
          <div className="relative mb-3 h-2.5 overflow-hidden rounded-full bg-white/10">
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-emerald-300 via-lime-300 to-pink-300"
              initial={false}
              animate={{ width: `${garden * 10}%` }}
              transition={{ type: 'spring', stiffness: 120, damping: 20 }}
            />
          </div>
          <div className="mb-3 flex flex-wrap gap-1.5">
            <button type="button" className="btn-ghost px-3 py-1.5 text-xs" disabled={garden >= 10} onClick={() => tendGarden(1)}>
              💧 Water +1
            </button>
            <button type="button" className="btn-primary px-3 py-1.5 text-xs" disabled={garden >= 10} onClick={() => tendGarden(3)}>
              ☀️ Sunny boost +3
            </button>
            {garden > 0 && (
              <button
                type="button"
                className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-white/45 transition hover:bg-white/10 hover:text-white/70"
                onClick={() => tendGarden(-1)}
              >
                Undo −1
              </button>
            )}
          </div>
          <p className="mb-1.5 text-[11px] text-white/45">Place decorations in your shared scene:</p>
          <div className="flex flex-wrap gap-1.5">
            {decoItems.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={placed.has(decoKey(item))}
                onClick={() => toggleDeco(item)}
                className={`rounded-full border px-2.5 py-1.5 text-xs transition ${
                  placed.has(decoKey(item))
                    ? 'border-emerald-300/45 bg-emerald-400/15 text-white'
                    : 'border-white/10 bg-white/[0.04] text-white/60 hover:border-white/25 hover:bg-white/10 hover:text-white'
                }`}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        {/* Season */}
        <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-4">
          <p className="mb-2 flex items-center gap-2 text-xs font-semibold text-white/80">
            <span aria-hidden="true">🍃</span> Season
          </p>
          <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Select season">
            {(Object.keys(seasons) as SeasonId[]).map((id) => {
              const isSelected = seasonId === id;
              const meta = SEASON_META[id];
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSeasonChange(id)}
                  role="radio"
                  aria-checked={isSelected}
                  className={`flex items-center gap-2 rounded-2xl border px-3 py-2 text-left transition ${
                    isSelected
                      ? 'border-white/35 bg-white/15 text-white shadow-[0_14px_30px_-18px_rgba(255,255,255,0.6)]'
                      : 'border-white/10 bg-white/[0.03] text-white/60 hover:border-white/20 hover:bg-white/[0.07] hover:text-white'
                  }`}
                >
                  <span className="text-lg leading-none" aria-hidden="true">{meta.emoji}</span>
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold">{seasons[id].label}</span>
                    <span className="block truncate text-[10px] text-white/40">{meta.blurb}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Weather */}
        <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-4 sm:col-span-2">
          <p className="mb-2 flex items-center gap-2 text-xs font-semibold text-white/80">
            <span aria-hidden="true">🌦️</span> Weather over our home
          </p>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="radiogroup" aria-label="Select weather">
            {weatherOptions.map((option) => {
              const isSelected = currentWeather === option;
              const meta = WEATHER_META[option];
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => handleWeatherChange(option)}
                  role="radio"
                  aria-checked={isSelected}
                  className={`flex items-center gap-2 rounded-2xl border px-3 py-2 text-left transition ${
                    isSelected
                      ? 'border-amber-200/40 bg-amber-300/15 text-white shadow-[0_14px_30px_-18px_rgba(251,191,36,0.8)]'
                      : 'border-white/10 bg-white/[0.03] text-white/60 hover:border-white/20 hover:bg-white/[0.07] hover:text-white'
                  }`}
                >
                  <span className="text-xl leading-none" aria-hidden="true">{meta.icon}</span>
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold">{meta.label}</span>
                    <span className="block truncate text-[10px] text-white/40">{meta.blurb}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <OurSkies />
    </div>
  );
}
