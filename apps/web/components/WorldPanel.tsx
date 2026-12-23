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
  leaf: '🍃',
  sparkle: '✦',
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

function SkyCard({ label, city, sky, onSave }: { label: string; city: string; sky: SkyCity | null; onSave: (city: string) => void }) {
  const [draft, setDraft] = useState(city);
  const weather = sky ? (WEATHER_CODES[sky.code] ?? { icon: '🌤️', label: 'Fair' }) : null;
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
      <p className="mb-2 text-xs uppercase tracking-wider text-white/50">{label}</p>
      {sky && weather ? (
        <div className="mb-2">
          <p className="text-lg font-semibold text-white/90">{sky.name}{sky.country ? <span className="text-sm font-normal text-white/50"> · {sky.country}</span> : null}</p>
          <p className="mt-1 text-sm text-white/75">{weather.icon} {weather.label} · {sky.temp}°C</p>
          {(sky.sunrise || sky.sunset) && <p className="mt-0.5 text-xs text-white/45">🌅 {sky.sunrise ?? '—'} · 🌇 {sky.sunset ?? '—'}</p>}
        </div>
      ) : (
        <p className="mb-2 text-xs text-white/50">Add a city to see its sky here.</p>
      )}
      <div className="flex gap-1.5">
        <input className="input h-9 min-w-0 flex-1 py-1 text-xs" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="City name…" aria-label={`${label} city`} />
        <button type="button" className="btn-ghost px-3 py-1.5 text-xs" onClick={() => onSave(draft.trim())}>Save</button>
      </div>
    </div>
  );
}

