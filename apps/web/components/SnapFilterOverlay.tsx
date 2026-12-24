'use client';

import type { CSSProperties } from 'react';
import {
  DEFAULT_FACE_BOX,
  getSnapFilter,
  type SnapFaceFeature,
  type SnapFilter,
  type SnapSticker,
} from '@/lib/snap-filters';

/**
 * Live overlay for a Snap filter. Rendered on top of a <video> (or a captured
 * preview) and matches the canvas-baked version in lib/snap-filters.ts.
 */

function rgba(color: string): string {
  // For gradient tints the SVG overlay can't use CSS gradients directly, so
  // we fall back to a soft pink/warm wash; the video element carries the
  // gradient via the filter's CSS grade on top of its own overlay style.
  const match = color.match(/rgba?\([^)]+\)/g);
  return match?.[0] ?? color;
}

function Feature({ feature }: { feature: SnapFaceFeature }) {
  switch (feature) {
    case 'cat-ears':
      return (
        <g>
          {[-1, 1].map((side) => (
            <g key={side}>
              <path d={`M ${50 + side * 16} 35 L ${50 + side * 31} 7 L ${50 + side * 37} 42 Z`} fill="rgba(60,40,50,0.86)" />
              <path d={`M ${50 + side * 20} 33 L ${50 + side * 30} 13 L ${50 + side * 33} 37 Z`} fill="rgba(255,170,190,0.95)" />
            </g>
          ))}
        </g>
      );
    case 'bunny-ears':
      return (
        <g>
          {[-1, 1].map((side) => (
            <g key={side} transform={`rotate(${side * 10} ${50 + side * 13} 28)`}>
              <ellipse cx={50 + side * 13} cy={14} rx={8} ry={26} fill="rgba(245,235,240,0.96)" />
              <ellipse cx={50 + side * 13} cy={15} rx={4} ry={19} fill="rgba(255,170,200,0.96)" />
            </g>
          ))}
        </g>
      );
    case 'bear-ears':
      return (
        <g>
          {[-1, 1].map((side) => (
            <g key={side}>
              <circle cx={50 + side * 25} cy={28} r={11} fill="rgba(120,80,55,0.9)" />
              <circle cx={50 + side * 25} cy={28} r={6} fill="rgba(230,190,150,0.92)" />
            </g>
          ))}
        </g>
      );
    case 'dog-ears':
      return (
        <g>
          {[-1, 1].map((side) => (
            <ellipse
              key={side}
              cx={50 + side * 30}
              cy={40}
              rx={10}
              ry={21}
              fill="rgba(110,72,45,0.9)"
              transform={`rotate(${side * 18} ${50 + side * 30} 40)`}
            />
          ))}
        </g>
      );
    case 'whiskers':
      return (
        <g stroke="rgba(255,255,255,0.9)" strokeWidth={1.1} strokeLinecap="round" fill="none">
          {[-1, 1].map((side) =>
            [0, 1, 2].map((i) => (
              <line
                key={`${side}-${i}`}
                x1={50 + side * 10}
                y1={57 + i * 3.5}
                x2={50 + side * 35}
                y2={54 + i * 5.5}
              />
            )),
          )}
        </g>
      );
    case 'nose':
      return <path d="M 46 51 L 54 51 L 50 56 Z" fill="rgba(255,130,160,0.95)" />;
    case 'clown-nose':
      return (
        <g>
          <radialGradient id="snap-clown-nose" cx="35%" cy="30%" r="75%">
            <stop offset="0%" stopColor="#ff9a9a" />
            <stop offset="100%" stopColor="#d51f2f" />
          </radialGradient>
          <circle cx={50} cy={54} r={8} fill="url(#snap-clown-nose)" />
        </g>
      );
    case 'blush':
      return (
        <g>
          {[-1, 1].map((side) => (
            <g key={side}>
              <ellipse cx={50 + side * 22} cy={57} rx={14} ry={8.5} fill="rgba(255,120,150,0.38)" />
              <ellipse cx={50 + side * 22} cy={57} rx={9} ry={5} fill="rgba(255,120,150,0.3)" />
            </g>
          ))}
        </g>
      );
    case 'halo':
      return (
        <g>
          <ellipse cx={50} cy={14} rx={22} ry={5.5} fill="none" stroke="rgba(255,225,120,0.95)" strokeWidth={2.6} />
          <ellipse cx={50} cy={14} rx={22} ry={5.5} fill="none" stroke="rgba(255,230,150,0.6)" strokeWidth={6} opacity={0.35} />
        </g>
      );
    case 'crown':
      return (
        <g>
          <path d="M 28 25 L 23 10 L 39 17 L 50 6 L 61 17 L 77 10 L 72 25 Z" fill="#ffb020" stroke="#C9A227" strokeWidth={1.2} />
          <circle cx={50} cy={19} r={2} fill="#1d7aff" />
          <circle cx={37} cy={21} r={1.5} fill="#3b82f6" />
          <circle cx={63} cy={21} r={1.5} fill="#3b82f6" />
        </g>
      );
    case 'veil':
      return (
        <g fill="rgba(255,255,255,0.42)">
          {[-1, 1].map((side) => (
            <path
              key={side}
              d={`M ${50 + side * 8} 20 Q ${50 + side * 42} 50 ${50 + side * 34} 96 L ${50 + side * 17} 92 Q ${50 + side * 20} 50 ${50 + side * 4} 24 Z`}
            />
          ))}
        </g>
      );
    case 'mustache':
      return (
        <g fill="rgba(45,28,22,0.92)">
          {[-1, 1].map((side) => (
            <g key={side}>
              <ellipse cx={50 + side * 7.5} cy={61} rx={9} ry={4.5} transform={`rotate(${side * 18} ${50 + side * 7.5} 61)`} />
              <ellipse cx={50 + side * 15} cy={64} rx={5} ry={2.5} transform={`rotate(${side * 28} ${50 + side * 15} 64)`} />
            </g>
          ))}
        </g>
      );
    case 'wings':
      return (
        <g fill="rgba(255,255,255,0.82)">
          {[-1, 1].map((side) =>
            [0, 1, 2].map((i) => (
              <ellipse
                key={`${side}-${i}`}
                cx={50 + side * (38 + i * 5)}
                cy={55 + i * 7}
                rx={13 - i * 2}
                ry={5}
                transform={`rotate(${side * (-28 + i * 14)} ${50 + side * (38 + i * 5)} ${55 + i * 7})`}
              />
            )),
          )}
        </g>
      );
    case 'hearts-eyes':
      return (
        <g fill="#ff2d55">
          {[-1, 1].map((side) => {
            const x = 50 + side * 13;
            const y = 46;
            const s = 5.5;
            return (
              <path
                key={side}
                d={`M ${x} ${y + s * 0.9} C ${x - s * 1.7} ${y - s * 0.3} ${x - s * 0.6} ${y - s * 1.5} ${x} ${y - s * 0.45} C ${x + s * 0.6} ${y - s * 1.5} ${x + s * 1.7} ${y - s * 0.3} ${x} ${y + s * 0.9} Z`}
              />
            );
          })}
        </g>
      );
    case 'monocle':
      return (
        <g fill="none" stroke="rgba(255,215,120,0.95)" strokeWidth={1.3}>
          <circle cx={63} cy={46} r={10} />
          <path d="M 70 53 Q 76 68 72 76" />
        </g>
      );
    default:
      return null;
  }
}

