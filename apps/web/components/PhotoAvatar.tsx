'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Character, FaceShape } from '@luminova/types';
import { CharacterView } from '@luminova/ui';
import { EYE_COLORS, FACE_SHAPES, HAIR_COLORS, OUTFIT_COLORS, SKIN_TONES } from '@/lib/avatar-options';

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
    if (dist < bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }
  return best;
}

interface FaceBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface SampledLook {
  patch: Partial<Character>;
  skinTone: string;
  hairColor: string;
  eyeColor: string;
  outfitColor: string | null;
  accessoryGuess: string | null;
  browGuess: string | null;
  faceShape: FaceShape;
  hairGuess: string | null;
  detected: boolean;
  previewUrl: string;
}

type FaceDetectorCtor = new (options: { fastMode?: boolean; maxDetectedFaces?: number }) => {
  detect: (source: CanvasImageSource) => Promise<Array<{ boundingBox?: { x: number; y: number; width: number; height: number } }>>;
};

/** Uses the browser's FaceDetector when present; returns a mirrored-canvas box. */
async function detectFaceBox(canvas: HTMLCanvasElement): Promise<FaceBox | null> {
  const Ctor = (window as unknown as { FaceDetector?: FaceDetectorCtor }).FaceDetector;
  if (!Ctor) return null;
  try {
    const detector = new Ctor({ fastMode: true, maxDetectedFaces: 1 });
    const faces = await detector.detect(canvas);
    const box = faces?.[0]?.boundingBox;
    if (box && box.width > 24 && box.height > 24) {
      return { x: box.x, y: box.y, w: box.width, h: box.height };
    }
  } catch {
    /* FaceDetector unsupported in this browser build — use the colour heuristic. */
  }
  return null;
}

function isSkinPixel(r: number, g: number, b: number): boolean {
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return r > 45 && cb >= 76 && cb <= 137 && cr >= 130 && cr <= 184;
}

/** Heuristic face finder for browsers without FaceDetector: skin-colour region in the centre. */
function heuristicFaceBox(ctx: CanvasRenderingContext2D, width: number, height: number): FaceBox | null {
  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, width, height).data;
  } catch {
    return null;
  }
  const x0 = Math.floor(width * 0.12);
  const x1 = Math.ceil(width * 0.88);
  const y0 = Math.floor(height * 0.03);
  const y1 = Math.ceil(height * 0.92);
  let minX = width, maxX = 0, minY = height, maxY = 0, count = 0;
  for (let y = y0; y < y1; y += 3) {
    for (let x = x0; x < x1; x += 3) {
      const i = (y * width + x) * 4;
      if (isSkinPixel(data[i], data[i + 1], data[i + 2])) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        count++;
      }
    }
  }
  if (count < (width * height) / 220) return null;
  let w = maxX - minX;
  let h = maxY - minY;
  if (w < width * 0.12 || h < height * 0.12) return null;
  // Cap height at a plausible face ratio (skin often includes the neck).
  if (h > w * 1.45) h = w * 1.45;
  if (w > h * 1.25) w = h * 1.25;
  return { x: minX, y: minY, w, h };
}

/**
 * Snap-a-photo styling: capture a selfie, find facial features on-device
 * (browser FaceDetector when available + skin/hair/eye colour analysis),
 * generate a 2D avatar (face shape, hair style, skin, hair and eye colours)
 * and let the user fine-tune every feature in the studio afterwards.
 * The photo never leaves the browser.
 */
