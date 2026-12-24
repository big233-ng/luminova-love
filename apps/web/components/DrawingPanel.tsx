'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { DrawingPoint, DrawingStroke, InteractionAction } from '@luminova/types';

const COLORS = [
  { hex: '#0a2350', label: 'Midnight blue' },
  { hex: '#1d7aff', label: 'Electric blue' },
  { hex: '#ff2d55', label: 'Vivid red' },
  { hex: '#f97316', label: 'Sunset orange' },
  { hex: '#facc15', label: 'Warm yellow' },
  { hex: '#16a34a', label: 'Fresh green' },
  { hex: '#9333ea', label: 'Playful purple' },
];

/** 2×2 prompt cards from the hand-drawn "Draw Together" sketch. */
const TEMPLATES = [
  { id: 'heart', emoji: '💞', label: 'Love heart', hint: 'Draw a heart with something that is "you two" inside' },
  { id: 'home', emoji: '🏡', label: 'Dream home', hint: 'Sketch the little home you imagine together' },
  { id: 'pet', emoji: '🐾', label: 'Our pet', hint: 'Invent the pet you would adopt together' },
  { id: 'monster', emoji: '👾', label: 'Silly monster', hint: 'Draw a friendly monster — the sillier the better' },
] as const;

const ERASER_COLOR = '#ffffff';