function Sticker({ sticker }: { sticker: SnapSticker }) {
  const style: CSSProperties = {
    left: `${sticker.x}%`,
    top: `${sticker.y}%`,
    fontSize: `clamp(14px, ${sticker.size * 100}min, 72px)`,
    lineHeight: 1,
    opacity: sticker.opacity ?? 1,
    transform: `translate(-50%, -50%) rotate(${sticker.rotate ?? 0}deg)`,
  };
  return (
    <span className="pointer-events-none absolute select-none drop-shadow-[0_4px_10px_rgba(0,0,0,0.35)]" style={style} aria-hidden="true">
      {sticker.glyph}
    </span>
  );
}

export function SnapFilterOverlay({
  filterId,
  className = '',
  compact = false,
}: {
  filterId: string | null | undefined;
  className?: string;
  /** Hide the caption/edge stickers on tiny PiP previews. */
  compact?: boolean;
}) {
  const filter: SnapFilter = getSnapFilter(filterId);
  if (filter.id === 'none') return null;
  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`} aria-hidden="true">
      {filter.tint && (
        <div
          className="absolute inset-0"
          style={{
            background: filter.tint.startsWith('linear-gradient') ? filter.tint : undefined,
            backgroundColor: filter.tint.startsWith('linear-gradient') ? undefined : filter.tint,
          }}
        />
      )}
      {filter.vignette && (
        <div
          className="absolute inset-0"
          style={{ background: 'radial-gradient(circle at 50% 50%, transparent 48%, rgba(0,0,0,0.38) 100%)' }}
        />
      )}
      {filter.beauty != null && filter.beauty > 0 && (
        <div
          className="absolute"
          style={{
            left: `${DEFAULT_FACE_BOX.x * 100}%`,
            top: `${DEFAULT_FACE_BOX.y * 100}%`,
            width: `${DEFAULT_FACE_BOX.w * 100}%`,
            height: `${DEFAULT_FACE_BOX.h * 100}%`,
            background: `radial-gradient(circle at 50% 38%, rgba(255,235,240,${(filter.beauty * 0.22).toFixed(3)}) 0%, rgba(255,235,240,0) 68%)`,
          }}
        />
      )}
      {/* Features are authored for the whole frame; this group maps them into
          the face box so ears/blush/mustache land on the person. */}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
        <g transform={`translate(${DEFAULT_FACE_BOX.x * 100} ${DEFAULT_FACE_BOX.y * 100}) scale(${DEFAULT_FACE_BOX.w} ${DEFAULT_FACE_BOX.h})`}>
          {(filter.features ?? []).map((feature) => (
            <Feature key={feature} feature={feature} />
          ))}
        </g>
      </svg>
      {!compact &&
        (filter.stickers ?? []).map((sticker, index) => <Sticker key={`${sticker.glyph}-${index}`} sticker={sticker} />)}
      {!compact && filter.caption && (
        <p
          className="absolute inset-x-2 bottom-[6%] text-center font-heading text-[clamp(14px,3.6min,34px)] font-extrabold tracking-tight drop-shadow-[0_3px_10px_rgba(0,0,0,0.55)]"
          style={{ color: filter.captionColor ?? '#ffffff' }}
        >
          {filter.caption}
        </p>
      )}
    </div>
  );
}

/** Compatibility helper for other overlays that only need the tint colour. */
export function snapTint(filterId: string | null | undefined): string | undefined {
  const filter = getSnapFilter(filterId);
  return filter.tint ? rgba(filter.tint) : undefined;
}
