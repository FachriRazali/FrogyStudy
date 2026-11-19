import React, { useEffect, useRef, useCallback } from 'react';
import { InkPoint, InkStroke, InkTool, PaperStyle } from '../types';

interface InkCanvasProps {
  strokes: InkStroke[];
  onChangeStrokes: (next: InkStroke[]) => void;
  tool: InkTool;
  color: string;
  strokeWidth: number;
  ipadMode: boolean;
  applePencilOnly: boolean;
  paperStyle?: PaperStyle;
  transparent?: boolean;
  darkInkSurface?: boolean;
  pageId?: string;
  className?: string;
  onActivateCanvas?: () => void;
}

function drawSmoothStroke(
  ctx: CanvasRenderingContext2D,
  stroke: InkStroke,
  w: number,
  h: number
) {
  const pts = stroke.points;
  if (!pts || pts.length === 0) return;

  ctx.save();
  ctx.globalAlpha = stroke.opacity ?? (stroke.tool === 'highlighter' ? 0.34 : 1);
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const scaleFactor = Math.max(0.7, w / 680);
  const avgPressure =
    pts.reduce((acc, pt) => acc + (pt.p !== undefined ? pt.p : 0.5), 0) / pts.length;
  const pressureBoost = stroke.tool === 'highlighter' ? 1 : 0.72 + avgPressure * 0.58;
  const lineWidth = Math.max(1.2, stroke.width * scaleFactor * pressureBoost);

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x * w, pts[0].y * h, Math.max(1.2, lineWidth * 0.55), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(pts[0].x * w, pts[0].y * h);

  for (let i = 1; i < pts.length - 1; i++) {
    const curr = pts[i];
    const next = pts[i + 1];
    const midX = ((curr.x + next.x) * 0.5) * w;
    const midY = ((curr.y + next.y) * 0.5) * h;
    ctx.quadraticCurveTo(curr.x * w, curr.y * h, midX, midY);
  }

  const last = pts[pts.length - 1];
  ctx.lineTo(last.x * w, last.y * h);
  ctx.stroke();
  ctx.restore();
}

export function getPaperBackgroundStyle(
  paperStyle: PaperStyle,
  transparent?: boolean,
  dark?: boolean
): React.CSSProperties {
  if (transparent) return { backgroundColor: 'transparent' };

  const baseBg = dark ? '#172a45' : '#FFFFFF';
  const lineCol = dark ? 'rgba(100, 255, 218, 0.14)' : 'rgba(23, 42, 69, 0.16)';
  const gridCol = dark ? 'rgba(100, 255, 218, 0.12)' : 'rgba(23, 42, 69, 0.12)';
  const dotCol = dark ? 'rgba(100, 255, 218, 0.24)' : 'rgba(23, 42, 69, 0.22)';

  if (paperStyle === 'lined') {
    return {
      backgroundColor: baseBg,
      backgroundImage: `repeating-linear-gradient(to bottom, transparent 0px, transparent 27px, ${lineCol} 27px, ${lineCol} 28px)`,
      backgroundPosition: '0 14px',
    };
  }
  if (paperStyle === 'grid') {
    return {
      backgroundColor: baseBg,
      backgroundImage: `linear-gradient(to right, ${gridCol} 1px, transparent 1px), linear-gradient(to bottom, ${gridCol} 1px, transparent 1px)`,
      backgroundSize: '24px 24px',
    };
  }
  if (paperStyle === 'dot') {
    return {
      backgroundColor: baseBg,
      backgroundImage: `radial-gradient(${dotCol} 1.15px, transparent 1.15px)`,
      backgroundSize: '22px 22px',
    };
  }
  return { backgroundColor: baseBg };
}

