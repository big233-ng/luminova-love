'use client';

import { useCallback, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { InteractionAction, WaveState } from '@luminova/types';

interface TravelStatus {
  isTraveling: boolean;
  location: string;
  startedAt: number;
  expectedReturn?: number;
  note: string;
  emoji: string;
}

interface TravelPanelProps {
  wave: WaveState | null;
  userId: string;
  userName: string;
  onUpdate: (patch: Record<string, unknown>) => void;
  onAction: (action: InteractionAction) => void;
}

const locationEmojis: Record<string, string> = {
  'home': '🏠',
  'work': '💼',
  'traveling': '✈️',
  'vacation': '🏖️',
  'visiting': '👨‍👩‍👧',
  'shopping': '🛒',
  'gym': '🏋️',
  'restaurant': '🍽️',
  'custom': '📍',
};

export function TravelPanel({ wave, userId, userName, onUpdate, onAction }: TravelPanelProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [location, setLocation] = useState('');
  const [note, setNote] = useState('');
  const [returnDate, setReturnDate] = useState('');
  const [gpsError, setGpsError] = useState('');
  const [gpsBusy, setGpsBusy] = useState(false);

  const status = (wave?.state?.travel as TravelStatus) ?? {
    isTraveling: false, location: 'home', startedAt: Date.now(), note: '', emoji: '🏠'
  };

  const updateStatus = useCallback((updates: Partial<TravelStatus>) => {
    const newStatus: TravelStatus = { ...status, ...updates, startedAt: Date.now() };
    onUpdate({ travel: newStatus });
    onAction('TRAVEL_UPDATE');
  }, [status, onUpdate, onAction]);

  const useRealGps = useCallback(() => {
    setGpsError('');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError('Browser geolocation is unavailable.');
      return;
    }
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsBusy(false);
        const lat = pos.coords.latitude.toFixed(2);
        const lon = pos.coords.longitude.toFixed(2);
        updateStatus({
          location: `GPS ${lat}, ${lon}`,
          emoji: '🛰️',
          isTraveling: true,
          note: `${userName} shared real coordinates (±${Math.round(pos.coords.accuracy)}m)`,
        });
        setIsEditing(false);
      },
      (err) => {
        setGpsBusy(false);
        setGpsError(err.message || 'Location permission was denied.');
      },
      { enableHighAccuracy: false, timeout: 8000 },
    );
  }, [updateStatus, userName]);

  const setLocationStatus = useCallback((loc: string) => {
    const emoji = locationEmojis[loc] ?? '📍';
    updateStatus({ location: loc, emoji, isTraveling: loc !== 'home', note: '' });
    setIsEditing(false);
  }, [updateStatus]);

  const saveCustomStatus = useCallback(() => {
    if (!location.trim()) return;
    updateStatus({
      location: location.trim(),
      emoji: '📍',
      isTraveling: true,
      note: note.trim(),
      expectedReturn: returnDate ? new Date(returnDate).getTime() : undefined,
    });
    setLocation(''); setNote(''); setReturnDate('');
    setIsEditing(false);
  }, [location, note, returnDate, updateStatus]);

  const presetLocations = Object.keys(locationEmojis).filter(k => k !== 'custom');

  const formatDuration = (startedAt: number) => {
    const hours = Math.floor((Date.now() - startedAt) / (1000 * 60 * 60));
    if (hours < 1) return 'Just left';
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  };

  return (
    <div className="mt-3 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-hand text-xl">Travel & Location</h3>
          <p className="text-xs text-white/50">Share where you are</p>
        </div>
        <button onClick={() => setIsEditing(!isEditing)} className="rounded-lg bg-white/10 px-3 py-1.5 text-xs">
          {isEditing ? 'Cancel' : 'Update'}
        </button>
      </div>

      <AnimatePresence mode="wait">
        {isEditing ? (
          <motion.div key="edit" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="rounded-xl border border-white/10 bg-black/20 p-4 space-y-3">
            <p className="text-xs text-white/50">Quick status</p>
            <div className="flex flex-wrap gap-2">
              {presetLocations.map((loc) => (
                <button key={loc} onClick={() => setLocationStatus(loc)}
                  className={`rounded-lg px-3 py-2 text-xs ${
                    status.location === loc ? 'bg-white/20 text-white' : 'bg-white/5 text-white/60 hover:bg-white/10'
                  }`}>
                  {locationEmojis[loc]} {loc}
                </button>
              ))}
            </div>
            <p className="text-xs text-white/50 mt-4">Or set custom location</p>
            <input type="text" value={location} onChange={(e) => setLocation(e.target.value)}
              placeholder="Where are you going?" className="input w-full" maxLength={50} />
            <input type="text" value={note} onChange={(e) => setNote(e.target.value)}
              placeholder="Note (optional)..." className="input w-full" maxLength={100} />
            <input type="datetime-local" value={returnDate} onChange={(e) => setReturnDate(e.target.value)}
              className="input w-full" />
            <button onClick={saveCustomStatus} disabled={!location.trim()} className="btn-primary w-full">
              Update status
            </button>
            <button
              type="button"
              onClick={useRealGps}
              disabled={gpsBusy}
              className="btn-ghost w-full text-xs"
            >
              {gpsBusy ? 'Reading browser location…' : '🛰️ Share real browser GPS'}
            </button>
            {gpsError && <p className="text-xs text-[#FF8FAB]">{gpsError}</p>}
          </motion.div>
        ) : (
          <motion.div key="status" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className={`rounded-xl border p-6 text-center ${
              status.isTraveling ? 'border-blue-500/30 bg-blue-500/10' : 'border-white/10 bg-white/[0.04]'
            }`}>
            <motion.div animate={status.isTraveling ? { y: [0, -5, 0] } : {}}
              transition={{ duration: 2, repeat: Infinity }} className="text-5xl">
              {status.emoji}
            </motion.div>
            <h4 className="mt-3 font-heading text-lg capitalize">{status.location.replace('-', ' ')}</h4>
            {status.note && <p className="mt-2 text-sm text-white/70">{status.note}</p>}
            <p className="mt-2 text-xs text-white/40">
              {formatDuration(status.startedAt)}
              {status.expectedReturn && ` · Back ${new Date(status.expectedReturn).toLocaleDateString()}`}
            </p>
            {status.isTraveling && (
              <button onClick={() => setLocationStatus('home')} className="mt-4 rounded-lg bg-white/10 px-4 py-2 text-xs">
                I'm home now
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
