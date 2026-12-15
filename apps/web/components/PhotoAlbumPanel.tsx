'use client';

import { useCallback, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { InteractionAction, WaveState } from '@luminova/types';

interface Photo {
  id: string;
  url: string;
  caption: string;
  uploadedBy: string;
  uploaderName: string;
  createdAt: number;
  reactions: Record<string, number>;
}

interface PhotoAlbumPanelProps {
  wave: WaveState | null;
  userId: string;
  userName: string;
  onUpdate: (patch: Record<string, unknown>) => void;
  onAction: (action: InteractionAction) => void;
}

export function PhotoAlbumPanel({ wave, userId, userName, onUpdate, onAction }: PhotoAlbumPanelProps) {
  const [url, setUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [selectedPhoto, setSelectedPhoto] = useState<Photo | null>(null);
  const [brokenIds, setBrokenIds] = useState<Record<string, boolean>>({});
  const photos = (wave?.state?.photos as Photo[]) ?? [];

  const addPhoto = useCallback(() => {
    if (!url.trim()) return;
    const newPhoto: Photo = {
      id: `photo-${Date.now()}`, url: url.trim(), caption: caption.trim(),
      uploadedBy: userId, uploaderName: userName, createdAt: Date.now(), reactions: {},
    };
    onUpdate({ photos: [newPhoto, ...photos].slice(0, 200) });
    setUrl(''); setCaption('');
    onAction('TAP');
  }, [url, caption, photos, userId, userName, onUpdate, onAction]);

  const deletePhoto = useCallback((photoId: string) => {
    onUpdate({ photos: photos.filter(p => p.id !== photoId) });
    setSelectedPhoto(null);
  }, [photos, onUpdate]);

  return (
    <div className="mt-3 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-hand text-xl">Photo Album</h3>
          <p className="text-xs text-white/50">{photos.length} memories saved</p>
        </div>
      </div>
      <div className="rounded-xl border border-white/10 bg-black/20 p-4 space-y-2">
        <input type="url" value={url} onChange={(e) => setUrl(e.target.value)}
          placeholder="Photo URL..." className="input w-full" />
        <input type="text" value={caption} onChange={(e) => setCaption(e.target.value)}
          placeholder="Caption (optional)..." className="input w-full" maxLength={100} />
        <button onClick={addPhoto} disabled={!url.trim()} className="btn-primary w-full">Add photo</button>
      </div>
      {photos.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-black/20 p-6 text-center">
          <p className="text-4xl">📸</p>
          <p className="mt-2 text-sm text-white/50">No photos yet. Add your first memory!</p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {photos.map((photo) => (
            <motion.div key={photo.id} layout className="rounded-xl border border-white/10 bg-white/[0.04] overflow-hidden">
              {brokenIds[photo.id] ? (
                <div className="flex h-40 w-full flex-col items-center justify-center bg-black/30 text-white/45">
                  <span className="text-3xl">🖼️</span>
                  <span className="mt-1 text-xs">Image could not be loaded</span>
                </div>
              ) : (
                <img
                  src={photo.url}
                  alt={photo.caption || 'Photo'}
                  className="h-40 w-full cursor-pointer object-cover"
                  onClick={() => setSelectedPhoto(photo)}
                  onError={() => setBrokenIds((prev) => ({ ...prev, [photo.id]: true }))}
                />
              )}
              <div className="p-3">
                {photo.caption && <p className="text-sm text-white/80">{photo.caption}</p>}
                <p className="text-xs text-white/40 mt-1">{photo.uploaderName} · {new Date(photo.createdAt).toLocaleDateString()}</p>
                <button onClick={() => deletePhoto(photo.id)} className="text-xs text-white/30 hover:text-white/60 mt-1">Remove</button>
              </div>
            </motion.div>
          ))}
        </div>
      )}
      <AnimatePresence>
        {selectedPhoto && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
            onClick={() => setSelectedPhoto(null)}>
            <img src={selectedPhoto.url} alt={selectedPhoto.caption || 'Photo'} className="max-w-full max-h-[80vh] rounded-xl" />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