export function PhotoAvatar({
  character,
  onApply,
  onClose,
}: {
  character: Character;
  onApply: (patch: Partial<Character>) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState('');
  const [sampled, setSampled] = useState<SampledLook | null>(null);
  const [busy, setBusy] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraOn(false);
  }, []);

  useEffect(() => () => stop(), [stop]);

  const start = useCallback(async () => {
    setError('');
    setSampled(null);
    setBusy(true);
    stop();
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new DOMException('Camera API unavailable', 'NotFoundError');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 540 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setCameraOn(true);
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        setError('Camera permission is needed to take your photo. When your browser asks, tap Allow — or tap the camera icon in the address bar and allow it, then press “Retry camera”.');
      } else if (name === 'NotFoundError' || name === 'NotReadableError') {
        setError('No usable camera was found (or another app is using it). You can keep customizing manually below, or retry once the camera is free.');
      } else {
        setError('Camera could not start. Allow camera access in your browser and press “Retry camera”.');
      }
    } finally {
      setBusy(false);
    }
  }, [stop]);

  useEffect(() => {
    void start();
  }, [start]);

  const regionStats = (
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    fx0: number,
    fy0: number,
    fx1: number,
    fy1: number,
    mode: 'any' | 'skin' | 'dark' | 'nonskin' = 'any',
  ) => {
    const x0 = Math.max(0, Math.floor(width * fx0));
    const y0 = Math.max(0, Math.floor(height * fy0));
    const x1 = Math.min(width, Math.ceil(width * fx1));
    const y1 = Math.min(height, Math.ceil(height * fy1));
    if (x1 <= x0 || y1 <= y0) return null;
    const data = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < data.length; i += 4) {
      const pr = data[i], pg = data[i + 1], pb = data[i + 2];
      const lum = pr * 0.3 + pg * 0.59 + pb * 0.11;
      const skin = isSkinPixel(pr, pg, pb);
      if (mode === 'skin' && !skin) continue;
      if (mode === 'nonskin' && skin) continue;
      if (mode === 'dark' && lum > 118) continue;
      r += pr; g += pg; b += pb; n++;
    }
    if (!n) return null;
    const avg = [r / n, g / n, b / n] as const;
    return { hex: rgbToHex(avg[0], avg[1], avg[2]), count: n, lum: avg[0] * 0.3 + avg[1] * 0.59 + avg[2] * 0.11 };
  };

  /** Relative (0..1) sample box from a pixel box. */
  const rel = (pxX: number, pxY: number, pxW: number, pxH: number, width: number, height: number, fx: number, fy: number, fw: number, fh: number) => ({
    x0: (pxX + fx * pxW) / width,
    y0: (pxY + fy * pxH) / height,
    x1: (pxX + (fx + fw) * pxW) / width,
    y1: (pxY + (fy + fh) * pxH) / height,
  });

  const capture = useCallback(async () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2) {
      setError('Camera is still starting — one moment, then press capture again.');
      return;
    }
    setAnalyzing(true);
    try {
      const width = 480;
      const height = 360;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      // Mirror so the capture matches the preview and the final 2D avatar.
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, width, height);
      ctx.setTransform(1, 0, 0, 1, 0, 0);

      let box = await detectFaceBox(canvas);
      const detected = Boolean(box);
      if (!box) box = heuristicFaceBox(ctx, width, height);

      let skinTone = SKIN_TONES[1];
      let hairColor = HAIR_COLORS[1];
      let eyeColor = EYE_COLORS[0];
      let faceShape: FaceShape = 'oval';
      let hairGuess: string | null = null;
      let outfitSample: string | null = null;
      let accessoryGuess: string | null = null;
      let browGuess: string | null = null;

      /** Share of dark pixels in a relative frame region (0..1). */
      const darkShare = (fx0: number, fy0: number, fx1: number, fy1: number): number => {
        const x0 = Math.max(0, Math.floor(width * fx0));
        const y0 = Math.max(0, Math.floor(height * fy0));
        const x1 = Math.min(width, Math.ceil(width * fx1));
        const y1 = Math.min(height, Math.ceil(height * fy1));
        if (x1 <= x0 || y1 <= y0) return 0;
        const data = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data;
        let dark = 0;
        let total = 0;
        for (let i = 0; i < data.length; i += 4) {
          total++;
          const lum = data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
          if (lum < 92) dark++;
        }
        return total ? dark / total : 0;
      };

      if (box) {
        const { x, y, w, h } = box;
        // --- outfit: sample the shoulders / chest area under the chin
        const outfitBox = rel(x, y, w, h, width, height, 0.02, 1.08, 0.96, 0.72);
        const outfitRegion =
          regionStats(ctx, width, height, outfitBox.x0, outfitBox.y0, Math.min(1, outfitBox.x1), Math.min(1, outfitBox.y1), 'nonskin') ??
          regionStats(ctx, width, height, outfitBox.x0, outfitBox.y0, Math.min(1, outfitBox.x1), Math.min(1, outfitBox.y1), 'any');
        if (outfitRegion && outfitRegion.count > 140) outfitSample = nearest(outfitRegion.hex, OUTFIT_COLORS);
        // --- skin: cheeks + forehead centre
        const skin =
          regionStats(ctx, width, height, ...Object.values(rel(x, y, w, h, width, height, 0.34, 0.42, 0.32, 0.26)) as [number, number, number, number], 'skin') ??
          regionStats(ctx, width, height, ...Object.values(rel(x, y, w, h, width, height, 0.3, 0.3, 0.4, 0.45)) as [number, number, number, number], 'any');
        // --- hair: crown + sides, ignoring skin
        const crown =
          regionStats(ctx, width, height, ...Object.values(rel(x, y, w, h, width, height, 0.12, -0.42, 0.76, 0.4)) as [number, number, number, number], 'nonskin') ??
          regionStats(ctx, width, height, ...Object.values(rel(x, y, w, h, width, height, 0.12, -0.35, 0.76, 0.35)) as [number, number, number, number], 'dark');
        const sides =
          regionStats(ctx, width, height, ...Object.values(rel(x, y, w, h, width, height, -0.32, 0.1, 0.26, 0.75)) as [number, number, number, number], 'nonskin') ??
          regionStats(ctx, width, height, ...Object.values(rel(x, y, w, h, width, height, 1.06, 0.1, 0.26, 0.75)) as [number, number, number, number], 'dark');
        // --- eyes: darker pixels in the two eye bands
        const eyeL = regionStats(ctx, width, height, ...Object.values(rel(x, y, w, h, width, height, 0.17, 0.33, 0.24, 0.16)) as [number, number, number, number], 'dark');
        const eyeR = regionStats(ctx, width, height, ...Object.values(rel(x, y, w, h, width, height, 0.59, 0.33, 0.24, 0.16)) as [number, number, number, number], 'dark');

        const eyeMix =
          eyeL && eyeR
            ? (() => {
                const [r1, g1, b1] = hexToRgb(eyeL.hex);
                const [r2, g2, b2] = hexToRgb(eyeR.hex);
                return rgbToHex((r1 + r2) / 2, (g1 + g2) / 2, (b1 + b2) / 2);
              })()
            : (eyeL?.hex ?? eyeR?.hex ?? null);

        if (skin) skinTone = nearest(skin.hex, SKIN_TONES);
        if (crown) hairColor = nearest(crown.hex, HAIR_COLORS);
        else if (sides) hairColor = nearest(sides.hex, HAIR_COLORS);
        if (eyeMix) eyeColor = nearest(eyeMix, EYE_COLORS);

        // --- face shape: compare the width of the skin at forehead vs jaw + aspect ratio
        const measureSkinSpan = (fy: number): number => {
          const row = Math.max(0, Math.min(height - 1, Math.round(y + h * fy)));
          const data = ctx.getImageData(0, row, width, 1).data;
          let first = -1, last = -1;
          for (let px = 0; px < width; px++) {
            const i = px * 4;
            if (isSkinPixel(data[i], data[i + 1], data[i + 2])) {
              if (first < 0) first = px;
              last = px;
            }
          }
          return first >= 0 ? last - first + 1 : 0;
        };
        const foreheadW = measureSkinSpan(0.24) || w;
        const jawW = measureSkinSpan(0.82) || w * 0.8;
        const aspect = h / Math.max(1, w);
        const taper = foreheadW / Math.max(1, jawW);
        if (taper > 1.24) faceShape = 'heart';
        else if (aspect > 1.27) faceShape = 'oval';
        else if (aspect < 1.08) faceShape = 'round';
        else if (taper >= 0.86 && taper <= 1.08 && aspect >= 1.08) faceShape = 'square';
        else faceShape = 'oval';

        // --- hair length heuristic: is hair visible beside/below the jaw?
        const belowLeft = regionStats(ctx, width, height, ...Object.values(rel(x, y, w, h, width, height, -0.34, 0.5, 0.3, 1.05)) as [number, number, number, number], 'dark');
        const belowRight = regionStats(ctx, width, height, ...Object.values(rel(x, y, w, h, width, height, 1.04, 0.5, 0.3, 1.05)) as [number, number, number, number], 'dark');
        const belowCount = (belowLeft?.count ?? 0) + (belowRight?.count ?? 0);
        const bandArea = Math.max(1, w * h * 0.3 * 1.05 * 2);
        const belowRatio = belowCount / bandArea;
        const sidesVolume = (sides?.count ?? 0) / Math.max(1, w * h * 0.26 * 0.75 * 2);
        if (sides && belowRatio > 0.24) hairGuess = 'long-wave';
        else if (sidesVolume > 0.4 && belowRatio > 0.08) hairGuess = 'bob';
        else if (crown && belowRatio < 0.07 && sidesVolume > 0.12) hairGuess = 'short';
        // Keep the user's current hairstyle when the guess is not confident.
        if (hairGuess === 'short' && (character.presentation === 'feminine' || !character.presentation)) hairGuess = null;

        // --- accessory: strong dark bridge + dark eye band reads as eyewear
        const eyeBand = rel(x, y, w, h, width, height, 0.16, 0.31, 0.68, 0.18);
        const bridge = rel(x, y, w, h, width, height, 0.43, 0.36, 0.14, 0.11);
        const leftCorner = rel(x, y, w, h, width, height, 0.12, 0.33, 0.1, 0.12);
        const rightCorner = rel(x, y, w, h, width, height, 0.78, 0.33, 0.1, 0.12);
        const eyeDark = darkShare(eyeBand.x0, eyeBand.y0, eyeBand.x1, eyeBand.y1);
        const bridgeDark = darkShare(bridge.x0, bridge.y0, bridge.x1, bridge.y1);
        const cornerDark = Math.max(
          darkShare(leftCorner.x0, leftCorner.y0, leftCorner.x1, leftCorner.y1),
          darkShare(rightCorner.x0, rightCorner.y0, rightCorner.x1, rightCorner.y1),
        );
        if (eyeDark > 0.56 && bridgeDark > 0.3) accessoryGuess = 'sunglasses';
        else if (bridgeDark > 0.34 && cornerDark > 0.24 && eyeDark > 0.12 && eyeDark < 0.55) accessoryGuess = 'glasses';

        // --- brows: a dense dark band just above the eyes suggests bold brows
        const browBand = rel(x, y, w, h, width, height, 0.18, 0.24, 0.64, 0.12);
        const browDark = darkShare(browBand.x0, browBand.y0, browBand.x1, browBand.y1);
        if (browDark > 0.3) browGuess = 'bold';
        else if (browDark > 0.16) browGuess = 'arched';
      } else {
        // No face box — fall back to gentle centre-region sampling.
        const skin = regionStats(ctx, width, height, 0.38, 0.36, 0.62, 0.62, 'any');
        const hair =
          regionStats(ctx, width, height, 0.32, 0.02, 0.68, 0.14, 'nonskin') ??
          regionStats(ctx, width, height, 0.32, 0.02, 0.68, 0.14, 'any');
        const eyeL = regionStats(ctx, width, height, 0.4, 0.43, 0.46, 0.5, 'dark');
        const eyeR = regionStats(ctx, width, height, 0.54, 0.43, 0.6, 0.5, 'dark');
        const outfit = regionStats(ctx, width, height, 0.16, 0.78, 0.84, 0.98, 'nonskin');
        if (skin) skinTone = nearest(skin.hex, SKIN_TONES);
        if (hair) hairColor = nearest(hair.hex, HAIR_COLORS);
        if (eyeL || eyeR) eyeColor = nearest((eyeL ?? eyeR)!.hex, EYE_COLORS);
        if (outfit && outfit.count > 140) outfitSample = nearest(outfit.hex, OUTFIT_COLORS);
      }

      // Stylized preview card: gentle posterize + saturation boost.
      const preview = document.createElement('canvas');
      preview.width = width;
      preview.height = height;
      const pctx = preview.getContext('2d');
      if (pctx) {
        pctx.filter = 'saturate(1.3) contrast(1.08) brightness(1.03)';
        pctx.drawImage(canvas, 0, 0);
        pctx.filter = 'none';
      }

      // If the detected hair looks very light while the crown was unreadable, keep current colour.
      const patch: Partial<Character> = {
        skinTone,
        hairColor,
        eyeColor,
        faceShape,
      };
      if (hairGuess) patch.hairStyle = hairGuess;
      if (outfitSample) patch.outfitColor = outfitSample;
      if (accessoryGuess) patch.accessory = accessoryGuess as Character['accessory'];
      if (browGuess) patch.browStyle = browGuess as Character['browStyle'];

      setSampled({
        patch,
        skinTone,
        hairColor,
        eyeColor,
        outfitColor: outfitSample,
        accessoryGuess,
        browGuess,
        faceShape,
        hairGuess,
        detected,
        previewUrl: preview.toDataURL('image/jpeg', 0.84),
      });
      stop();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not analyse that photo. Try again with good lighting.');
    } finally {
      setAnalyzing(false);
    }
  }, [character.presentation, stop]);

  const apply = useCallback(() => {
    if (!sampled) return;
    onApply(sampled.patch);
    onClose();
  }, [onApply, onClose, sampled]);

  const previewCharacter: Character = sampled ? { ...character, ...sampled.patch } : character;
  const faceLabel = FACE_SHAPES.find((f) => f.id === previewCharacter.faceShape)?.label ?? 'Oval';

  return (
    <div className="mt-4 rounded-3xl border border-[#FF5CF0]/30 bg-[#FF5CF0]/5 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-heading text-base font-semibold">Snap a photo → 2D avatar 📸</p>
          <p className="mt-0.5 text-xs leading-relaxed text-white/55">
            Center your face in the oval. On-device face analysis reads your face shape, hair, skin and eye colours,
            then builds a 2D Luminova avatar you can fine-tune with every slider below. Your photo never leaves this device.
          </p>
        </div>
        <button type="button" onClick={() => { stop(); onClose(); }} className="btn-ghost flex-none px-2.5 py-1 text-xs">Close</button>
      </div>

      {error && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FF8FAB]/10 px-3 py-2 text-xs text-[#FFB3C2]" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => void start()} className="btn-ghost flex-none px-2.5 py-1 text-[11px]">Retry camera</button>
        </div>
      )}

      {!sampled ? (
        <div className="mt-3 flex flex-col items-center gap-3">
          <div className="relative w-full max-w-[360px] overflow-hidden rounded-2xl bg-black">
            <video ref={videoRef} autoPlay playsInline muted className="aspect-[4/3] w-full -scale-x-100 object-cover" aria-label="Camera preview" />
            <div className="pointer-events-none absolute left-1/2 top-1/2 h-[86%] w-[62%] -translate-x-1/2 -translate-y-1/2 rounded-[50%] border-2 border-dashed border-white/80" aria-hidden="true" />
            {!cameraOn && !busy && (
              <div className="absolute inset-0 grid place-items-center bg-black/60 text-center text-xs text-white/70">
                <div>
                  <p className="text-2xl">📷</p>
                  <p className="mt-1">Camera is off</p>
                </div>
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => void capture()}
              disabled={busy || analyzing || !cameraOn}
              className="btn-primary px-4 py-2 text-sm disabled:opacity-50"
            >
              {busy ? 'Opening camera…' : analyzing ? 'Analysing facial features…' : 'Capture & build my 2D avatar'}
            </button>
            {!cameraOn && !busy && (
              <button type="button" onClick={() => void start()} className="btn-ghost px-4 py-2 text-sm">
                Turn camera on
              </button>
            )}
          </div>
          <p className="text-center text-[10px] leading-relaxed text-white/35">
            When your browser asks to use the camera, tap <strong>Allow</strong>. If you dismiss the prompt, just press
            capture again — the app never blocks the camera on its own.
          </p>
        </div>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-[auto_1fr] sm:items-center">
          <div className="flex flex-col items-center gap-1.5 rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.08] to-transparent px-4 py-3">
            <CharacterView
              character={previewCharacter}
              animation="idle_sway"
              size={156}
              online
              label={previewCharacter.name || 'Your 2D avatar'}
            />
            <p className="text-[10px] uppercase tracking-wider text-white/40">Generated 2D avatar</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={sampled.previewUrl} alt="Selfie used for analysis" className="mt-1 h-12 w-16 rounded-lg border border-white/15 object-cover" />
          </div>

          <div className="min-w-0 space-y-2.5">
            <p className="text-xs leading-relaxed text-white/65">
              {sampled.detected
                ? 'Face detected ✓ — features read from your face. '
                : 'Face colours sampled ✓ — for sharper face-shape detection use Chrome on Android or a well-lit front photo. '}
              Your 2D avatar is ready; tweak skin, hair, eyes, face shape, outfit and accessories below anytime.
            </p>
            <div className="flex flex-wrap items-center gap-2 text-xs text-white/65">
              <span className="inline-flex items-center gap-1.5"><span className="h-4 w-4 rounded-full ring-1 ring-white/30" style={{ background: sampled.skinTone }} />Skin</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-4 w-4 rounded-full ring-1 ring-white/30" style={{ background: sampled.hairColor }} />Hair</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-4 w-4 rounded-full ring-1 ring-white/30" style={{ background: sampled.eyeColor }} />Eyes</span>
              {sampled.outfitColor && (
                <span className="inline-flex items-center gap-1.5"><span className="h-4 w-4 rounded-full ring-1 ring-white/30" style={{ background: sampled.outfitColor }} />Outfit</span>
              )}
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px]">Face: {faceLabel}</span>
              {sampled.hairGuess && (
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px]">Hair style: {sampled.hairGuess.replace('-', ' ')}</span>
              )}
              {sampled.accessoryGuess && (
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px]">Accessory: {sampled.accessoryGuess}</span>
              )}
              {sampled.browGuess && (
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px]">Brows: {sampled.browGuess}</span>
              )}
            </div>
            <p className="text-[10px] leading-relaxed text-white/40">
              {sampled.detected
                ? 'Tip: better light and facing a window make face shape, hair and eyewear guesses even more accurate — and every guess stays editable below.'
                : 'Tip: bright, even lighting and a straight-on angle improve the next capture. You can also tap any option below to change it.'}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={apply} className="btn-primary px-4 py-2 text-sm">Use this 2D avatar & customize ✨</button>
              <button type="button" onClick={() => void start()} className="btn-ghost px-4 py-2 text-sm">Retake</button>
            </div>
            <p className="text-[10px] leading-relaxed text-white/35">
              After applying, every feature (face shape, hair style & colour, skin tone, eyes, outfit, accessory, body)
              stays editable in the studio on the left.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
