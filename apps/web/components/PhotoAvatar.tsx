'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Character } from '@luminova/types';
import { EYE_COLORS, HAIR_COLORS, SKIN_TONES } from '@/lib/avatar-options';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [parseInt(clean.slice(0, 2), 16), parseInt(clean.slice(2, 4), 16), parseInt(clean.slice(4, 6), 16)];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `#${[clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function nearest(hex: string, palette: readonly string[]): string {
  const [r, g, b] = hexToRgb(hex);
  let best = palette[0];
  let bestDist = Infinity;
  for (const candidate of palette) {
    const [cr, cg, cb] = hexToRgb(candidate);
    const dist = (r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2;
    if (dist < bestDist) { bestDist = dist; best = candidate; }
  }
  return best;
}

interface SampledLook {
  skinTone: string;
  hairColor: string;
  eyeColor: string;
  previewUrl: string;
}

/**
 * Snap-a-photo styling: capture a selfie, sample skin / hair / eye colours
 * from the frame, and apply the closest palette matches to your avatar.
 * Runs fully on-device — the photo never leaves the browser.
 */
export function PhotoAvatar({
  onApply,
  onClose,
}: {
  onApply: (patch: Partial<Character>) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState('');
  const [sampled, setSampled] = useState<SampledLook | null>(null);
  const [busy, setBusy] = useState(false);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => () => stop(), [stop]);

  const start = useCallback(async () => {
    setError('');
    setSampled(null);
    setBusy(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
    } catch {
      setError('Camera unavailable or permission denied. Allow camera access, or keep styling manually below.');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void start();
  }, [start]);

  const averageRegion = (ctx: CanvasRenderingContext2D, width: number, height: number, x0: number, y0: number, x1: number, y1: number, darkOnly = false) => {
    const sx = Math.floor(width * x0);
    const sy = Math.floor(height * y0);
    const sw = Math.max(1, Math.floor(width * (x1 - x0)));
    const sh = Math.max(1, Math.floor(height * (y1 - y0)));
    const data = ctx.getImageData(sx, sy, sw, sh).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < data.length; i += 16) {
      const pr = data[i], pg = data[i + 1], pb = data[i + 2];
      if (darkOnly && pr + pg + pb > 340) continue;
      r += pr; g += pg; b += pb; n++;
    }
    if (!n) return null;
    return rgbToHex(r / n, g / n, b / n);
  };

  const capture = useCallback(() => {
    const video = videoRef.current;
    if (!video || video.readyState < 2) {
      setError('Camera is still starting — one moment.');
      return;
    }
    const width = 480;
    const height = 360;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // Mirror so the capture matches the preview.
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, width, height);
    const raw = document.createElement('canvas');
    raw.width = width;
    raw.height = height;
    const rawCtx = raw.getContext('2d');
    if (!rawCtx) return;
    rawCtx.drawImage(canvas, 0, 0);

    const skinRaw = averageRegion(rawCtx, width, height, 0.38, 0.36, 0.62, 0.62);
    const hairRaw = averageRegion(rawCtx, width, height, 0.32, 0.02, 0.68, 0.14, true)
      ?? averageRegion(rawCtx, width, height, 0.32, 0.02, 0.68, 0.14);
    const eyeLeft = averageRegion(rawCtx, width, height, 0.4, 0.43, 0.46, 0.5);
    const eyeRight = averageRegion(rawCtx, width, height, 0.54, 0.43, 0.6, 0.5);
    const mix = (a: string | null, b: string | null) => {
      if (!a) return b;
      if (!b) return a;
      const [r1, g1, b1] = hexToRgb(a);
      const [r2, g2, b2] = hexToRgb(b);
      return rgbToHex((r1 + r2) / 2, (g1 + g2) / 2, (b1 + b2) / 2);
    };
    const eyeRaw = mix(eyeLeft, eyeRight);

    // Stylized preview: gentle posterize + saturation boost for a cartoon feel.
    const preview = document.createElement('canvas');
    preview.width = width;
    preview.height = height;
    const pctx = preview.getContext('2d');
    if (pctx) {
      pctx.filter = 'saturate(1.35) contrast(1.1) brightness(1.03)';
      pctx.drawImage(canvas, 0, 0);
      pctx.filter = 'none';
    }

    setSampled({
      skinTone: skinRaw ? nearest(skinRaw, SKIN_TONES) : SKIN_TONES[1],
      hairColor: hairRaw ? nearest(hairRaw, HAIR_COLORS) : HAIR_COLORS[1],
      eyeColor: eyeRaw ? nearest(eyeRaw, EYE_COLORS) : EYE_COLORS[0],
      previewUrl: preview.toDataURL('image/jpeg', 0.85),
    });
    stop();
  }, [stop]);

  const apply = useCallback(() => {
    if (!sampled) return;
    onApply({
      skinTone: sampled.skinTone,
      hairColor: sampled.hairColor,
      eyeColor: sampled.eyeColor,
    });
    onClose();
  }, [onApply, onClose, sampled]);

  return (
    <div className="mt-4 rounded-3xl border border-[#FF5CF0]/30 bg-[#FF5CF0]/5 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-heading text-base font-semibold">Snap a photo 📸</p>
          <p className="mt-0.5 text-xs text-white/55">
            Center your face in the oval — we&apos;ll sample your skin, hair and eye colours on-device and style your 3D avatar to match. Nothing is uploaded.
          </p>
        </div>
        <button type="button" onClick={() => { stop(); onClose(); }} className="btn-ghost flex-none px-2.5 py-1 text-xs">Close</button>
      </div>

      {error && <p className="mt-3 rounded-xl bg-[#FF8FAB]/10 px-3 py-2 text-xs text-[#FFB3C2]" role="alert">{error}</p>}

      {!sampled ? (
        <div className="mt-3 flex flex-col items-center gap-3">
          <div className="relative w-full max-w-[340px] overflow-hidden rounded-2xl bg-black">
            <video ref={videoRef} autoPlay playsInline muted className="aspect-[4/3] w-full -scale-x-100 object-cover" aria-label="Camera preview" />
            <div className="pointer-events-none absolute left-1/2 top-1/2 h-[86%] w-[62%] -translate-x-1/2 -translate-y-1/2 rounded-[50%] border-2 border-dashed border-white/80" aria-hidden="true" />
          </div>
          <button type="button" onClick={capture} disabled={busy} className="btn-primary px-4 py-2 text-sm disabled:opacity-50">
            {busy ? 'Starting camera…' : 'Capture my look'}
          </button>
        </div>
      ) : (
        <div className="mt-3 flex flex-col items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={sampled.previewUrl} alt="Stylized selfie preview" className="w-full max-w-[340px] rounded-2xl border border-white/15" />
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-white/65">
            <span className="inline-flex items-center gap-1.5"><span className="h-4 w-4 rounded-full ring-1 ring-white/30" style={{ background: sampled.skinTone }} />Skin</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-4 w-4 rounded-full ring-1 ring-white/30" style={{ background: sampled.hairColor }} />Hair</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-4 w-4 rounded-full ring-1 ring-white/30" style={{ background: sampled.eyeColor }} />Eyes</span>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={apply} className="btn-primary px-4 py-2 text-sm">Apply to my avatar ✨</button>
            <button type="button" onClick={() => void start()} className="btn-ghost px-4 py-2 text-sm">Retake</button>
          </div>
        </div>
      )}
    </div>
  );
}
