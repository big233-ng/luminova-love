'use client';

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { Character, FaceShape } from '@luminova/types';
import { CharacterView } from '@luminova/ui';
import {
  ACCESSORIES,
  BLUSH_COLORS,
  BLUSH_STYLES,
  BROW_STYLES,
  EYE_COLORS,
  FACE_SHAPES,
  FACIAL_HAIR_STYLES,
  HAIR_COLORS,
  HAIR_OPTIONS,
  LIP_COLORS,
  LIP_STYLES,
  OUTFIT_COLORS,
  SKIN_TONES,
} from '@/lib/avatar-options';
import { openPermissionsPanel } from './PermissionsPanel';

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
  detected: boolean;
  usedDetector: boolean;
  previewUrl: string;
}

type FaceDetectorCtor = new (options: { fastMode?: boolean; maxDetectedFaces?: number }) => {
  detect: (source: CanvasImageSource) => Promise<Array<{ boundingBox?: { x: number; y: number; width: number; height: number } }>>;
};

/** Uses the browser's FaceDetector when present; returns a canvas-space box. */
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
  return r > 45 && cb >= 74 && cb <= 139 && cr >= 126 && cr <= 188;
}

/** Heuristic face finder for browsers without FaceDetector: centre skin-colour region. */
function heuristicFaceBox(ctx: CanvasRenderingContext2D, width: number, height: number): FaceBox | null {
  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, width, height).data;
  } catch {
    return null;
  }
  const x0 = Math.floor(width * 0.16);
  const x1 = Math.ceil(width * 0.84);
  const y0 = Math.floor(height * 0.02);
  const y1 = Math.ceil(height * 0.9);
  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;
  let count = 0;
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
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
  if (count < (width * height) / 320) return null;
  let w = maxX - minX + 2;
  let h = maxY - minY + 2;
  if (w < width * 0.12 || h < height * 0.12) return null;
  // Skin often includes the neck/chest: cap to a plausible head ratio.
  if (h > w * 1.38) h = w * 1.38;
  if (w > h * 1.3) w = h * 1.3;
  return { x: minX, y: minY, w, h };
}

type RegionMode = 'any' | 'skin' | 'nonskin' | 'dark' | 'hair' | 'iris' | 'lips' | 'blush';