export function InkCanvas({
  strokes,
  onChangeStrokes,
  tool,
  color,
  strokeWidth,
  ipadMode,
  applePencilOnly,
  paperStyle = 'blank',
  transparent = false,
  darkInkSurface = false,
  pageId,
  className = '',
  onActivateCanvas,
}: InkCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<InkStroke[]>(strokes);
  const activeStrokeRef = useRef<InkStroke | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const isErasingRef = useRef(false);
  const prevPageIdRef = useRef<string | undefined>(pageId);

  if (prevPageIdRef.current !== pageId) {
    prevPageIdRef.current = pageId;
    activeStrokeRef.current = null;
    activePointerIdRef.current = null;
    isErasingRef.current = false;
  }

  strokesRef.current = strokes;

  const redrawAll = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const targetW = Math.round(rect.width * dpr);
    const targetH = Math.round(rect.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    for (const s of strokesRef.current) {
      drawSmoothStroke(ctx, s, rect.width, rect.height);
    }
    if (activeStrokeRef.current) {
      drawSmoothStroke(ctx, activeStrokeRef.current, rect.width, rect.height);
    }
  }, []);

  useEffect(() => {
    strokesRef.current = strokes;
    if (activePointerIdRef.current === null) {
      activeStrokeRef.current = null;
      isErasingRef.current = false;
    }
    redrawAll();
  }, [strokes, pageId, redrawAll]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ro = new ResizeObserver(() => redrawAll());
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [redrawAll]);

  // Native non-passive touch guard for iPadOS Apple Pencil vs 1-finger scroll
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleTouchGuard = (ev: TouchEvent) => {
      if (tool === 'cursor') return;

      if (ipadMode && applePencilOnly) {
        // Prevent Safari scroll ONLY when touch originates from Apple Pencil ('stylus')
        const touches = Array.from(ev.touches);
        const hasStylus = touches.some((t: Touch & { touchType?: string }) => t.touchType === 'stylus');
        if (hasStylus) {
          ev.preventDefault();
        }
        return;
      }

      // When drawing with finger/all-touch mode, prevent scroll so strokes don't pan page
      ev.preventDefault();
    };

    canvas.addEventListener('touchstart', handleTouchGuard, { passive: false });
    canvas.addEventListener('touchmove', handleTouchGuard, { passive: false });
    return () => {
      canvas.removeEventListener('touchstart', handleTouchGuard);
      canvas.removeEventListener('touchmove', handleTouchGuard);
    };
  }, [tool, ipadMode, applePencilOnly]);

  const toNormalizedPoint = (e: PointerEvent | React.PointerEvent<HTMLCanvasElement>): InkPoint | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const p = e.pressure && e.pressure > 0 ? e.pressure : 0.5;
    return { x, y, p };
  };

  const eraseAtPoint = (pt: InkPoint) => {
    const threshold = 0.025;
    const prev = strokesRef.current;
    const filtered = prev.filter((stroke) => {
      for (const sPt of stroke.points) {
        const dx = sPt.x - pt.x;
        const dy = sPt.y - pt.y;
        if (dx * dx + dy * dy <= threshold * threshold) {
          return false;
        }
      }
      return true;
    });
    if (filtered.length !== prev.length) {
      strokesRef.current = filtered;
      onChangeStrokes(filtered);
      redrawAll();
    }
  };

  const isPointerAllowedToDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (tool === 'cursor') return false;
    if (ipadMode && applePencilOnly && e.pointerType === 'touch') {
      // Palm & finger rejection: allow scrolling instead of drawing
      return false;
    }
    return true;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    onActivateCanvas?.();
    if (!isPointerAllowedToDraw(e)) return;

    e.preventDefault();
    const canvas = canvasRef.current;
    if (canvas) {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
    activePointerIdRef.current = e.pointerId;

    const pt = toNormalizedPoint(e);
    if (!pt) return;

    if (tool === 'eraser') {
      isErasingRef.current = true;
      eraseAtPoint(pt);
      return;
    }

    const isHighlighter = tool === 'highlighter';
    activeStrokeRef.current = {
      id: `stk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      tool: isHighlighter ? 'highlighter' : 'pen',
      color,
      width: isHighlighter ? Math.max(14, strokeWidth * 3.8) : strokeWidth,
      opacity: isHighlighter ? 0.34 : 1,
      points: [pt],
    };
    redrawAll();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    if (!isPointerAllowedToDraw(e)) return;

    if (tool === 'eraser' && isErasingRef.current) {
      const pt = toNormalizedPoint(e);
      if (pt) eraseAtPoint(pt);
      return;
    }

    if (!activeStrokeRef.current) return;
    const nativeEvt = e.nativeEvent as PointerEvent;
    const coalesced =
      typeof nativeEvt.getCoalescedEvents === 'function'
        ? nativeEvt.getCoalescedEvents()
        : [nativeEvt];
    const eventsToProcess = coalesced.length > 0 ? coalesced : [nativeEvt];

    const pts = activeStrokeRef.current.points;
    for (const ev of eventsToProcess) {
      const pt = toNormalizedPoint(ev);
      if (!pt) continue;
      const last = pts[pts.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) > 0.0018) {
        pts.push(pt);
      }
    }
    redrawAll();
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;
    isErasingRef.current = false;

    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    if (finished && finished.points.length > 0) {
      const next = [...strokesRef.current, finished];
      strokesRef.current = next;
      onChangeStrokes(next);
      redrawAll();
    }
  };

  const cursorClass =
    tool === 'cursor'
      ? 'pointer-events-none'
      : tool === 'eraser'
        ? 'cursor-cell'
        : 'cursor-crosshair';

  // Critical touch-action: allow finger scroll when applePencilOnly is ON, block touch panning when drawing with touch
  const touchActionStyle: React.CSSProperties['touchAction'] =
    tool === 'cursor' ? 'auto' : ipadMode && applePencilOnly ? 'pan-y' : 'none';

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishStroke}
      onPointerCancel={finishStroke}
      style={{
        ...getPaperBackgroundStyle(paperStyle, transparent, darkInkSurface),
        touchAction: touchActionStyle,
      }}
      className={`block w-full h-full select-none ${cursorClass} ${className}`}
    />
  );
}