function OurSkies() {
  const [cities, setCities] = useState<{ a: string; b: string }>({ a: '', b: '' });
  const [skies, setSkies] = useState<{ a: SkyCity | null; b: SkyCity | null }>({ a: null, b: null });
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      const raw = localStorage.getItem('luminova.skies');
      if (raw) setCities(JSON.parse(raw) as { a: string; b: string });
    } catch { /* ignore */ }
  }, []);

  const load = useCallback(async (next: { a: string; b: string }) => {
    setError('');
    const [a, b] = await Promise.all([
      next.a.trim() ? fetchSky(next.a.trim()).catch(() => null) : Promise.resolve(null),
      next.b.trim() ? fetchSky(next.b.trim()).catch(() => null) : Promise.resolve(null),
    ]);
    setSkies({ a, b });
    if ((next.a.trim() && !a) || (next.b.trim() && !b)) setError('Could not find that city — try another spelling.');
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
    <section aria-label="Our skies" className="rounded-3xl border border-white/10 bg-white/[0.03] p-4">
      <div className="mb-3 flex items-end justify-between gap-2">
        <div>
          <p className="font-hand text-2xl leading-none text-white/60">under the same sky</p>
          <h3 className="mt-1 font-heading text-base font-semibold">Our skies 🌤️</h3>
        </div>
        <p className="text-[11px] text-white/40">Free weather · Open-Meteo</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <SkyCard label="Your sky" city={cities.a} sky={skies.a} onSave={(city) => save('a', city)} />
        <SkyCard label="Their sky" city={cities.b} sky={skies.b} onSave={(city) => save('b', city)} />
      </div>
      {error && <p className="mt-2 text-xs text-[#FF8FAB]" role="alert">{error}</p>}
      {skies.a && skies.b && <p className="mt-2 text-xs text-white/45">Same moon tonight, wherever you both are 🌙</p>}
    </section>
  );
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

  const ROOMS: Record<string, { label: string; emoji: string; wall: string; items: { emoji: string; label: string; pos: string }[]; deco: string[] }> = {
    kitchen: {
      label: 'Kitchen', emoji: '🍳', wall: 'linear-gradient(180deg,#fde68a33,#92400e22)',
      items: [
        { emoji: '🍳', label: 'stove', pos: 'left-[8%] top-[52%]' },
        { emoji: '🧊', label: 'fridge', pos: 'right-[10%] top-[38%]' },
        { emoji: '☕', label: 'kettle', pos: 'left-[38%] top-[58%]' },
        { emoji: '🧺', label: 'basket', pos: 'left-[62%] top-[66%]' },
        { emoji: '🪟', label: 'window', pos: 'left-[42%] top-[14%]' },
        { emoji: '🐱', label: 'kitchen cat', pos: 'right-[26%] top-[72%]' },
      ],
      deco: ['🌿 herbs', '🍓 fruit bowl', '🕯️ candle', '🧲 magnets', '🍞 bread'],
    },
    hall: {
      label: 'Hall', emoji: '🛋️', wall: 'linear-gradient(180deg,#fbcfe833,#7c2d1222)',
      items: [
        { emoji: '🛋️', label: 'sofa', pos: 'left-[12%] top-[58%]' },
        { emoji: '📺', label: 'TV', pos: 'right-[12%] top-[30%]' },
        { emoji: '🪴', label: 'plant', pos: 'left-[44%] top-[64%]' },
        { emoji: '🕯️', label: 'lamp', pos: 'right-[48%] top-[52%]' },
        { emoji: '📚', label: 'books', pos: 'left-[70%] top-[58%]' },
        { emoji: '🧸', label: 'rug', pos: 'left-[38%] top-[76%]' },
      ],
      deco: ['🖼️ photos', '🎸 guitar', '🛟 cushion', '🪩 disco', '🌙 fairy lights'],
    },
    bedroom: {
      label: 'Bedroom', emoji: '🛏️', wall: 'linear-gradient(180deg,#c7d2fe33,#312e8122)',
      items: [
        { emoji: '🛏️', label: 'bed', pos: 'left-[14%] top-[56%]' },
        { emoji: '💡', label: 'bedside lamp', pos: 'left-[46%] top-[52%]' },
        { emoji: '🗄️', label: 'wardrobe', pos: 'right-[10%] top-[36%]' },
        { emoji: '🪞', label: 'mirror', pos: 'left-[68%] top-[26%]' },
        { emoji: '🌙', label: 'night window', pos: 'left-[38%] top-[12%]' },
        { emoji: '🧸', label: 'teddy', pos: 'right-[30%] top-[68%]' },
      ],
      deco: ['📖 bedtime book', '🕯️ scented candle', '🌧️ rain sounds', '💌 love notes', '⭐ glow stars'],
    },
    dining: {
      label: 'Dining', emoji: '🍽️', wall: 'linear-gradient(180deg,#fda4af33,#88133722)',
      items: [
        { emoji: '🍽️', label: 'table', pos: 'left-[30%] top-[54%]' },
        { emoji: '🪑', label: 'chairs', pos: 'right-[18%] top-[62%]' },
        { emoji: '🕯️', label: 'candles', pos: 'left-[52%] top-[44%]' },
        { emoji: '🍷', label: 'glasses', pos: 'left-[44%] top-[62%]' },
        { emoji: '🌹', label: 'roses', pos: 'right-[38%] top-[48%]' },
        { emoji: '🐶', label: 'dinner dog', pos: 'right-[8%] top-[74%]' },
      ],
      deco: ['🍓 dessert', '🎂 cake', '🥂 toast', '🎶 playlist', '💐 flowers'],
    },
  };
  const roomData = ROOMS[view];
  const flowerEmojis = ['🌸', '🌷', '🌻', '🌺', '🌼', '🍄'];

  return (
    <div className="flex h-full flex-col gap-4">
      {/* Room tabs — step inside together */}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Where in our home">
        {[
          { id: 'exterior', label: '🏡 Outside', tint: '#FFD93D' },
          { id: 'kitchen', label: '🍳 Kitchen', tint: '#FBBF24' },
          { id: 'hall', label: '🛋️ Hall', tint: '#FB923C' },
          { id: 'bedroom', label: '🛏️ Bedroom', tint: '#818CF8' },
          { id: 'dining', label: '🍽️ Dining', tint: '#FB7185' },
        ].map((tabItem) => (
          <button
            key={tabItem.id}
            type="button"
            role="tab"
            aria-selected={view === tabItem.id}
            onClick={() => setView(tabItem.id)}
            className={`rounded-full px-3.5 py-2 text-[13px] font-semibold transition ${
              view === tabItem.id
                ? 'text-white shadow-lg'
                : 'border border-white/10 bg-white/5 text-white/60 hover:bg-white/10 hover:text-white'
            }`}
            style={view === tabItem.id ? { background: `linear-gradient(135deg, ${tabItem.tint}, #FF5CF0 140%)` } : undefined}
          >
            {tabItem.label}
          </button>
        ))}
      </div>

      <motion.div
        className="relative flex min-h-[380px] flex-1 items-end overflow-hidden rounded-3xl border border-white/15 p-6"
        animate={{ background: view === 'exterior' ? backgroundGradient : (roomData?.wall ?? backgroundGradient) }}
        transition={{ duration: 1.2 }}
        role="img"
        aria-label={view === 'exterior' ? `${season.label} season with ${currentWeather} weather — our home outside` : `${roomData?.label} inside our home`}
      >
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          {Array.from({ length: 22 }).map((_, i) => (
            <motion.span
              key={i}
              className="absolute text-xl opacity-70"
              style={{ left: `${(i * 41) % 96}%` }}
              animate={{ y: [-10, 340], opacity: [0, 0.8, 0], rotate: [0, 180] }}
              transition={{ duration: 8 + (i % 5) * 2, repeat: Infinity, delay: i * 0.4 }}
            >
              {particleEmoji}
            </motion.span>
          ))}
        </div>

        {view === 'exterior' ? (
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            {/* sun / moon + clouds */}
            <motion.span className="absolute right-[12%] top-[8%] text-4xl" animate={{ y: [0, -6, 0] }} transition={{ duration: 5, repeat: Infinity }}>
              {currentWeather === 'snow' ? '🌨️' : seasonId === 'winter' ? '🌙' : '☀️'}
            </motion.span>
            {['left-[8%] top-[10%]', 'left-[38%] top-[6%]', 'right-[6%] top-[20%]'].map((pos, i) => (
              <motion.span key={pos} className={`absolute text-3xl opacity-80 ${pos}`} animate={{ x: [0, 14, 0] }} transition={{ duration: 9 + i * 3, repeat: Infinity }}>
                ☁️
              </motion.span>
            ))}
            {/* house: roof, walls, door, lit windows, chimney smoke */}
            <div className="absolute bottom-[21%] left-1/2 w-[min(340px,72%)] -translate-x-1/2">
              <div className="relative mx-auto h-0 w-0 border-b-[64px] border-l-[52px] border-r-[52px] border-b-[#7c2d12] border-l-transparent border-r-transparent" />
              <motion.span className="absolute -top-9 right-[22%] text-base" animate={{ y: [-2, -12], opacity: [0.3, 0.9, 0.2] }} transition={{ duration: 3.5, repeat: Infinity }}>
                💨
              </motion.span>
              <div className="relative border border-white/20 bg-gradient-to-b from-[#fdf6ec]/95 to-[#f3e2c7]/95 px-3 pb-1 pt-2 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.6)]">
                <div className="flex items-end justify-between gap-2">
                  <span className="rounded-sm bg-amber-200 px-1.5 py-0.5 text-sm shadow-inner">🪟</span>
                  <span className="grid h-12 w-9 place-items-center rounded-t-lg bg-[#92400e] text-lg">🚪</span>
                  <span className="rounded-sm bg-amber-200 px-1.5 py-0.5 text-sm shadow-inner">🪟</span>
                </div>
                {/* balcony */}
                <div className="relative mx-auto mt-1 flex w-[62%] items-center justify-between border-t-4 border-[#92400e] bg-black/5 px-2 pb-0.5 pt-1 text-sm">
                  <span>🪑</span><span>🌹</span><span>🪑</span>
                  <span className="absolute -top-1 left-0 right-0 border-t border-dashed border-[#92400e]/70" />
                </div>
              </div>
            </div>
            {/* road with a passing car */}
            <div className="absolute bottom-0 left-0 right-0 h-[13%] bg-[#27272a]/95">
              <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 border-t-2 border-dashed border-amber-200/80" />
              <motion.span className="absolute bottom-[38%] text-2xl" animate={{ x: ['-6vw', '106vw'] }} transition={{ duration: 11, repeat: Infinity, ease: 'linear' }}>
                🚗
              </motion.span>
              <span className="absolute bottom-[30%] left-[6%] text-lg">🚶‍♀️</span>
              <span className="absolute bottom-[30%] right-[10%] text-lg">🚶</span>
            </div>
            {/* garden ground: flowers grow with the garden level, animals wander */}
            <div className="absolute bottom-[12%] left-0 right-0 h-[9%] bg-gradient-to-b from-emerald-400/50 to-emerald-700/60" />
            {placed.has('🌳') && <span className="absolute bottom-[18%] left-[6%] text-4xl">🌳</span>}
            {Array.from({ length: garden }).map((_, i) => (
              <motion.span
                key={i}
                className="absolute text-lg"
                style={{ left: `${6 + i * 8.5}%`, bottom: `${13 + (i % 2) * 2}%` }}
                animate={{ rotate: [-4, 4, -4] }}
                transition={{ duration: 3 + (i % 3), repeat: Infinity }}
              >
                {flowerEmojis[i % flowerEmojis.length]}
              </motion.span>
            ))}
            <motion.span className="absolute bottom-[15%] text-2xl" animate={{ x: [0, 26, 0] }} transition={{ duration: 7, repeat: Infinity }} style={{ left: '18%' }}>
              🐶
            </motion.span>
            <motion.span className="absolute bottom-[16%] text-xl" animate={{ y: [0, -8, 0], x: [0, -18, 0] }} transition={{ duration: 5, repeat: Infinity }} style={{ right: '22%' }}>
              🦋
            </motion.span>
            <motion.span className="absolute bottom-[20%] text-lg" animate={{ x: [0, 16, 0], y: [0, -5, 0] }} transition={{ duration: 6, repeat: Infinity }} style={{ left: '55%' }}>
              🐝
            </motion.span>
            {/* play tent + fountain / pool */}
            {placed.has('⛲') && (
              <span className="absolute bottom-[14%] right-[6%] text-3xl">
                ⛲
                <motion.span className="block text-xs" animate={{ opacity: [0.4, 1, 0.4] }} transition={{ duration: 2, repeat: Infinity }}>💦</motion.span>
              </span>
            )}
            {/* little pool that fills as the garden blooms */}
            {garden >= 4 && (
              <span className="absolute bottom-[12.5%] right-[16%] flex h-7 w-24 items-center justify-center overflow-hidden rounded-[50%] border border-sky-200/60 bg-gradient-to-b from-sky-300/80 to-sky-500/80 text-[11px] shadow-lg">
                <motion.span animate={{ x: [-4, 4, -4] }} transition={{ duration: 3, repeat: Infinity }}>🌊💧🌊</motion.span>
              </span>
            )}
            {garden >= 3 && <span className="absolute bottom-[15%] left-[24%] text-2xl">🛝</span>}
            {garden >= 6 && <span className="absolute bottom-[16%] left-[58%] text-2xl">🐇</span>}
            {placed.has('🧺') && <span className="absolute bottom-[14%] left-[34%] text-2xl">🧺</span>}
            {placed.has('🏮') && <span className="absolute bottom-[20%] right-[30%] text-2xl">🏮</span>}
            {placed.has('🪑') && <span className="absolute bottom-[15%] left-[46%] text-2xl">🪑</span>}
            {placed.has('🎐') && <span className="absolute bottom-[22%] left-[26%] text-xl">🎐</span>}
          </div>
        ) : (
          roomData && (
            <div className="pointer-events-none absolute inset-0" aria-hidden="true">
              {/* floor with a touch of perspective */}
              <div className="absolute bottom-0 left-[-10%] right-[-10%] h-[34%] origin-bottom bg-gradient-to-b from-amber-900/40 to-amber-950/70" style={{ transform: 'perspective(500px) rotateX(38deg)' }} />
              {roomData.items.map((item, i) => (
                <motion.span
                  key={item.label}
                  className={`absolute text-4xl ${item.pos}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.08 }}
                >
                  {item.emoji}
                </motion.span>
              ))}
              {[...roomPlaced(view)].map((emoji, i) => (
                <motion.span
                  key={emoji}
                  className="absolute text-2xl"
                  style={{ left: `${10 + i * 15}%`, top: `${12 + (i % 2) * 46}%` }}
                  initial={{ scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                >
                  {emoji}
                </motion.span>
              ))}
              <motion.span className="absolute right-[8%] top-[10%] text-2xl" animate={{ y: [0, -5, 0] }} transition={{ duration: 4, repeat: Infinity }}>
                ✨
              </motion.span>
            </div>
          )
        )}

        <div className="relative z-10">
          <p className="font-hand text-3xl">our little world</p>
          <p className="text-sm text-white/70">
            {view === 'exterior'
              ? `${currentWeather} · ${season.label} · our home & garden`
              : `${roomData?.label} · together inside`}
          </p>
        </div>
      </motion.div>

      {view !== 'exterior' && roomData && (
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
          <p className="mb-1.5 text-xs text-white/50">Decorate the {roomData.label.toLowerCase()} — your partner sees it instantly:</p>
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
                  className={`rounded-full px-2.5 py-1.5 text-xs transition ${active ? 'bg-white/20 text-white' : 'bg-white/5 text-white/60 hover:bg-white/10'}`}
                >
                  {item}
                </button>
              );
            })}
          </div>
        </div>
      )}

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

      <OurSkies />
    </div>
  );
}
