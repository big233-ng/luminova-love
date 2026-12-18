'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { DrawingPoint, DrawingStroke, InteractionAction } from '@luminova/types';

const colors = ['#FF4D67', '#FF5CF0', '#7FFFD4', '#4DA6FF', '#FFD93D', '#FFFFFF'];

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
  const [color, setColor] = useState(colors[0]);
  const [width, setWidth] = useState(4);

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
    context.clearRect(0, 0, rect.width, rect.height);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    for (const stroke of strokes) {
      if (stroke.points.length === 0) continue;
      context.strokeStyle = stroke.color;
      context.lineWidth = stroke.width;
      context.beginPath();
      context.moveTo(stroke.points[0].x * rect.width, stroke.points[0].y * rect.height);
      for (const point of stroke.points.slice(1)) {
        context.lineTo(point.x * rect.width, point.y * rect.height);
      }
      context.stroke();
    }
  }, [strokes]);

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
    context.strokeStyle = color;
    context.lineWidth = width;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(previous.x * rect.width, previous.y * rect.height);
    context.lineTo(point.x * rect.width, point.y * rect.height);
    context.stroke();
  }, [color, pointFromEvent, width]);

  const finish = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || event.pointerId !== pointerRef.current) return;
    drawingRef.current = false;
    pointerRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (pointsRef.current.length > 0) {
      onStroke({ color, width, points: pointsRef.current });
    }
    pointsRef.current = [];
  }, [color, onStroke, width]);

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
    <div className="flex h-full flex-col gap-4">
      {prompt && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#FF5CF0]/30 bg-[#FF5CF0]/10 px-4 py-3">
          <p className="text-sm text-white/85">
            <span className="text-[10px] uppercase tracking-wider text-white/50 block">Draw this · partner guesses</span>
            <span className="text-lg font-semibold text-pink-100">{prompt}</span>
          </p>
          <span className="text-xs text-white/50">No letters or numbers in the drawing!</span>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
        <div className="flex items-center gap-2" aria-label="Drawing color">
          {colors.map((item) => (
            <button
              key={item}
              aria-label={`Use ${item}`}
              aria-pressed={color === item}
              onClick={() => setColor(item)}
              className="h-8 w-8 rounded-full border-2 transition hover:scale-110"
              style={{ background: item, borderColor: color === item ? '#FFFFFF' : 'transparent' }}
            />
          ))}
        </div>
        <label className="flex items-center gap-2 text-xs text-white/60">
          Brush
          <input
            type="range"
            min="1"
            max="18"
            value={width}
            onChange={(event) => setWidth(Number(event.target.value))}
            className="w-28 accent-[#FF4D67]"
          />
          <span className="w-5 text-right">{width}</span>
        </label>
        <div className="flex gap-2">
          <button type="button" className="btn-ghost text-sm" onClick={savePng}>Save PNG</button>
          <button className="btn-ghost text-sm" onClick={onClear}>Clear canvas</button>
        </div>
      </div>
      <canvas
        ref={canvasRef}
        className="min-h-[320px] flex-1 touch-none rounded-3xl border border-white/15 bg-[#120B22]/80 sm:min-h-[430px]"
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={finish}
        aria-label="Shared drawing canvas"
      />
      <p className="text-center text-xs text-white/45">
        Draw together in real time. Every stroke is saved to your room.
      </p>
    </div>
  );
}