function regionStats(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  fx0: number,
  fy0: number,
  fx1: number,
  fy1: number,
  mode: RegionMode = 'any',
) {
  const x0 = Math.max(0, Math.floor(width * Math.min(fx0, fx1)));
  const y0 = Math.max(0, Math.floor(height * Math.min(fy0, fy1)));
  const x1 = Math.min(width, Math.ceil(width * Math.max(fx0, fx1)));
  const y1 = Math.min(height, Math.ceil(height * Math.max(fy0, fy1)));
  if (x1 <= x0 || y1 <= y0) return null;
  const data = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data;
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    const pr = data[i];
    const pg = data[i + 1];
    const pb = data[i + 2];
    const lum = pr * 0.3 + pg * 0.59 + pb * 0.11;
    const skin = isSkinPixel(pr, pg, pb);
    const max = Math.max(pr, pg, pb);
    const min = Math.min(pr, pg, pb);
    const sat = max > 0 ? (max - min) / max : 0;
    if (mode === 'skin' && !skin) continue;
    if (mode === 'nonskin' && skin) continue;
    if (mode === 'dark' && lum > 118) continue;
    if (mode === 'hair' && (skin || lum > 212)) continue;
    if (mode === 'iris' && (skin || lum < 24 || lum > 190 || sat < 0.1)) continue;
    if (mode === 'lips' && !(pr > pg * 1.12 && pr > pb * 1.03 && pr > 70 && pr - Math.min(pg, pb) > 16 && sat > 0.16)) {
      continue;
    }
    if (mode === 'blush' && !(pr > pg + 9 && pr > pb + 3 && pr > 85 && sat > 0.08)) continue;
    r += pr;
    g += pg;
    b += pb;
    n++;
  }
  if (!n) return null;
  const avg = [r / n, g / n, b / n] as const;
  return {
    hex: rgbToHex(avg[0], avg[1], avg[2]),
    count: n,
    lum: avg[0] * 0.3 + avg[1] * 0.59 + avg[2] * 0.11,
    r: avg[0],
    g: avg[1],
    b: avg[2],
  };
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  width: number,
  height: number,
  mirror = false,
) {
  const iw = image.naturalWidth || image.width;
  const ih = image.naturalHeight || image.height;
  if (!iw || !ih) return;
  const scale = Math.max(width / iw, height / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  const dx = (width - dw) / 2;
  // Portraits crop more generously from the bottom so faces stay in frame.
  const dy = (height - dh) * (ih > iw * 1.05 ? 0.3 : 0.5);
  ctx.save();
  if (mirror) {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(image, dx, dy, dw, dh);
  ctx.restore();
}

function Swatches({
  label,
  colors,
  value,
  onPick,
}: {
  label: string;
  colors: readonly string[];
  value: string | undefined;
  onPick: (color: string) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-[72px] shrink-0 text-[10px] font-medium text-white/45">{label}</span>
      <div className="scroll-thin flex min-w-0 flex-1 gap-1 overflow-x-auto pb-0.5">
        {colors.map((color) => {
          const selected = (value ?? '').toLowerCase() === color.toLowerCase();
          return (
            <button
              key={color}
              type="button"
              onClick={() => onPick(color)}
              aria-label={`${label} ${color}`}
              aria-pressed={selected}
              title={color}
              className={`h-5 w-5 shrink-0 rounded-full border transition ${
                selected ? 'scale-110 border-white ring-2 ring-[#1d7aff]' : 'border-white/25 hover:scale-105'
              }`}
              style={{ background: color }}
            />
          );
        })}
      </div>
    </div>
  );
}

/**
 * Snap-a-photo styling: capture a selfie or upload a photo, find facial
 * features on-device (browser FaceDetector when available + skin, hair, eye,
 * lip, blush, outfit and facial-hair colour analysis), generate a 2D avatar
 * and let the user quick-correct or fine-tune every feature in the studio.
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
  const fileRef = useRef<HTMLInputElement>(null);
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
        const message =
          'Camera permission is needed to take your photo. Approve it in the permissions panel (or the camera icon in the address bar), then press Retry camera — or upload a photo instead.';
        setError(message);
        openPermissionsPanel('Approve the camera to snap a photo for your avatar, or upload a photo instead.');
      } else if (name === 'NotFoundError' || name === 'NotReadableError') {
        setError('No usable camera was found (or another app is using it). Upload a photo instead, or retry once the camera is free.');
      } else {
        setError('Camera could not start. Approve camera access in your browser and press Retry camera — or upload a photo instead.');
      }
    } finally {
      setBusy(false);
    }
  }, [stop]);

  useEffect(() => {
    void start();
  }, [start]);

  const analyzeCanvas = useCallback(
    async (canvas: HTMLCanvasElement) => {
      setAnalyzing(true);
      try {
        const width = canvas.width;
        const height = canvas.height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('Photo analysis is unavailable in this browser.');

        let box = await detectFaceBox(canvas);
        const usedDetector = Boolean(box);
        if (!box) box = heuristicFaceBox(ctx, width, height);
        const detected = Boolean(box);

        let skinTone = nearest(character.skinTone, SKIN_TONES);
        let hairColor = nearest(character.hairColor ?? '#123468', HAIR_COLORS);
        let eyeColor = nearest(character.eyeColor ?? '#102c59', EYE_COLORS);
        let faceShape: FaceShape = (character.faceShape as FaceShape | undefined) ?? 'oval';
        let hairGuess: string | null = null;
        let outfitSample: string | null = null;
        let accessoryGuess: string | null = null;
        let browGuess: string | null = null;
        let lipSample: string | null = null;
        let lipStyleGuess: Character['lipStyle'] | null = null;
        let blushGuess: Character['blushStyle'] | null = null;
        let blushSample: string | null = null;
        let facialHairGuess: Character['facialHair'] | null = null;
        let eyeStyleGuess: Character['eyeStyle'] | null = null;
        let eyeSizeGuess: Character['eyeSize'] | null = null;

        if (box) {
          const { x, y, w, h } = box;
          /** Region stats using face-relative coordinates. */
          const faceRegion = (fx: number, fy: number, fw: number, fh: number, mode: RegionMode = 'any') =>
            regionStats(
              ctx,
              width,
              height,
              (x + fx * w) / width,
              (y + fy * h) / height,
              (x + (fx + fw) * w) / width,
              (y + (fy + fh) * h) / height,
              mode,
            );

          const facePx = (fx: number, fy: number, fw: number, fh: number) => {
            const px0 = Math.max(0, Math.floor(x + fx * w));
            const py0 = Math.max(0, Math.floor(y + fy * h));
            const px1 = Math.min(width, Math.ceil(x + (fx + fw) * w));
            const py1 = Math.min(height, Math.ceil(y + (fy + fh) * h));
            return { px0, py0, px1, py1 };
          };

          const darkShare = (fx: number, fy: number, fw: number, fh: number, threshold = 92): number => {
            const { px0, py0, px1, py1 } = facePx(fx, fy, fw, fh);
            if (px1 <= px0 || py1 <= py0) return 0;
            const data = ctx.getImageData(px0, py0, px1 - px0, py1 - py0).data;
            let dark = 0;
            let total = 0;
            for (let i = 0; i < data.length; i += 4) {
              total++;
              const lum = data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
              if (lum < threshold) dark++;
            }
            return total ? dark / total : 0;
          };

          const coverage = (fx: number, fy: number, fw: number, fh: number, mode: RegionMode): number => {
            const stats = faceRegion(fx, fy, fw, fh, mode);
            if (!stats) return 0;
            const { px0, py0, px1, py1 } = facePx(fx, fy, fw, fh);
            const area = Math.max(1, (px1 - px0) * (py1 - py0));
            return stats.count / area;
          };

          // --- outfit: sample the shoulders / chest area under the chin
          const outfitRegion =
            faceRegion(0.02, 1.08, 0.96, 0.72, 'nonskin') ??
            faceRegion(0.02, 1.08, 0.96, 0.72, 'any');
          if (outfitRegion && outfitRegion.count > 120) outfitSample = nearest(outfitRegion.hex, OUTFIT_COLORS);

          // --- skin: cheeks + forehead centre (avoid blush and lips)
          const skin =
            faceRegion(0.34, 0.42, 0.32, 0.24, 'skin') ??
            faceRegion(0.32, 0.24, 0.36, 0.16, 'skin') ??
            faceRegion(0.3, 0.3, 0.4, 0.45, 'any');
          if (skin) skinTone = nearest(skin.hex, SKIN_TONES);

          // --- hair: crown + sides, ignoring skin
          const crown =
            faceRegion(0.12, -0.4, 0.76, 0.36, 'hair') ??
            faceRegion(0.12, -0.35, 0.76, 0.35, 'nonskin') ??
            faceRegion(0.12, -0.35, 0.76, 0.35, 'dark');
          const sidesLeft = faceRegion(-0.28, 0.08, 0.28, 0.76, 'hair');
          const sidesRight = faceRegion(1.0, 0.08, 0.28, 0.76, 'hair');
          const sides = sidesLeft && sidesRight
            ? {
                hex: rgbToHex((sidesLeft.r + sidesRight.r) / 2, (sidesLeft.g + sidesRight.g) / 2, (sidesLeft.b + sidesRight.b) / 2),
                count: sidesLeft.count + sidesRight.count,
              }
            : (sidesLeft ?? sidesRight);
          if (crown && crown.count > 24) hairColor = nearest(crown.hex, HAIR_COLORS);
          else if (sides && sides.count > 24) hairColor = nearest(sides.hex, HAIR_COLORS);

          // --- eyes: coloured iris pixels first, then dark fallback in both eye bands
          const eyeL = faceRegion(0.16, 0.34, 0.22, 0.14, 'iris') ?? faceRegion(0.16, 0.34, 0.22, 0.14, 'dark');
          const eyeR = faceRegion(0.62, 0.34, 0.22, 0.14, 'iris') ?? faceRegion(0.62, 0.34, 0.22, 0.14, 'dark');
          const eyeMix = eyeL && eyeR
            ? rgbToHex((eyeL.r + eyeR.r) / 2, (eyeL.g + eyeR.g) / 2, (eyeL.b + eyeR.b) / 2)
            : (eyeL?.hex ?? eyeR?.hex ?? null);
          if (eyeMix) eyeColor = nearest(eyeMix, EYE_COLORS);

          // --- eye styling: how open / wide the dark eye bands look
          const eyeDark = darkShare(0.14, 0.34, 0.28, 0.17, 105);
          const eyeDarkR = darkShare(0.58, 0.34, 0.28, 0.17, 105);
          const eyeOpen = (eyeDark + eyeDarkR) / 2;
          if (eyeOpen > 0.33) {
            eyeSizeGuess = 'large';
            eyeStyleGuess = 'round';
          } else if (eyeOpen > 0.21) {
            eyeSizeGuess = 'medium';
            eyeStyleGuess = 'almond';
          } else if (eyeOpen > 0.08) {
            eyeSizeGuess = 'small';
            eyeStyleGuess = 'sleepy';
          }

          // --- face shape: compare forehead, cheekbone and jaw skin spans + aspect ratio
          const measureSkinSpan = (fy: number): number => {
            const row = Math.max(0, Math.min(height - 1, Math.round(y + h * fy)));
            const searchX0 = Math.max(0, Math.floor(x - w * 0.3));
            const searchX1 = Math.min(width, Math.ceil(x + w * 1.3));
            const data = ctx.getImageData(searchX0, row, Math.max(1, searchX1 - searchX0), 1).data;
            let first = -1;
            let last = -1;
            for (let px = 0; px < searchX1 - searchX0; px++) {
              const i = px * 4;
              if (isSkinPixel(data[i], data[i + 1], data[i + 2])) {
                if (first < 0) first = px;
                last = px;
              }
            }
            return first >= 0 ? last - first + 1 : 0;
          };
          const foreheadW = measureSkinSpan(0.2) || measureSkinSpan(0.26) || w;
          const cheekW = measureSkinSpan(0.5) || w;
          const jawW = measureSkinSpan(0.84) || w * 0.8;
          const aspect = h / Math.max(1, w);
          const taper = foreheadW / Math.max(1, jawW);
          const cheekRatio = cheekW / Math.max(1, jawW);
          if (taper > 1.22 || (foreheadW > cheekW * 1.08 && jawW < cheekW * 0.84)) {
            faceShape = 'heart';
          } else if (aspect < 1.04 && cheekRatio < 1.22) {
            faceShape = 'round';
          } else if (jawW / Math.max(1, w) > 0.84 && cheekRatio < 1.12 && aspect < 1.24) {
            faceShape = 'square';
          } else {
            faceShape = 'oval';
          }

          // --- hair length / style heuristics
          const sideUpper = (coverage(-0.22, 0.06, 0.24, 0.46, 'hair') + coverage(0.98, 0.06, 0.24, 0.46, 'hair')) / 2;
          const sideLower = (coverage(-0.28, 0.5, 0.28, 0.66, 'hair') + coverage(1.0, 0.5, 0.28, 0.66, 'hair')) / 2;
          const belowJaw = (coverage(-0.26, 1.0, 0.26, 0.62, 'hair') + coverage(1.0, 1.0, 0.26, 0.62, 'hair')) / 2;
          const crownCover = coverage(0.12, -0.38, 0.76, 0.32, 'hair');
          if (sideLower > 0.3 || belowJaw > 0.22) {
            hairGuess = 'long-wave';
          } else if (sideLower > 0.16 || belowJaw > 0.11) {
            hairGuess = sideUpper > 0.36 ? 'bob' : 'wavy-bob';
          } else if (sideUpper > 0.27 && crownCover > 0.24) {
            hairGuess = 'bob';
          } else if (crownCover > 0.22 && sideUpper > 0.1) {
            hairGuess = character.presentation === 'masculine' ? 'short' : 'pixie';
          }
          if (hairGuess === 'short' && (character.presentation === 'feminine' || !character.presentation)) {
            hairGuess = 'pixie';
          }

          // --- accessory: strong dark bridge + dark eye band reads as eyewear
          const eyeBand = faceRegion(0.16, 0.31, 0.68, 0.18);
          const bridge = faceRegion(0.43, 0.35, 0.14, 0.12);
          const leftCorner = faceRegion(0.1, 0.33, 0.12, 0.13);
          const rightCorner = faceRegion(0.78, 0.33, 0.12, 0.13);
          const eyeBandDark = darkShare(0.16, 0.31, 0.68, 0.18);
          const bridgeDark = darkShare(0.43, 0.35, 0.14, 0.12);
          const cornerDark = Math.max(darkShare(0.1, 0.33, 0.12, 0.13), darkShare(0.78, 0.33, 0.12, 0.13));
          if (eyeBand && bridge && eyeBandDark > 0.56 && bridgeDark > 0.3) accessoryGuess = 'sunglasses';
          else if (leftCorner && rightCorner && bridgeDark > 0.32 && cornerDark > 0.22 && eyeBandDark > 0.1 && eyeBandDark < 0.56) {
            accessoryGuess = 'glasses';
          } else if (darkShare(0.08, -0.08, 0.84, 0.24) > 0.42 && darkShare(0.2, 0.02, 0.6, 0.12) > 0.5) {
            // A dark band sitting across the top of the head often reads as a cap/beanie.
            accessoryGuess = character.presentation === 'feminine' ? null : 'cap';
          }

          // --- brows: a dense dark band just above the eyes suggests bold/arched brows
          const browBandDark = darkShare(0.18, 0.24, 0.64, 0.1);
          if (browBandDark > 0.32) browGuess = 'bold';
          else if (browBandDark > 0.18) browGuess = 'arched';
          else if (browBandDark > 0.07) browGuess = 'soft';

          // --- lips: saturated rose/red pixels around the mouth
          const lipStats = faceRegion(0.27, 0.62, 0.46, 0.18, 'lips');
          const lipCoverage = coverage(0.27, 0.62, 0.46, 0.18, 'lips');
          if (lipStats && lipStats.count > 28) {
            lipSample = nearest(lipStats.hex, LIP_COLORS);
            if (lipCoverage > 0.22) lipStyleGuess = 'full';
            else if (lipCoverage > 0.11) lipStyleGuess = 'soft';
            else if (lipCoverage > 0.035) lipStyleGuess = 'natural';
          }

          // --- blush: cheeks noticeably pinker than the forehead skin
          const cheekL = faceRegion(0.15, 0.47, 0.22, 0.18, 'blush');
          const cheekR = faceRegion(0.63, 0.47, 0.22, 0.18, 'blush');
          const cheekCover = (coverage(0.15, 0.47, 0.22, 0.18, 'blush') + coverage(0.63, 0.47, 0.22, 0.18, 'blush')) / 2;
          if (skin && cheekL && cheekR && cheekCover > 0.12) {
            const cheekRgb = {
              r: (cheekL.r + cheekR.r) / 2,
              g: (cheekL.g + cheekR.g) / 2,
              b: (cheekL.b + cheekR.b) / 2,
            };
            const cheekRed = cheekRgb.r - cheekRgb.g;
            const skinRed = skin.r - skin.g;
            if (cheekRed - skinRed > 7) {
              blushGuess = cheekCover > 0.42 ? 'sunburn' : 'soft';
              blushSample = nearest(rgbToHex(cheekRgb.r, cheekRgb.g, cheekRgb.b), BLUSH_COLORS);
            }
          }

          // --- facial hair: dark hair-coloured pixels above the lip / on the chin
          const mustacheDark = darkShare(0.27, 0.56, 0.46, 0.12, 108);
          const chinDark = darkShare(0.24, 0.78, 0.52, 0.28, 108);
          const jawDark = (darkShare(0.1, 0.62, 0.17, 0.32, 108) + darkShare(0.73, 0.62, 0.17, 0.32, 108)) / 2;
          if (chinDark > 0.33 && mustacheDark > 0.2) facialHairGuess = 'beard';
          else if (chinDark > 0.23 && mustacheDark > 0.16) facialHairGuess = 'goatee';
          else if (mustacheDark > 0.23 && chinDark < 0.22) facialHairGuess = 'mustache';
          else if (chinDark > 0.17 || jawDark > 0.23) facialHairGuess = 'stubble';
        } else {
          // No face box — fall back to gentle centre-region sampling.
          const skin = regionStats(ctx, width, height, 0.38, 0.36, 0.62, 0.62, 'any');
          const hair =
            regionStats(ctx, width, height, 0.32, 0.02, 0.68, 0.14, 'hair') ??
            regionStats(ctx, width, height, 0.32, 0.02, 0.68, 0.14, 'any');
          const eyeL = regionStats(ctx, width, height, 0.4, 0.43, 0.46, 0.5, 'iris') ?? regionStats(ctx, width, height, 0.4, 0.43, 0.46, 0.5, 'dark');
          const eyeR = regionStats(ctx, width, height, 0.54, 0.43, 0.6, 0.5, 'iris') ?? regionStats(ctx, width, height, 0.54, 0.43, 0.6, 0.5, 'dark');
          const outfit = regionStats(ctx, width, height, 0.16, 0.78, 0.84, 0.98, 'nonskin');
          const lips = regionStats(ctx, width, height, 0.42, 0.58, 0.58, 0.72, 'lips');
          if (skin) skinTone = nearest(skin.hex, SKIN_TONES);
          if (hair) hairColor = nearest(hair.hex, HAIR_COLORS);
          if (eyeL || eyeR) {
            const color = eyeL && eyeR
              ? rgbToHex((eyeL.r + eyeR.r) / 2, (eyeL.g + eyeR.g) / 2, (eyeL.b + eyeR.b) / 2)
              : (eyeL ?? eyeR)!.hex;
            eyeColor = nearest(color, EYE_COLORS);
          }
          if (outfit && outfit.count > 120) outfitSample = nearest(outfit.hex, OUTFIT_COLORS);
          if (lips && lips.count > 28) lipSample = nearest(lips.hex, LIP_COLORS);
        }

        // Stylized preview card: gentle saturation/contrast boost.
        const preview = document.createElement('canvas');
        preview.width = width;
        preview.height = height;
        const pctx = preview.getContext('2d');
        if (pctx) {
          pctx.filter = 'saturate(1.3) contrast(1.08) brightness(1.03)';
          pctx.drawImage(canvas, 0, 0);
          pctx.filter = 'none';
        }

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
        if (lipSample) patch.lipColor = lipSample;
        if (lipStyleGuess) patch.lipStyle = lipStyleGuess;
        if (blushGuess) {
          patch.blushStyle = blushGuess;
          if (blushSample) patch.blushColor = blushSample;
        }
        if (facialHairGuess) patch.facialHair = facialHairGuess;
        if (eyeStyleGuess) patch.eyeStyle = eyeStyleGuess;
        if (eyeSizeGuess) patch.eyeSize = eyeSizeGuess;

        setSampled({
          patch,
          detected,
          usedDetector,
          previewUrl: preview.toDataURL('image/jpeg', 0.84),
        });
        setError('');
        stop();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not analyse that photo. Try again with good lighting.');
      } finally {
        setAnalyzing(false);
      }
    },
    [character.faceShape, character.hairColor, character.eyeColor, character.presentation, character.skinTone, stop],
  );

  const capture = useCallback(async () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2) {
      setError('Camera is still starting — one moment, then press capture again.');
      return;
    }
    setError('');
    const width = 480;
    const height = 360;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      setError('Photo analysis is unavailable in this browser.');
      return;
    }
    // Mirror so the capture matches the preview and the final 2D avatar.
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, width, height);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    await analyzeCanvas(canvas);
  }, [analyzeCanvas]);

  const handleFile = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        setError('Choose a photo file (JPG, PNG or WebP).');
        return;
      }
      setError('');
      setSampled(null);
      setBusy(true);
      const objectUrl = URL.createObjectURL(file);
      try {
        const image = await new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => reject(new Error('Unsupported image'));
          img.src = objectUrl;
        });
        const canvas = document.createElement('canvas');
        canvas.width = 480;
        canvas.height = 360;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('Photo analysis is unavailable in this browser.');
        drawImageCover(ctx, image, canvas.width, canvas.height);
        stop();
        await analyzeCanvas(canvas);
      } catch {
        setError('Could not read that photo. Try a JPG, PNG or WebP image, or use the camera.');
      } finally {
        URL.revokeObjectURL(objectUrl);
        setBusy(false);
      }
    },
    [analyzeCanvas, stop],
  );

  const apply = useCallback(() => {
    if (!sampled) return;
    onApply(sampled.patch);
    onClose();
  }, [onApply, onClose, sampled]);

  const updateGuess = useCallback((patch: Partial<Character>) => {
    setSampled((prev) => (prev ? { ...prev, patch: { ...prev.patch, ...patch } } : prev));
  }, []);

  const previewCharacter: Character = sampled ? { ...character, ...sampled.patch } : character;
  const faceLabel = FACE_SHAPES.find((f) => f.id === previewCharacter.faceShape)?.label ?? 'Oval';
  const hairLabel = HAIR_OPTIONS.find((h) => h.id === previewCharacter.hairStyle)?.label ?? previewCharacter.hairStyle;
  const accessoryLabel = ACCESSORIES.find((a) => a.id === previewCharacter.accessory)?.label;
  const facialHairLabel = FACIAL_HAIR_STYLES.find((f) => f.id === (previewCharacter.facialHair ?? 'none'))?.label;
  const browLabel = BROW_STYLES.find((b) => b.id === (previewCharacter.browStyle ?? 'soft'))?.label;

  return (
    <div className="mt-4 rounded-3xl border border-[#1d7aff]/30 bg-[#1d7aff]/5 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-heading text-base font-semibold">Snap a photo → 2D avatar 📸</p>
          <p className="mt-0.5 text-xs leading-relaxed text-white/55">
            Center your face in the oval or upload a photo. On-device analysis reads face shape, hair style and colour,
            skin, eyes, lips, blush, facial hair and outfit, then builds a 2D Luminova avatar you can quick-correct below
            and fine-tune in the studio. Your photo never leaves this device.
          </p>
        </div>
        <button type="button" onClick={() => { stop(); onClose(); }} className="btn-ghost flex-none px-2.5 py-1 text-xs">Close</button>
      </div>

      {error && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#ff9db0]/10 px-3 py-2 text-xs text-[#ffc2ce]" role="alert">
          <span className="min-w-0 flex-1">{error}</span>
          <span className="flex flex-none flex-wrap gap-1.5">
            <button type="button" onClick={() => void start()} className="btn-ghost px-2.5 py-1 text-[11px]">Retry camera</button>
            <button
              type="button"
              onClick={() => openPermissionsPanel(error)}
              className="btn-ghost px-2.5 py-1 text-[11px]"
            >
              Permissions
            </button>
          </span>
        </div>
      )}

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => void handleFile(event)}
        aria-label="Upload a photo for avatar analysis"
      />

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
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={busy || analyzing}
              className="btn-ghost px-4 py-2 text-sm disabled:opacity-50"
              title="No camera or blocked permission? Choose a photo from this device — it is analysed on-device and never uploaded."
            >
              🖼️ Upload a photo instead
            </button>
          </div>
          <p className="text-center text-[10px] leading-relaxed text-white/35">
            When your browser asks to use the camera, tap <strong>Allow</strong>. If you dismiss the prompt, press capture
            again or upload a photo — the app never blocks the camera on its own.
          </p>
        </div>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-[auto_1fr] sm:items-start">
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
              {sampled.detected && sampled.usedDetector
                ? 'Face detected ✓ — eyes, hair, lips, brows, blush and face shape estimated from your photo. '
                : sampled.detected
                  ? 'Face framed ✓ — colours and proportions sampled; browser face detection is unavailable, so check the hair and shape guesses. '
                  : 'Face colours sampled ✓ — the face outline was not clear, so use the quick corrections below to fine-tune. '}
              Your 2D avatar is ready; tweak anything below or fine-tune every feature in the studio.
            </p>
            <div className="flex flex-wrap items-center gap-2 text-xs text-white/65">
              <span className="inline-flex items-center gap-1.5"><span className="h-4 w-4 rounded-full ring-1 ring-white/30" style={{ background: previewCharacter.skinTone }} />Skin</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-4 w-4 rounded-full ring-1 ring-white/30" style={{ background: previewCharacter.hairColor ?? '#123468' }} />Hair</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-4 w-4 rounded-full ring-1 ring-white/30" style={{ background: previewCharacter.eyeColor ?? '#102c59' }} />Eyes</span>
              {previewCharacter.lipColor && (
                <span className="inline-flex items-center gap-1.5"><span className="h-4 w-4 rounded-full ring-1 ring-white/30" style={{ background: previewCharacter.lipColor }} />Lips</span>
              )}
              {previewCharacter.outfitColor && (
                <span className="inline-flex items-center gap-1.5"><span className="h-4 w-4 rounded-full ring-1 ring-white/30" style={{ background: previewCharacter.outfitColor }} />Outfit</span>
              )}
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px]">Face: {faceLabel}</span>
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px]">Hair: {hairLabel}</span>
              {accessoryLabel && accessoryLabel !== 'None' && (
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px]">Accessory: {accessoryLabel}</span>
              )}
              {facialHairLabel && facialHairLabel !== 'Clean' && (
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px]">Facial hair: {facialHairLabel}</span>
              )}
              {browLabel && (
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px]">Brows: {browLabel}</span>
              )}
            </div>

            <div className="space-y-2 rounded-2xl border border-white/10 bg-black/20 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-white/45">
                Quick corrections — tap to tune the guess
              </p>
              <Swatches
                label="Skin"
                colors={SKIN_TONES}
                value={previewCharacter.skinTone}
                onPick={(skinTone) => updateGuess({ skinTone })}
              />
              <Swatches
                label="Hair colour"
                colors={HAIR_COLORS}
                value={previewCharacter.hairColor}
                onPick={(hairColor) => updateGuess({ hairColor })}
              />
              <Swatches
                label="Eye colour"
                colors={EYE_COLORS}
                value={previewCharacter.eyeColor}
                onPick={(eyeColor) => updateGuess({ eyeColor })}
              />
              <Swatches
                label="Lip colour"
                colors={LIP_COLORS}
                value={previewCharacter.lipColor}
                onPick={(lipColor) => updateGuess({ lipColor })}
              />
              <Swatches
                label="Blush"
                colors={BLUSH_COLORS}
                value={previewCharacter.blushColor}
                onPick={(blushColor) => updateGuess({ blushColor, blushStyle: previewCharacter.blushStyle === 'none' ? 'soft' : (previewCharacter.blushStyle ?? 'soft') })}
              />
              <Swatches
                label="Outfit"
                colors={OUTFIT_COLORS}
                value={previewCharacter.outfitColor}
                onPick={(outfitColor) => updateGuess({ outfitColor })}
              />

              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-0.5">
                <label className="flex items-center gap-1.5 text-[10px] text-white/50">
                  Hair style
                  <select
                    className="input h-8 min-w-[112px] py-1 text-xs"
                    value={previewCharacter.hairStyle}
                    onChange={(event) => updateGuess({ hairStyle: event.target.value })}
                  >
                    {HAIR_OPTIONS.map((option) => (
                      <option key={option.id} value={option.id}>{option.label}</option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-1.5 text-[10px] text-white/50">
                  Face shape
                  <select
                    className="input h-8 min-w-[92px] py-1 text-xs"
                    value={previewCharacter.faceShape ?? 'oval'}
                    onChange={(event) => updateGuess({ faceShape: event.target.value as FaceShape })}
                  >
                    {FACE_SHAPES.map((shape) => (
                      <option key={shape.id} value={shape.id}>{shape.label}</option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-1.5 text-[10px] text-white/50">
                  Accessory
                  <select
                    className="input h-8 min-w-[100px] py-1 text-xs"
                    value={previewCharacter.accessory ?? 'none'}
                    onChange={(event) => updateGuess({ accessory: event.target.value as Character['accessory'] })}
                  >
                    {ACCESSORIES.map((item) => (
                      <option key={item.id} value={item.id}>{item.label}</option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-1.5 text-[10px] text-white/50">
                  Brows
                  <select
                    className="input h-8 min-w-[86px] py-1 text-xs"
                    value={previewCharacter.browStyle ?? 'soft'}
                    onChange={(event) => updateGuess({ browStyle: event.target.value as Character['browStyle'] })}
                  >
                    {BROW_STYLES.map((item) => (
                      <option key={item.id} value={item.id}>{item.label}</option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-1.5 text-[10px] text-white/50">
                  Facial hair
                  <select
                    className="input h-8 min-w-[92px] py-1 text-xs"
                    value={previewCharacter.facialHair ?? 'none'}
                    onChange={(event) => updateGuess({ facialHair: event.target.value as Character['facialHair'] })}
                  >
                    {FACIAL_HAIR_STYLES.map((item) => (
                      <option key={item.id} value={item.id}>{item.label}</option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-1.5 text-[10px] text-white/50">
                  Lips
                  <select
                    className="input h-8 min-w-[86px] py-1 text-xs"
                    value={previewCharacter.lipStyle ?? 'natural'}
                    onChange={(event) => updateGuess({ lipStyle: event.target.value as Character['lipStyle'] })}
                  >
                    {LIP_STYLES.map((item) => (
                      <option key={item.id} value={item.id}>{item.label}</option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-1.5 text-[10px] text-white/50">
                  Blush style
                  <select
                    className="input h-8 min-w-[96px] py-1 text-xs"
                    value={previewCharacter.blushStyle ?? 'soft'}
                    onChange={(event) => updateGuess({ blushStyle: event.target.value as Character['blushStyle'] })}
                  >
                    {BLUSH_STYLES.map((item) => (
                      <option key={item.id} value={item.id}>{item.label}</option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={apply} className="btn-primary px-4 py-2 text-sm">Use this 2D avatar & customize ✨</button>
              <button type="button" onClick={() => void start()} className="btn-ghost px-4 py-2 text-sm">Retake</button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="btn-ghost px-4 py-2 text-sm"
              >
                Upload another
              </button>
            </div>
            <p className="text-[10px] leading-relaxed text-white/35">
              After applying, every feature (face shape, hair style & colour, skin tone, eyes, lips, blush, outfit,
              accessory, body) stays editable in the studio on the left.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