export function DrawingPanel({
  strokes,
  prompt,
  onStroke,
  onClear,
  onAction,
}: {
  strokes: DrawingStroke[];
  prompt?: string;
  onStroke: (stroke: Omit<DrawingStroke, 'id' | 'roomId' | 'userId' | 'userName' | 'createdAt'>) => void;
  onClear: () => void;
  onAction: (action: InteractionAction) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const pointerRef = useRef<number | null>(null);
  const pointsRef = useRef<DrawingPoint[]>([]);
  const [color, setColor] = useState(COLORS[1].hex);
  const [width, setWidth] = useState(5);
  const [eraser, setEraser] = useState(false);
  const [template, setTemplate] = useState<(typeof TEMPLATES)[number]['id']>('heart');

  const activeTemplate = TEMPLATES.find((item) => item.id === template) ?? TEMPLATES[0];
  const strokeColor = eraser ? ERASER_COLOR : color;
  const strokeWidth = eraser ? Math.max(14, width * 2.4) : width;

  const render = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(rect.width * ratio) || canvas.height !== Math.round(rect.height * ratio)) {
      canvas.width = Math.round(rect.width * ratio);
      canvas.height = Math.round(rect.height * ratio);
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    // White paper like the sketch, plus a faint guide watermark from the chosen
    // template so the canvas never feels like an empty black box.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, rect.width, rect.height);
    context.save();
    context.globalAlpha = 0.08;
    context.fillStyle = '#0a2350';
    const guideSize = Math.max(90, Math.min(rect.width, rect.height) * 0.42);
    context.font = `${guideSize}px system-ui, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(activeTemplate.emoji, rect.width / 2, rect.height / 2);
    context.restore();
    context.lineCap = 'round';
    context.lineJoin = 'round';
    for (const stroke of strokes) {
      if (stroke.points.length === 0) continue;
      // Strokes are normalised 0..1 coordinates, so a resized canvas keeps the
      // exact same drawing. White strokes act as the eraser on white paper.
      const strokeHex = /^#[0-9a-fA-F]{6}$/.test(stroke.color) ? stroke.color : '#0a2350';
      context.strokeStyle = strokeHex;
      context.lineWidth = stroke.width;
      context.beginPath();
      context.moveTo(stroke.points[0].x * rect.width, stroke.points[0].y * rect.height);
      for (const point of stroke.points.slice(1)) {
        context.lineTo(point.x * rect.width, point.y * rect.height);
      }
      context.stroke();
    }
  }, [activeTemplate.emoji, strokes]);

  useEffect(() => {
    render();
    window.addEventListener('resize', render);
    // The panel also changes size without a window resize (tabs, chat drawer,
    // rotation on split-screen) - redraw whenever the canvas box changes so the
    // bitmap never stretches into a blurry drawing.
    const observer =
      typeof ResizeObserver !== 'undefined' && canvasRef.current
        ? new ResizeObserver(() => render())
        : null;
    if (observer && canvasRef.current) observer.observe(canvasRef.current);
    return () => {
      window.removeEventListener('resize', render);
      observer?.disconnect();
    };
  }, [render]);

  const pointFromEvent = useCallback((event: React.PointerEvent<HTMLCanvasElement>): DrawingPoint => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
    };
  }, []);

  const start = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    // One pen at a time: a second finger would mix two stroke paths.
    if (pointerRef.current !== null) return;
    pointerRef.current = event.pointerId;
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* synthetic or already-released pointer */ }
    drawingRef.current = true;
    pointsRef.current = [pointFromEvent(event)];
    onAction('DRAG');
  }, [onAction, pointFromEvent]);

  const move = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || event.pointerId !== pointerRef.current) return;
    const point = pointFromEvent(event);
    pointsRef.current.push(point);
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const rect = canvas.getBoundingClientRect();
    const previous = pointsRef.current.at(-2);
    if (!previous) return;
    context.strokeStyle = strokeColor;
    context.lineWidth = strokeWidth;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.beginPath();
    context.moveTo(previous.x * rect.width, previous.y * rect.height);
    context.lineTo(point.x * rect.width, point.y * rect.height);
    context.stroke();
  }, [pointFromEvent, strokeColor, strokeWidth]);

  const finish = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || event.pointerId !== pointerRef.current) return;
    drawingRef.current = false;
    pointerRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (pointsRef.current.length > 0) {
      onStroke({ color: strokeColor, width: strokeWidth, points: pointsRef.current });
    }
    pointsRef.current = [];
  }, [onStroke, strokeColor, strokeWidth]);

  const savePng = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = 'our-drawing.png';
    link.click();
    onAction('HEART_EMOJI');
  }, [onAction]);

  return (
    <div className="drawing-studio flex flex-col gap-4 text-white">
      {/* Sketch header: Draw Together */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-hand text-2xl leading-none text-[#ffd6de]">our little gallery</p>
          <h2 className="mt-1 font-heading text-2xl font-bold sm:text-3xl">Draw Together</h2>
          <p className="mt-1 text-xs text-white/60">Every stroke appears on both screens instantly.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn-ghost !rounded-full px-4 py-2 text-xs" onClick={savePng}>
            ⬇ Export PNG
          </button>
          <button
            type="button"
            className="!rounded-full border border-[#ff2d55]/45 bg-[#ff2d55]/15 px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#ff2d55]/30 active:scale-95"
            onClick={() => {
              onClear();
              onAction('TAP');
            }}
          >
            🧽 Clear canvas
          </button>
        </div>
      </div>

      {prompt && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#1d7aff]/40 bg-[#1d7aff]/15 px-4 py-3">
          <p className="text-sm text-white/90">
            <span className="block text-[10px] uppercase tracking-[0.2em] text-[#93c5fd]">Pictionary · draw it, partner guesses</span>
            <span className="font-heading text-lg font-bold text-white">{prompt}</span>
          </p>
          <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] text-white/70">
            No letters or numbers in the drawing!
          </span>
        </div>
      )}

      {/* Templates 2×2 from the sketch */}
      <section className="dash-card p-4" aria-label="Drawing templates">
        <div className="flex items-end justify-between gap-2">
          <div>
            <p className="section-eyebrow">Need an idea?</p>
            <h3 className="section-heading mt-1 text-base">Start from a template</h3>
          </div>
          <span className="text-[11px] text-white/45">{activeTemplate.hint}</span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {TEMPLATES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTemplate(item.id);
                onAction('TAP');
              }}
              aria-pressed={template === item.id}
              className={`flex items-center gap-2.5 rounded-2xl border px-3 py-2.5 text-left transition active:scale-[0.98] ${
                template === item.id
                  ? 'border-[#60a5fa] bg-[#1d7aff]/20'
                  : 'border-white/10 bg-white/[0.05] hover:border-white/25 hover:bg-white/10'
              }`}
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-white/10 text-xl" aria-hidden="true">
                {item.emoji}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-bold text-white">{item.label}</span>
                <span className="block truncate text-[10px] text-white/50">guide on paper</span>
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Paper + tools */}
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_230px]">
        <div className="relative overflow-hidden rounded-3xl border border-white/20 bg-white p-1.5 shadow-[0_18px_60px_-24px_rgba(0,0,0,0.9)]">
          <canvas
            ref={canvasRef}
            className="block min-h-[340px] w-full touch-none rounded-[20px] bg-white sm:min-h-[460px]"
            style={{ cursor: eraser ? 'cell' : 'crosshair' }}
            onPointerDown={start}
            onPointerMove={move}
            onPointerUp={finish}
            onPointerCancel={finish}
            aria-label="Shared drawing canvas"
          />
          <span className="pointer-events-none absolute left-4 top-3 rounded-full border border-[#0a2350]/10 bg-white/85 px-2.5 py-1 text-[10px] font-semibold text-[#0a2350]/60 backdrop-blur">
            {activeTemplate.emoji} {activeTemplate.label} guide · {strokes.length} stroke{strokes.length === 1 ? '' : 's'}
          </span>
        </div>

        <aside className="flex flex-col gap-3">
          <div className="dash-card p-3">
            <p className="section-eyebrow">Colors</p>
            <div className="mt-2 grid grid-cols-4 gap-2" aria-label="Drawing color">
              {COLORS.map((item) => (
                <button
                  key={item.hex}
                  type="button"
                  aria-label={`Use ${item.label}`}
                  aria-pressed={!eraser && color === item.hex}
                  onClick={() => {
                    setColor(item.hex);
                    setEraser(false);
                  }}
                  className="h-9 w-9 rounded-full border-2 transition hover:scale-110 active:scale-95"
                  style={{
                    background: item.hex,
                    borderColor: !eraser && color === item.hex ? '#ffffff' : 'rgba(255,255,255,0.18)',
                    boxShadow: !eraser && color === item.hex ? '0 0 0 2px #1d7aff' : undefined,
                  }}
                />
              ))}
              <button
                type="button"
                aria-label="Eraser"
                aria-pressed={eraser}
                onClick={() => setEraser(true)}
                className="grid h-9 w-9 place-items-center rounded-full border-2 bg-white text-sm text-[#0a2350] transition hover:scale-110 active:scale-95"
                style={{
                  borderColor: eraser ? '#1d7aff' : 'rgba(255,255,255,0.18)',
                  boxShadow: eraser ? '0 0 0 2px #1d7aff' : undefined,
                }}
                title="Eraser"
              >
                🧽
              </button>
            </div>
          </div>

          <div className="dash-card p-3">
            <div className="flex items-center justify-between">
              <p className="section-eyebrow">Brush size</p>
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-white/80">{strokeWidth}px</span>
            </div>
            <input
              type="range"
              min="1"
              max="24"
              value={width}
              onChange={(event) => setWidth(Number(event.target.value))}
              className="mt-2 w-full accent-[#ff2d55]"
              aria-label="Brush size"
            />
            <div className="mt-2 flex items-center justify-center rounded-xl bg-white/90 py-2" aria-hidden="true">
              <span
                className="rounded-full"
                style={{
                  width: Math.min(26, strokeWidth),
                  height: Math.min(26, strokeWidth),
                  background: strokeColor === ERASER_COLOR ? '#0a2350' : strokeColor,
                  boxShadow: strokeColor === ERASER_COLOR ? 'inset 0 0 0 2px #1d7aff' : undefined,
                }}
              />
            </div>
          </div>

          <div className="dash-card p-3 text-[11px] leading-relaxed text-white/55">
            <p className="section-eyebrow">How it works</p>
            <p className="mt-1.5">
              {eraser ? 'The white eraser paints over strokes on both screens.' : 'Pick a color, drag on the paper, and watch it appear live.'}
            </p>
            <p className="mt-1">Saved with your room, so you can export the memory later.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
